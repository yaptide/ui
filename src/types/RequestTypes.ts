import { Estimator } from '../JsRoot/GraphData';
import { EditorJson } from '../ThreeEditor/js/EditorJson';
import { Geant4DatasetsType } from '../WrapperApp/components/Simulation/Geant4DatasetDownload';
import {
	SimulationRunType,
	SimulationSourceType
} from '../WrapperApp/components/Simulation/RunSimulationForm';
import {
	JobStatusData,
	ResponseGetJobInputs,
	ResponseGetJobLogs,
	ResponseGetJobResults,
	SimulationInfo,
	SimulationInputFiles,
	StatusState
} from './ResponseTypes';
import { Flatten } from './TypeTransformUtil';

/* ------------Utility types------------ */
export enum OrderType {
	ASCEND = 'ascend',
	DESCEND = 'descend'
}

export enum OrderBy {
	START_TIME = 'start_time',
	END_TIME = 'end_time',
	TITLE = 'title',
	SIM_TYPE = 'sim_type',
	PLATFORM = 'platform',
	JOB_STATE = 'job_state',
	DURATION = 'duration',
	PRIMARIES = 'primaries'
}

export interface SimulationPageFilters {
	simTypes?: string[];
	platforms?: string[];
	search?: string;
	startTimeFrom?: string;
	startTimeTo?: string;
	endTimeFrom?: string;
	endTimeTo?: string;
	durationMin?: number;
	durationMax?: number;
	primariesMin?: number;
	primariesMax?: number;
}

export enum SimulatorType {
	COMMON = 'common',
	SHIELDHIT = 'shieldhit',
	FLUKA = 'fluka',
	GEANT4 = 'geant4'
	// Topas is not supported in current version of yaptide
	// TOPAS = 'topas',
}

export type SimulationFetchSource = 'remote' | 'local';

export const SimulatorNames = new Map<SimulatorType, string>([
	[SimulatorType.SHIELDHIT, 'SHIELD-HIT12A'],
	[SimulatorType.FLUKA, 'Fluka'],
	[SimulatorType.GEANT4, 'Geant4']
]);

export interface SimulatorExamples {
	[key: string]: string;
}

export type RequestParam = [signal?: AbortSignal];

/* ------------------------------------ */
type InputDataParam = [
	simData: EditorJson | Partial<SimulationInputFiles>,
	inputType: SimulationSourceType,
	runType: SimulationRunType,
	ntasks?: number,
	simType?: string,
	title?: string,
	batchOptions?: {
		clusterName?: string;
		arrayOptions?: Record<string, string>;
		arrayHeader?: string;
		collectOptions?: Record<string, string>;
		collectHeader?: string;
	},
	geant4DatasetType?: Geant4DatasetsType
];

type LoginParams = [username: string, password: string];

type CachedDataParams<T> = [cache?: boolean, beforeCacheWrite?: (id: string, response: T) => void];

type PageParams = [
	pageIdx: number,
	pageSize: number,
	orderType: OrderType,
	orderBy: OrderBy,
	jobState: StatusState[]
];

type SimInfoParam = [info: SimulationInfo];
type SimInfoArrayParam = [infoList: Array<SimulationInfo>];

type InputConvertParam = [simData: EditorJson];

export type JobLogs = {
	jobId: string;
} & ResponseGetJobLogs;

export type JobInputs = {
	jobId: string;
} & ResponseGetJobInputs;

export type JobResults = {
	jobId: string;
} & ResponseGetJobResults;

export type SpecificEstimator = {
	jobId: string;
	estimators: Estimator[];
	message: string;
};

/* ------------------------------------ */
// Types for request functions
export type RequestAuthLogin = LoginParams;

export type RequestAuthLogout = [];

export type RequestAuthRefresh = [];

export type RequestAuthStatus = [];

export type RequestShConvert = Flatten<[InputConvertParam, RequestParam]>;

export type RequestTopasConvert = Flatten<[InputConvertParam, RequestParam]>;

export type RequestPostJob = Flatten<[InputDataParam, RequestParam]>;

export const isEditorJson = (data: any): data is EditorJson => {
	return !!(data && data.metadata && data.metadata.type === 'Editor');
};

export type RequestCancelJob = Flatten<[SimInfoParam, RequestParam]>;

export type RequestGetPageContents = Flatten<
	[PageParams, RequestParam, [filters?: SimulationPageFilters]]
>;

export type RequestGetPageStatus = Flatten<
	[SimInfoArrayParam, CachedDataParams<JobStatusData>, RequestParam]
>;

export type RequestGetJobStatus = Flatten<
	[SimInfoParam, CachedDataParams<JobStatusData>, RequestParam]
>;

export type RequestGetJobLogs = Flatten<
	[[{ jobId: string }], RequestParam, CachedDataParams<JobLogs>]
>;

export type RequestGetJobInputs = Flatten<
	[[{ jobId: string }], RequestParam, CachedDataParams<JobInputs>]
>;

export type RequestGetJobResults = Flatten<
	[[{ jobId: string }], RequestParam, CachedDataParams<JobResults>]
>;

export type RequestGetJobResult = Flatten<
	[
		[{ jobId: string; estimatorName: string; pageNumbers: number[] }],
		RequestParam,
		CachedDataParams<JobResults>
	]
>;

/* ------------------------------------ */
