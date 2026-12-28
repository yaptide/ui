import { TelemetryConfig } from './config';
import { setConsent } from './consent';
import type { TelemetrySink } from './sink';
import {
	captureError,
	describeError,
	diagnostics,
	getRemoteReportingStatus,
	incrementCounter,
	initTelemetry,
	log,
	measure,
	randomId,
	recordMetric,
	resetTelemetry,
	startTimer,
	whenSinkSettled
} from './telemetry';

const CONFIG: TelemetryConfig = {
	enabled: true,
	dsn: 'https://key@glitchtip.example/1',
	environment: 'test',
	release: 'yaptide-ui@test',
	tracesSampleRate: 1,
	tracePropagationTargets: []
};

const fakeSink = () => {
	const sink = {
		captureError: jest.fn(),
		addBreadcrumb: jest.fn(),
		recordMetric: jest.fn(),
		startSpan: jest.fn((_name: string, _attributes: unknown, fn: () => unknown) => fn()),
		startInactiveSpan: jest.fn((_name: string, _attributes: unknown) => ({ end: jest.fn() })),
		close: jest.fn(() => Promise.resolve())
	};

	// startSpan is generic in TelemetrySink, which a jest.fn cannot express
	return sink as typeof sink & TelemetrySink;
};

const entries = () => diagnostics.getSnapshot().entries;

const setNavigatorPrivacy = (globalPrivacyControl: boolean) =>
	Object.defineProperty(window.navigator, 'globalPrivacyControl', {
		value: globalPrivacyControl,
		configurable: true
	});

afterEach(async () => {
	setConsent('unset');
	setNavigatorPrivacy(false);
	await resetTelemetry();
});

