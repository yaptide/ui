import { formatDate } from 'date-fns/format';

import { JobStatusData, StatusState, TaskTime } from '../../../../types/ResponseTypes';
import { taskTotals } from '../../../../util/taskTotals';

export type SimulationSortColumn =
	'title' | 'simulator' | 'platform' | 'status' | 'primaries' | 'startTime' | 'duration';
export type SortDirection = 'asc' | 'desc';

export type SimulationStatusFilter =
	'all' | 'running' | 'pending' | 'finished' | 'failed' | 'canceled';

export type DurationFilterUnit = 's' | 'min' | 'h';

export interface SimulationListFilterState {
	status: SimulationStatusFilter;
	simulator: string;
	platform: string;
	search: string;
	startFrom: string;
	startTo: string;
	endFrom: string;
	endTo: string;
	durationMin: string;
	durationMax: string;
	durationUnit: DurationFilterUnit;
	sizeMin: string;
	sizeMax: string;
}

export const INITIAL_SIMULATION_FILTERS: SimulationListFilterState = {
	status: 'all',
	simulator: 'all',
	platform: 'all',
	search: '',
	startFrom: '',
	startTo: '',
	endFrom: '',
	endTo: '',
	durationMin: '',
	durationMax: '',
	durationUnit: 's',
	sizeMin: '',
	sizeMax: ''
};

export const DURATION_UNIT_MS: Record<DurationFilterUnit, number> = {
	s: 1_000,
	min: 60_000,
	h: 3_600_000
};

export const DEFAULT_SORT_DIRECTION: Record<SimulationSortColumn, SortDirection> = {
	title: 'asc',
	simulator: 'asc',
	platform: 'asc',
	status: 'asc',
	primaries: 'desc',
	startTime: 'desc',
	duration: 'desc'
};

const KNOWN_SIMULATOR_LABELS: Record<string, string> = {
	'shieldhit': 'SHIELD-HIT12A',
	'shield-hit12a': 'SHIELD-HIT12A',
	'fluka': 'Fluka',
	'geant4': 'Geant4',
	'topas': 'TOPAS'
};

export function normalizeSimulatorKey(simType?: string): string | undefined {
	const trimmed = simType?.trim();

	if (!trimmed) return undefined;

	const lower = trimmed.toLowerCase();

	if (lower === 'shield-hit12a') return 'shieldhit';

	return lower;
}

export function formatSimulatorLabel(simType?: string): string | undefined {
	const trimmed = simType?.trim();

	if (!trimmed) return undefined;

	const lower = trimmed.toLowerCase();

	return KNOWN_SIMULATOR_LABELS[lower] ?? trimmed;
}

export function normalizePlatformKey(platform?: string): string | undefined {
	const trimmed = platform?.trim();

	if (!trimmed) return undefined;

	return trimmed.toUpperCase();
}

export const METADATA_LABELS: Record<string, string> = {
	simType: 'Simulator',
	platform: 'Platform',
	inputType: 'Input type',
	server: 'Server'
};

const NON_TERMINAL_STATES = new Set<StatusState>([
	StatusState.PENDING,
	StatusState.RUNNING,
	StatusState.MERGING_QUEUED,
	StatusState.MERGING_RUNNING
]);

export function isNonTerminalState(state?: StatusState): boolean {
	return state !== undefined && NON_TERMINAL_STATES.has(state);
}

export function formatDateTimeSafe(value?: string): string {
	if (!value) return '—';
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) return value;

	return formatDate(date, 'yyyy-MM-dd HH:mm:ss');
}

export function computeDurationMs(
	startTime?: string,
	endTime?: string,
	jobState?: StatusState,
	nowMs?: number
): number | undefined {
	if (!startTime) return undefined;
	const startDate = new Date(startTime);

	if (Number.isNaN(startDate.getTime())) return undefined;

	let endMs: number;

	if (endTime) {
		const endDate = new Date(endTime);

		if (Number.isNaN(endDate.getTime())) return undefined;
		endMs = endDate.valueOf();
	} else if (isNonTerminalState(jobState)) {
		endMs = nowMs ?? Date.now();
	} else {
		return undefined;
	}

	return Math.max(0, endMs - startDate.valueOf());
}

function parseTimestampMs(value?: string): number | undefined {
	if (!value) return undefined;
	const ms = new Date(value).getTime();

	return Number.isNaN(ms) ? undefined : ms;
}

function compareOptionalNumbers(
	a: number | undefined,
	b: number | undefined,
	direction: SortDirection
): number {
	if (a === undefined && b === undefined) return 0;
	if (a === undefined) return 1;
	if (b === undefined) return -1;

	return direction === 'asc' ? a - b : b - a;
}

function compareOptionalStrings(
	a: string | undefined,
	b: string | undefined,
	direction: SortDirection
): number {
	if (a === undefined && b === undefined) return 0;
	if (a === undefined) return 1;
	if (b === undefined) return -1;

	const cmp = a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });

	return direction === 'asc' ? cmp : -cmp;
}

