import { GEANT4_DATASETS, TOTAL_DATASET_SIZE_MB } from '../Geant4Worker/Geant4DatasetCacheService';
import Geant4Worker from '../Geant4Worker/Geant4Worker';
import { Estimator, Page1D, Page2D } from '../JsRoot/GraphData';
import { PythonConverterContext } from '../PythonConverter/PythonConverterService';
import { EditorJson } from '../ThreeEditor/js/EditorJson';
import {
	isEditorJson,
	JobInputs,
	JobLogs,
	JobResults,
	OrderBy,
	OrderType,
	RequestGetJobInputs,
	RequestGetJobLogs,
	RequestGetJobResult,
	RequestGetJobResults,
	RequestGetJobStatus,
	RequestGetPageStatus,
	RequestPostJob,
	SimulatorType
} from '../types/RequestTypes';
import {
	DatasetPreparationInfo,
	EstimatorItem,
	Geant4InputFilesNames,
	InputFilesRecord,
	JobStatusData,
	ResponseGetPageContents,
	ResponsePostJob,
	SimulationInfo,
	StatusState,
	TaskUnknownStatus
} from '../types/ResponseTypes';
import { FullSimulationData, SimulationService } from '../types/SimulationService';
import { Geant4DatasetsType } from '../WrapperApp/components/Simulation/Geant4DatasetDownload';
import { SimulationSourceType } from '../WrapperApp/components/Simulation/RunSimulationForm';
import { Geant4ResultsFileParser } from './Geant4ResultsFileParser';

type JobId = string;

interface JobMetadata {
	title: string;
	inputType: SimulationSourceType;
	phase: 'initializing' | 'loading' | 'preparing';
	datasetType?: Geant4DatasetsType;
	lastPreparation?: DatasetPreparationInfo;
}

export default class Geant4LocalWorkerSimulationService implements SimulationService {
	convertJSON: PythonConverterContext['convertJSON'];
	workers: Record<JobId, Geant4Worker>;
	inputFiles: Record<JobId, Record<string, string>>;
	estimators: Record<JobId, EstimatorItem[]>;
	resultsForEstimators: Record<JobId, Record<string, Estimator>>;
	jobsEditorJson: Record<JobId, EditorJson>;
	jobsMetadata: Record<JobId, JobMetadata>;
	numPrimaries: Record<JobId, number>;

	responseCache: Record<
		'jobInputs' | 'jobStatusData' | 'jobResults' | 'estimatorsPages' | 'pageStatus',
		Record<JobId, any>
	>;

	constructor(convertJSON: PythonConverterContext['convertJSON']) {
		this.convertJSON = convertJSON;
		this.workers = {};
		this.inputFiles = {};
		this.estimators = {};
		this.resultsForEstimators = {};
		this.jobsEditorJson = {};
		this.jobsMetadata = {};
		this.responseCache = {
			jobInputs: {},
			jobStatusData: {},
			jobResults: {},
			estimatorsPages: {},
			pageStatus: {}
		};
		this.numPrimaries = {};
	}

	async helloWorld(signal?: AbortSignal): Promise<boolean> {
		return Promise.resolve(true);
	}

	async postJob(...args: RequestPostJob): Promise<ResponsePostJob> {
		let [
			simData,
			inputType,
			_runType,
			_ntasks,
			_simType,
			title,
			_batchOptions,
			geant4DatasetType,
			_signal
		] = args;

		if (title === undefined && isEditorJson(simData)) {
			title = simData.project.title;
		}

		const jobId = crypto.randomUUID();

		if (inputType === 'editor') {
			this.jobsEditorJson[jobId] = simData as EditorJson;
			simData = Object.fromEntries(
				(await this.convertJSON(simData as EditorJson, SimulatorType.GEANT4)).entries()
			);
		}

		const worker = new Geant4Worker();
		this.workers[jobId] = worker;
		this.jobsMetadata[jobId] = {
			title: title ?? '',
			inputType,
			phase: 'initializing',
			datasetType: geant4DatasetType
		};

		this.inputFiles[jobId] = {
			// @ts-ignore
			'geometry.gdml': simData['geometry.gdml'],
			// @ts-ignore
			'run.mac': simData['run.mac']
		};

		// To find out number of primaries for both editor JSON and input files
		// we search the /run/beamOn command in macro file, which is either passed directly,
		// or generated from the editor JSON
		const rawNumPrimaries = this.inputFiles[jobId]['run.mac']
			.split('\n')
			.find(l => l.startsWith('/run/beamOn'))
			?.split(' ')[1];
		this.numPrimaries[jobId] = rawNumPrimaries ? parseInt(rawNumPrimaries, 10) : 0;

		worker
			.init()
			.then(async () => {
				this.jobsMetadata[jobId].phase = 'loading';

				if (geant4DatasetType && geant4DatasetType === Geant4DatasetsType.FULL) {
					await worker.loadDeps();
				} else {
					await worker.loadDepsLazy();
				}

				this.jobsMetadata[jobId].phase = 'preparing';

				// @ts-ignore
				await worker.includeFile('geometry.gdml', simData['geometry.gdml']);
				// @ts-ignore
				await worker.includeFile('run.mac', simData['run.mac']);

				worker.start();
			})
			.catch(() => undefined);

		return { jobId, message: '' };
	}