describe('remote reporting', () => {
	it('is unconfigured and loads nothing without a DSN', async () => {
		const factory = jest.fn();
		initTelemetry({ config: { ...CONFIG, dsn: undefined }, sinkFactory: factory });
		setConsent('granted');
		await whenSinkSettled();

		expect(getRemoteReportingStatus()).toBe('unconfigured');
		expect(factory).not.toHaveBeenCalled();
	});

	it('waits for consent before loading the sink', async () => {
		const sink = fakeSink();
		const factory = jest.fn(() => Promise.resolve(sink));
		initTelemetry({ config: CONFIG, sinkFactory: factory });

		expect(getRemoteReportingStatus()).toBe('awaiting-consent');
		expect(factory).not.toHaveBeenCalled();

		setConsent('granted');
		await whenSinkSettled();

		expect(getRemoteReportingStatus()).toBe('enabled');
		expect(factory).toHaveBeenCalledTimes(1);

		captureError(new Error('boom'), { area: 'converter' });

		expect(sink.captureError).toHaveBeenCalledWith(
			expect.any(Error),
			expect.objectContaining({ area: 'converter', level: 'error', handled: true })
		);
	});

	it('never asks or loads when the browser sends Global Privacy Control', async () => {
		setNavigatorPrivacy(true);
		const factory = jest.fn();
		initTelemetry({ config: CONFIG, sinkFactory: factory });
		setConsent('granted');
		await whenSinkSettled();

		expect(getRemoteReportingStatus()).toBe('blocked-by-browser');
		expect(factory).not.toHaveBeenCalled();
	});

	it('closes the sink when consent is withdrawn', async () => {
		const sink = fakeSink();
		setConsent('granted');
		initTelemetry({ config: CONFIG, sinkFactory: () => Promise.resolve(sink) });
		await whenSinkSettled();

		setConsent('denied');

		expect(getRemoteReportingStatus()).toBe('disabled');
		expect(sink.close).toHaveBeenCalled();

		captureError(new Error('after'));

		expect(sink.captureError).not.toHaveBeenCalled();
	});

	it('closes a sink that finished loading after consent was withdrawn', async () => {
		const sink = fakeSink();
		let resolve: (value: TelemetrySink) => void = () => undefined;
		const loading = new Promise<TelemetrySink>(r => (resolve = r));
		setConsent('granted');
		initTelemetry({ config: CONFIG, sinkFactory: () => loading });

		setConsent('denied');
		resolve(sink);
		await whenSinkSettled();

		expect(sink.close).toHaveBeenCalled();
	});

	it('forwards what happened while the sink was loading', async () => {
		const sink = fakeSink();
		let resolve: (value: TelemetrySink) => void = () => undefined;
		setConsent('granted');
		initTelemetry({
			config: CONFIG,
			sinkFactory: () => new Promise<TelemetrySink>(r => (resolve = r))
		});

		captureError(new Error('early'));
		log('info', 'editor', 'opened');
		recordMetric('web_vital.LCP', 1200, { unit: 'millisecond' });
		resolve(sink);
		await whenSinkSettled();

		expect(sink.captureError).toHaveBeenCalledTimes(1);
		expect(sink.addBreadcrumb).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'editor' })
		);

		expect(sink.recordMetric).toHaveBeenCalledWith(
			'distribution',
			'web_vital.LCP',
			1200,
			'millisecond',
			undefined
		);
	});

	it('queues at most 100 items while the sink is loading', async () => {
		const sink = fakeSink();
		let resolve: (value: TelemetrySink) => void = () => undefined;
		setConsent('granted');
		initTelemetry({
			config: CONFIG,
			sinkFactory: () => new Promise<TelemetrySink>(r => (resolve = r))
		});

		for (let i = 0; i < 150; i++) incrementCounter('http.client.error');

		resolve(sink);
		await whenSinkSettled();

		expect(sink.recordMetric).toHaveBeenCalledTimes(100);
	});

	it('drops the queue when consent is withdrawn while the sink is loading', async () => {
		const sink = fakeSink();
		let resolve: (value: TelemetrySink) => void = () => undefined;
		setConsent('granted');
		initTelemetry({
			config: CONFIG,
			sinkFactory: () => new Promise<TelemetrySink>(r => (resolve = r))
		});

		captureError(new Error('early'));
		setConsent('denied');
		resolve(sink);
		await whenSinkSettled();

		expect(sink.captureError).not.toHaveBeenCalled();
	});

	it('records a warning when the SDK fails to load', async () => {
		setConsent('granted');
		initTelemetry({
			config: CONFIG,
			sinkFactory: () => Promise.reject(new Error('ChunkLoadError'))
		});
		await whenSinkSettled();

		expect(entries()).toEqual([
			expect.objectContaining({ level: 'warning', name: 'telemetry.sink' })
		]);
	});

	it('forwards logs as breadcrumbs, metrics and spans', async () => {
		const sink = fakeSink();
		setConsent('granted');
		initTelemetry({ config: CONFIG, sinkFactory: () => Promise.resolve(sink) });
		await whenSinkSettled();

		log('info', 'editor', 'opened');
		incrementCounter('converter.error', { simulator: 'fluka' });
		measure('converter.convert', () => 1, { simulator: 'fluka' });
		startTimer('geant4.run').end('ok', { primaries: 10 });

		expect(sink.addBreadcrumb).toHaveBeenCalledWith(
			expect.objectContaining({ name: 'editor', message: 'opened' })
		);

		expect(sink.recordMetric).toHaveBeenCalledWith('count', 'converter.error', 1, undefined, {
			simulator: 'fluka'
		});

		expect(sink.startSpan).toHaveBeenCalledWith(
			'converter.convert',
			{ simulator: 'fluka' },
			expect.any(Function)
		);
		expect(sink.startInactiveSpan).toHaveBeenCalledWith('geant4.run', undefined);
		// durations are metrics too, for sessions that record no traces
		expect(sink.recordMetric).toHaveBeenCalledWith(
			'distribution',
			'converter.convert',
			expect.any(Number),
			'millisecond',
			{ simulator: 'fluka', outcome: 'ok' }
		);

		expect(sink.recordMetric).toHaveBeenCalledWith(
			'distribution',
			'geant4.run',
			expect.any(Number),
			'millisecond',
			{ primaries: 10, outcome: 'ok' }
		);
	});

	it('keeps metrics marked as not remote in the local buffer only', async () => {
		const sink = fakeSink();
		setConsent('granted');
		initTelemetry({ config: CONFIG, sinkFactory: () => Promise.resolve(sink) });
		await whenSinkSettled();

		recordMetric('http.client.duration', 20, { unit: 'millisecond', remote: false });

		expect(sink.recordMetric).not.toHaveBeenCalled();
		expect(diagnostics.summaries()).toEqual([
			expect.objectContaining({ name: 'http.client.duration', count: 1 })
		]);
	});
});

