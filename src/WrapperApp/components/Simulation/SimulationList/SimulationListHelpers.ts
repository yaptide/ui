import { formatDate } from 'date-fns/format';

import {
	OrderBy,
	OrderType,
	SimulationPageFilters,
	SimulatorNames,
	SimulatorType
} from '../../../../types/RequestTypes';
import { StatusState, TaskTime, ValidStatusStates } from '../../../../types/ResponseTypes';

export type SimulationStatusFilter =
	'all' | 'running' | 'pending' | 'finished' | 'failed' | 'canceled';

export type DurationUnit = 'sec' | 'min' | 'hr';

export const DURATION_UNIT_TO_SECONDS: Record<DurationUnit, number> = {
	sec: 1,
	min: 60,
	hr: 3600
};

export interface SimulationListQueryState {
	statusFilter: SimulationStatusFilter;
	simulatorFilter: string;
	platformFilter: string;
	searchQuery: string;
	startDateFrom: string;
	startDateTo: string;
	endDateFrom: string;
	endDateTo: string;
	durationFrom: string;
	durationTo: string;
	durationUnit: DurationUnit;
	primariesFrom: string;
	primariesTo: string;
	orderType: OrderType;
	orderBy: OrderBy;
	pageSize: number;
}

export const DEFAULT_SIMULATION_QUERY_STATE: SimulationListQueryState = {
	statusFilter: 'all',
	simulatorFilter: 'all',
	platformFilter: 'all',
	searchQuery: '',
	startDateFrom: '',
	startDateTo: '',
	endDateFrom: '',
	endDateTo: '',
	durationFrom: '',
	durationTo: '',
	durationUnit: 'sec',
	primariesFrom: '',
	primariesTo: '',
	orderType: OrderType.DESCEND,
	orderBy: OrderBy.START_TIME,
	pageSize: 10
};

export const STATUS_FILTER_TO_STATES: Record<SimulationStatusFilter, StatusState[]> = {
	all: ValidStatusStates,
	running: [StatusState.RUNNING, StatusState.MERGING_QUEUED, StatusState.MERGING_RUNNING],
	pending: [StatusState.PENDING],
	finished: [StatusState.COMPLETED],
	failed: [StatusState.FAILED],
	canceled: [StatusState.CANCELED]
};

export const JOB_STATE_SORT_PRIORITY: Record<string, number> = {
	[StatusState.RUNNING]: 0,
	[StatusState.MERGING_RUNNING]: 1,
	[StatusState.MERGING_QUEUED]: 2,
	[StatusState.PENDING]: 3,
	[StatusState.UNKNOWN]: 4,
	[StatusState.COMPLETED]: 5,
	[StatusState.FAILED]: 6,
	[StatusState.CANCELED]: 7
};

export interface FilterOption {
	id: string;
	label: string;
}

export const SIMULATOR_FILTER_OPTIONS: FilterOption[] = [
	{ id: 'all', label: 'All' },
	...Object.values(SimulatorType)
		.filter(type => type !== SimulatorType.COMMON)
		.map(type => ({
			id: type.toLowerCase(),
			label: SimulatorNames.get(type) ?? type
		}))
];

export const PLATFORM_FILTER_OPTIONS: FilterOption[] = [
	{ id: 'all', label: 'All' },
	{ id: 'DIRECT', label: 'DIRECT' },
	{ id: 'BATCH', label: 'BATCH' }
];

export interface RangeFilterErrors {
	startDateError?: string;
	endDateError?: string;
	durationError?: string;
	primariesError?: string;
}

function parseNonNegativeFloat(raw: string): number | undefined {
	const trimmed = raw.trim();

	if (!trimmed) return undefined;
	const parsed = Number(trimmed);

	if (!Number.isFinite(parsed) || parsed < 0) return undefined;

	return parsed;
}

function parseNonNegativeInt(raw: string): number | undefined {
	const parsed = parseNonNegativeFloat(raw);

	if (parsed === undefined) return undefined;

	return Math.floor(parsed);
}

function parseDateInputToIso(raw: string): string | undefined {
	const trimmed = raw.trim();

	if (!trimmed) return undefined;
	const parsed = new Date(trimmed);

	if (Number.isNaN(parsed.getTime())) return undefined;

	return parsed.toISOString();
}

