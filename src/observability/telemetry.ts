import { readTelemetryConfig, TelemetryConfig } from './config';
import { getConsent, subscribeConsent } from './consent';
import { DiagnosticsBuffer, TelemetryAttributes, TelemetryLevel } from './diagnosticsBuffer';
import { isTrackingDisallowedByBrowser, scrubUrl, scrubValue, summarizeMessage } from './privacy';
import type { ErrorContext, InactiveSpan, TelemetrySink } from './sink';

/**
 * The one entry point the application uses for logs, errors, metrics and spans.
 * Everything is kept in the local diagnostics buffer. A remote sink is added only when the build
 * has a DSN, the browser does not ask to not be tracked, and the user opted in.
 */

export type RemoteReportingStatus =
	/** the build has no DSN, nothing is ever sent */
	| 'unconfigured'
	/** Global Privacy Control or Do Not Track is on */
	| 'blocked-by-browser'
	/** the user has not decided yet */
	| 'awaiting-consent'
	| 'enabled'
	| 'disabled';

type SinkFactory = (
	config: TelemetryConfig & { dsn: string },
	sessionId: string
) => Promise<TelemetrySink>;

const defaultSinkFactory: SinkFactory = (config, sessionId) =>
	import('./sentrySink').then(({ createSentrySink }) => createSentrySink(config, sessionId));

let fallbackIdCount = 0;

/**
 * Tells the events of one page load apart from other page loads. It is not a secret and does
 * not identify the user. `crypto.randomUUID` exists only in secure contexts (HTTPS, localhost);
 * `crypto.getRandomValues` also works over plain HTTP, e.g. a Docker deployment on an intranet
 * address.
 */
export function randomId(): string {
	const webCrypto: Crypto | undefined = globalThis.crypto;

	if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID();

	if (typeof webCrypto?.getRandomValues === 'function')
		return Array.from(webCrypto.getRandomValues(new Uint8Array(16)), byte =>
			byte.toString(16).padStart(2, '0')
		).join('');

	// no Web Crypto at all, as in the jsdom of Jest: being unique on this page is enough
	fallbackIdCount += 1;

	return `${Date.now().toString(36)}-${fallbackIdCount.toString(36)}`;
}

const MAX_PENDING = 100;

export const diagnostics = new DiagnosticsBuffer();

let config: TelemetryConfig = readTelemetryConfig();
let sinkFactory: SinkFactory = defaultSinkFactory;
let sink: TelemetrySink | undefined;
let sinkLoading: Promise<void> | undefined;
// what happened while the SDK was loading, replayed once it is ready
let pending: Array<(target: TelemetrySink) => void> = [];
let installed = false;
let unsubscribeConsent: (() => void) | undefined;
const capturedErrors = new WeakSet<object>();
const sessionId = randomId();
const sessionStartedAt = Date.now();

export const getSessionId = () => sessionId;
export const getSessionStartedAt = () => sessionStartedAt;
export const getTelemetryConfig = () => config;

export function getRemoteReportingStatus(): RemoteReportingStatus {
	if (!config.enabled || !config.dsn) return 'unconfigured';

	if (isTrackingDisallowedByBrowser()) return 'blocked-by-browser';

	const consent = getConsent();

	if (consent === 'unset') return 'awaiting-consent';

	return consent === 'granted' ? 'enabled' : 'disabled';
}

function syncRemoteSink() {
	const wanted = getRemoteReportingStatus() === 'enabled';

	if (!wanted) {
		pending = [];

		if (sink) {
			const closing = sink;
			sink = undefined;
			closing.close().catch(() => undefined);
		}

		return;
	}

	if (sink || sinkLoading || !config.dsn) return;

	sinkLoading = sinkFactory({ ...config, dsn: config.dsn }, sessionId)
		.then(created => {
			// consent could have been withdrawn while the SDK was loading
			if (getRemoteReportingStatus() !== 'enabled') {
				created.close().catch(() => undefined);

				return;
			}

			sink = created;
			pending.forEach(forward => forward(created));
		})
		.catch(error => {
			diagnostics.push({
				kind: 'log',
				level: 'warning',
				name: 'telemetry.sink',
				message: `Could not start remote reporting: ${describeError(error)}`
			});
		})
		.finally(() => {
			pending = [];
			sinkLoading = undefined;
		});
}