	async getJobInputs(...args: RequestGetJobInputs): Promise<JobInputs | undefined> {
		const [info, signal, cache = true, beforeCacheWrite] = args;

		if (this.responseCache.jobInputs.hasOwnProperty(info.jobId)) {
			return this.responseCache.jobInputs[info.jobId];
		}

		if (!this.inputFiles.hasOwnProperty(info.jobId)) {
			return undefined;
		}

		this.responseCache.jobInputs[info.jobId] = {
			jobId: info.jobId,
			input: {
				inputType: this.jobsMetadata[info.jobId].inputType,
				inputFiles: this.inputFiles[info.jobId] as InputFilesRecord<
					Geant4InputFilesNames,
					''
				>,
				...{ inputJson: this.jobsEditorJson[info.jobId] } // add iff exists
			},
			message: ''
		} as JobInputs;

		if (cache) beforeCacheWrite?.(info.jobId, this.responseCache.jobInputs[info.jobId]);

		return this.responseCache.jobInputs[info.jobId];
	}

	private getJobTasksStatus(jobId: string): TaskUnknownStatus[] {
		const worker = this.workers[jobId];
		const requestedPrimaries = this.numPrimaries[jobId] ?? 0;
		const workerState = worker.getState();
		const taskState =
			workerState === StatusState.PENDING ||
			workerState === StatusState.RUNNING ||
			workerState === StatusState.FAILED ||
			workerState === StatusState.COMPLETED
				? workerState
				: undefined;

		const simulatedPrimaries =
			workerState === StatusState.COMPLETED
				? requestedPrimaries
				: worker.getSimulatedPrimaries();

		return [
			{
				taskId: 1,
				taskState,
				requestedPrimaries,
				simulatedPrimaries,
				startTime: worker.getStartTime().toString(),
				endTime: worker.getEndTime()?.toString()
			}
		];
	}

	private async getDatasetPreparation(
		jobId: string
	): Promise<DatasetPreparationInfo | undefined> {
		const worker = this.workers[jobId];
		const metadata = this.jobsMetadata[jobId];

		if (!worker || !metadata || worker.getState() !== StatusState.PENDING) {
			return undefined;
		}

		const isFullDataset = metadata.datasetType === Geant4DatasetsType.FULL;
		const totalCount = isFullDataset ? GEANT4_DATASETS.length : 0;

		const remember = (preparation: DatasetPreparationInfo): DatasetPreparationInfo => {
			metadata.lastPreparation = preparation;

			return preparation;
		};

		if (metadata.phase === 'initializing') {
			return {
				stage: 'initializing',
				fromCache: false,
				completedCount: 0,
				totalCount: 0
			};
		}

		if (metadata.phase === 'preparing') {
			return {
				stage: 'preparing',
				fromCache: false,
				completedCount: 0,
				totalCount
			};
		}

		const base: DatasetPreparationInfo = {
			stage: 'loading',
			fromCache: false,
			completedCount: 0,
			totalCount
		};

		if (!isFullDataset || !worker.getIsInitialized()) {
			return remember(base);
		}

		try {
			const progress = await worker.pollDatasetProgress();

			if (!progress) {
				return remember(base);
			}

			let completedCount = 0;
			let activeDataset: string | undefined;
			let activeDatasetFromCache = false;
			let weightedProgress = 0;

			for (const dataset of GEANT4_DATASETS) {
				const entry = progress[dataset.name];

				if (!entry) {
					continue;
				}

				if (entry.stage === 'done') {
					completedCount += 1;
				} else if (!activeDataset) {
					activeDataset = dataset.name;
					activeDatasetFromCache = entry.fromCache ?? false;
				}

				weightedProgress += entry.progress * dataset.approximateSizeMB;
			}

			return remember({
				...base,
				fromCache: activeDatasetFromCache,
				completedCount,
				activeDataset,
				overallProgress:
					TOTAL_DATASET_SIZE_MB > 0 ? weightedProgress / TOTAL_DATASET_SIZE_MB : undefined
			});
		} catch {
			// Timeout or a terminated worker: show the last known progress so
			// the bar does not fall back to zero and a single busy worker does
			// not stall the refresh of all the other cards.
			return metadata.lastPreparation ?? base;
		}
	}

