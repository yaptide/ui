import { TaskTotals } from './taskTotals';

export type SimulationProgressMetrics = {
	progress: number;
	requestedPrimaries: number;
	simulatedPrimaries: number;
	remainingPrimaries: number;
	etaMilliseconds: number | null;
};

const validNumber = (value: number | undefined): number =>
	typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;

/**
 * Computes simulation progress and estimated remaining time from aggregated task totals.
 *
 * Note: `elapsedMilliseconds` is measured from the job's `startTime`, which includes queue
 * wait time, task startup, and (for Geant4) dataset loading. Early ETA estimates therefore
 * tend to be high, especially for batch jobs, and become more accurate as more primaries
 * are simulated.
 */
export function calculateSimulationProgress(
	totals: Pick<TaskTotals, 'requestedPrimaries' | 'simulatedPrimaries'> | undefined,
	elapsedMilliseconds: number
): SimulationProgressMetrics {
	const requestedPrimaries = validNumber(totals?.requestedPrimaries);
	const simulatedPrimaries = validNumber(totals?.simulatedPrimaries);
	const elapsed = validNumber(elapsedMilliseconds);

	const progress =
		requestedPrimaries > 0 ? Math.min(100, (simulatedPrimaries / requestedPrimaries) * 100) : 0;

	const remainingPrimaries = Math.max(0, requestedPrimaries - simulatedPrimaries);

	const etaMilliseconds =
		simulatedPrimaries > 0 && remainingPrimaries > 0 && elapsed > 0
			? (remainingPrimaries * elapsed) / simulatedPrimaries
			: null;

	return {
		progress,
		requestedPrimaries,
		simulatedPrimaries,
		remainingPrimaries,
		etaMilliseconds
	};
}
