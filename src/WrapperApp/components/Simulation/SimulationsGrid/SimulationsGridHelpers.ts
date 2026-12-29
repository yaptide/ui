import { ChangeEvent, useCallback, useMemo, useRef, useState } from 'react';

import { isFullSimulationData } from '../../../../services/LoaderService';
import { OrderBy, OrderType, SimulationPageFilters } from '../../../../types/RequestTypes';
import {
	currentJobStatusData,
	JobStatusData,
	SimulationInfo,
	SimulationInputFiles,
	StatusState
} from '../../../../types/ResponseTypes';
import { FullSimulationData } from '../../../../types/SimulationService';
import {
	buildPageFiltersFromQueryState,
	DEFAULT_SIMULATION_QUERY_STATE,
	resetSimulationFilters,
	SimulationListQueryState,
	STATUS_FILTER_TO_STATES
} from '../SimulationList/SimulationListHelpers';
import { PageNavigationProps, PageParamProps } from '../SimulationPanelBar';
import {
	PageState,
	SimulationConfig,
	SimulationHandlers,
	SimulationsFilterBarProps,
	SimulationState
} from './SimulationsGridTypes';

const SimulationsGridHelpers = (
	config: SimulationConfig,
	handlers: SimulationHandlers,
	state: SimulationState,
	externalQueryState?: SimulationListQueryState,
	setExternalQueryState?: React.Dispatch<React.SetStateAction<SimulationListQueryState>>
) => {
	const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
	const currentJobId = useRef<string>('');
	const { controller, trackedId, isBackendAlive, statusStates } = config;
	const { getPageContents, getPageStatus, getJobStatus, getFullSimulationData, cancelJob } =
		handlers;

	const {
		simulationInfo,
		simulationsStatusData,
		setSimulationInfo,
		setSimulationsStatusData,
		setResultsSimulationData,
		setLocalResultsSimulationData,
		goToResults,
		setInputFiles,
		setShowInputFilesEditor
	} = state;

	const [localQueryState, setLocalQueryState] = useState<SimulationListQueryState>(
		DEFAULT_SIMULATION_QUERY_STATE
	);
	const queryState = externalQueryState ?? localQueryState;
	const setQueryState = setExternalQueryState ?? setLocalQueryState;
	const { orderType, orderBy, pageSize } = queryState;
	const pageFilters = useMemo(() => buildPageFiltersFromQueryState(queryState), [queryState]);

	const [pageIdx, setPageIdx] = useState(1);
	const [pageCount, setPageCount] = useState(1);
	const [simulationsCount, setSimulationsCount] = useState<number | undefined>(undefined);

	const updateSimulationInfo = useCallback(
		() =>
			getPageContents(
				pageIdx,
				pageSize,
				orderType,
				orderBy,
				statusStates,
				controller.signal,
				pageFilters
			)
				.then(results => {
					const { simulations, pageCount, simulationsCount } = results;
					setSimulationInfo([...simulations]);
					setPageCount(pageCount);
					setSimulationsCount(simulationsCount);

					if (simulations.length === 0) {
						setSimulationsStatusData([]);
					}
				})
				.catch(),
		[
			getPageContents,
			orderType,
			orderBy,
			pageIdx,
			pageSize,
			statusStates,
			controller.signal,
			pageFilters,
			setSimulationInfo,
			setPageCount,
			setSimulationsStatusData
		]
	);

	const handleBeforeCacheWrite = useCallback(
		async (id: string, response: JobStatusData) => {
			if (
				id === trackedId &&
				currentJobStatusData[StatusState.COMPLETED](response) &&
				!runFinishShown.has(id)
			) {
				runFinishShown.add(id);
				const fullData = await getFullSimulationData(response, controller.signal);
				setResultsSimulationData(
					fullData ? { source: 'onRunFinish', data: fullData } : undefined
				);
			}
		},
		[controller.signal, getFullSimulationData, setResultsSimulationData, trackedId]
	);

	const updateSimulationData = useCallback(
		() =>
			// a tab nobody looks at does not poll; the next tick after it is shown again catches up
			document.hidden
				? Promise.resolve()
				: getPageStatus(
						simulationInfo,
						true,
						handleBeforeCacheWrite,
						controller.signal
					).then(s => {
						setSimulationsStatusData([...(s ?? [])]);
					}),
		[
			getPageStatus,
			simulationInfo,
			handleBeforeCacheWrite,
			controller.signal,
			setSimulationsStatusData
		]
	);

	const updateSpecificSimulationData = useCallback(
		async (jobId: string) => {
			const info = simulationInfo.find(s => s.jobId === jobId);

			if (!info) return Promise.resolve();

			return getJobStatus(info, false, handleBeforeCacheWrite, controller.signal).then(s => {
				s &&
					setSimulationsStatusData(prev => {
						if (!prev) return [s];
						const index = prev.findIndex(s => s.jobId === jobId);
						prev[index] = s;

						return [...prev];
					});
			});
		},
		[
			simulationInfo,
			getJobStatus,
			handleBeforeCacheWrite,
			controller.signal,
			setSimulationsStatusData
		]
	);

	const simulationDataInterval = useMemo(() => {
		if (!isBackendAlive) return undefined;

		const allSettled = simulationsStatusData?.every(
			s =>
				currentJobStatusData[StatusState.COMPLETED](s) ||
				currentJobStatusData[StatusState.FAILED](s) ||
				currentJobStatusData[StatusState.CANCELED](s)
		);

		if (allSettled) return 10000;

		return 1500;
	}, [isBackendAlive, simulationsStatusData]);

	const handleLoadResults = async (
		taskId: string | null,
		simulation: FullSimulationData | SimulationInfo
	) => {
		if (taskId === null) return goToResults?.call(null);

		if (currentJobStatusData[StatusState.COMPLETED](simulation)) {
			const fullData = isFullSimulationData(simulation)
				? (simulation as unknown as FullSimulationData)
				: await getFullSimulationData(simulation, controller.signal);
			setResultsSimulationData(fullData ? { source: 'onSelect', data: fullData } : undefined);
		}
	};

	const handleShowInputFiles = (inputFiles?: SimulationInputFiles, title?: string) => {
		setShowInputFilesEditor(true);
		setInputFiles(inputFiles, title);
	};

	const refreshPage = useCallback(
		(
			newPageIdx: number = pageIdx,
			newPageSize: number = pageSize,
			newOrderType: OrderType = orderType,
			newOrderBy: OrderBy = orderBy,
			newStatusStates: StatusState[] = statusStates,
			newFilters: SimulationPageFilters = pageFilters
		) =>
			getPageContents(
				newPageIdx,
				newPageSize,
				newOrderType,
				newOrderBy,
				newStatusStates,
				controller.signal,
				newFilters
			)
				.then(({ simulations, pageCount, simulationsCount }) => {
					setSimulationInfo([...simulations]);
					setPageCount(pageCount);
					setSimulationsCount(simulationsCount);

					if (simulations.length === 0) {
						setSimulationsStatusData([]);
					}
				})
				.catch(e => console.error(e)),
		[
			pageIdx,
			pageSize,
			orderType,
			orderBy,
			statusStates,
			pageFilters,
			getPageContents,
			controller.signal,
			setSimulationInfo,
			setSimulationsStatusData
		]
	);

	const autoRefreshPage = useCallback(
		(pageState: Partial<PageState> = {}) => {
			if (pageState.pageIdx !== undefined) setPageIdx(pageState.pageIdx);
			if (pageState.pageCount !== undefined) setPageCount(pageState.pageCount);

			if (
				pageState.pageSize !== undefined ||
				pageState.orderType !== undefined ||
				pageState.orderBy !== undefined
			) {
				setQueryState(prev => ({
					...prev,
					...(pageState.pageSize !== undefined ? { pageSize: pageState.pageSize } : {}),
					...(pageState.orderType !== undefined
						? { orderType: pageState.orderType }
						: {}),
					...(pageState.orderBy !== undefined ? { orderBy: pageState.orderBy } : {})
				}));
			}

			const { pageIdx, pageSize, orderType, orderBy } = pageState;
			refreshPage(pageIdx, pageSize, orderType, orderBy);
		},
		[refreshPage, setQueryState]
	);

	const cancelSpecificSimulation = useCallback(
		(jobId: string) => {
			const info = simulationInfo.find(s => s.jobId === jobId);

			if (!info) {
				setLocalResultsSimulationData(prev => {
					if (!prev) return [];
					const index = prev.findIndex(s => s.jobId === jobId);
					prev.splice(index, 1);

					return [...prev];
				});
			} else {
				cancelJob(info, controller.signal).then(() => {
					refreshPage();
				});
			}
		},
		[simulationInfo, setLocalResultsSimulationData, cancelJob, controller.signal, refreshPage]
	);

	const filterSimulationsByJobId = useCallback(
		(jobId: string) => {
			return simulationsStatusData?.filter(s => s.jobId !== jobId);
		},
		[simulationsStatusData]
	);

	const submitDelete = useCallback(() => {
		const jobId = currentJobId.current;
		const info = simulationInfo.find(s => s.jobId === jobId);
		const url = `user/simulations`;

		if (!info) {
			setLocalResultsSimulationData(prev => {
				if (!prev) return [];
				const index = prev.findIndex(s => s.jobId === jobId);
				prev.splice(index, 1);

				return [...prev];
			});
		} else {
			setIsModalOpen(false);
			info.endpointUrl = url;
			setSimulationsStatusData(filterSimulationsByJobId(jobId));
			cancelJob(info, controller.signal).then(() => {
				refreshPage();
			});
		}
	}, [
		cancelJob,
		controller.signal,
		filterSimulationsByJobId,
		refreshPage,
		setLocalResultsSimulationData,
		setSimulationsStatusData,
		simulationInfo
	]);

	const deleteSpecificSimulation = (jobId: string) => {
		setIsModalOpen(true);
		currentJobId.current = jobId;
	};

	const handlePageChange = (event: ChangeEvent<unknown>, pageIdx: number) =>
		autoRefreshPage({ pageIdx });

	const handleOrderChange = (
		nextOrderType: OrderType,
		nextOrderBy: OrderBy,
		nextPageSize: number
	) =>
		autoRefreshPage({
			orderType: nextOrderType,
			orderBy: nextOrderBy,
			pageSize: nextPageSize,
			...(nextPageSize !== pageSize ? { pageIdx: 1 } : {})
		});

	const handleFiltersChange = (patch: Partial<SimulationListQueryState>) => {
		const nextQueryState: SimulationListQueryState = { ...queryState, ...patch };
		setQueryState(prev => ({ ...prev, ...patch }));
		setPageIdx(1);
		refreshPage(
			1,
			nextQueryState.pageSize,
			nextQueryState.orderType,
			nextQueryState.orderBy,
			STATUS_FILTER_TO_STATES[nextQueryState.statusFilter],
			buildPageFiltersFromQueryState(nextQueryState)
		);
	};

	const handleResetFilters = () => {
		const nextQueryState = resetSimulationFilters(queryState);
		setQueryState(prev => resetSimulationFilters(prev));
		setPageIdx(1);
		refreshPage(
			1,
			nextQueryState.pageSize,
			nextQueryState.orderType,
			nextQueryState.orderBy,
			STATUS_FILTER_TO_STATES.all,
			{}
		);
	};

	const pageData: PageParamProps & PageNavigationProps = {
		orderType,
		orderBy,
		pageCount,
		pageIdx,
		pageSize,
		handleOrderChange,
		handlePageChange
	};

	const filterBarData: SimulationsFilterBarProps = {
		queryState,
		handleFiltersChange,
		handleResetFilters,
		simulationsCount
	};

	return {
		updateSimulationInfo,
		updateSimulationData,
		updateSpecificSimulationData,
		simulationDataInterval,
		handleLoadResults,
		handleShowInputFiles,
		setPageCount,
		cancelSpecificSimulation,
		deleteSpecificSimulation,
		pageData,
		filterBarData,
		isModalOpen,
		setIsModalOpen,
		submitDelete
	};
};

// a finished run opens its results once: the grids see its final status again on every remount
const runFinishShown = new Set<string>();

export default SimulationsGridHelpers;
