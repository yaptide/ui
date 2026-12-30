import type { Breadcrumb, ErrorEvent, Event } from '@sentry/browser';
import * as Sentry from '@sentry/browser';

import { FILTERED, REDACTED, setRedactedValues } from './privacy';
import { createSentrySink, scrubBreadcrumb, withoutProjectValues } from './sentrySink';

// CRA resets mock implementations before every test, so they are set in beforeEach
jest.mock('@sentry/browser', () => ({
	init: jest.fn(),
	breadcrumbsIntegration: jest.fn(),
	browserTracingIntegration: jest.fn(),
	withScope: jest.fn(),
	captureException: jest.fn(),
	addBreadcrumb: jest.fn(),
	metrics: { count: jest.fn(), distribution: jest.fn() },
	startSpan: jest.fn(),
	startInactiveSpan: jest.fn(),
	close: jest.fn()
}));

const scope = { setLevel: jest.fn(), setTag: jest.fn(), setContext: jest.fn() };
const span = { setAttributes: jest.fn(), end: jest.fn() };

beforeEach(() => {
	const mocked = jest.mocked(Sentry);
	mocked.breadcrumbsIntegration.mockImplementation(
		options => ({ name: 'Breadcrumbs', options }) as never
	);

	mocked.browserTracingIntegration.mockImplementation(
		options => ({ name: 'BrowserTracing', options }) as never
	);

	mocked.withScope.mockImplementation(((callback: (s: typeof scope) => unknown) =>
		callback(scope)) as never);
	mocked.startInactiveSpan.mockReturnValue(span as never);
	mocked.close.mockResolvedValue(true);
});

const CONFIG = {
	enabled: true,
	dsn: 'https://key@glitchtip.example/1',
	environment: 'test',
	release: 'yaptide-ui@test',
	tracesSampleRate: 0.5,
	tracePropagationTargets: []
};

type InitOptions = Omit<
	Sentry.BrowserOptions,
	'integrations' | 'beforeSend' | 'beforeSendTransaction'
> & {
	dataCollection: Record<string, unknown>;
	integrations: (defaults: Array<{ name: string }>) => Array<{ name: string }>;
	beforeSend: (event: ErrorEvent, hint: object) => ErrorEvent | null;
	beforeSendTransaction: (event: Event, hint: object) => Event | null;
};

async function initOptions() {
	await createSentrySink(CONFIG, 'session-1');

	return (Sentry.init as jest.Mock).mock.calls.at(-1)[0] as InitOptions;
}

afterEach(() => setRedactedValues([]));

