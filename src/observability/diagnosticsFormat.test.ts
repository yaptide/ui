import { LCPThresholds } from 'web-vitals';

import {
	buildIssueUrl,
	formatValue,
	ISSUE_URL,
	measurementLabel,
	rateVital
} from './diagnosticsFormat';
import type { DiagnosticsReport } from './report';

describe('rateVital', () => {
	it('uses the web-vitals thresholds', () => {
		expect(rateVital(2500, LCPThresholds)).toBe('good');
		expect(rateVital(2501, LCPThresholds)).toBe('needs-improvement');
		expect(rateVital(4001, LCPThresholds)).toBe('poor');
	});
});

describe('formatValue', () => {
	it.each([
		[undefined, 'millisecond', '–'],
		[NaN, 'millisecond', '–'],
		[849.6, 'millisecond', '850 ms'],
		[1250, 'millisecond', '1.25 s'],
		[125_000, 'millisecond', '2 min 5 s'],
		[0.12345, 'none', '0.123'],
		[3, undefined, '3']
	])('%p %p -> %p', (value, unit, expected) => {
		expect(formatValue(value, unit)).toBe(expected);
	});
});

describe('measurementLabel', () => {
	it('names known measurements and falls back to the metric name', () => {
		expect(measurementLabel('converter.convert')).toBe('Conversion to input files');
		expect(measurementLabel('custom.metric')).toBe('custom.metric');
	});
});

const report = (overrides: Partial<DiagnosticsReport> = {}): DiagnosticsReport => ({
	generatedAt: '2026-12-06T12:00:00.000Z',
	app: {
		release: 'yaptide-ui@abc1234',
		commit: 'abc1234',
		branch: 'master',
		buildDate: '12/6/2026',
		environment: 'demo-prod'
	},
	session: {
		id: 'session-1',
		startedAt: '2026-12-06T11:00:00.000Z',
		durationSeconds: 3600,
		remoteReporting: 'unconfigured'
	},
	browser: {
		userAgent: 'Mozilla/5.0 Test',
		language: 'pl',
		viewport: '1280x800',
		devicePixelRatio: 2,
		online: true,
		crossOriginIsolated: false
	},
	counts: { errors: 0, warnings: 0 },
	metrics: [],
	recentEvents: [],
	...overrides
});

const bodyOf = (url: string) => new URL(url).searchParams.get('body') ?? '';

describe('buildIssueUrl', () => {
	it('opens a new issue with the environment filled in', () => {
		const url = buildIssueUrl(report());

		expect(url.startsWith(`${ISSUE_URL}?`)).toBe(true);
		expect(new URL(url).searchParams.get('labels')).toBe('bug');
		expect(bodyOf(url)).toContain('- Version: abc1234 (master, built 12/6/2026)');
		expect(bodyOf(url)).toContain('- Browser: Mozilla/5.0 Test');
		expect(bodyOf(url)).toContain('None recorded.');
		expect(bodyOf(url)).not.toContain('Web Vitals');
	});

	it('lists the last five errors and the Web Vitals', () => {
		const errors = Array.from({ length: 7 }, (_, i) => ({
			id: i,
			timestamp: 0,
			kind: 'error' as const,
			level: 'error' as const,
			name: 'converter',
			message: `failure ${i}`
		}));

		const body = bodyOf(
			buildIssueUrl(
				report({
					counts: { errors: 7, warnings: 0 },
					recentEvents: [
						...errors,
						{
							id: 9,
							timestamp: 0,
							kind: 'log',
							level: 'info',
							name: 'x',
							message: 'ok'
						}
					],
					metrics: [
						{
							name: 'web_vital.LCP',
							unit: 'millisecond',
							count: 1,
							failures: 0,
							min: 1800,
							max: 1800,
							mean: 1800,
							p50: 1800,
							p95: 1800,
							last: 1800
						}
					]
				})
			)
		);

		expect(body).toContain('## Recent errors (7 on this page load)');
		expect(body).toContain('- `converter`: failure 6');
		expect(body).toContain('- `converter`: failure 2');
		expect(body).not.toContain('failure 1');
		expect(body).not.toContain('ok');
		expect(body).toContain('- Web Vitals: LCP 1.80 s');
	});

	it('keeps the link short enough for GitHub, also for non-ASCII text', () => {
		const long = 'ąęśćż'.repeat(400);
		const url = buildIssueUrl(
			report({
				recentEvents: Array.from({ length: 5 }, (_, i) => ({
					id: i,
					timestamp: 0,
					kind: 'error' as const,
					level: 'error' as const,
					name: 'app',
					message: long
				}))
			})
		);

		expect(url.length).toBeLessThanOrEqual(6000);
		expect(bodyOf(url)).toContain('## Recent errors');
		expect(bodyOf(url)).toMatch(/…$/);
		// the warning about the full report is not the part that is cut off
		expect(bodyOf(url)).toContain('do not attach it here');
	});

	it('leaves out the session and the values of the project', () => {
		const body = bodyOf(
			buildIssueUrl(
				report({
					recentEvents: [
						{
							id: 1,
							timestamp: 0,
							kind: 'error',
							level: 'error',
							name: 'converter',
							message: "KeyError: 'Tumour'"
						}
					]
				})
			)
		);

		expect(body).toContain('- `converter`: KeyError: …');
		expect(body).not.toContain('Tumour');
		expect(body).not.toContain('Session:');
		expect(body).toContain('do not attach it here');
	});
});
