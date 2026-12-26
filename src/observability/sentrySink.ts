import type { Breadcrumb } from '@sentry/browser';

import type { TelemetryConfig } from './config';
import { scrubUrl, scrubValue, summarizeMessage } from './privacy';
import type { TelemetrySink } from './sink';

const PAGE_LOAD_WINDOW_MS = 5000;

// GlobalHandlers and BrowserApiErrors capture errors themselves, without the facade's area tag;
// the facade's window handlers see the same errors
const REPLACED_INTEGRATIONS = ['GlobalHandlers', 'BrowserApiErrors', 'Breadcrumbs', 'Console'];

// breadcrumb fields that hold URLs, often relative ones that scrubText does not recognise
const URL_FIELDS = ['url', 'from', 'to'];

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
	if (breadcrumb.category === 'console' || breadcrumb.category?.startsWith('ui.')) return null;

	const data = breadcrumb.data && { ...breadcrumb.data };

	if (data)
		for (const field of URL_FIELDS)
			if (typeof data[field] === 'string') data[field] = scrubUrl(data[field]);

	return scrubValue({ ...breadcrumb, data });
}

const EXCEPTION_TYPE = /(?:^|\s)([A-Z][\w.]*(?:Error|Exception|Warning)):/g;

const exceptionType = (message: string) =>
	Array.from(summarizeMessage(message).matchAll(EXCEPTION_TYPE)).at(-1)?.[1];

/**
 * A copy of the error with only its exception type as the message: such messages can name
 * the project's figures, zones or filters, quoted or not, so none of their text is sent.
 */
export function withoutProjectValues(error: unknown): unknown {
	if (!(error instanceof Error)) return exceptionType(String(error)) ?? 'Error';

	const copy = new Error(exceptionType(error.message) ?? error.name);
	copy.name = error.name;
	copy.stack = error.stack?.replace(error.message, () => copy.message);

	return copy;
}

/**
 * Sends telemetry to a Sentry-compatible server (self-hosted GlitchTip or Sentry).
 * `@sentry/browser` is imported here dynamically, so it is a separate chunk that is downloaded
 * only when the build has a DSN and the user agreed to send reports.
 */
export async function createSentrySink(
	config: TelemetryConfig & { dsn: string },
	sessionId: string
): Promise<TelemetrySink> {
	const Sentry = await import('@sentry/browser');

	Sentry.init({
		dsn: config.dsn,
		release: config.release,
		environment: config.environment,
		// collect no personal or request data; beforeSend scrubs whatever is left
		dataCollection: {
			userInfo: false,
			cookies: false,
			// only the browser and its version, needed to tell browser-specific errors apart
			httpHeaders: { request: { allow: ['user-agent'] }, response: false },
			httpBodies: [],
			urlQueryParams: false,
			stackFrameVariables: false
		},
		tracesSampleRate: config.tracesSampleRate,
		tracePropagationTargets: config.tracePropagationTargets,
		enhanceFetchErrorMessages: false,
		integrations: defaults => [
			// global errors are captured by the telemetry facade, which forwards them here;
			// console output and clicked elements can contain project data, so they are not
			// recorded as breadcrumbs
			...defaults.filter(integration => !REPLACED_INTEGRATIONS.includes(integration.name)),
			// fetch and XHR are not patched: requests are measured by the app's own ky wrapper,
			// and Sentry's patch changes network errors so ky no longer recognises and retries them
			Sentry.breadcrumbsIntegration({ dom: false, fetch: false, xhr: false }),
			Sentry.browserTracingIntegration({
				// when consent comes later in the session, there is no page load left to measure
				instrumentPageLoad: performance.now() < PAGE_LOAD_WINDOW_MS,
				traceFetch: false,
				traceXHR: false
			})
		],
		initialScope: {
			tags: { session_id: sessionId }
		},
		beforeSend: event => {
			delete event.user;
			delete event.server_name;

			if (event.request) {
				const userAgent = event.request.headers?.['User-Agent'];

				delete event.request.cookies;
				delete event.request.query_string;
				delete event.request.headers;

				if (userAgent) event.request.headers = { 'User-Agent': userAgent };

				if (event.request.url) event.request.url = scrubUrl(event.request.url);
			}

			event.exception?.values?.forEach(exception => {
				if (exception.value) exception.value = summarizeMessage(exception.value);
			});

			if (event.message) event.message = summarizeMessage(event.message);

			return scrubValue(event);
		},
		beforeSendTransaction: event => {
			delete event.user;

			if (event.request?.url) event.request.url = scrubUrl(event.request.url);

			return scrubValue(event);
		},
		beforeBreadcrumb: scrubBreadcrumb
	});

	return {
		captureError: (error, { level, area, attributes, handled, projectData }) => {
			Sentry.withScope(scope => {
				scope.setLevel(level);
				scope.setTag('area', area);
				scope.setTag('handled', String(handled));

				if (attributes) scope.setContext('details', scrubValue(attributes));

				Sentry.captureException(projectData ? withoutProjectValues(error) : error);
			});
		},
		addBreadcrumb: entry => {
			Sentry.addBreadcrumb({
				category: entry.name,
				level: entry.level,
				message: entry.message,
				data: entry.attributes,
				timestamp: entry.timestamp / 1000
			});
		},
		recordMetric: (type, name, value, unit, attributes) => {
			Sentry.metrics[type](name, value, { unit, attributes });
		},
		startSpan: (name, attributes, fn) => Sentry.startSpan({ name, op: name, attributes }, fn),
		startInactiveSpan: (name, attributes) => {
			const span = Sentry.startInactiveSpan({ name, op: name, attributes });

			return {
				end: endAttributes => {
					if (endAttributes) span.setAttributes(endAttributes);

					span.end();
				}
			};
		},
		close: async () => {
			await Sentry.close(2000);
		}
	};
}
