import CheckIcon from '@mui/icons-material/Check';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import {
	Box,
	Chip,
	IconButton,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableRow,
	Tooltip,
	Typography,
	useTheme
} from '@mui/material';
import copy from 'copy-to-clipboard';
import { ReactNode, useEffect, useRef, useState } from 'react';

import { JobStatusData, StatusState } from '../../../../types/ResponseTypes';
import { TaskTotals } from '../../../../util/taskTotals';
import { millisecondsToTimeString } from '../../../../util/time';
import {
	formatDateTimeSafe,
	formatNumber,
	formatTaskEta,
	isNonTerminalState,
	METADATA_LABELS
} from './SimulationListHelpers';

export interface SimulationListRowDetailsProps {
	simulationStatus: JobStatusData;
	effectiveState?: StatusState;
	isTerminal: boolean;
	totals?: TaskTotals;
	progressPercent: number;
	formattedStart: string;
	formattedEnd?: string;
	durationMs?: number;
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
	return (
		<Box
			sx={{
				display: 'grid',
				gridTemplateColumns: '115px minmax(0, 1fr)',
				gap: 1,
				alignItems: 'baseline'
			}}>
			<Typography
				variant='caption'
				color='text.secondary'>
				{label}
			</Typography>
			<Box sx={{ minWidth: 0 }}>{value}</Box>
		</Box>
	);
}