describe('captureError', () => {
	it('records a scrubbed description in the buffer', () => {
		captureError(new TypeError('no access for a@b.co'), {
			area: 'http',
			attributes: { url: 'https://x.example/a?token=1' }
		});

		expect(entries()[0]).toMatchObject({
			kind: 'error',
			level: 'error',
			name: 'http',
			message: 'TypeError: no access for [redacted]',
			attributes: { url: 'https://x.example/a', handled: true }
		});
	});

	it('records the same error object once', () => {
		const error = new Error('once');

		captureError(error);
		captureError(error, { area: 'window' });

		expect(entries()).toHaveLength(1);
	});

	it('marks errors whose message can name parts of the project', () => {
		captureError(new Error('G4Exception: volume Tumour overlaps'), { projectData: true });

		expect(entries()[0]).toMatchObject({ kind: 'error', projectData: true });
	});
});

describe('describeError', () => {
	it('describes anything that can be thrown', () => {
		expect(describeError(new RangeError('bad'))).toBe('RangeError: bad');
		expect(describeError('plain')).toBe('plain');
		expect(describeError({ code: 7 })).toBe('{"code":7}');
		expect(describeError(undefined)).toBe('undefined');
	});

	it('keeps the last line of a Python traceback', () => {
		const error = new Error(
			'Traceback (most recent call last):\n  File "/lib/converter/api.py", line 10, in run_parser\n    raise ValueError("x")\nValueError: Zone 2 has no material\n'
		);
		error.name = 'PythonError';

		expect(describeError(error)).toBe('PythonError: ValueError: Zone 2 has no material');
	});

	it('shortens very long descriptions', () => {
		expect(describeError(new Error('x'.repeat(5000)))).toHaveLength(1000);
	});
});

describe('global handlers', () => {
	it('captures uncaught errors and unhandled rejections', () => {
		initTelemetry({ config: { ...CONFIG, dsn: undefined } });

		window.dispatchEvent(
			new ErrorEvent('error', {
				error: new Error('uncaught'),
				filename: 'https://app.example/static/js/main.js?v=1',
				lineno: 3,
				colno: 7
			})
		);

		const rejection = new Event('unhandledrejection') as PromiseRejectionEvent;
		Object.defineProperty(rejection, 'reason', { value: new Error('rejected') });
		window.dispatchEvent(rejection);

		expect(entries()).toEqual([
			expect.objectContaining({
				name: 'window',
				message: 'Error: uncaught',
				attributes: {
					source: 'https://app.example/static/js/main.js',
					line: 3,
					column: 7,
					handled: false
				}
			}),
			expect.objectContaining({ name: 'promise', message: 'Error: rejected' })
		]);
	});

	it('records harmless browser errors as warnings, not errors', () => {
		initTelemetry({ config: { ...CONFIG, dsn: undefined } });

		window.dispatchEvent(
			new ErrorEvent('error', {
				message: 'ResizeObserver loop completed with undelivered notifications.'
			})
		);
		window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }));

		expect(diagnostics.getSnapshot()).toMatchObject({ errorCount: 0, warningCount: 2 });
	});

	it('installs the handlers once', () => {
		initTelemetry({ config: { ...CONFIG, dsn: undefined } });
		initTelemetry({ config: { ...CONFIG, dsn: undefined } });

		window.dispatchEvent(new ErrorEvent('error', { error: new Error('x') }));

		expect(entries()).toHaveLength(1);
	});
});

