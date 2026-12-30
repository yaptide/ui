import { Box, CardContent, Chip, LinearProgress, Typography } from '@mui/material';
import { useEffect, useState } from 'react';

import {
	DatasetPreparationInfo,
	JobUnknownStatus,
	SimulationInfo,
	StatusState
} from '../../../../types/ResponseTypes';
import { TaskTotals, taskTotals } from '../../../../util/taskTotals';
import { millisecondsToTimeString } from '../../../../util/time';
import { getSimulationDisplayState } from './SimulationCardHelpers';

interface SimulationCardContentProps {
	duration: number;
	endTime?: string | undefined;
	formatedEndDate: string;
	formatedStartDate: string;
	simulationStatus: Omit<JobUnknownStatus & SimulationInfo, never>;
	highlightColor: string;
	highlightContrastColor: string;
}

export function simulationProgress(totals: TaskTotals | undefined): number {
	if (!totals || totals.requestedPrimaries <= 0) return 0;

	return Math.min(100, (totals.simulatedPrimaries / totals.requestedPrimaries) * 100);
}

export function needsProgressBar(state: StatusState | undefined) {
	return (
		state === StatusState.RUNNING ||
		state === StatusState.MERGING_QUEUED ||
		state === StatusState.MERGING_RUNNING
	);
}

export function SimulationProgress(props: {
	formatedStartDate: string;
	duration: number;
	simulationStatus: Omit<JobUnknownStatus & SimulationInfo, never>;
}) {
	const { formatedStartDate, duration, simulationStatus } = props;

	const [simulationProgressPercent, setSimulationProgressPercent] = useState(0);

	useEffect(() => {
		setSimulationProgressPercent(simulationProgress(taskTotals(simulationStatus)));
	}, [simulationStatus, setSimulationProgressPercent]);

	return (
		<>
			<Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
				<Typography color='textDisabled'>Start: {formatedStartDate}</Typography>
				<Typography color='textDisabled'>{millisecondsToTimeString(duration)}</Typography>
			</Box>
			<LinearProgress
				aria-label='Simulation progress'
				variant='buffer'
				sx={{
					'height': 18,
					'mb': 1,
					'& .MuiLinearProgress-dashed': {
						overflow: 'hidden',
						backgroundSize: '5.75px 5.75px',
						animationDuration: '2s'
					}
				}}
				value={simulationProgressPercent}
				valueBuffer={1}
			/>
		</>
	);
}

export function SimulationPreparation(props: { preparation: DatasetPreparationInfo }) {
	const { stage, fromCache, completedCount, totalCount, activeDataset, overallProgress } =
		props.preparation;

	const showCounter = totalCount > 0 && completedCount > 0;
	const counter = showCounter ? ` (${completedCount}/${totalCount})` : '';
	const suffix = activeDataset ? ` — ${activeDataset}` : '';

	const label =
		stage === 'initializing'
			? 'Initializing simulation engine'
			: stage === 'preparing'
				? 'Preparing simulation'
				: fromCache
					? `Loading datasets from cache${counter}${suffix}`
					: `Preparing datasets${counter}${suffix}`;

	const determinate = stage === 'loading' && !fromCache && overallProgress !== undefined;

	const progressValue = determinate ? overallProgress! * 100 : 0;

	return (
		<>
			<Typography color='textDisabled'>{label}</Typography>
			<LinearProgress
				aria-label={label}
				color='secondary'
				variant={determinate ? 'buffer' : 'indeterminate'}
				value={progressValue}
				valueBuffer={1}
				sx={{
					'height': 18,
					'mb': 1,
					'& .MuiLinearProgress-dashed': {
						overflow: 'hidden',
						backgroundSize: '5.75px 5.75px',
						animationDuration: '2s'
					}
				}}
			/>
		</>
	);
}

export const SimulationCardContent = ({
	duration,
	endTime,
	formatedEndDate,
	formatedStartDate,
	simulationStatus,
	highlightColor,
	highlightContrastColor
}: SimulationCardContentProps) => {
	const totals = taskTotals(simulationStatus);

	return (
		<CardContent sx={{ flexGrow: 1, p: 0, px: 1 }}>
			<Box
				sx={{
					display: 'flex',
					flexWrap: 'wrap',
					gap: 1,
					mb: 1
				}}>
				<Chip
					variant='filled'
					size='small'
					label={getSimulationDisplayState(simulationStatus)}
					sx={{ backgroundColor: highlightColor, color: highlightContrastColor }}
				/>
				{totals && (
					<>
						<Chip
							variant='outlined'
							size='small'
							label={`primaries: ${totals.requestedPrimaries}`}
						/>
						<Chip
							variant='outlined'
							size='small'
							label={`ntask: ${totals.ntasks}`}
						/>
					</>
				)}
				{simulationStatus.metadata &&
					Object.entries(simulationStatus.metadata)
						.filter(([key, value]) => key !== 'type')
						.map(([key, value]) => (
							<Chip
								key={key}
								variant='outlined'
								size='small'
								label={`${key}: ${value}`}
							/>
						))}
			</Box>
			<Box sx={{ minHeight: '40px' }}>
				{simulationStatus.jobState === StatusState.PENDING &&
				simulationStatus.datasetPreparation ? (
					<SimulationPreparation preparation={simulationStatus.datasetPreparation} />
				) : needsProgressBar(simulationStatus.jobState) ? (
					totals && (
						<SimulationProgress
							formatedStartDate={formatedStartDate}
							duration={duration}
							simulationStatus={simulationStatus}
						/>
					)
				) : (
					simulationStatus.jobState === StatusState.COMPLETED && (
						<>
							<Typography color='textDisabled'>Start: {formatedStartDate}</Typography>
							{endTime && (
								<Typography color='textDisabled'>End: {formatedEndDate}</Typography>
							)}
							<Typography color='textDisabled'>
								Duration: {millisecondsToTimeString(duration)}
							</Typography>
						</>
					)
				)}
			</Box>
		</CardContent>
	);
};
