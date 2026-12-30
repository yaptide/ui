import { useSnackbar } from 'notistack';

import { useDialog } from '../../../../services/DialogService';
import { useGeant4LocalWorkerSimulation } from '../../../../services/Geant4LocalWorkerSimulationContextProvider';
import { useLoader } from '../../../../services/LoaderService';
import { useRemoteWorkerSimulation } from '../../../../services/RemoteWorkerSimulationContextProvider';
import { titleToKebabCase } from '../../../../ThreeEditor/components/Dialog/CustomDialog';
import { YaptideEditor } from '../../../../ThreeEditor/js/YaptideEditor';
import { JobLogs } from '../../../../types/RequestTypes';
import {
	DatasetPreparationInfo,
	JobStatusData,
	SimulationInputFiles,
	StatusState
} from '../../../../types/ResponseTypes';
import { FullSimulationData } from '../../../../types/SimulationService';

const NO_LOGS_MESSAGE = 'No log files are available for this simulation';

export function getSimulationDisplayState(simulationStatus: {
	localData?: boolean;
	jobState?: StatusState;
	datasetPreparation?: DatasetPreparationInfo;
}): StatusState | undefined {
	if (simulationStatus.localData) return StatusState.LOCAL;

	if (simulationStatus.jobState === StatusState.PENDING && simulationStatus.datasetPreparation) {
		return StatusState.PREPARING;
	}

	return simulationStatus.jobState;
}

interface SimulationCardHelpersProps {
	loadResults: ((jobId: string | null) => void) | undefined;
	setDisableLoadJson: React.Dispatch<React.SetStateAction<boolean>>;
	showInputFiles: ((inputFiles?: SimulationInputFiles, title?: string) => void) | undefined;
	goToEditor?: () => void;
	simulationStatus: JobStatusData;
	yaptideEditor: YaptideEditor | undefined;
}

const SimulationCardHelpers = ({
	loadResults,
	setDisableLoadJson,
	showInputFiles,
	goToEditor,
	simulationStatus,
	yaptideEditor
}: SimulationCardHelpersProps) => {
	const { loadFromJson } = useLoader();
	const remoteWorkerSimulationHandlers = useRemoteWorkerSimulation();
	const geant4LocalWorkerSimulationHandlers = useGeant4LocalWorkerSimulation();
	const { getJobLogs, getJobInputs, getFullSimulationData, getJobResults } =
		simulationStatus.metadata.simType === 'Geant4'
			? geant4LocalWorkerSimulationHandlers
			: remoteWorkerSimulationHandlers;
	const { enqueueSnackbar } = useSnackbar();
	const { open: openSaveFileDialog } = useDialog('saveFile');

	const statusColor = (status?: StatusState) => {
		switch (status) {
			case StatusState.FAILED:
				return 'error.main';
			case StatusState.RUNNING:
				return 'info.main';
			case StatusState.COMPLETED:
				return 'success.main';
			case StatusState.LOCAL:
				return 'warning.main';
			case StatusState.MERGING_QUEUED:
				return 'info.main';
			case StatusState.MERGING_RUNNING:
				return 'info.main';
			case StatusState.CANCELED:
				return 'grey.600';
			case StatusState.PENDING:
				return 'secondary.main';
			case StatusState.PREPARING:
				return 'secondary.main';
			default:
				return '';
		}
	};

	const statusContrastColor = (status?: StatusState) => {
		switch (status) {
			case StatusState.FAILED:
				return 'error.contrastText';
			case StatusState.RUNNING:
				return 'info.contrastText';
			case StatusState.COMPLETED:
				return 'success.contrastText';
			case StatusState.LOCAL:
				return 'warning.contrastText';
			case StatusState.MERGING_QUEUED:
				return 'info.contrastText';
			case StatusState.MERGING_RUNNING:
				return 'info.contrastText';
			case StatusState.CANCELED:
				return 'common.white';
			case StatusState.PENDING:
				return 'secondary.contrastText';
			case StatusState.PREPARING:
				return 'secondary.contrastText';
			default:
				return 'common.white';
		}
	};

	const onClickLoadResults = () => {
		loadResults?.call(null, simulationStatus.jobId);
	};

	const onClickInputFiles = async () => {
		const inputFiles = await getJobInputs(simulationStatus);

		showInputFiles?.call(null, inputFiles?.input.inputFiles, simulationStatus.title);
	};

	const onClickShowError = async (simulation: JobStatusData<StatusState.FAILED>) => {
		const errorWindow = window.open();

		const closeWithError = (message: string) => {
			errorWindow?.close();
			enqueueSnackbar(message, { variant: 'error' });
		};

		let logfile: JobLogs | undefined;

		try {
			logfile = await getJobLogs(simulation);
		} catch (error) {
			const logsNotFound = error instanceof Response && error.status === 404;

			return closeWithError(logsNotFound ? NO_LOGS_MESSAGE : 'Could not load the log files');
		}

		const logfileEntries = Object.entries(logfile?.logfiles ?? {});

		if (logfileEntries.length === 0) return closeWithError(NO_LOGS_MESSAGE);

		const logfiles = logfileEntries.map(([key, value]) => {
			return `<details><summary><h2 style="display: inline;">${key}</h2></summary><pre>${value}</pre></details>`;
		});

		if (!errorWindow) return console.error('Could not open new window');
		errorWindow.document.open();
		errorWindow.document.write(
			`<html>
			<head>
				<title>Log Files</title>
			</head>
			<body>
			<h1>Log Files</h1>
			${logfiles}
			</body>
			</html>`
		);
		errorWindow.document.close();
	};

	const onClickSaveToFile = () => {
		getFullSimulationData(simulationStatus)
			.then((simulation: FullSimulationData | undefined) => {
				if (yaptideEditor)
					openSaveFileDialog({
						name: `${titleToKebabCase(simulation?.title ?? 'simulation')}-result.json`,
						results: simulation,
						disableCheckbox: true,
						yaptideEditor,
						getJobResults
					});
			})
			.catch(() => {
				enqueueSnackbar('Could not load simulation data', { variant: 'error' });
			});
	};

	const onClickLoadToEditor = async (simulation: JobStatusData) => {
		const inputJson = (await getJobInputs(simulation))?.input.inputJson;

		if (!inputJson) {
			setDisableLoadJson(true);

			return enqueueSnackbar('Could not load json file', { variant: 'error' });
		}

		loadFromJson(inputJson, goToEditor);
	};

	return {
		statusColor,
		statusContrastColor,
		onClickLoadResults,
		onClickInputFiles,
		onClickShowError,
		onClickSaveToFile,
		onClickLoadToEditor
	};
};

export default SimulationCardHelpers;