describe('createSentrySink', () => {
	it('collects no personal data and tags the session', async () => {
		const options = await initOptions();

		expect(options).toMatchObject({
			dsn: CONFIG.dsn,
			release: CONFIG.release,
			environment: 'test',
			tracesSampleRate: 0.5,
			tracePropagationTargets: [],
			initialScope: { tags: { session_id: 'session-1' } }
		});

		expect(options.dataCollection).toEqual({
			userInfo: false,
			cookies: false,
			httpHeaders: { request: { allow: ['user-agent'] }, response: false },
			httpBodies: [],
			urlQueryParams: false,
			stackFrameVariables: false
		});
	});

	it('replaces global handlers, console capture and default breadcrumbs', async () => {
		const options = await initOptions();
		const integrations = options.integrations([
			{ name: 'GlobalHandlers' },
			{ name: 'BrowserApiErrors' },
			{ name: 'Breadcrumbs' },
			{ name: 'Console' },
			{ name: 'Dedupe' }
		]);

		expect(integrations.map(integration => integration.name)).toEqual([
			'Dedupe',
			'Breadcrumbs',
			'BrowserTracing'
		]);

		expect(Sentry.breadcrumbsIntegration).toHaveBeenCalledWith({
			dom: false,
			fetch: false,
			xhr: false
		});

		// Sentry's fetch patch would hide network errors from ky's retries
		expect(Sentry.browserTracingIntegration).toHaveBeenCalledWith(
			expect.objectContaining({ traceFetch: false, traceXHR: false })
		);
		expect(options.enhanceFetchErrorMessages).toBe(false);
	});

	it('removes request data, personal data and long messages from error events', async () => {
		setRedactedValues(['jkowalski']);
		const options = await initOptions();

		const event = options.beforeSend(
			{
				type: undefined,
				user: { id: '1', ip_address: '1.2.3.4' },
				server_name: 'laptop',
				message: 'logged in as jkowalski',
				request: {
					url: 'https://yaptide.example/#code=abc',
					query_string: 'code=abc',
					cookies: { session: 'x' },
					headers: { 'User-Agent': 'Firefox/140.0', 'Referer': 'https://a.example/?x=1' }
				},
				exception: {
					values: [{ type: 'Error', value: `failed for a@b.co ${'x'.repeat(3000)}` }]
				},
				extra: { token: 'secret' }
			},
			{}
		)!;

		expect(event.user).toBeUndefined();
		expect(event.server_name).toBeUndefined();
		// the browser stays, so browser-specific errors can be told apart
		expect(event.request).toEqual({
			url: 'https://yaptide.example/',
			headers: { 'User-Agent': 'Firefox/140.0' }
		});
		expect(event.message).toBe(`logged in as ${REDACTED}`);
		expect(event.exception!.values![0].value).toHaveLength(1000);
		expect(event.exception!.values![0].value).toContain(REDACTED);
		expect(event.extra).toEqual({ token: FILTERED });
	});

	it('removes personal data and query strings from transactions', async () => {
		const options = await initOptions();

		const event = options.beforeSendTransaction(
			{
				type: 'transaction',
				user: { id: '1' },
				request: { url: 'https://yaptide.example/?state=abc' }
			},
			{}
		)!;

		expect(event.user).toBeUndefined();
		expect(event.request!.url).toBe('https://yaptide.example/');
	});

	it('forwards errors, breadcrumbs, metrics and spans', async () => {
		const sink = await createSentrySink(CONFIG, 'session-1');
		const error = new Error('boom');

		sink.captureError(error, {
			level: 'error',
			area: 'converter',
			handled: true,
			attributes: { token: 'x', simulator: 'fluka' }
		});
		sink.recordMetric('count', 'http.client.error', 1, undefined, { status_class: '5xx' });
		sink.startInactiveSpan('geant4.simulation', undefined).end({ outcome: 'ok' });
		await sink.close();

		expect(scope.setTag).toHaveBeenCalledWith('area', 'converter');
		expect(scope.setContext).toHaveBeenCalledWith('details', {
			token: FILTERED,
			simulator: 'fluka'
		});
		expect(Sentry.captureException).toHaveBeenCalledWith(error);
		expect(Sentry.metrics.count).toHaveBeenCalledWith('http.client.error', 1, {
			unit: undefined,
			attributes: { status_class: '5xx' }
		});
		expect(span.setAttributes).toHaveBeenCalledWith({ outcome: 'ok' });
		expect(span.end).toHaveBeenCalled();
		expect(Sentry.close).toHaveBeenCalledWith(2000);
	});
});

describe('scrubBreadcrumb', () => {
	it('drops console output and clicked elements', () => {
		expect(scrubBreadcrumb({ category: 'console', message: 'project data' })).toBeNull();
		expect(scrubBreadcrumb({ category: 'ui.click', message: 'div.name' })).toBeNull();
	});

	it('removes query strings from relative and absolute URLs', () => {
		const breadcrumb: Breadcrumb = {
			category: 'navigation',
			data: { from: '/#state=abc', to: '/?code=1', url: 'https://api.example/jobs?token=x' }
		};

		expect(scrubBreadcrumb(breadcrumb)!.data).toEqual({
			from: '/',
			to: '/',
			url: 'https://api.example/jobs'
		});
	});
});

describe('withoutProjectValues', () => {
	it('sends converter errors with only their exception type', async () => {
		const sink = await createSentrySink(CONFIG, 'session-1');
		const error = new Error(
			'Traceback (most recent call last):\n  File "transformation_card.py", line 43\nValueError: Transformation name MyBox is longer than 30 characters'
		);
		error.name = 'PythonError';
		error.stack = `PythonError: ${error.message}\n    at convertJSON (worker.js:1:1)`;

		sink.captureError(error, {
			level: 'warning',
			area: 'converter',
			handled: true,
			projectData: true
		});

		const sent = (Sentry.captureException as jest.Mock).mock.calls.at(-1)[0] as Error;
		expect(sent.name).toBe('PythonError');
		expect(sent.message).toBe('ValueError');
		expect(sent.stack).toBe('PythonError: ValueError\n    at convertJSON (worker.js:1:1)');
		// the original stays whole for the local buffer
		expect(error.message).toContain('MyBox');
	});

	it('does not put the message back into the stack when it contains $&', () => {
		const error = new Error("KeyError: 'Box $& 1'");
		error.stack = `Error: ${error.message}\n    at run`;

		const sent = withoutProjectValues(error) as Error;

		expect(sent.message).toBe('KeyError');
		expect(sent.stack).not.toContain('Box');
	});

	it('falls back to the error name and handles values that are not errors', () => {
		expect((withoutProjectValues(new RangeError("no zone 'Box'")) as Error).message).toBe(
			'RangeError'
		);
		expect(withoutProjectValues("ValueError: missing 'Box'")).toBe('ValueError');
		expect(withoutProjectValues('missing Box')).toBe('Error');
	});
});
