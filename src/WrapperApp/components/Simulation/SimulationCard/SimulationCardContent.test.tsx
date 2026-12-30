import { render, screen } from '@testing-library/react';

import { DatasetPreparationInfo, StatusState } from '../../../../types/ResponseTypes';
import { SimulationPreparation, SimulationProgress } from './SimulationCardContent';

// The real helpers pull in the whole service/ky stack, which needs browser globals
// Jest does not provide. `SimulationPreparation` only needs a display-state lookup.
jest.mock('./SimulationCardHelpers', () => ({
	__esModule: true,
	getSimulationDisplayState: () => 'PENDING',
	default: () => null
}));

function renderPreparation(preparation: DatasetPreparationInfo) {
	render(<SimulationPreparation preparation={preparation} />);
}

const progressBar = () => screen.getByRole('progressbar');

describe('SimulationPreparation', () => {
	test('announces the engine start with an animated bar', () => {
		renderPreparation({
			stage: 'initializing',
			fromCache: false,
			completedCount: 0,
			totalCount: 0
		});

		expect(screen.getByText('Initializing simulation engine')).toBeTruthy();
		expect(progressBar().getAttribute('aria-valuenow')).toBeNull();
	});

	test('announces the simulation start with an animated bar', () => {
		renderPreparation({
			stage: 'preparing',
			fromCache: false,
			completedCount: 0,
			totalCount: 6
		});

		expect(screen.getByText('Preparing simulation')).toBeTruthy();
		expect(progressBar().getAttribute('aria-valuenow')).toBeNull();
	});

	test('names the active dataset while loading from cache stays animated', () => {
		renderPreparation({
			stage: 'loading',
			fromCache: true,
			completedCount: 2,
			totalCount: 6,
			activeDataset: 'G4NDL4.7.1',
			overallProgress: 0.5
		});

		expect(screen.getByText('Loading datasets from cache (2/6) — G4NDL4.7.1')).toBeTruthy();
		expect(progressBar().getAttribute('aria-valuenow')).toBeNull();
	});

	test('shows the weighted progress while downloading the datasets', () => {
		renderPreparation({
			stage: 'loading',
			fromCache: false,
			completedCount: 2,
			totalCount: 6,
			activeDataset: 'G4EMLOW8.6.1',
			overallProgress: 0.5
		});

		expect(screen.getByText('Preparing datasets (2/6) — G4EMLOW8.6.1')).toBeTruthy();
		expect(progressBar().getAttribute('aria-valuenow')).toBe('50');
	});

	test('hides the counter until the first dataset is done and stays animated', () => {
		renderPreparation({
			stage: 'loading',
			fromCache: false,
			completedCount: 0,
			totalCount: 6
		});

		expect(screen.getByText('Preparing datasets')).toBeTruthy();
		expect(progressBar().getAttribute('aria-valuenow')).toBeNull();
	});

	test('exposes the visible label to assistive technology', () => {
		renderPreparation({
			stage: 'loading',
			fromCache: false,
			completedCount: 2,
			totalCount: 6,
			activeDataset: 'G4EMLOW8.6.1',
			overallProgress: 0.5
		});

		expect(
			screen.getByRole('progressbar', { name: 'Preparing datasets (2/6) — G4EMLOW8.6.1' })
		).toBeTruthy();
	});
});

describe('SimulationProgress', () => {
	test('labels the running progress bar for assistive technology', () => {
		type Props = Parameters<typeof SimulationProgress>[0];

		render(
			<SimulationProgress
				formatedStartDate='2026-01-01 00:00'
				duration={65_000}
				simulationStatus={
					{
						jobId: 'job-1',
						title: 'Running simulation',
						metadata: { inputType: 'files', platform: 'DIRECT' },
						startTime: '0',
						jobState: StatusState.RUNNING,
						jobTasksStatus: [
							{
								taskId: 1,
								taskState: StatusState.RUNNING,
								requestedPrimaries: 100,
								simulatedPrimaries: 50
							}
						]
					} as unknown as Props['simulationStatus']
				}
			/>
		);

		expect(screen.getByRole('progressbar', { name: 'Simulation progress' })).toBeTruthy();
	});
});
