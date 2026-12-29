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
	SimulationPageFilters,
	SimulatorType
} from '../types/RequestTypes';
import {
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
import {
	computeDurationMs,
	JOB_STATE_SORT_PRIORITY
} from '../WrapperApp/components/Simulation/SimulationList/SimulationListHelpers';
import { Geant4ResultsFileParser } from './Geant4ResultsFileParser';

type JobId = string;

interface JobMetadata {
	title: string;
	inputType: SimulationSourceType;
}

function compareNullableNumber(
	v1: number | undefined,
	v2: number | undefined,
	descending: boolean
): number {
	if (v1 === undefined && v2 === undefined) return 0;
	if (v1 === undefined) return 1;
	if (v2 === undefined) return -1;
	if (v1 === v2) return 0;

	return descending ? v2 - v1 : v1 - v2;
}

function compareNullableString(
	v1: string | undefined,
	v2: string | undefined,
	descending: boolean
): number {
	const s1 = v1?.trim().toLowerCase();
	const s2 = v2?.trim().toLowerCase();

	if (!s1 && !s2) return 0;
	if (!s1) return 1;
	if (!s2) return -1;
	if (s1 === s2) return 0;

	return descending ? (s1 > s2 ? -1 : 1) : s1 < s2 ? -1 : 1;
}

function parseTimestampMs(value?: string): number | undefined {
	if (!value) return undefined;
	const parsed = new Date(value).valueOf();

	return Number.isNaN(parsed) ? undefined : parsed;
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
		this.jobsMetadata[jobId] = { title: title ?? '', inputType };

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
				if (geant4DatasetType && geant4DatasetType === Geant4DatasetsType.FULL) {
					await worker.loadDeps();
				} else {
					await worker.loadDepsLazy();
				}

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
			jobTasksStatus: this.getJobTasksStatus(jobId)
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

	private matchesPageFilters(
		jobId: string,
		worker: Geant4Worker,
		allowedStates: Set<StatusState>,
		filters: SimulationPageFilters | undefined,
		nowMs: number
	): boolean {
		const state = worker.getState() as StatusState;

		if (allowedStates.size > 0 && !allowedStates.has(state)) {
			return false;
		}

		if (!filters) return true;

		if (
			filters.simTypes?.length &&
			!filters.simTypes.some(simType => simType.toLowerCase() === 'geant4')
		) {
			return false;
		}

		if (
			filters.platforms?.length &&
			!filters.platforms.some(platform => platform.toUpperCase() === 'DIRECT')
		) {
			return false;
		}

		const search = filters.search?.trim().toLowerCase();

		if (search) {
			const title = (this.jobsMetadata[jobId]?.title ?? '').toLowerCase();

			if (!title.includes(search) && !jobId.toLowerCase().includes(search)) {
				return false;
			}
		}

		const startTimeStr = worker.getStartTime()?.toString();
		const endTimeStr = worker.getEndTime()?.toString();
		const startMs = parseTimestampMs(startTimeStr);
		const endMs = parseTimestampMs(endTimeStr);

		if (filters.startTimeFrom) {
			const fromMs = parseTimestampMs(filters.startTimeFrom);

			if (fromMs !== undefined && (startMs === undefined || startMs < fromMs)) {
				return false;
			}
		}

		if (filters.startTimeTo) {
			const toMs = parseTimestampMs(filters.startTimeTo);

			if (toMs !== undefined && (startMs === undefined || startMs > toMs)) {
				return false;
			}
		}

		if (filters.endTimeFrom) {
			const fromMs = parseTimestampMs(filters.endTimeFrom);

			if (fromMs !== undefined && (endMs === undefined || endMs < fromMs)) {
				return false;
			}
		}

		if (filters.endTimeTo) {
			const toMs = parseTimestampMs(filters.endTimeTo);

			if (toMs !== undefined && (endMs === undefined || endMs > toMs)) {
				return false;
			}
		}

		if (filters.durationMin !== undefined || filters.durationMax !== undefined) {
			const durationMs = computeDurationMs(startTimeStr, endTimeStr, state, nowMs);

			if (durationMs === undefined) return false;
			const durationSec = durationMs / 1000;

			if (filters.durationMin !== undefined && durationSec < filters.durationMin) {
				return false;
			}

			if (filters.durationMax !== undefined && durationSec > filters.durationMax) {
				return false;
			}
		}

		if (filters.primariesMin !== undefined || filters.primariesMax !== undefined) {
			const primaries = this.numPrimaries[jobId];

			if (primaries === undefined) return false;

			if (filters.primariesMin !== undefined && primaries < filters.primariesMin) {
				return false;
			}

			if (filters.primariesMax !== undefined && primaries > filters.primariesMax) {
				return false;
			}
		}

		return true;
	}

	private getSortedWorkersEntries(
		entries: [string, Geant4Worker][],
		orderType: OrderType,
		orderBy: OrderBy,
		nowMs: number
	): [string, Geant4Worker][] {
		const descending = orderType === OrderType.DESCEND;

		return [...entries].sort(([id1, w1], [id2, w2]) => {
			let cmp = 0;

			switch (orderBy) {
				case OrderBy.START_TIME:
					cmp = compareNullableNumber(
						parseTimestampMs(w1.getStartTime()?.toString()),
						parseTimestampMs(w2.getStartTime()?.toString()),
						descending
					);

					break;
				case OrderBy.END_TIME:
					cmp = compareNullableNumber(
						parseTimestampMs(w1.getEndTime()?.toString()),
						parseTimestampMs(w2.getEndTime()?.toString()),
						descending
					);

					break;
				case OrderBy.TITLE:
					cmp = compareNullableString(
						this.jobsMetadata[id1]?.title,
						this.jobsMetadata[id2]?.title,
						descending
					);

					break;
				case OrderBy.SIM_TYPE:
					cmp = compareNullableString('Geant4', 'Geant4', descending);

					break;
				case OrderBy.PLATFORM:
					cmp = compareNullableString('DIRECT', 'DIRECT', descending);

					break;

				case OrderBy.JOB_STATE: {
					const r1 = JOB_STATE_SORT_PRIORITY[w1.getState() ?? ''] ?? 99;
					const r2 = JOB_STATE_SORT_PRIORITY[w2.getState() ?? ''] ?? 99;

					cmp = descending ? r2 - r1 : r1 - r2;

					break;
				}

				case OrderBy.DURATION: {
					const d1 = computeDurationMs(
						w1.getStartTime()?.toString(),
						w1.getEndTime()?.toString(),
						w1.getState() as StatusState,
						nowMs
					);

					const d2 = computeDurationMs(
						w2.getStartTime()?.toString(),
						w2.getEndTime()?.toString(),
						w2.getState() as StatusState,
						nowMs
					);

					cmp = compareNullableNumber(d1, d2, descending);

					break;
				}

				case OrderBy.PRIMARIES:
					cmp = compareNullableNumber(
						this.numPrimaries[id1],
						this.numPrimaries[id2],
						descending
					);

					break;
				default:
					cmp = 0;
			}

			if (cmp !== 0) return cmp;

			const startTie = compareNullableNumber(
				parseTimestampMs(w1.getStartTime()?.toString()),
				parseTimestampMs(w2.getStartTime()?.toString()),
				true
			);

			if (startTie !== 0) return startTie;

			return compareNullableString(id1, id2, true);
		});
	}

	async getPageContents(
		pageIdx: number,
		pageSize: number,
		orderType: OrderType,
		orderBy: OrderBy,
		jobState: StatusState[],
		signal?: AbortSignal | undefined,
		filters?: SimulationPageFilters
	): Promise<ResponseGetPageContents> {
		const nowMs = Date.now();
		const allowedStates = new Set(jobState);
		const filteredWorkersEntries = Object.entries(this.workers).filter(([jobId, worker]) =>
			this.matchesPageFilters(jobId, worker, allowedStates, filters, nowMs)
		);

		const sortedWorkersEntries = this.getSortedWorkersEntries(
			filteredWorkersEntries,
			orderType,
			orderBy,
			nowMs
		);

		const paginatedWorkersEntries = sortedWorkersEntries.slice(
			pageSize * (pageIdx - 1),
			pageSize * pageIdx
		);

		return {
			pageCount: Math.ceil(sortedWorkersEntries.length / pageSize),
			simulationsCount: sortedWorkersEntries.length,
			simulations: paginatedWorkersEntries.map(([jobId, worker]) => ({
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
				jobTasksStatus: this.getJobTasksStatus(jobId)
			})),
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

		return workersEntries.map(([jobId, worker]) => {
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
				jobTasksStatus: this.getJobTasksStatus(jobId)
			} as JobStatusData;

			if (worker.getState() === StatusState.COMPLETED) {
				this.responseCache.pageStatus[jobId] = response;

				if (cache) beforeCacheWrite?.(jobId, response);
			}

			return response;
		});
	}

	cancelJob(info: SimulationInfo, signal?: AbortSignal | undefined): Promise<void> {
		const { jobId } = info;

		if (this.workers.hasOwnProperty(jobId)) {
			this.workers[jobId].cancel();
		}

		return Promise.resolve();
	}
}
