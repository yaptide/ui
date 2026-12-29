/**
 * @jest-environment node
 */
import ky from 'ky';
import vm from 'vm';

import { createHttpTelemetry, normalizeRoute, statusClass } from './httpInstrumentation';
import * as telemetry from './telemetry';
import { diagnostics, resetTelemetry } from './telemetry';

afterEach(() => resetTelemetry());

describe('normalizeRoute', () => {
	it.each([
		['https://api.example/jobs/direct?job_id=1', undefined, '/jobs/direct'],
		[
			'https://api.example/api/jobs/3f2a1b4c-0000-4000-8000-123456789abc/logs',
			'https://api.example/api',
			'/jobs/:id/logs'
		],
		['https://api.example/api/results/42', 'https://api.example/api/', '/results/:id'],
		['https://api.example/files/0123456789abcdef0123', undefined, '/files/:id'],
		['https://api.example/api', 'https://api.example/api', '/'],
		['https://api.example/apiary/jobs', 'https://api.example/api', '/apiary/jobs'],
		['/user/simulations?page=2', undefined, '/user/simulations']
	])('%s (base %s) -> %s', (url, base, expected) => {
		expect(normalizeRoute(url, base)).toBe(expected);
	});
});

describe('statusClass', () => {
	it('groups statuses by hundreds', () => {
		expect(statusClass(204)).toBe('2xx');
		expect(statusClass(503)).toBe('5xx');
	});
});

// ky needs the fetch API, which neither jsdom nor the Node environment of Jest 27 provides,
// so the test borrows Node's own
Object.assign(
	globalThis,
	vm.runInThisContext('({ Headers, Request, Response, AbortController, AbortSignal })')
);

const BASE = 'https://api.example/api';

/** A status with an empty body, a status with a body, or an error that fetch throws. */
type Reply = number | [status: number, body: string] | Error;

const JSON_BODY = '{"message":"Server error"}';
const HTML_BODY = '<html><body>502 Bad Gateway</body></html>';

const fakeServer = (replies: Reply[]) =>
	jest.fn(async () => {
		const reply = replies.length > 1 ? replies.shift()! : replies[0];

		if (reply instanceof Error) throw reply;

		const [status, body] = typeof reply === 'number' ? [reply, null] : reply;

		return new Response(body, { status });
	});

/** A plain ky instance, which retries only ky's `retry.statusCodes`. */
function client(...replies: Reply[]) {
	const fakeFetch = fakeServer(replies);
	const telemetry = createHttpTelemetry(BASE, { fetch: fakeFetch });

	return {
		fakeFetch,
		api: ky.create({
			prefix: BASE,
			retry: { limit: 2, delay: () => 0 },
			fetch: telemetry.fetch,
			hooks: telemetry.hooks
		})
	};
}

/**
 * A ky instance like the one in AuthService: its hook, after the telemetry one, reads the body
 * of every error response as JSON and rejects with the response. If the body is not JSON (an
 * empty body, an error page from a proxy), it rejects with the SyntaxError from `json()`
 * instead. Either way a retriable method is retried with `ky.retry()` first.
 */
function authServiceClient(...replies: Reply[]) {
	const fakeFetch = fakeServer(replies);
	const telemetry = createHttpTelemetry(BASE, { fetch: fakeFetch, retriesEveryStatus: true });

	return {
		fakeFetch,
		api: ky.create({
			prefix: BASE,
			retry: { limit: 2, delay: () => 0 },
			fetch: telemetry.fetch,
			hooks: {
				beforeError: telemetry.hooks.beforeError,
				afterResponse: [
					...telemetry.hooks.afterResponse,
					async ({ request, options, response, retryCount }) => {
						try {
							if (response.status > 300) {
								await response.json();

								return await Promise.reject(response);
							}
						} catch (error) {
							const { limit, methods } = options.retry;

							if (
								retryCount < limit &&
								methods.some(method => method.toUpperCase() === request.method)
							)
								return ky.retry();

							throw error;
						}
					}
				]
			}
		})
	};
}

const metric = (name: string) => diagnostics.summaries().find(summary => summary.name === name);
const events = () => diagnostics.getSnapshot().entries;

