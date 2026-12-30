import {
	DEFAULT_TRACES_SAMPLE_RATE,
	parseEnabled,
	parseList,
	parseSampleRate,
	readTelemetryConfig
} from './config';

describe('readTelemetryConfig', () => {
	it('is off without a DSN and names the environment after the build', () => {
		expect(
			readTelemetryConfig({ REACT_APP_TARGET: 'demo', REACT_APP_DEPLOYMENT: 'dev' })
		).toEqual(
			expect.objectContaining({
				enabled: true,
				dsn: undefined,
				environment: 'demo-dev',
				tracesSampleRate: DEFAULT_TRACES_SAMPLE_RATE,
				tracePropagationTargets: []
			})
		);
		expect(readTelemetryConfig({}).environment).toBe('full-prod');
	});

	it('reads the DSN and the overrides', () => {
		const config = readTelemetryConfig({
			REACT_APP_SENTRY_DSN: ' https://key@glitchtip.example/1 ',
			REACT_APP_TELEMETRY_ENVIRONMENT: 'cyfronet',
			REACT_APP_TELEMETRY_TRACES_SAMPLE_RATE: '0.5',
			REACT_APP_TELEMETRY_TRACE_PROPAGATION_TARGETS: 'https://api.example, https://b.example'
		});

		expect(config).toEqual(
			expect.objectContaining({
				dsn: 'https://key@glitchtip.example/1',
				environment: 'cyfronet',
				tracesSampleRate: 0.5,
				tracePropagationTargets: ['https://api.example', 'https://b.example']
			})
		);
		expect(config.release).toMatch(/^yaptide-ui@/);
	});

	it('treats an empty DSN as no DSN', () => {
		expect(readTelemetryConfig({ REACT_APP_SENTRY_DSN: '  ' }).dsn).toBeUndefined();
	});
});

describe('parseSampleRate', () => {
	it.each([
		[undefined, DEFAULT_TRACES_SAMPLE_RATE],
		['', DEFAULT_TRACES_SAMPLE_RATE],
		['abc', DEFAULT_TRACES_SAMPLE_RATE],
		['0', 0],
		['1', 1],
		['2', 1],
		['-1', 0]
	])('%p -> %p', (raw, expected) => {
		expect(parseSampleRate(raw)).toBe(expected);
	});
});

describe('parseList', () => {
	it('splits on commas and skips empty items', () => {
		expect(parseList(' a, ,b ,')).toEqual(['a', 'b']);
		expect(parseList(undefined)).toEqual([]);
	});
});

describe('parseEnabled', () => {
	it.each([undefined, '', 'true', '1', 'yes'])('is on for %p', value => {
		expect(parseEnabled(value)).toBe(true);
	});

	it.each(['false', 'FALSE', ' 0 ', 'off'])('is off for %p', value => {
		expect(parseEnabled(value)).toBe(false);
	});
});
