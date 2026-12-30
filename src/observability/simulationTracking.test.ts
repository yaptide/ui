import { createSimulationOutcomeTracker } from './simulationTracking';
import { diagnostics, resetTelemetry } from './telemetry';

afterEach(() => resetTelemetry());

const attributes = { platform: 'DIRECT', sim_type: 'shieldhit' };

describe('createSimulationOutcomeTracker', () => {
	it('records a simulation that ended while the session watched it, once', () => {
		const observe = createSimulationOutcomeTracker();

		observe({ jobId: 'a', state: 'PENDING', attributes });
		observe({ jobId: 'a', state: 'RUNNING', attributes });

		const finished = {
			jobId: 'a',
			state: 'FAILED',
			startTime: '2026-12-06T10:00:00Z',
			endTime: '2026-12-06T10:01:30Z',
			attributes
		};

		observe(finished);
		observe(finished);

		expect(diagnostics.getSnapshot().entries).toEqual([
			expect.objectContaining({
				level: 'warning',
				name: 'simulation',
				message: 'Simulation ended: FAILED',
				attributes: { ...attributes, state: 'FAILED' }
			})
		]);

		expect(diagnostics.summaries()).toEqual([
			expect.objectContaining({ name: 'simulation.duration', last: 90_000 }),
			expect.objectContaining({ name: 'simulation.finished', count: 1 })
		]);
	});

	it('ignores simulations that had already ended when first seen', () => {
		const observe = createSimulationOutcomeTracker();

		observe({ jobId: 'old', state: 'COMPLETED', attributes });
		observe({ jobId: 'old', state: 'COMPLETED', attributes });

		expect(diagnostics.summaries()).toEqual([]);
	});

	it('measures until the end was seen when the status has no end time', () => {
		const observe = createSimulationOutcomeTracker();
		// as in RemoteWorkerSimulationService: the job status has no times, the simulation
		// info from the list has the start time and, while it ran, no end time
		const info = { jobId: 'c', startTime: '2026-12-06T10:00:00Z', endTime: undefined };
		const status = (jobState: string) => ({ ...{ jobState }, ...info });

		const running = status('RUNNING');
		observe({ jobId: 'c', state: running.jobState, startTime: running.startTime });

		const completed = status('COMPLETED');
		observe({
			jobId: 'c',
			state: completed.jobState,
			startTime: completed.startTime,
			endTime: completed.endTime,
			observedAt: Date.parse('2026-12-06T10:05:00Z')
		});

		expect(diagnostics.summaries()).toEqual([
			expect.objectContaining({ name: 'simulation.duration', last: 300_000 }),
			expect.objectContaining({ name: 'simulation.finished', count: 1 })
		]);
	});

	it('skips the duration without a start time', () => {
		const observe = createSimulationOutcomeTracker();

		observe({ jobId: 'b', state: 'RUNNING' });
		observe({ jobId: 'b', state: 'COMPLETED' });

		expect(diagnostics.summaries().map(s => s.name)).toEqual(['simulation.finished']);
		expect(diagnostics.getSnapshot().entries[0].level).toBe('info');
	});
});