function getEffectiveState(simulation: JobStatusData): StatusState {
	return (simulation.localData ? StatusState.LOCAL : simulation.jobState) ?? StatusState.UNKNOWN;
}

export function sortSimulations(
	simulations: JobStatusData[],
	column: SimulationSortColumn,
	direction: SortDirection,
	nowMs: number = Date.now()
): JobStatusData[] {
	const items = simulations.map(simulation => {
		const effectiveState = getEffectiveState(simulation);

		return {
			simulation,
			title: simulation.title || 'Untitled simulation',
			simulator: formatSimulatorLabel(simulation.metadata?.simType),
			platform: normalizePlatformKey(simulation.metadata?.platform),
			status: effectiveState,
			totals: column === 'primaries' ? taskTotals(simulation) : undefined,
			startMs: column === 'startTime' ? parseTimestampMs(simulation.startTime) : undefined,
			durationMs:
				column === 'duration'
					? computeDurationMs(
							simulation.startTime,
							simulation.endTime,
							effectiveState,
							nowMs
						)
					: undefined
		};
	});

	items.sort((a, b) => {
		switch (column) {
			case 'title': {
				const cmp = a.title.localeCompare(b.title, undefined, {
					sensitivity: 'base',
					numeric: true
				});

				return direction === 'asc' ? cmp : -cmp;
			}

			case 'simulator':
				return compareOptionalStrings(a.simulator, b.simulator, direction);

			case 'platform':
				return compareOptionalStrings(a.platform, b.platform, direction);

			case 'status': {
				const cmp = a.status.localeCompare(b.status);

				return direction === 'asc' ? cmp : -cmp;
			}

			case 'primaries': {
				if (!a.totals && !b.totals) return 0;
				if (!a.totals) return 1;
				if (!b.totals) return -1;

				const cmp =
					a.totals.requestedPrimaries - b.totals.requestedPrimaries ||
					a.totals.simulatedPrimaries - b.totals.simulatedPrimaries ||
					a.totals.ntasks - b.totals.ntasks ||
					a.totals.finishedTasks - b.totals.finishedTasks;

				return direction === 'asc' ? cmp : -cmp;
			}

			case 'startTime':
				return compareOptionalNumbers(a.startMs, b.startMs, direction);

			case 'duration':
			default:
				return compareOptionalNumbers(a.durationMs, b.durationMs, direction);
		}
	});

	return items.map(item => item.simulation);
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_MINUTE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function parseDateBoundaryMs(value: string, bound: 'from' | 'to'): number | undefined {
	const trimmed = value.trim();

	if (!trimmed) return undefined;

	let normalized = trimmed;

	if (DATE_ONLY_PATTERN.test(trimmed)) {
		normalized = bound === 'from' ? `${trimmed}T00:00:00.000` : `${trimmed}T23:59:59.999`;
	} else if (DATETIME_MINUTE_PATTERN.test(trimmed)) {
		normalized = bound === 'from' ? `${trimmed}:00.000` : `${trimmed}:59.999`;
	}

	const ms = new Date(normalized).getTime();

	return Number.isNaN(ms) ? undefined : ms;
}

export function parseOptionalNumber(value: string): number | undefined {
	const trimmed = value.trim();

	if (!trimmed) return undefined;

	const parsed = Number(trimmed);

	return Number.isFinite(parsed) ? parsed : undefined;
}

export function matchesStatusFilter(
	simulation: JobStatusData,
	filter: SimulationStatusFilter
): boolean {
	if (filter === 'all') return true;

	if (simulation.localData) {
		return filter === 'finished';
	}

	switch (filter) {
		case 'running':
			return (
				simulation.jobState === StatusState.RUNNING ||
				simulation.jobState === StatusState.MERGING_QUEUED ||
				simulation.jobState === StatusState.MERGING_RUNNING
			);
		case 'pending':
			return simulation.jobState === StatusState.PENDING;
		case 'finished':
			return simulation.jobState === StatusState.COMPLETED;
		case 'failed':
			return simulation.jobState === StatusState.FAILED;
		case 'canceled':
			return simulation.jobState === StatusState.CANCELED;
	}
}

export function countByStatusFilter(
	simulations: JobStatusData[]
): Record<SimulationStatusFilter, number> {
	const counts: Record<SimulationStatusFilter, number> = {
		all: simulations.length,
		running: 0,
		pending: 0,
		finished: 0,
		failed: 0,
		canceled: 0
	};

	for (const simulation of simulations) {
		if (matchesStatusFilter(simulation, 'running')) counts.running += 1;
		else if (matchesStatusFilter(simulation, 'pending')) counts.pending += 1;
		else if (matchesStatusFilter(simulation, 'finished')) counts.finished += 1;
		else if (matchesStatusFilter(simulation, 'failed')) counts.failed += 1;
		else if (matchesStatusFilter(simulation, 'canceled')) counts.canceled += 1;
	}

	return counts;
}

export function countBySimulatorFilter(simulations: JobStatusData[]): Record<string, number> {
	const counts: Record<string, number> = {
		all: simulations.length,
		shieldhit: 0,
		fluka: 0,
		geant4: 0
	};

	for (const simulation of simulations) {
		const key = normalizeSimulatorKey(simulation.metadata?.simType);

		if (key) {
			counts[key] = (counts[key] ?? 0) + 1;
		}
	}

	return counts;
}

export function countByPlatformFilter(simulations: JobStatusData[]): Record<string, number> {
	const counts: Record<string, number> = {
		all: simulations.length,
		DIRECT: 0,
		BATCH: 0
	};

	for (const simulation of simulations) {
		const key = normalizePlatformKey(simulation.metadata?.platform);

		if (key) {
			counts[key] = (counts[key] ?? 0) + 1;
		}
	}

	return counts;
}

export function countActiveRangeFilters(filters: SimulationListFilterState): number {
	let count = 0;

	if (filters.startFrom.trim() || filters.startTo.trim()) count += 1;
	if (filters.endFrom.trim() || filters.endTo.trim()) count += 1;
	if (filters.durationMin.trim() || filters.durationMax.trim()) count += 1;
	if (filters.sizeMin.trim() || filters.sizeMax.trim()) count += 1;

	return count;
}

export function hasAnyActiveFilter(filters: SimulationListFilterState): boolean {
	return (
		filters.status !== 'all' ||
		filters.simulator !== 'all' ||
		filters.platform !== 'all' ||
		filters.search.trim() !== '' ||
		countActiveRangeFilters(filters) > 0
	);
}

export function filterSimulations(
	simulations: JobStatusData[],
	filters: SimulationListFilterState,
	nowMs: number = Date.now()
): JobStatusData[] {
	const searchQuery = filters.search.trim().toLowerCase();
	const startFromMs = parseDateBoundaryMs(filters.startFrom, 'from');
	const startToMs = parseDateBoundaryMs(filters.startTo, 'to');
	const endFromMs = parseDateBoundaryMs(filters.endFrom, 'from');
	const endToMs = parseDateBoundaryMs(filters.endTo, 'to');

	const durationMultiplier = DURATION_UNIT_MS[filters.durationUnit];
	const durationMinRaw = parseOptionalNumber(filters.durationMin);
	const durationMaxRaw = parseOptionalNumber(filters.durationMax);
	const durationMinMs =
		durationMinRaw !== undefined ? durationMinRaw * durationMultiplier : undefined;

	const durationMaxMs =
		durationMaxRaw !== undefined ? durationMaxRaw * durationMultiplier : undefined;

	const sizeMin = parseOptionalNumber(filters.sizeMin);
	const sizeMax = parseOptionalNumber(filters.sizeMax);

	return simulations.filter(simulation => {
		if (!matchesStatusFilter(simulation, filters.status)) return false;

		if (filters.simulator !== 'all') {
			const simKey = normalizeSimulatorKey(simulation.metadata?.simType);

			if (simKey !== filters.simulator) return false;
		}

		if (filters.platform !== 'all') {
			const platformKey = normalizePlatformKey(simulation.metadata?.platform);

			if (platformKey !== filters.platform) return false;
		}

		if (searchQuery) {
			const title = (simulation.title || 'Untitled simulation').toLowerCase();
			const jobId = simulation.jobId.toLowerCase();

			if (!title.includes(searchQuery) && !jobId.includes(searchQuery)) return false;
		}

		if (startFromMs !== undefined || startToMs !== undefined) {
			const simStartMs = parseTimestampMs(simulation.startTime);

			if (simStartMs === undefined) return false;
			if (startFromMs !== undefined && simStartMs < startFromMs) return false;
			if (startToMs !== undefined && simStartMs > startToMs) return false;
		}

		if (endFromMs !== undefined || endToMs !== undefined) {
			const simEndMs = parseTimestampMs(simulation.endTime);

			if (simEndMs === undefined) return false;
			if (endFromMs !== undefined && simEndMs < endFromMs) return false;
			if (endToMs !== undefined && simEndMs > endToMs) return false;
		}

		if (durationMinMs !== undefined || durationMaxMs !== undefined) {
			const effectiveState = getEffectiveState(simulation);
			const durationMs = computeDurationMs(
				simulation.startTime,
				simulation.endTime,
				effectiveState,
				nowMs
			);

			if (durationMs === undefined) return false;
			if (durationMinMs !== undefined && durationMs < durationMinMs) return false;
			if (durationMaxMs !== undefined && durationMs > durationMaxMs) return false;
		}

		if (sizeMin !== undefined || sizeMax !== undefined) {
			const totals = taskTotals(simulation);

			if (!totals) return false;
			if (sizeMin !== undefined && totals.requestedPrimaries < sizeMin) return false;
			if (sizeMax !== undefined && totals.requestedPrimaries > sizeMax) return false;
		}

		return true;
	});
}

export function formatTaskEta(eta?: TaskTime): string {
	if (!eta) return '—';

	return `${eta.hours}:${eta.minutes}:${eta.seconds}`;
}

export function formatNumber(value: number): string {
	return value.toLocaleString('en-US');
}
