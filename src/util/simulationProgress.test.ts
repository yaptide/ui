import { StatusState } from '../types/ResponseTypes';
import { calculateSimulationProgress } from './simulationProgress';
import { taskTotals } from './taskTotals';

describe('calculateSimulationProgress', () => {
	it('returns zeros and null ETA when totals are undefined (no tasks)', () => {
		expect(calculateSimulationProgress(undefined, 10_000)).toEqual({
			progress: 0,
			requestedPrimaries: 0,
			simulatedPrimaries: 0,
			remainingPrimaries: 0,
			etaMilliseconds: null
		});
	});

	it('handles requestedPrimaries = 0 without dividing by zero', () => {
		expect(
			calculateSimulationProgress({ requestedPrimaries: 0, simulatedPrimaries: 0 }, 10_000)
		).toEqual({
			progress: 0,
			requestedPrimaries: 0,
			simulatedPrimaries: 0,
			remainingPrimaries: 0,
			etaMilliseconds: null
		});
	});

	it('hides ETA until at least one primary has been simulated', () => {
		expect(
			calculateSimulationProgress({ requestedPrimaries: 1000, simulatedPrimaries: 0 }, 5_000)
		).toEqual({
			progress: 0,
			requestedPrimaries: 1000,
			simulatedPrimaries: 0,
			remainingPrimaries: 1000,
			etaMilliseconds: null
		});
	});

	it('computes progress and ETA for partial progress', () => {
		expect(
			calculateSimulationProgress(
				{ requestedPrimaries: 1000, simulatedPrimaries: 250 },
				10_000
			)
		).toEqual({
			progress: 25,
			requestedPrimaries: 1000,
			simulatedPrimaries: 250,
			remainingPrimaries: 750,
			etaMilliseconds: 30_000
		});
	});

	it('returns 100% progress and null ETA when simulation is done', () => {
		expect(
			calculateSimulationProgress(
				{ requestedPrimaries: 1000, simulatedPrimaries: 1000 },
				40_000
			)
		).toEqual({
			progress: 100,
			requestedPrimaries: 1000,
			simulatedPrimaries: 1000,
			remainingPrimaries: 0,
			etaMilliseconds: null
		});
	});

	it('clamps progress at 100% when simulated exceeds requested', () => {
		expect(
			calculateSimulationProgress(
				{ requestedPrimaries: 1000, simulatedPrimaries: 1200 },
				40_000
			)
		).toEqual({
			progress: 100,
			requestedPrimaries: 1000,
			simulatedPrimaries: 1200,
			remainingPrimaries: 0,
			etaMilliseconds: null
		});
	});

	it('treats invalid and negative numbers as 0', () => {
		expect(
			calculateSimulationProgress(
				{ requestedPrimaries: Number.NaN, simulatedPrimaries: -50 },
				10_000
			)
		).toEqual({
			progress: 0,
			requestedPrimaries: 0,
			simulatedPrimaries: 0,
			remainingPrimaries: 0,
			etaMilliseconds: null
		});

		expect(
			calculateSimulationProgress(
				{ requestedPrimaries: 1000, simulatedPrimaries: Number.POSITIVE_INFINITY },
				10_000
			)
		).toEqual({
			progress: 0,
			requestedPrimaries: 1000,
			simulatedPrimaries: 0,
			remainingPrimaries: 1000,
			etaMilliseconds: null
		});
	});

	it('returns null ETA when elapsed time is zero, negative, or non-finite', () => {
		const totals = { requestedPrimaries: 1000, simulatedPrimaries: 500 };

		expect(calculateSimulationProgress(totals, 0).etaMilliseconds).toBeNull();
		expect(calculateSimulationProgress(totals, -1000).etaMilliseconds).toBeNull();
		expect(calculateSimulationProgress(totals, Number.NaN).etaMilliseconds).toBeNull();
		expect(
			calculateSimulationProgress(totals, Number.POSITIVE_INFINITY).etaMilliseconds
		).toBeNull();
	});

	it('works with taskTotals from jobTasksSummary and jobTasksStatus', () => {
		const fromSummary = taskTotals({
			jobTasksSummary: {
				ntasks: 2,
				taskStates: { [StatusState.RUNNING]: 2 },
				requestedPrimaries: 2000,
				simulatedPrimaries: 500
			}
		});

		const fromList = taskTotals({
			jobTasksStatus: [
				{
					taskState: StatusState.RUNNING,
					requestedPrimaries: 1000,
					simulatedPrimaries: 300
				},
				{
					taskState: StatusState.RUNNING,
					requestedPrimaries: 1000,
					simulatedPrimaries: 200
				}
			]
		});

		expect(calculateSimulationProgress(fromSummary, 20_000)).toEqual({
			progress: 25,
			requestedPrimaries: 2000,
			simulatedPrimaries: 500,
			remainingPrimaries: 1500,
			etaMilliseconds: 60_000
		});

		expect(calculateSimulationProgress(fromList, 20_000)).toEqual(
			calculateSimulationProgress(fromSummary, 20_000)
		);
	});
});