	async getJobStatus(...args: RequestGetJobStatus): Promise<JobStatusData | undefined> {
		const [info, cache = true, beforeCacheWrite, signal] = args;
		const { jobId } = info;

		if (cache && this.responseCache.jobStatusData.hasOwnProperty(info.jobId)) {
			return this.responseCache.jobStatusData[info.jobId];
		}

		if (!this.workers.hasOwnProperty(info.jobId)) {
			return undefined;
		}

		const workerState = this.workers[jobId].getState();
		const statusData = {
			jobId,
			title: this.jobsMetadata[jobId]?.title,
			startTime: this.workers[jobId].getStartTime().toString(),
			endTime: this.workers[jobId].getEndTime()?.toString(),
			metadata: {
				inputType: this.jobsMetadata[jobId].inputType,
				simType: 'Geant4',
				server: '',
				platform: 'DIRECT'
			},
			jobState: workerState,
			jobTasksStatus: this.getJobTasksStatus(jobId),
			datasetPreparation: await this.getDatasetPreparation(jobId)
		} as JobStatusData;

		if (
			workerState === StatusState.COMPLETED ||
			workerState === StatusState.FAILED ||
			workerState === StatusState.CANCELED
		) {
			this.responseCache.jobStatusData[info.jobId] = statusData;

			if (cache) beforeCacheWrite?.(jobId, statusData);
		}

		return statusData;
	}

	async getJobLogs(...args: RequestGetJobLogs): Promise<JobLogs | undefined> {
		const [info, signal, cache, beforeCacheWrite] = args;
		const { jobId } = info;

		if (!this.workers.hasOwnProperty(info.jobId)) {
			return undefined;
		}

		return {
			jobId,
			logfiles: {},
			message: ''
		};
	}

	async hydrateResults(jobId: string) {
		// This method may experience race conditions with accessing and terminating the worker
		// See below for the try catch block that handles it
		if (
			!this.workers.hasOwnProperty(jobId) ||
			this.workers[jobId].getState() !== StatusState.COMPLETED ||
			this.resultsForEstimators.hasOwnProperty(jobId)
		) {
			return;
		}

		let fileNames: string[] = [];
		this.inputFiles[jobId]['run.mac'].split('\n').forEach(line => {
			if (line.startsWith('/score/dumpQuantityToFile')) {
				fileNames.push(line.split(' ').at(-1)!);
			}
		});

		let fileContents: string[];

		try {
			fileContents = await Promise.all(
				fileNames.map(fileName => this.workers[jobId].fetchResultsFile(fileName))
			);
		} catch {
			// Worker failed
			// could be because other hydration call finished, and it got destroyed
			// - then the hydration has already completed, and we can gracefully exit
			// or, it could have failed unexpectedly - then we log the fact to the console
			if (!this.resultsForEstimators.hasOwnProperty(jobId)) {
				console.warn(`Results hydration failed for ${jobId}`);
			}

			return;
		}

		const parser = new Geant4ResultsFileParser(
			this.numPrimaries[jobId] || 1,
			this.inputFiles[jobId]['run.mac'],
			this.jobsEditorJson[jobId]
		);

		const parsedContents = fileContents
			.map(file => (file ? parser.parseResultFile(file) : undefined))
			.filter(v => !!v);

		const estimatorsNames = new Set(parsedContents.map(c => c?.metadata.meshName))
			.values()
			.toArray();

		const estimatorsMetadata: { [k: string]: EstimatorItem } = Object.fromEntries(
			estimatorsNames.map(name => [name, { name, pagesMetadata: [] }])
		);

		const resultsPerEstimator: { [k: string]: Estimator } = Object.fromEntries(
			estimatorsNames.map(name => [name, { name, pages: [] }])
		);

		for (const content of parsedContents) {
			estimatorsMetadata[content.metadata.meshName].pagesMetadata.push({
				pageDimension: content.metadata.dimensions,
				pageName: content.metadata.scorerName,
				pageNumber: estimatorsMetadata[content?.metadata.meshName].pagesMetadata.length
			});

			resultsPerEstimator[content.metadata.meshName].pages.push(content.results);
		}

		this.estimators[jobId] = Object.values(estimatorsMetadata);
		this.resultsForEstimators[jobId] = resultsPerEstimator;

		this.workers[jobId].markSafeForTermination();
	}