/** Sends to the remote sink, or queues it while the sink is loading. */
function toSink(forward: (target: TelemetrySink) => void) {
	if (sink) forward(sink);
	else if (sinkLoading && pending.length < MAX_PENDING) pending.push(forward);
}

/** A short, scrubbed, human readable description of anything that was thrown or rejected. */
export function describeError(error: unknown): string {
	if (error instanceof Error) return summarizeMessage(`${error.name}: ${error.message}`);

	if (typeof Response !== 'undefined' && error instanceof Response)
		return `HTTP ${error.status} ${scrubUrl(error.url)}`;

	if (typeof error === 'string') return summarizeMessage(error);

	try {
		return summarizeMessage(JSON.stringify(error) ?? String(error));
	} catch {
		return summarizeMessage(String(error));
	}
}

export interface CaptureErrorOptions {
	/** Part of the application, e.g. `converter`, `geant4`, `http`, `react`. Default `app`. */
	area?: string;
	level?: Extract<TelemetryLevel, 'warning' | 'error' | 'fatal'>;
	attributes?: TelemetryAttributes;
	/** false for errors nothing in the application caught */
	handled?: boolean;
	/**
	 * The message can contain names or values from the user's project (e.g. a converter error
	 * naming a filter). It is kept whole in the local buffer; reports get only its exception type.
	 */
	projectData?: boolean;
}

export function captureError(error: unknown, options: CaptureErrorOptions = {}) {
	if (!config.enabled) return;

	// the same error object can reach several handlers (a catch, a React hook, the window)
	if (typeof error === 'object' && error !== null) {
		if (capturedErrors.has(error)) return;

		capturedErrors.add(error);
	}

	const context: ErrorContext = {
		area: options.area ?? 'app',
		level: options.level ?? 'error',
		attributes: options.attributes && scrubValue(options.attributes),
		handled: options.handled ?? true,
		projectData: options.projectData
	};

	diagnostics.push({
		kind: 'error',
		level: context.level,
		name: context.area,
		message: describeError(error),
		attributes: { ...context.attributes, handled: context.handled },
		projectData: context.projectData
	});

	toSink(target => target.captureError(error, context));
}

export function log(
	level: TelemetryLevel,
	name: string,
	message: string,
	attributes?: TelemetryAttributes
) {
	if (!config.enabled) return;

	const entry = diagnostics.push({
		kind: 'log',
		level,
		name,
		message: summarizeMessage(message),
		attributes: attributes && scrubValue(attributes)
	});

	toSink(target => target.addBreadcrumb(entry));
}

export interface MetricOptions {
	unit?: string;
	attributes?: TelemetryAttributes;
	/** `distribution` (default) for measurements, `count` for occurrences */
	type?: 'count' | 'distribution';
	remote?: boolean;
}

export function recordMetric(name: string, value: number, options: MetricOptions = {}) {
	if (!config.enabled || !Number.isFinite(value)) return;

	const attributes = options.attributes && scrubValue(options.attributes);

	diagnostics.push({
		kind: 'metric',
		level: 'info',
		name,
		value,
		unit: options.unit,
		attributes
	});

	if (options.remote === false) return;

	toSink(target =>
		target.recordMetric(options.type ?? 'distribution', name, value, options.unit, attributes)
	);
}

export const incrementCounter = (name: string, attributes?: TelemetryAttributes) =>
	recordMetric(name, 1, { type: 'count', attributes });

const now = () =>
	typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

function recordSpan(name: string, durationMs: number, attributes: TelemetryAttributes | undefined) {
	if (!config.enabled) return;

	const value = Math.round(durationMs);

	// also a metric, so durations reach the server in sessions that record no traces
	toSink(target => target.recordMetric('distribution', name, value, 'millisecond', attributes));

	diagnostics.push({
		kind: 'span',
		level: attributes?.outcome === 'error' ? 'warning' : 'info',
		name,
		value,
		unit: 'millisecond',
		attributes
	});
}

const isPromiseLike = (value: unknown): value is PromiseLike<unknown> =>
	typeof value === 'object' &&
	value !== null &&
	typeof (value as PromiseLike<unknown>).then === 'function';