describe('measure', () => {
	it('records the duration and outcome of synchronous work', () => {
		expect(measure('sync', () => 42, { a: 1 })).toBe(42);
		expect(() =>
			measure('sync', () => {
				throw new Error('x');
			})
		).toThrow('x');

		expect(entries().map(e => [e.kind, e.name, e.attributes?.outcome])).toEqual([
			['span', 'sync', 'ok'],
			['span', 'sync', 'error']
		]);
		expect(entries()[0].unit).toBe('millisecond');
	});

	it('records the outcome of asynchronous work when it settles', async () => {
		await expect(measure('async', () => Promise.resolve('v'))).resolves.toBe('v');
		await expect(measure('async', () => Promise.reject(new Error('no')))).rejects.toThrow('no');

		expect(entries().map(e => e.attributes?.outcome)).toEqual(['ok', 'error']);
	});
});

describe('startTimer', () => {
	it('ends once', () => {
		const timer = startTimer('t', { simulator: 'geant4' });

		expect(timer.end('error', { reason: 'wasm' })).toEqual(expect.any(Number));
		expect(timer.end()).toBeUndefined();
		expect(entries()).toEqual([
			expect.objectContaining({
				name: 't',
				attributes: { simulator: 'geant4', reason: 'wasm', outcome: 'error' }
			})
		]);
	});
});

describe('recordMetric', () => {
	it('ignores values that are not finite numbers', () => {
		recordMetric('m', NaN);
		recordMetric('m', Infinity);

		expect(diagnostics.summaries()).toEqual([]);
	});
});

describe('randomId', () => {
	const setCrypto = (value: Partial<Crypto> | undefined) =>
		Object.defineProperty(globalThis, 'crypto', { value, configurable: true, writable: true });

	afterEach(() => {
		delete (globalThis as { crypto?: Crypto }).crypto;
	});

	it('uses crypto.randomUUID where the page is a secure context', () => {
		setCrypto({ randomUUID: () => '3f2a1b4c-0000-4000-8000-123456789abc' });

		expect(randomId()).toBe('3f2a1b4c-0000-4000-8000-123456789abc');
	});

	it('uses crypto.getRandomValues over plain HTTP, where randomUUID is missing', () => {
		let call = 0;

		setCrypto({
			getRandomValues: (array => {
				call += 1;
				(array as Uint8Array).fill(call === 1 ? 0x0f : 0xa0);

				return array;
			}) as Crypto['getRandomValues']
		});

		expect(randomId()).toBe('0f'.repeat(16));
		expect(randomId()).toBe('a0'.repeat(16));
	});

	it('still gives different ids without Web Crypto', () => {
		setCrypto(undefined);

		expect(randomId()).not.toBe(randomId());
	});
});

describe('with telemetry turned off', () => {
	it('records and sends nothing, but still runs the measured work', async () => {
		const sinkFactory = jest.fn(() => Promise.resolve(fakeSink()));

		setConsent('granted');
		initTelemetry({ config: { ...CONFIG, enabled: false }, sinkFactory });
		await whenSinkSettled();

		captureError(new Error('lost'));
		log('error', 'app', 'lost');
		incrementCounter('counter');

		expect(measure('work', () => 42)).toBe(42);
		expect(startTimer('timer').end()).toEqual(expect.any(Number));
		expect(entries()).toHaveLength(0);
		expect(diagnostics.summaries()).toHaveLength(0);
		expect(getRemoteReportingStatus()).toBe('unconfigured');
		expect(sinkFactory).not.toHaveBeenCalled();
	});
});
