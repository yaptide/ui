import type { TelemetryAttributes } from './diagnosticsBuffer';
import { incrementCounter, log, recordMetric } from './telemetry';

// StatusState values of simulations that will not change any more
const FINAL_STATES = new Set(['COMPLETED', 'FAILED', 'CANCELED']);

export interface SimulationStatusObservation {
	jobId: string;
	state: string;
	startTime?: string | null;
	endTime?: string | null;
	attributes?: TelemetryAttributes;
	/** when the status was received, in ms since the epoch; defaults to now */
	observedAt?: number;
}

/**
 * Records how simulations end (`simulation.finished`) and how long they ran
 * (`simulation.duration`), once per simulation, and only for those seen running in this session:
 * the status of old simulations in the list is not news.
 */
export function createSimulationOutcomeTracker() {
	const lastState = new Map<string, string>();

	return function observe({
		jobId,
		state,
		startTime,
		endTime,
		attributes,
		observedAt = Date.now()
	}: SimulationStatusObservation) {
		const previous = lastState.get(jobId);

		lastState.set(jobId, state);

		if (previous === undefined || previous === state) return;

		if (FINAL_STATES.has(previous) || !FINAL_STATES.has(state)) return;

		const outcome = { ...attributes, state };

		incrementCounter('simulation.finished', outcome);

		// the start time is the submission time, so the duration includes time in the queue;
		// the status often comes without an end time; the transition was just seen, so the
		// simulation ended at most one polling interval ago
		const end = endTime ? Date.parse(endTime) : observedAt;
		const duration = startTime ? end - Date.parse(startTime) : Number.NaN;

		if (Number.isFinite(duration) && duration >= 0)
			recordMetric('simulation.duration', duration, {
				unit: 'millisecond',
				attributes: outcome
			});

		log(
			state === 'FAILED' ? 'warning' : 'info',
			'simulation',
			`Simulation ended: ${state}`,
			outcome
		);
	};
}
