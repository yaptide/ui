import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import RefreshIcon from '@mui/icons-material/Refresh';
import SaveAltIcon from '@mui/icons-material/SaveAlt';
import {
	alpha,
	Box,
	Button,
	Chip,
	Collapse,
	IconButton,
	LinearProgress,
	Stack,
	TableCell,
	TableRow,
	Tooltip,
	Typography,
	useTheme
} from '@mui/material';
import { useState } from 'react';

import { useStore } from '../../../../services/StoreService';
import {
	currentJobStatusData,
	JobStatusData,
	SimulationInputFiles,
	StatusState
} from '../../../../types/ResponseTypes';
import { taskTotals } from '../../../../util/taskTotals';
import { millisecondsToTimeString } from '../../../../util/time';
import { needsProgressBar, simulationProgress } from '../SimulationCard/SimulationCardContent';
import SimulationCardHelpers from '../SimulationCard/SimulationCardHelpers';
import {
	computeDurationMs,
	formatDateTimeSafe,
	formatNumber,
	formatSimulatorLabel,
	normalizePlatformKey
} from './SimulationListHelpers';
import { SimulationListRowDetails } from './SimulationListRowDetails';

export interface SimulationListRowProps {
	simulationStatus: JobStatusData;
	loadResults?: (jobId: string | null) => void;
	handleDelete?: (jobId: string) => void;
	handleCancel?: (jobId: string) => void;
	handleRefresh?: (jobId: string) => void;
	showInputFiles?: (inputFiles?: SimulationInputFiles, title?: string) => void;
	goToEditor?: () => void;
}