describe('createHttpTelemetry', () => {
	it('records the duration of every request under its route, without the query', async () => {
		const { api } = client(201);

		await api.post('jobs/direct?job_id=abc');

		expect(metric('http.client.duration')).toMatchObject({ count: 1, unit: 'millisecond' });
		// metrics are aggregated, not listed as events
		expect(events()).toHaveLength(0);
	});

	it('times every attempt of a retried request and counts no error when it recovers', async () => {
		const { api, fakeFetch } = client(503, 503, 200);

		await api.get('jobs/direct');

		expect(fakeFetch).toHaveBeenCalledTimes(3);
		expect(metric('http.client.duration')).toMatchObject({ count: 3 });
		expect(metric('http.client.error')).toBeUndefined();
		expect(events()).toHaveLength(0);
	});

	it('logs and counts a server error once, after the last attempt', async () => {
		const { api, fakeFetch } = client(502);

		await expect(api.get('jobs/direct')).rejects.toThrow();

		expect(fakeFetch).toHaveBeenCalledTimes(3);
		expect(metric('http.client.error')).toMatchObject({ count: 1 });
		expect(events()).toEqual([
			expect.objectContaining({
				kind: 'log',
				level: 'error',
				name: 'http',
				message: 'GET /jobs/direct returned 502',
				attributes: expect.objectContaining({
					status: 502,
					status_class: '5xx',
					retries: 2
				})
			})
		]);
	});

	it('counts a server error of a request that is not retried at once', async () => {
		const { api, fakeFetch } = client(500);

		await expect(api.post('jobs/direct')).rejects.toThrow();

		expect(fakeFetch).toHaveBeenCalledTimes(1);
		expect(metric('http.client.error')).toMatchObject({ count: 1 });
	});

	it('counts a server error that ky does not retry at once', async () => {
		// 501 is not in ky's retry.statusCodes
		const { api, fakeFetch } = client(501);

		await expect(api.get('jobs/direct')).rejects.toThrow();

		expect(fakeFetch).toHaveBeenCalledTimes(1);
		expect(metric('http.client.error')).toMatchObject({ count: 1 });
	});

	it('counts a server error once when every status is retried, as in AuthService', async () => {
		const { api, fakeFetch } = authServiceClient([501, JSON_BODY]);

		await expect(api.get('jobs/direct')).rejects.toBeInstanceOf(Response);

		expect(fakeFetch).toHaveBeenCalledTimes(3);
		expect(metric('http.client.duration')).toMatchObject({ count: 3 });
		expect(metric('http.client.error')).toMatchObject({ count: 1 });
		expect(events()).toEqual([
			expect.objectContaining({
				message: 'GET /jobs/direct returned 501',
				attributes: expect.objectContaining({ retries: 2 })
			})
		]);
	});

	it('counts nothing when a retry recovers, as in AuthService', async () => {
		const { api } = authServiceClient([500, JSON_BODY], 200);

		await api.get('jobs/direct');

		expect(metric('http.client.error')).toBeUndefined();
	});

	it.each([
		['an empty body', null],
		['an HTML error page', HTML_BODY]
	])(
		'counts a server error with %s once, although AuthService fails to parse it',
		async (_, body) => {
			const { api, fakeFetch } = authServiceClient(body === null ? 502 : [502, body]);

			await expect(api.get('jobs/direct')).rejects.toMatchObject({ name: 'SyntaxError' });

			expect(fakeFetch).toHaveBeenCalledTimes(3);
			expect(metric('http.client.error')).toMatchObject({ count: 1 });
			expect(events()).toEqual([
				expect.objectContaining({ message: 'GET /jobs/direct returned 502' })
			]);
		}
	);

	it('does not count a client error with a body that AuthService fails to parse', async () => {
		const { api } = authServiceClient([404, HTML_BODY]);

		await expect(api.get('jobs/direct')).rejects.toMatchObject({ name: 'SyntaxError' });

		expect(metric('http.client.error')).toBeUndefined();
		expect(events()).toHaveLength(0);
	});

	it('does not log client errors, which the app handles (e.g. 401 when logged out)', async () => {
		const { api } = client(401);

		await expect(api.get('auth/status')).rejects.toThrow();

		expect(metric('http.client.error')).toBeUndefined();
		expect(events()).toHaveLength(0);
	});

	it('sends only failed and slow requests to the server', async () => {
		const recordMetric = jest.spyOn(telemetry, 'recordMetric');
		const { api } = client(200, [500, JSON_BODY]);
		const remoteOf = (call: number) => recordMetric.mock.calls[call][2]?.remote;

		await api.get('jobs');
		await expect(api.post('jobs')).rejects.toThrow();

		expect(remoteOf(0)).toBe(false);
		expect(remoteOf(1)).toBe(true);

		recordMetric.mockRestore();
	});

	it('records a request aborted by the app as aborted, not failed', async () => {
		const recordMetric = jest.spyOn(telemetry, 'recordMetric');
		const abort = Object.assign(new Error('The operation was aborted.'), {
			name: 'AbortError'
		});
		const { api } = client(abort);

		await expect(api.get('jobs/direct')).rejects.toThrow();

		expect(recordMetric).toHaveBeenCalledWith(
			'http.client.duration',
			expect.any(Number),
			expect.objectContaining({
				attributes: expect.objectContaining({ status_class: 'aborted' }),
				remote: false
			})
		);
		expect(metric('http.client.error')).toBeUndefined();

		recordMetric.mockRestore();
	});

	it('logs a request that got no response once and keeps the error', async () => {
		const { api, fakeFetch } = client(new TypeError('Failed to fetch'));

		await expect(api.get('jobs/direct')).rejects.toThrow();

		expect(fakeFetch).toHaveBeenCalledTimes(3);
		expect(metric('http.client.duration')).toMatchObject({ count: 3 });
		expect(metric('http.client.error')).toMatchObject({ count: 1 });
		expect(events()).toEqual([
			expect.objectContaining({
				level: 'warning',
				message: expect.stringMatching(/^GET \/jobs\/direct failed: /),
				attributes: expect.objectContaining({ retries: 2 })
			})
		]);
	});
});