	async getJobResults(...args: RequestGetJobResults): Promise<JobResults | undefined> {
		const [info, signal, cache = true, beforeCacheWrite] = args;
		const { jobId } = info;

		if (this.responseCache.jobResults.hasOwnProperty(jobId)) {
			return this.responseCache.jobResults[jobId];
		}

		if (!this.workers.hasOwnProperty(info.jobId)) {
			return undefined;
		}

		let estimators: Estimator[] = [];

		if (
			this.workers.hasOwnProperty(jobId) &&
			this.workers[jobId].getState() === StatusState.COMPLETED
		) {
			if (!this.estimators.hasOwnProperty(jobId)) {
				await this.hydrateResults(jobId);
			}

			estimators = [...Object.values(this.resultsForEstimators[jobId])];
		}

		const results = {
			jobId,
			estimators,
			message: ''
		};

		if (estimators.length > 0) {
			this.responseCache.jobResults[jobId] = results;

			if (cache) beforeCacheWrite?.(jobId, results);
		}

		return results;
	}

	async getEstimatorsPages(...args: RequestGetJobResult): Promise<JobResults | undefined> {
		const [info, signal, cache = true, beforeCacheWrite] = args;
		const { jobId, estimatorName, pageNumbers } = info;

		if (this.responseCache.estimatorsPages.hasOwnProperty(jobId)) {
			return this.responseCache.estimatorsPages[jobId];
		}

		if (!this.workers.hasOwnProperty(info.jobId)) {
			return undefined;
		}

		let estimators: Estimator[] = [];

		if (
			this.workers.hasOwnProperty(jobId) &&
			this.workers[jobId].getState() === StatusState.COMPLETED
		) {
			if (!this.estimators.hasOwnProperty(jobId)) {
				await this.hydrateResults(jobId);
			}

			estimators = [...Object.values(this.resultsForEstimators[jobId])];
		}

		const results = {
			jobId,
			estimators,
			message: ''
		};

		if (estimators.length > 0) {
			this.responseCache.estimatorsPages[jobId] = results;

			if (cache) beforeCacheWrite?.(jobId, results);
		}

		return results;
	}

	async getFullSimulationData(
		jobStatus: JobStatusData,
		signal: AbortSignal,
		cache: boolean,
		givenEstimatorName: string
	): Promise<FullSimulationData | undefined> {
		const { jobId } = jobStatus;

		if (!this.workers.hasOwnProperty(jobId)) {
			return undefined;
		}

		let estimators: Estimator[] = [];

		if (
			this.workers.hasOwnProperty(jobId) &&
			this.workers[jobId].getState() === StatusState.COMPLETED
		) {
			if (!this.estimators.hasOwnProperty(jobId)) {
				await this.hydrateResults(jobId);
			}

			estimators = [...Object.values(this.resultsForEstimators[jobId])];
		}

		return {
			jobId,
			title: this.jobsMetadata[jobId]?.title,
			startTime: this.workers[jobId].getStartTime().toString(),
			endTime: this.workers[jobId].getEndTime()?.toString(),
			metadata: {
				inputType: this.jobsMetadata[jobId].inputType,
				simType: 'Geant4',
				server: '',
				platform: 'DIRECT'
			},
			jobTasksStatus: this.getJobTasksStatus(jobId),
			input: {
				inputType: this.jobsMetadata[jobId].inputType,
				inputFiles: this.inputFiles[jobId] as InputFilesRecord<Geant4InputFilesNames, ''>,
				...(this.jobsEditorJson[jobId] && { inputJson: this.jobsEditorJson[jobId] }) // add iff exists
			},
			estimators
		};
	}

