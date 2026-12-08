import { formatDate } from 'date-fns/format';

import { TaskTime } from '../../../../types/ResponseTypes';

export const METADATA_LABELS: Record<string, string> = {
	simType: 'Simulator',
	platform: 'Platform',
	inputType: 'Input type',
	server: 'Server'
};

export function formatDateTimeSafe(value?: string): string {
	if (!value) return '—';
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) return value;

	return formatDate(date, 'yyyy-MM-dd HH:mm:ss');
}

export function computeDurationMs(startTime?: string, endTime?: string): number | undefined {
	if (!startTime) return undefined;
	const startDate = new Date(startTime);

	if (Number.isNaN(startDate.getTime())) return undefined;
	const endDate = endTime ? new Date(endTime) : new Date();

	if (Number.isNaN(endDate.getTime())) return undefined;

	return Math.max(0, endDate.valueOf() - startDate.valueOf());
}

export function formatTaskEta(eta?: TaskTime): string {
	if (!eta) return '—';

	return `${eta.hours}:${eta.minutes}:${eta.seconds}`;
}

export function formatNumber(value: number): string {
	return value.toLocaleString('en-US');
}
