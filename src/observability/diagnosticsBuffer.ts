/**
 * In-memory record of what telemetry saw on this page load. It never leaves the browser
 * by itself: the Diagnostics panel shows it and the user can export it.
 * Errors, logs and spans are kept as events; metrics only as per-name summaries.
 */

export type TelemetryLevel = 'debug' | 'info' | 'warning' | 'error' | 'fatal';
export type TelemetryKind = 'error' | 'log' | 'metric' | 'span';
export type TelemetryAttributes = Record<string, string | number | boolean>;

export interface TelemetryEntry {
	id: number;
	timestamp: number;
	kind: TelemetryKind;
	level: TelemetryLevel;
	/** Dotted name of the area or measurement, e.g. `converter.convert` or `web_vital.LCP`. */
	name: string;
	message?: string;
	value?: number;
	unit?: string;
	attributes?: TelemetryAttributes;
	projectData?: boolean;
}

export type NewTelemetryEntry = Omit<TelemetryEntry, 'id' | 'timestamp'> & { timestamp?: number };

export interface MetricSummary {
	name: string;
	unit?: string;
	count: number;
	min: number;
	max: number;
	mean: number;
	p50: number;
	p95: number;
	last: number;
	/** Failed spans, requests without a response or with a 5xx status, and failed simulations */
	failures: number;
}

export interface DiagnosticsSnapshot {
	entries: readonly TelemetryEntry[];
	errorCount: number;
	warningCount: number;
	version: number;
}

/** Nearest-rank percentile of already sorted values. */
export function percentile(sorted: readonly number[], p: number) {
	if (sorted.length === 0) return NaN;

	const rank = Math.ceil((p / 100) * sorted.length);

	return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

const isFailure = ({ outcome, status_class, state }: TelemetryAttributes = {}) =>
	outcome === 'error' ||
	status_class === '5xx' ||
	status_class === 'failed' ||
	state === 'FAILED';

interface Samples {
	unit?: string;
	values: number[];
	count: number;
	failures: number;
}

export class DiagnosticsBuffer {
	private entries: TelemetryEntry[] = [];
	private samples = new Map<string, Samples>();
	private listeners = new Set<() => void>();
	private nextId = 1;
	private errorCount = 0;
	private warningCount = 0;
	private snapshot: DiagnosticsSnapshot = {
		entries: [],
		errorCount: 0,
		warningCount: 0,
		version: 0
	};

	constructor(
		private readonly capacity = 300,
		private readonly samplesPerMetric = 500
	) {}

	push(entry: NewTelemetryEntry): TelemetryEntry {
		const stored: TelemetryEntry = {
			...entry,
			id: this.nextId++,
			timestamp: entry.timestamp ?? Date.now()
		};

		// metrics are only aggregated: frequent ones (e.g. HTTP polling) would push errors out
		const keepsEntry = stored.kind !== 'metric';

		if (keepsEntry) {
			this.entries.push(stored);

			if (this.entries.length > this.capacity)
				this.entries.splice(0, this.entries.length - this.capacity);
		}

		if (stored.level === 'error' || stored.level === 'fatal') this.errorCount++;
		else if (stored.level === 'warning') this.warningCount++;

		if ((stored.kind === 'metric' || stored.kind === 'span') && stored.value !== undefined)
			this.addSample(stored);

		this.snapshot = {
			// a metric does not change the events, so their copy is reused
			entries: keepsEntry ? this.entries.slice() : this.snapshot.entries,
			errorCount: this.errorCount,
			warningCount: this.warningCount,
			version: this.snapshot.version + 1
		};
		this.listeners.forEach(listener => listener());

		return stored;
	}

	private addSample(entry: TelemetryEntry) {
		const samples = this.samples.get(entry.name) ?? {
			unit: entry.unit,
			values: [],
			count: 0,
			failures: 0
		};

		samples.values.push(entry.value!);
		samples.count++;

		if (isFailure(entry.attributes)) samples.failures++;

		// keep the most recent samples, so percentiles follow the current behaviour
		if (samples.values.length > this.samplesPerMetric) samples.values.shift();

		this.samples.set(entry.name, samples);
	}

	/** Stable between changes, so it can back `useSyncExternalStore`. */
	getSnapshot = (): DiagnosticsSnapshot => this.snapshot;

	subscribe = (listener: () => void) => {
		this.listeners.add(listener);

		return () => {
			this.listeners.delete(listener);
		};
	};

	summaries(): MetricSummary[] {
		return Array.from(this.samples.entries())
			.map(([name, { unit, values, count, failures }]) => {
				const sorted = values.slice().sort((a, b) => a - b);

				return {
					name,
					unit,
					count,
					failures,
					min: sorted[0],
					max: sorted[sorted.length - 1],
					mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
					p50: percentile(sorted, 50),
					p95: percentile(sorted, 95),
					last: values[values.length - 1]
				};
			})
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	clear() {
		this.entries = [];
		this.samples.clear();
		this.errorCount = 0;
		this.warningCount = 0;
		this.snapshot = {
			entries: [],
			errorCount: 0,
			warningCount: 0,
			version: this.snapshot.version + 1
		};
		this.listeners.forEach(listener => listener());
	}
}