export function SimulationListRow({
	simulationStatus,
	loadResults,
	handleDelete,
	handleCancel,
	handleRefresh,
	showInputFiles,
	goToEditor
}: SimulationListRowProps) {
	const theme = useTheme();
	const { yaptideEditor, resultsSimulationData } = useStore();
	const [expanded, setExpanded] = useState(false);
	const [disableLoadJson, setDisableLoadJson] = useState(false);

	const {
		statusColor,
		onClickLoadResults,
		onClickInputFiles,
		onClickShowError,
		onClickSaveToFile,
		onClickLoadToEditor
	} = SimulationCardHelpers({
		loadResults,
		setDisableLoadJson,
		showInputFiles,
		goToEditor,
		simulationStatus,
		yaptideEditor
	});

	const effectiveState = simulationStatus.localData
		? StatusState.LOCAL
		: simulationStatus.jobState;
	const highlightColor = statusColor(effectiveState);
	const simulatorLabel = formatSimulatorLabel(simulationStatus.metadata?.simType);
	const platformLabel = normalizePlatformKey(simulationStatus.metadata?.platform);
	const totals = taskTotals(simulationStatus);
	const progressPercent = simulationProgress(totals);
	const showProgress = needsProgressBar(simulationStatus.jobState) && totals !== undefined;

	const durationMs = computeDurationMs(
		simulationStatus.startTime,
		simulationStatus.endTime,
		effectiveState
	);
	const formattedStart = formatDateTimeSafe(simulationStatus.startTime);
	const formattedEnd = simulationStatus.endTime
		? formatDateTimeSafe(simulationStatus.endTime)
		: undefined;
	const isLoadedInResults = resultsSimulationData?.data.jobId === simulationStatus.jobId;

	const isTerminal =
		currentJobStatusData[StatusState.COMPLETED](simulationStatus) ||
		currentJobStatusData[StatusState.FAILED](simulationStatus) ||
		currentJobStatusData[StatusState.CANCELED](simulationStatus);

	const renderPrimaryAction = () => {
		if (!simulationStatus.jobState) return null;

		if (currentJobStatusData[StatusState.COMPLETED](simulationStatus)) {
			return (
				<Button
					size='small'
					variant={isLoadedInResults ? 'contained' : 'outlined'}
					color={isLoadedInResults ? 'primary' : 'secondary'}
					disabled={!Boolean(loadResults)}
					onClick={onClickLoadResults}
					sx={{ whiteSpace: 'nowrap', minWidth: 102 }}>
					{isLoadedInResults ? 'Go to Results' : 'Load Results'}
				</Button>
			);
		}

		if (
			handleCancel &&
			(currentJobStatusData[StatusState.RUNNING](simulationStatus) ||
				currentJobStatusData[StatusState.PENDING](simulationStatus))
		) {
			return (
				<Button
					size='small'
					variant='outlined'
					color='warning'
					onClick={() => handleCancel(simulationStatus.jobId)}
					sx={{ whiteSpace: 'nowrap', minWidth: 102 }}>
					Cancel
				</Button>
			);
		}

		if (currentJobStatusData[StatusState.FAILED](simulationStatus)) {
			return (
				<Button
					size='small'
					variant='outlined'
					color='error'
					onClick={() => onClickShowError(simulationStatus)}
					sx={{ whiteSpace: 'nowrap', minWidth: 102 }}>
					Error Log
				</Button>
			);
		}

		return null;
	};

	const canSaveToFile =
		simulationStatus.jobState === StatusState.COMPLETED && Boolean(yaptideEditor);

	return (
		<>
			<TableRow
				hover
				sx={{
					'backgroundColor': isLoadedInResults
						? alpha(theme.palette.primary.main, 0.08)
						: undefined,
					'& > td': {
						borderBottom: expanded ? 'none' : undefined,
						verticalAlign: 'middle',
						py: 1.25
					},
					'& > td:not(:first-of-type)': {
						px: 1
					}
				}}>
				{/* Expand button + left status color accent */}
				<TableCell
					sx={{
						pl: 0.5,
						pr: 0,
						borderLeft: 4,
						borderLeftColor: highlightColor || 'transparent'
					}}>
					<Tooltip title={expanded ? 'Hide details' : 'Show details'}>
						<IconButton
							size='small'
							aria-label={
								expanded
									? 'Collapse simulation details'
									: 'Expand simulation details'
							}
							onClick={() => setExpanded(prev => !prev)}>
							{expanded ? (
								<KeyboardArrowUpIcon fontSize='small' />
							) : (
								<KeyboardArrowDownIcon fontSize='small' />
							)}
						</IconButton>
					</Tooltip>
				</TableCell>

				{/* Simulation title */}
				<TableCell>
					<Tooltip title={simulationStatus.title || 'Untitled simulation'}>
						<Typography
							variant='body2'
							sx={{
								fontWeight: 600,
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								whiteSpace: 'nowrap'
							}}>
							{simulationStatus.title || 'Untitled simulation'}
						</Typography>
					</Tooltip>
				</TableCell>

				{/* Simulator */}
				<TableCell>
					<Typography
						variant='body2'
						color={simulatorLabel ? 'text.primary' : 'text.secondary'}
						sx={{
							overflow: 'hidden',
							textOverflow: 'ellipsis',
							whiteSpace: 'nowrap'
						}}>
						{simulatorLabel ?? '—'}
					</Typography>
				</TableCell>

				{/* Platform */}
				<TableCell>
					{platformLabel ? (
						<Chip
							variant='outlined'
							size='small'
							label={platformLabel}
							sx={{
								height: 22,
								fontSize: '0.7rem',
								fontWeight: 600,
								letterSpacing: '0.02em'
							}}
						/>
					) : (
						<Typography
							variant='caption'
							color='text.secondary'>
							—
						</Typography>
					)}
				</TableCell>

				{/* Status */}
				<TableCell>
					<Chip
						variant='filled'
						size='small'
						label={effectiveState ?? StatusState.UNKNOWN}
						sx={{
							backgroundColor: highlightColor || theme.palette.grey[600],
							color: 'white',
							fontWeight: 600,
							fontSize: '0.72rem'
						}}
					/>
				</TableCell>

				{/* Primaries & Tasks / Progress */}
				<TableCell>
					{totals ? (
						<Stack spacing={0.25}>
							{showProgress ? (
								<>
									<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
										<LinearProgress
											variant='determinate'
											value={progressPercent}
											sx={{
												flexGrow: 1,
												height: 7,
												borderRadius: 4
											}}
										/>
										<Typography
											variant='caption'
											sx={{
												fontWeight: 600,
												fontVariantNumeric: 'tabular-nums',
												minWidth: 34,
												textAlign: 'right'
											}}>
											{Math.round(progressPercent)}%
										</Typography>
									</Box>
									<Typography
										variant='caption'
										color='text.secondary'
										sx={{
											fontVariantNumeric: 'tabular-nums',
											whiteSpace: 'nowrap',
											overflow: 'hidden',
											textOverflow: 'ellipsis'
										}}>
										{formatNumber(totals.simulatedPrimaries)} /{' '}
										{formatNumber(totals.requestedPrimaries)} ·{' '}
										{totals.finishedTasks}/{totals.ntasks}{' '}
										{totals.ntasks === 1 ? 'task' : 'tasks'}
									</Typography>
								</>
							) : (
								<>
									<Typography
										variant='body2'
										sx={{ fontVariantNumeric: 'tabular-nums' }}>
										{totals.simulatedPrimaries > 0 &&
										totals.simulatedPrimaries !== totals.requestedPrimaries
											? `${formatNumber(totals.simulatedPrimaries)} / ${formatNumber(totals.requestedPrimaries)}`
											: formatNumber(totals.requestedPrimaries)}{' '}
										<Typography
											component='span'
											variant='caption'
											color='text.secondary'>
											primaries
										</Typography>
									</Typography>
									<Typography
										variant='caption'
										color='text.secondary'
										sx={{ fontVariantNumeric: 'tabular-nums' }}>
										{totals.finishedTasks}/{totals.ntasks}{' '}
										{totals.ntasks === 1 ? 'task' : 'tasks'} finished
									</Typography>
								</>
							)}
						</Stack>
					) : (
						<Typography
							variant='caption'
							color='text.secondary'>
							—
						</Typography>
					)}
				</TableCell>

				{/* Started */}
				<TableCell sx={{ whiteSpace: 'nowrap' }}>
					<Tooltip
						title={
							formattedEnd
								? `Started: ${formattedStart} · Ended: ${formattedEnd}`
								: `Started: ${formattedStart}`
						}>
						<Typography
							variant='body2'
							color='text.secondary'
							sx={{ fontVariantNumeric: 'tabular-nums' }}>
							{formattedStart}
						</Typography>
					</Tooltip>
				</TableCell>

				{/* Duration */}
				<TableCell
					align='right'
					sx={{ whiteSpace: 'nowrap' }}>
					<Typography
						variant='body2'
						sx={{ fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>
						{durationMs !== undefined ? millisecondsToTimeString(durationMs) : '—'}
					</Typography>
				</TableCell>

				{/* Actions */}
				<TableCell
					align='right'
					sx={{ whiteSpace: 'nowrap' }}>
					<Box
						sx={{
							display: 'inline-flex',
							alignItems: 'center',
							justifyContent: 'flex-end',
							gap: 0.5
						}}>
						{renderPrimaryAction()}

						<Tooltip title='Input Files'>
							<span>
								<IconButton
									size='small'
									color='secondary'
									aria-label='Input Files'
									disabled={!Boolean(showInputFiles)}
									onClick={onClickInputFiles}>
									<DescriptionOutlinedIcon fontSize='small' />
								</IconButton>
							</span>
						</Tooltip>

						<Tooltip
							title={
								canSaveToFile
									? 'Save to file'
									: 'Save to file (available when completed)'
							}>
							<span>
								<IconButton
									size='small'
									color='secondary'
									aria-label='Save to file'
									disabled={!canSaveToFile}
									onClick={onClickSaveToFile}>
									<SaveAltIcon fontSize='small' />
								</IconButton>
							</span>
						</Tooltip>

						<Tooltip title='Load to editor'>
							<span>
								<IconButton
									size='small'
									color='secondary'
									aria-label='Load to editor'
									disabled={disableLoadJson}
									onClick={() => onClickLoadToEditor(simulationStatus)}>
									<EditOutlinedIcon fontSize='small' />
								</IconButton>
							</span>
						</Tooltip>

						{handleDelete && isTerminal ? (
							<Tooltip title='Delete simulation'>
								<IconButton
									size='small'
									aria-label='delete simulation'
									onClick={() => handleDelete(simulationStatus.jobId)}>
									<DeleteOutlinedIcon fontSize='small' />
								</IconButton>
							</Tooltip>
						) : handleRefresh ? (
							<Tooltip title='Refresh status'>
								<IconButton
									size='small'
									aria-label='refresh simulation'
									onClick={() => handleRefresh(simulationStatus.jobId)}>
									<RefreshIcon fontSize='small' />
								</IconButton>
							</Tooltip>
						) : null}
					</Box>
				</TableCell>
			</TableRow>

			{/* Expandable Details Row */}
			<TableRow>
				<TableCell
					colSpan={9}
					sx={{
						p: 0,
						borderBottom: expanded ? undefined : 'none',
						borderLeft: 4,
						borderLeftColor: expanded ? highlightColor || 'transparent' : 'transparent',
						backgroundColor:
							theme.palette.mode === 'dark'
								? 'rgba(255, 255, 255, 0.025)'
								: 'rgba(0, 0, 0, 0.02)'
					}}>
					<Collapse
						in={expanded}
						timeout='auto'
						unmountOnExit>
						<SimulationListRowDetails
							simulationStatus={simulationStatus}
							effectiveState={effectiveState}
							isTerminal={isTerminal}
							totals={totals}
							progressPercent={progressPercent}
							formattedStart={formattedStart}
							formattedEnd={formattedEnd}
							durationMs={durationMs}
						/>
					</Collapse>
				</TableCell>
			</TableRow>
		</>
	);
}