/**
 * Runs `fn` as a span: its duration and outcome (`ok` or `error`) are recorded, and with remote
 * reporting on it becomes a span of the current trace. Errors are rethrown, not captured.
 */
export function measure<T>(name: string, fn: () => T, attributes?: TelemetryAttributes): T {
	const start = now();
	const safeAttributes = attributes && scrubValue(attributes);
	const finish = (outcome: 'ok' | 'error') =>
		recordSpan(name, now() - start, { ...safeAttributes, outcome });

	let result: T;

	try {
		result = sink ? sink.startSpan(name, safeAttributes, fn) : fn();
	} catch (error) {
		finish('error');

		throw error;
	}

	if (isPromiseLike(result))
		return Promise.resolve(result).then(
			value => {
				finish('ok');

				return value;
			},
			error => {
				finish('error');

				throw error;
			}
		) as T;

	finish('ok');

	return result;
}

export type TimerOutcome = 'ok' | 'error' | 'cancelled';

export interface Timer {
	/** Ends the measurement once; later calls do nothing. Returns the duration in milliseconds. */
	end: (outcome?: TimerOutcome, attributes?: TelemetryAttributes) => number | undefined;
}

/** Like `measure`, for work that starts and ends in different places (e.g. worker messages). */
export function startTimer(name: string, attributes?: TelemetryAttributes): Timer {
	const start = now();
	const safeAttributes = attributes && scrubValue(attributes);
	const span: InactiveSpan | undefined = sink?.startInactiveSpan(name, safeAttributes);
	let ended = false;

	return {
		end: (outcome = 'ok', endAttributes) => {
			if (ended) return undefined;

			ended = true;

			const duration = now() - start;
			const allAttributes = { ...safeAttributes, ...scrubValue(endAttributes), outcome };

			span?.end(allAttributes);
			recordSpan(name, duration, allAttributes);

			return duration;
		}
	};
}

// reported by browsers as errors, but harmless (a resize observer skipping a frame) or without
// any details (an error in a script from another origin); Sentry ignores them by default too
const BENIGN_WINDOW_ERRORS = [/^ResizeObserver loop/, /^Script error\.?$/];

const onWindowError = (event: ErrorEvent) => {
	if (!event.error && BENIGN_WINDOW_ERRORS.some(pattern => pattern.test(event.message ?? ''))) {
		log('warning', 'window', event.message);

		return;
	}

	captureError(event.error ?? event.message, {
		area: 'window',
		handled: false,
		attributes: event.filename
			? { source: scrubUrl(event.filename), line: event.lineno, column: event.colno }
			: undefined
	});
};

const onUnhandledRejection = (event: PromiseRejectionEvent) => {
	captureError(event.reason, { area: 'promise', handled: false });
};

export interface InitTelemetryOptions {
	config?: TelemetryConfig;
	/** replaces the Sentry sink, for tests */
	sinkFactory?: SinkFactory;
}

/** Installs the global error handlers and starts remote reporting if it is allowed. Idempotent. */
export function initTelemetry(options: InitTelemetryOptions = {}) {
	if (options.config) config = options.config;

	if (options.sinkFactory) sinkFactory = options.sinkFactory;

	if (!installed && config.enabled && typeof window !== 'undefined') {
		window.addEventListener('error', onWindowError);
		window.addEventListener('unhandledrejection', onUnhandledRejection);
		unsubscribeConsent = subscribeConsent(syncRemoteSink);
		installed = true;
	}

	syncRemoteSink();
}

/** Removes the handlers and the sink and empties the buffer. For tests. */
export async function resetTelemetry() {
	if (installed) {
		window.removeEventListener('error', onWindowError);
		window.removeEventListener('unhandledrejection', onUnhandledRejection);
		unsubscribeConsent?.();
		installed = false;
	}

	await sinkLoading;

	const closing = sink;
	sink = undefined;
	await closing?.close();
	pending = [];
	config = readTelemetryConfig();
	sinkFactory = defaultSinkFactory;
	diagnostics.clear();
}

/** Resolves once a sink that is being loaded is ready or has failed. For tests. */
export const whenSinkSettled = () => sinkLoading ?? Promise.resolve();
