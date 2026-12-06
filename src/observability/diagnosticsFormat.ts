import {
	CLSThresholds,
	FCPThresholds,
	INPThresholds,
	LCPThresholds,
	MetricRatingThresholds,
	TTFBThresholds
} from 'web-vitals';

import type { MetricSummary } from './diagnosticsBuffer';
import { stripProjectValues } from './privacy';
import type { DiagnosticsReport } from './report';
import { WEB_VITAL_PREFIX } from './webVitals';

export type VitalRating = 'good' | 'needs-improvement' | 'poor';

export const WEB_VITALS: ReadonlyArray<{
	name: string;
	label: string;
	thresholds: MetricRatingThresholds;
}> = [
	{ name: 'LCP', label: 'Largest Contentful Paint', thresholds: LCPThresholds },
	{ name: 'INP', label: 'Interaction to Next Paint', thresholds: INPThresholds },
	{ name: 'CLS', label: 'Cumulative Layout Shift', thresholds: CLSThresholds },
	{ name: 'FCP', label: 'First Contentful Paint', thresholds: FCPThresholds },
	{ name: 'TTFB', label: 'Time to First Byte', thresholds: TTFBThresholds }
];

/** The rating web-vitals gives a value: up to the first threshold good, past the second poor. */
export function rateVital(value: number, [good, poor]: MetricRatingThresholds): VitalRating {
	if (value <= good) return 'good';

	return value <= poor ? 'needs-improvement' : 'poor';
}

export const isWebVital = (name: string) => name.startsWith(WEB_VITAL_PREFIX);

const MEASUREMENT_LABELS: Record<string, string> = {
	'converter.pyodide_init': 'Converter start-up (Pyodide)',
	'converter.convert': 'Conversion to input files',
	'converter.detect': 'Simulator detection',
	'geant4.wasm_init': 'Geant4 start-up (WebAssembly)',
	'geant4.datasets_load': 'Geant4 dataset loading',
	'geant4.simulation': 'Geant4 simulation in the browser',
	'http.client.duration': 'Backend requests',
	'http.client.error': 'Failed backend requests',
	'simulation.duration': 'Simulation time, queue included',
	'simulation.finished': 'Finished simulations'
};

export const measurementLabel = (name: string) => MEASUREMENT_LABELS[name] ?? name;

/** `850 ms`, `1.25 s`, `2 min 5 s`; unitless values keep up to 3 decimals. */
export function formatValue(value: number | undefined, unit?: string): string {
	if (value === undefined || Number.isNaN(value)) return '–';

	if (unit !== 'millisecond') return String(Math.round(value * 1000) / 1000);

	if (value < 1000) return `${Math.round(value)} ms`;

	if (value < 60_000) return `${(value / 1000).toFixed(2)} s`;

	const minutes = Math.floor(value / 60_000);
	const seconds = Math.round((value % 60_000) / 1000);

	return `${minutes} min ${seconds} s`;
}

export const ISSUE_URL = 'https://github.com/yaptide/ui/issues/new';

// GitHub and proxies reject longer URLs; Polish and other non-ASCII text grows several times
// when encoded, so the limit is on the encoded URL
const MAX_ISSUE_URL_LENGTH = 6000;
const MAX_ERROR_LINE_LENGTH = 200;

const shorten = (text: string, max: number) =>
	text.length > max ? `${text.slice(0, max - 1)}…` : text;

const vitalLine = (summary: MetricSummary | undefined, name: string) =>
	summary ? `${name} ${formatValue(summary.last, summary.unit)}` : undefined;

/**
 * A link that opens a new GitHub issue with the environment and the recent errors filled in.
 * The user sees and can edit everything before submitting it.
 */
export function buildIssueUrl(report: DiagnosticsReport): string {
	const errors = report.recentEvents
		.filter(entry => entry.level === 'error' || entry.level === 'fatal')
		.slice(-5)
		// the issue is public: without the project's names and values, and short
		.map(
			entry =>
				`- \`${entry.name}\`: ${shorten(stripProjectValues(entry.message ?? ''), MAX_ERROR_LINE_LENGTH)}`
		);

	const vitals = WEB_VITALS.map(({ name }) =>
		vitalLine(
			report.metrics.find(metric => metric.name === `${WEB_VITAL_PREFIX}${name}`),
			name
		)
	).filter(Boolean);

	const body = [
		// first, so it is never cut off when a long body is shortened from the end
		'<!-- The full report (Diagnostics > Download JSON) contains the session id and names from your project. This issue is public, so do not attach it here; the maintainers will ask for it if they need it. -->',
		'',
		'## What happened',
		'',
		'<!-- What did you do, what did you expect, what happened instead? -->',
		'',
		'## Environment',
		'',
		`- Version: ${report.app.commit} (${report.app.branch}, built ${report.app.buildDate})`,
		`- Environment: ${report.app.environment}`,
		`- Browser: ${report.browser.userAgent}`,
		`- Viewport: ${report.browser.viewport}`,
		vitals.length ? `- Web Vitals: ${vitals.join(', ')}` : undefined,
		'',
		`## Recent errors (${report.counts.errors} on this page load)`,
		'',
		...(errors.length ? errors : ['None recorded.'])
	]
		.filter(line => line !== undefined)
		.join('\n');

	const urlFor = (text: string) =>
		`${ISSUE_URL}?${new URLSearchParams({ title: '', labels: 'bug', body: text }).toString()}`;

	let text = body;
	let url = urlFor(text);

	while (url.length > MAX_ISSUE_URL_LENGTH) {
		text = `${text.slice(0, Math.floor(text.length * 0.9))}…`;
		url = urlFor(text);
	}

	return url;
}