	private compareString(s1: string, s2: string, descending = true): number {
		if (descending) {
			return s1 <= s2 ? (s1 === s2 ? 0 : -1) : 1;
		}

		return s1 >= s2 ? (s1 === s2 ? 0 : -1) : 1;
	}

	private getSortedWorkersEntries(
		orderType: OrderType,
		orderBy: OrderBy
	): [string, Geant4Worker][] {
		const getOrderByFn = orderBy === 'start_time' ? 'getStartTime' : 'getEndTime';

		return Object.entries(this.workers).sort((w1, w2) => {
			if (w1[1] === undefined && w2[1] === undefined) {
				return this.compareString(w1[0], w2[0], orderType === 'descend');
			}

			return this.compareString(
				w1[1][getOrderByFn]?.() ?? '',
				w2[1][getOrderByFn]?.() ?? '',
				orderType === 'descend'
			);
		});
	}

	async getPageContents(
		pageIdx: number,
		pageSize: number,
		orderType: OrderType,
		orderBy: OrderBy,
		jobState: StatusState[],
		signal?: AbortSignal | undefined
	): Promise<ResponseGetPageContents> {
		const workersEntries = this.getSortedWorkersEntries(orderType, orderBy);
		const allowedStates = new Set(jobState);
		const filteredWorkersEntries = workersEntries.filter(([, w]) => {
			return allowedStates.has(w.getState() as StatusState);
		});

		const paginatedWorkersEntries = filteredWorkersEntries.slice(
			pageSize * (pageIdx - 1),
			pageSize * pageIdx
		);

		const simulations = await Promise.all(
			paginatedWorkersEntries.map(async ([jobId, worker]): Promise<JobStatusData> => ({
				jobId,
				title: this.jobsMetadata[jobId]?.title,
				startTime: worker.getStartTime().toString(),
				endTime: worker.getEndTime()?.toString(),
				metadata: {
					inputType: this.jobsMetadata[jobId].inputType,
					simType: 'Geant4',
					server: '',
					platform: 'DIRECT'
				},
				jobState: worker.getState(),
				jobTasksStatus: this.getJobTasksStatus(jobId),
				datasetPreparation: await this.getDatasetPreparation(jobId)
			}))
		);

		return {
			pageCount: Math.ceil(filteredWorkersEntries.length / pageSize),
			simulationsCount: filteredWorkersEntries.length,
			simulations,
			message: ''
		};
	}

	async getPageStatus(...args: RequestGetPageStatus): Promise<JobStatusData[] | undefined> {
		const [infoList, cache = true, beforeCacheWrite, signal] = args;

		// IMPORTANT: infoList comes with some order of items that should be kept unchanged
		const workersEntries: [string, Geant4Worker][] = infoList
			.map(info =>
				this.workers.hasOwnProperty(info.jobId)
					? [info.jobId, this.workers[info.jobId]]
					: undefined
			)
			.filter(Boolean);

		return Promise.all(
			workersEntries.map(async ([jobId, worker]) => {
				if (this.responseCache.pageStatus.hasOwnProperty(jobId)) {
					return this.responseCache.pageStatus[jobId];
				}

				const response = {
					jobId,
					title: this.jobsMetadata[jobId]?.title,
					startTime: worker.getStartTime().toString(),
					endTime: worker.getEndTime()?.toString(),
					metadata: {
						inputType: this.jobsMetadata[jobId].inputType,
						simType: 'Geant4',
						server: '',
						platform: 'DIRECT'
					},
					jobState: worker.getState(),
					jobTasksStatus: this.getJobTasksStatus(jobId),
					datasetPreparation: await this.getDatasetPreparation(jobId)
				} as JobStatusData;

				if (worker.getState() === StatusState.COMPLETED) {
					this.responseCache.pageStatus[jobId] = response;

					if (cache) beforeCacheWrite?.(jobId, response);
				}

				return response;
			})
		);
	}

	cancelJob(info: SimulationInfo, signal?: AbortSignal | undefined): Promise<void> {
		const { jobId } = info;

		if (this.workers.hasOwnProperty(jobId)) {
			this.workers[jobId].cancel();
		}

		return Promise.resolve();
	}
}