export function validateRangeFilters(queryState: SimulationListQueryState): RangeFilterErrors {
	const errors: RangeFilterErrors = {};

	const startFromIso = parseDateInputToIso(queryState.startDateFrom);
	const startToIso = parseDateInputToIso(queryState.startDateTo);

	if (startFromIso && startToIso && new Date(startFromIso) > new Date(startToIso)) {
		errors.startDateError = 'From must be before To';
	}

	const endFromIso = parseDateInputToIso(queryState.endDateFrom);
	const endToIso = parseDateInputToIso(queryState.endDateTo);

	if (endFromIso && endToIso && new Date(endFromIso) > new Date(endToIso)) {
		errors.endDateError = 'From must be before To';
	}

	const durFrom = parseNonNegativeFloat(queryState.durationFrom);
	const durTo = parseNonNegativeFloat(queryState.durationTo);

	if (durFrom !== undefined && durTo !== undefined && durFrom > durTo) {
		errors.durationError = 'Min must be ≤ Max';
	}

	const primFrom = parseNonNegativeInt(queryState.primariesFrom);
	const primTo = parseNonNegativeInt(queryState.primariesTo);

	if (primFrom !== undefined && primTo !== undefined && primFrom > primTo) {
		errors.primariesError = 'Min must be ≤ Max';
	}

	return errors;
}

export function hasActiveSimulationFilters(queryState: SimulationListQueryState): boolean {
	return (
		queryState.statusFilter !== 'all' ||
		queryState.simulatorFilter !== 'all' ||
		queryState.platformFilter !== 'all' ||
		queryState.searchQuery.trim().length > 0 ||
		countActiveRangeFilters(queryState) > 0
	);
}

export function countActiveRangeFilters(queryState: SimulationListQueryState): number {
	let count = 0;

	if (queryState.startDateFrom.trim() || queryState.startDateTo.trim()) count += 1;
	if (queryState.endDateFrom.trim() || queryState.endDateTo.trim()) count += 1;
	if (queryState.durationFrom.trim() || queryState.durationTo.trim()) count += 1;
	if (queryState.primariesFrom.trim() || queryState.primariesTo.trim()) count += 1;

	return count;
}

export function resetSimulationFilters(
	queryState: SimulationListQueryState
): SimulationListQueryState {
	return {
		...DEFAULT_SIMULATION_QUERY_STATE,
		orderType: queryState.orderType,
		orderBy: queryState.orderBy,
		pageSize: queryState.pageSize
	};
}

export function buildPageFiltersFromQueryState(
	queryState: SimulationListQueryState
): SimulationPageFilters {
	const errors = validateRangeFilters(queryState);
	const filters: SimulationPageFilters = {};

	if (queryState.simulatorFilter !== 'all') {
		filters.simTypes = [queryState.simulatorFilter];
	}

	if (queryState.platformFilter !== 'all') {
		filters.platforms = [queryState.platformFilter];
	}

	const search = queryState.searchQuery.trim();

	if (search) {
		filters.search = search;
	}

	if (!errors.startDateError) {
		const startFromIso = parseDateInputToIso(queryState.startDateFrom);
		const startToIso = parseDateInputToIso(queryState.startDateTo);

		if (startFromIso) filters.startTimeFrom = startFromIso;
		if (startToIso) filters.startTimeTo = startToIso;
	}

	if (!errors.endDateError) {
		const endFromIso = parseDateInputToIso(queryState.endDateFrom);
		const endToIso = parseDateInputToIso(queryState.endDateTo);

		if (endFromIso) filters.endTimeFrom = endFromIso;
		if (endToIso) filters.endTimeTo = endToIso;
	}

	if (!errors.durationError) {
		const unitMultiplier = DURATION_UNIT_TO_SECONDS[queryState.durationUnit] ?? 1;
		const durFrom = parseNonNegativeFloat(queryState.durationFrom);
		const durTo = parseNonNegativeFloat(queryState.durationTo);

		if (durFrom !== undefined) filters.durationMin = durFrom * unitMultiplier;
		if (durTo !== undefined) filters.durationMax = durTo * unitMultiplier;
	}

	if (!errors.primariesError) {
		const primFrom = parseNonNegativeInt(queryState.primariesFrom);
		const primTo = parseNonNegativeInt(queryState.primariesTo);

		if (primFrom !== undefined) filters.primariesMin = primFrom;
		if (primTo !== undefined) filters.primariesMax = primTo;
	}

	return filters;
}

const SIMULATOR_LABELS_BY_KEY: Record<string, string> = Object.fromEntries(
	Object.values(SimulatorType)
		.filter(type => type !== SimulatorType.COMMON)
		.map(type => [type.toLowerCase(), SimulatorNames.get(type) ?? type])
);

export function formatSimulatorLabel(simType?: string): string | undefined {
	const trimmed = simType?.trim();

	if (!trimmed) return undefined;

	return SIMULATOR_LABELS_BY_KEY[trimmed.toLowerCase()] ?? trimmed;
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

export function formatTaskEta(eta?: TaskTime): string {
	if (!eta) return '—';

	return `${eta.hours}:${eta.minutes}:${eta.seconds}`;
}

export function formatNumber(value: number): string {
	return value.toLocaleString('en-US');
}