export function SimulationListRowDetails({
	simulationStatus,
	effectiveState,
	isTerminal,
	totals,
	progressPercent,
	formattedStart,
	formattedEnd,
	durationMs
}: SimulationListRowDetailsProps) {
	const theme = useTheme();
	const [copied, setCopied] = useState(false);
	const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		return () => {
			if (copyTimeoutRef.current) {
				clearTimeout(copyTimeoutRef.current);
			}
		};
	}, []);

	const metadataEntries = Object.entries(simulationStatus.metadata ?? {}).filter(
		([key, value]) => key !== 'type' && value !== undefined && value !== ''
	);

	const taskStatesEntries = Object.entries(
		simulationStatus.jobTasksSummary?.taskStates ?? {}
	).filter(([, count]) => count > 0);

	const showTaskEtaColumn =
		!isTerminal &&
		Boolean(simulationStatus.jobTasksStatus?.some(task => task.estimatedTime !== undefined));

	const showTaskEndColumn = Boolean(
		simulationStatus.jobTasksStatus?.some(task => Boolean(task.endTime))
	);

	const handleCopyJobId = () => {
		copy(simulationStatus.jobId);
		setCopied(true);

		if (copyTimeoutRef.current) {
			clearTimeout(copyTimeoutRef.current);
		}

		copyTimeoutRef.current = setTimeout(() => setCopied(false), 1500);
	};

	return (
		<Box sx={{ px: 3, py: 2 }}>
			<Box
				sx={{
					display: 'grid',
					gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
					gap: 2.5
				}}>
				{/* Identification */}
				<Box>
					<Typography
						variant='overline'
						color='text.secondary'
						sx={{ fontWeight: 700, display: 'block', lineHeight: 1.5 }}>
						Identification
					</Typography>
					<Stack
						spacing={0.5}
						sx={{ mt: 0.75 }}>
						<DetailRow
							label='Job ID'
							value={
								<Box
									sx={{
										display: 'flex',
										alignItems: 'center',
										gap: 0.5
									}}>
									<Typography
										variant='caption'
										sx={{
											fontFamily: 'monospace',
											wordBreak: 'break-all'
										}}>
										{simulationStatus.jobId}
									</Typography>
									<Tooltip title={copied ? 'Copied!' : 'Copy Job ID'}>
										<IconButton
											size='small'
											aria-label='Copy full job ID'
											onClick={handleCopyJobId}
											sx={{ p: 0.25 }}>
											{copied ? (
												<CheckIcon
													sx={{ fontSize: 13 }}
													color='success'
												/>
											) : (
												<ContentCopyIcon sx={{ fontSize: 13 }} />
											)}
										</IconButton>
									</Tooltip>
								</Box>
							}
						/>
						<DetailRow
							label='Title'
							value={
								<Typography variant='caption'>
									{simulationStatus.title || '—'}
								</Typography>
							}
						/>
						<DetailRow
							label='Source'
							value={
								<Typography variant='caption'>
									{simulationStatus.localData
										? 'Local file'
										: simulationStatus.metadata?.server || 'Local worker'}
								</Typography>
							}
						/>
					</Stack>
				</Box>

				{/* Configuration & Metadata */}
				<Box>
					<Typography
						variant='overline'
						color='text.secondary'
						sx={{ fontWeight: 700, display: 'block', lineHeight: 1.5 }}>
						Configuration
					</Typography>
					<Stack
						spacing={0.5}
						sx={{ mt: 0.75 }}>
						{metadataEntries.length > 0 ? (
							metadataEntries.map(([key, value]) => (
								<DetailRow
									key={key}
									label={METADATA_LABELS[key] ?? key}
									value={<Typography variant='caption'>{value}</Typography>}
								/>
							))
						) : (
							<Typography
								variant='caption'
								color='text.secondary'>
								No configuration metadata available
							</Typography>
						)}
					</Stack>
				</Box>

				{/* Timing */}
				<Box>
					<Typography
						variant='overline'
						color='text.secondary'
						sx={{ fontWeight: 700, display: 'block', lineHeight: 1.5 }}>
						Timing
					</Typography>
					<Stack
						spacing={0.5}
						sx={{ mt: 0.75, fontVariantNumeric: 'tabular-nums' }}>
						<DetailRow
							label='Started'
							value={<Typography variant='caption'>{formattedStart}</Typography>}
						/>
						<DetailRow
							label='Ended'
							value={
								<Typography variant='caption'>
									{formattedEnd ??
										(isNonTerminalState(effectiveState) ? 'In progress' : '—')}
								</Typography>
							}
						/>
						<DetailRow
							label='Duration'
							value={
								<Typography variant='caption'>
									{durationMs !== undefined
										? millisecondsToTimeString(durationMs)
										: '—'}
								</Typography>
							}
						/>
					</Stack>
				</Box>

				{/* Execution summary */}
				<Box>
					<Typography
						variant='overline'
						color='text.secondary'
						sx={{ fontWeight: 700, display: 'block', lineHeight: 1.5 }}>
						Execution Summary
					</Typography>
					{totals ? (
						<Stack
							spacing={0.5}
							sx={{ mt: 0.75, fontVariantNumeric: 'tabular-nums' }}>
							<DetailRow
								label='Primaries'
								value={
									<Typography variant='caption'>
										{formatNumber(totals.simulatedPrimaries)} /{' '}
										{formatNumber(totals.requestedPrimaries)} (
										{progressPercent.toFixed(1)}%)
									</Typography>
								}
							/>
							<DetailRow
								label='Tasks'
								value={
									<Typography variant='caption'>
										{totals.finishedTasks} finished of {totals.ntasks}
									</Typography>
								}
							/>
							{taskStatesEntries.length > 0 && (
								<Box
									sx={{
										display: 'flex',
										flexWrap: 'wrap',
										gap: 0.5,
										pt: 0.5
									}}>
									{taskStatesEntries.map(([state, count]) => (
										<Chip
											key={state}
											size='small'
											variant='outlined'
											label={`${state}: ${count}`}
											sx={{ height: 20, fontSize: '0.7rem' }}
										/>
									))}
								</Box>
							)}
						</Stack>
					) : (
						<Typography
							variant='caption'
							color='text.secondary'
							sx={{ mt: 0.75, display: 'block' }}>
							No task data available
						</Typography>
					)}
				</Box>
			</Box>

			{/* Status message if present */}
			{simulationStatus.message && (
				<Box
					sx={{
						mt: 1.5,
						p: 1,
						borderRadius: 1,
						border: 1,
						borderColor: theme.palette.divider,
						backgroundColor: theme.palette.background.paper
					}}>
					<Typography
						variant='caption'
						color='text.secondary'
						sx={{ fontWeight: 600, mr: 0.75 }}>
						Status message:
					</Typography>
					<Typography variant='caption'>{simulationStatus.message}</Typography>
				</Box>
			)}

			{/* Per-task breakdown table when individual task statuses are present */}
			{simulationStatus.jobTasksStatus && simulationStatus.jobTasksStatus.length > 0 && (
				<Box sx={{ mt: 2 }}>
					<Typography
						variant='overline'
						color='text.secondary'
						sx={{
							fontWeight: 700,
							display: 'block',
							mb: 0.5,
							lineHeight: 1.4
						}}>
						Tasks Breakdown ({simulationStatus.jobTasksStatus.length})
					</Typography>
					<Table
						size='small'
						sx={{
							'backgroundColor': theme.palette.background.paper,
							'borderRadius': 1,
							'border': 1,
							'borderColor': theme.palette.divider,
							'& td, & th': {
								py: 0.5,
								px: 1.25,
								fontSize: '0.75rem',
								fontVariantNumeric: 'tabular-nums'
							}
						}}>
						<TableHead>
							<TableRow>
								<TableCell>Task #</TableCell>
								<TableCell>State</TableCell>
								<TableCell>Primaries</TableCell>
								<TableCell>Start</TableCell>
								{showTaskEndColumn && <TableCell>End</TableCell>}
								{showTaskEtaColumn && <TableCell>ETA</TableCell>}
							</TableRow>
						</TableHead>
						<TableBody>
							{simulationStatus.jobTasksStatus.map((task, index) => (
								<TableRow key={task.taskId ?? index}>
									<TableCell>{task.taskId ?? index + 1}</TableCell>
									<TableCell>{task.taskState ?? effectiveState ?? '—'}</TableCell>
									<TableCell>
										{task.simulatedPrimaries !== undefined
											? formatNumber(task.simulatedPrimaries)
											: '—'}{' '}
										/{' '}
										{task.requestedPrimaries !== undefined
											? formatNumber(task.requestedPrimaries)
											: '—'}
									</TableCell>
									<TableCell>{formatDateTimeSafe(task.startTime)}</TableCell>
									{showTaskEndColumn && (
										<TableCell>{formatDateTimeSafe(task.endTime)}</TableCell>
									)}
									{showTaskEtaColumn && (
										<TableCell>{formatTaskEta(task.estimatedTime)}</TableCell>
									)}
								</TableRow>
							))}
						</TableBody>
					</Table>
				</Box>
			)}
		</Box>
	);
}
