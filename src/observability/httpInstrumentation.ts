import {
	type AfterResponseHook,
	type BeforeErrorHook,
	type Hooks,
	isNetworkError,
	isTimeoutError,
	type Options
} from 'ky';

import { scrubUrl } from './privacy';
import { incrementCounter, log, recordMetric } from './telemetry';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMBER = /^\d+$/;
const LONG_HEX = /^[0-9a-f]{16,}$/i;

/**
 * The path of a request with ids replaced by `:id`, so requests to the same endpoint are
 * grouped together, e.g. `https://api.example/jobs/3f2a…/logs?x=1` → `/jobs/:id/logs`.
 */
export function normalizeRoute(url: string, baseUrl?: string): string {
	let path: string;

	try {
		path = new URL(scrubUrl(url), 'http://relative.invalid').pathname;

		if (baseUrl) {
			const basePath = new URL(baseUrl, 'http://relative.invalid').pathname.replace(
				/\/$/,
				''
			);

			if (basePath && (path === basePath || path.startsWith(`${basePath}/`)))
				path = path.slice(basePath.length);
		}
	} catch {
		return 'unknown';
	}

	const segments = path
		.split('/')
		.filter(segment => segment.length > 0)
		.map(segment =>
			UUID.test(segment) || NUMBER.test(segment) || LONG_HEX.test(segment) ? ':id' : segment
		);

	return `/${segments.join('/')}`;
}

export const statusClass = (status: number) => `${Math.floor(status / 100)}xx`;

const now = () => performance.now();

const SLOW_REQUEST_MS = 1000;

const isAbortError = (error: unknown) =>
	typeof error === 'object' && error !== null && (error as Error).name === 'AbortError';

type Fetch = NonNullable<Options['fetch']>;

type RetryOptions = { limit: number; methods: readonly string[]; statusCodes: readonly number[] };

/** Whether ky will try this request again after this response. */
const willRetry = (
	request: Request,
	status: number,
	retry: RetryOptions,
	retryCount: number,
	retriesEveryStatus: boolean
) =>
	retryCount < retry.limit &&
	retry.methods.some(method => method.toUpperCase() === request.method) &&
	(retriesEveryStatus || retry.statusCodes.includes(status));

export interface HttpTelemetryOptions {
	/** replaces the global fetch, for tests */
	fetch?: Fetch;
	/**
	 * true when an `afterResponse` hook retries every error status with `ky.retry()`, as the one
	 * in AuthService does; by default only ky's `retry.statusCodes` are retried
	 */
	retriesEveryStatus?: boolean;
}

export interface HttpTelemetry {
	/** Pass as ky's `fetch`: it times every attempt, retries included. */
	fetch: Fetch;
	hooks: Required<Pick<Hooks, 'afterResponse' | 'beforeError'>>;
}

/**
 * Records the duration and status of every attempt of a backend request
 * (`http.client.duration`), and counts requests that failed in the end (`http.client.error`):
 * a request retried three times is one error, not four.
 * Response bodies, headers and query strings are never recorded.
 */
export function createHttpTelemetry(
	baseUrl?: string,
	{ fetch: fetchImpl, retriesEveryStatus = false }: HttpTelemetryOptions = {}
): HttpTelemetry {
	const fetch: Fetch = async (input, init) => {
		const start = now();
		const attributes = { method: input.method, route: normalizeRoute(input.url, baseUrl) };

		try {
			const response = await (fetchImpl ?? globalThis.fetch)(input, init);
			const duration = now() - start;

			recordMetric('http.client.duration', duration, {
				unit: 'millisecond',
				attributes: {
					...attributes,
					status: response.status,
					status_class: statusClass(response.status)
				},
				remote: response.status >= 500 || duration >= SLOW_REQUEST_MS
			});

			return response;
		} catch (error) {
			const aborted = isAbortError(error);
			const duration = now() - start;

			recordMetric('http.client.duration', duration, {
				unit: 'millisecond',
				attributes: { ...attributes, status_class: aborted ? 'aborted' : 'failed' },
				remote: !aborted || duration >= SLOW_REQUEST_MS
			});

			throw error;
		}
	};

	const afterResponse: AfterResponseHook = ({ request, options, response, retryCount }) => {
		// 5xx are counted here, not in beforeError (which ky calls once, after the last attempt):
		// AuthService rejects an error response with the Response itself, not an Error, and ky 2
		// then skips beforeError. This hook runs after every attempt, so willRetry skips the
		// attempts that ky will repeat and only the last one is counted.
		if (
			response.status < 500 ||
			willRetry(request, response.status, options.retry, retryCount, retriesEveryStatus)
		)
			return;

		const route = normalizeRoute(request.url, baseUrl);
		const attributes = {
			method: request.method,
			route,
			status: response.status,
			status_class: statusClass(response.status),
			retries: retryCount
		};

		incrementCounter('http.client.error', attributes);
		log('error', 'http', `${request.method} ${route} returned ${response.status}`, attributes);
	};

	const beforeError: BeforeErrorHook = ({ request, error, retryCount }) => {
		// Only requests that got no response (network errors, timeouts) are counted here: it runs
		// once, after the last attempt. Responses with an error status were counted in
		// afterResponse, and ky also calls this hook for errors thrown by other afterResponse
		// hooks, e.g. the SyntaxError when AuthService reads an error page as JSON.
		if (isNetworkError(error) || isTimeoutError(error)) {
			const route = normalizeRoute(request.url, baseUrl);
			const attributes = {
				method: request.method,
				route,
				status_class: 'failed',
				error: error.name,
				retries: retryCount
			};

			incrementCounter('http.client.error', attributes);
			log('warning', 'http', `${request.method} ${route} failed: ${error.name}`, attributes);
		}

		return error;
	};

	return { fetch, hooks: { afterResponse: [afterResponse], beforeError: [beforeError] } };
}
