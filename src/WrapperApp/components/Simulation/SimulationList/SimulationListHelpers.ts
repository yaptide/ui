import { formatDate } from 'date-fns/format';

import { OrderBy, OrderType, SimulatorNames, SimulatorType } from '../../../../types/RequestTypes';
import { StatusState, TaskTime, ValidStatusStates } from '../../../../types/ResponseTypes';

export type SimulationStatusFilter =
	'all' | 'running' | 'pending' | 'finished' | 'failed' | 'canceled';

export interface SimulationListQueryState {
	statusFilter: SimulationStatusFilter;
	orderType: OrderType;
	orderBy: OrderBy;
	pageSize: number;
}

export const DEFAULT_SIMULATION_QUERY_STATE: SimulationListQueryState = {
	statusFilter: 'all',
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
