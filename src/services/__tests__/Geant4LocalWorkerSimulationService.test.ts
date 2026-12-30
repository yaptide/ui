import {
	GEANT4_DATASETS,
	TOTAL_DATASET_SIZE_MB
} from '../../Geant4Worker/Geant4DatasetCacheService';
import type Geant4Worker from '../../Geant4Worker/Geant4Worker';
import { Geant4WorkerDatasetProgress } from '../../Geant4Worker/Geant4WorkerTypes';
import type { PythonConverterContext } from '../../PythonConverter/PythonConverterService';
import { DatasetPreparationInfo, StatusState } from '../../types/ResponseTypes';
import { Geant4DatasetsType } from '../../WrapperApp/components/Simulation/Geant4DatasetDownload';
import type { SimulationSourceType } from '../../WrapperApp/components/Simulation/RunSimulationForm';
import Geant4LocalWorkerSimulationService from '../Geant4LocalWorkerSimulationService';

// Both modules use `import.meta` (web worker creation), which Jest cannot parse.
jest.mock('../../Geant4Worker/Geant4Worker', () => ({
	__esModule: true,
	default: class {}
}));
jest.mock('../../PythonConverter/PythonConverterService', () => ({}));

type FakeWorker = {
	getState: jest.Mock<StatusState, []>;
	getIsInitialized: jest.Mock<boolean, []>;
	pollDatasetProgress: jest.Mock<Promise<Record<string, Geant4WorkerDatasetProgress>>, []>;
};

type JobMetadataOverrides = Partial<{
	phase: 'initializing' | 'loading' | 'preparing';
	datasetType: Geant4DatasetsType;
}>;

const jobId = 'job-1';

describe('getDatasetPreparation', () => {
	let service: Geant4LocalWorkerSimulationService;
	let worker: FakeWorker;

	const prepare = () =>
		(
			service as unknown as {
				getDatasetPreparation(id: string): Promise<DatasetPreparationInfo | undefined>;
			}
		).getDatasetPreparation(jobId);

	const setMetadata = (overrides: JobMetadataOverrides = {}) => {
		service.jobsMetadata[jobId] = {
			title: 'Dataset preparation test',
			inputType: 'files' as SimulationSourceType,
			phase: 'loading',
			datasetType: Geant4DatasetsType.FULL,
			...overrides
		};
	};

	beforeEach(() => {
		service = new Geant4LocalWorkerSimulationService(
			jest.fn() as unknown as PythonConverterContext['convertJSON']
		);

		worker = {
			getState: jest.fn(() => StatusState.PENDING),
			getIsInitialized: jest.fn(() => true),
			pollDatasetProgress: jest.fn()
		};
		service.workers[jobId] = worker as unknown as Geant4Worker;
		setMetadata();
	});

	test('returns nothing once the worker is no longer pending', async () => {
		worker.getState.mockReturnValue(StatusState.RUNNING);

		await expect(prepare()).resolves.toBeUndefined();
		expect(worker.pollDatasetProgress).not.toHaveBeenCalled();
	});

	test('reports the initializing stage before any dataset is touched', async () => {
		setMetadata({ phase: 'initializing' });

		await expect(prepare()).resolves.toEqual({
			stage: 'initializing',
			fromCache: false,
			completedCount: 0,
			totalCount: 0
		});
	});

	test('reports the preparing stage with the full dataset count', async () => {
		setMetadata({ phase: 'preparing' });

		await expect(prepare()).resolves.toMatchObject({
			stage: 'preparing',
			completedCount: 0,
			totalCount: GEANT4_DATASETS.length
		});
	});

	test('does not poll the worker for a partial dataset', async () => {
		setMetadata({ datasetType: Geant4DatasetsType.PARTIAL });

		await expect(prepare()).resolves.toEqual({
			stage: 'loading',
			fromCache: false,
			completedCount: 0,
			totalCount: 0
		});
		expect(worker.pollDatasetProgress).not.toHaveBeenCalled();
	});

	test('weights the per-dataset progress and reports the active dataset', async () => {
		const done = GEANT4_DATASETS[0];
		const active = GEANT4_DATASETS[1];

		worker.pollDatasetProgress.mockResolvedValue({
			[done.name]: { stage: 'done', progress: 1 },
			[active.name]: { stage: 'downloading', progress: 0.5, fromCache: true }
		});

		const preparation = await prepare();

		expect(preparation).toMatchObject({
			stage: 'loading',
			fromCache: true,
			completedCount: 1,
			activeDataset: active.name,
			totalCount: GEANT4_DATASETS.length
		});

		expect(preparation?.overallProgress).toBeCloseTo(
			(done.approximateSizeMB + 0.5 * active.approximateSizeMB) / TOTAL_DATASET_SIZE_MB
		);
	});

	test('keeps the last known progress when the worker stops answering', async () => {
		const dataset = GEANT4_DATASETS[0];

		worker.pollDatasetProgress.mockResolvedValueOnce({
			[dataset.name]: { stage: 'downloading', progress: 0.5, fromCache: true }
		});

		const first = await prepare();

		worker.pollDatasetProgress.mockRejectedValueOnce(new Error('worker terminated'));

		await expect(prepare()).resolves.toEqual(first);
	});

	test('falls back to the base progress when the worker has no data yet', async () => {
		worker.pollDatasetProgress.mockResolvedValue({});

		await expect(prepare()).resolves.toMatchObject({
			stage: 'loading',
			fromCache: false,
			completedCount: 0,
			totalCount: GEANT4_DATASETS.length,
			overallProgress: 0
		});
	});
});
