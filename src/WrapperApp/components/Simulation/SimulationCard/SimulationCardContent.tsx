import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import {
	Box,
	ButtonBase,
	CardContent,
	Chip,
	Collapse,
	LinearProgress,
	Typography
} from '@mui/material';
import { useState } from 'react';

import { SimulatorNames, SimulatorType } from '../../../../types/RequestTypes';
import { JobUnknownStatus, SimulationInfo, StatusState } from '../../../../types/ResponseTypes';
import { calculateSimulationProgress } from '../../../../util/simulationProgress';
import { taskTotals } from '../../../../util/taskTotals';
import { formatDateTime, millisecondsToTimeString } from '../../../../util/time';

interface SimulationCardContentProps {
	duration: number;
	endTime?: string | undefined;
	formatedEndDate: string;
	formatedStartDate: string;
	simulationStatus: Omit<JobUnknownStatus & SimulationInfo, never>;
	highlightColor: string;
}

function needsProgressBar(state: StatusState | undefined) {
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

	const metrics = calculateSimulationProgress(taskTotals(simulationStatus), duration);

	const expectedEndTime =
		metrics.etaMilliseconds !== null ? new Date(Date.now() + metrics.etaMilliseconds) : null;

	const isRunning = simulationStatus.jobState === StatusState.RUNNING;

	return (
		<>
			<Box
				sx={{
					display: 'flex',
					flexWrap: 'wrap',
					justifyContent: 'space-between',
					alignItems: 'flex-end',
					columnGap: 1,
					mb: 0.5
				}}>
				<Typography
					variant='caption'
					sx={{
						color: 'primary.main',
						fontWeight: 'bold'
					}}>
					{Math.floor(metrics.progress)}% Complete
				</Typography>

				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						gap: 0.75,
						textAlign: 'right'
					}}>
					<Typography
						variant='caption'
						color='textDisabled'>
						{isRunning
							? `Running ${millisecondsToTimeString(duration)}`
							: millisecondsToTimeString(duration)}
					</Typography>

					{isRunning && metrics.etaMilliseconds !== null && (
						<>
							<Typography
								variant='caption'
								color='textDisabled'>
								·
							</Typography>
							<Typography
								variant='caption'
								sx={{
									color: 'info.main',
									fontWeight: 'bold'
								}}>
								ETA ~{millisecondsToTimeString(metrics.etaMilliseconds)}
							</Typography>
						</>
					)}
				</Box>
			</Box>

			<LinearProgress
				variant='buffer'
				value={metrics.progress}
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

			<Box
				sx={{
					display: 'flex',
					flexWrap: 'wrap',
					justifyContent: 'space-between',
					alignItems: 'flex-end',
					columnGap: 1,
					mb: 0.5
				}}>
				<Typography
					variant='caption'
					color='textDisabled'>
					Start: {formatedStartDate}
				</Typography>

				{isRunning && expectedEndTime && (
					<Typography
						variant='caption'
						color='textDisabled'>
						Expected end: ~{formatDateTime(expectedEndTime)}
					</Typography>
				)}
			</Box>
		</>
	);
}

export const SimulationCardContent = ({
	duration,
	endTime,
	formatedEndDate,
	formatedStartDate,
	simulationStatus,
	highlightColor
}: SimulationCardContentProps) => {
	const [showDetails, setShowDetails] = useState(false);

	const totals = taskTotals(simulationStatus);

	const engine = simulationStatus.metadata?.simType;
	const engineLabel = engine
		? (SimulatorNames.get(engine.toLowerCase() as SimulatorType) ?? engine)
		: undefined;

	const otherMetadata = simulationStatus.metadata
		? Object.entries(simulationStatus.metadata).filter(
				([key]) => key !== 'type' && key !== 'simType'
			)
		: [];

	const hasDetails = totals !== undefined || otherMetadata.length > 0;

	return (
		<CardContent sx={{ flexGrow: 1, p: 0, px: 1 }}>
			<Box
				sx={{
					display: 'flex',
					flexWrap: 'wrap',
					alignItems: 'center',
					gap: 1,
					mb: 0.5
				}}>
				<Chip
					variant='filled'
					size='small'
					label={
						simulationStatus.localData ? StatusState.LOCAL : simulationStatus.jobState
					}
					sx={{ backgroundColor: highlightColor, color: 'white' }}
				/>

				{engineLabel && (
					<Chip
						variant='outlined'
						size='small'
						label={engineLabel}
					/>
				)}

				{totals && (
					<Chip
						variant='outlined'
						size='small'
						label={`primaries: ${totals.requestedPrimaries}`}
					/>
				)}
			</Box>

			{hasDetails && (
				<Box sx={{ mb: 1 }}>
					<ButtonBase
						type='button'
						aria-expanded={showDetails}
						onClick={() => setShowDetails(prev => !prev)}
						sx={{
							'display': 'inline-flex',
							'alignItems': 'center',
							'gap': 0.25,
							'borderRadius': 0.5,
							'color': 'text.secondary',
							'&:hover': { color: 'text.primary' },
							'&:focus-visible': {
								outline: '2px solid',
								outlineColor: 'primary.main',
								outlineOffset: 2
							}
						}}>
						<Typography
							variant='caption'
							sx={{ color: 'inherit', fontWeight: 500 }}>
							details
						</Typography>
						{showDetails ? (
							<KeyboardArrowDownIcon sx={{ fontSize: '1rem' }} />
						) : (
							<KeyboardArrowRightIcon sx={{ fontSize: '1rem' }} />
						)}
					</ButtonBase>

					<Collapse
						in={showDetails}
						unmountOnExit>
						<Box
							sx={{
								display: 'flex',
								flexWrap: 'wrap',
								gap: 1,
								mt: 0.5
							}}>
							{totals && (
								<Chip
									variant='outlined'
									size='small'
									label={`ntask: ${totals.ntasks}`}
								/>
							)}

							{otherMetadata.map(([key, value]) => (
								<Chip
									key={key}
									variant='outlined'
									size='small'
									label={`${key}: ${value}`}
								/>
							))}
						</Box>
					</Collapse>
				</Box>
			)}

			<Box sx={{ minHeight: '40px' }}>
				{needsProgressBar(simulationStatus.jobState)
					? totals && (
							<SimulationProgress
								formatedStartDate={formatedStartDate}
								duration={duration}
								simulationStatus={simulationStatus}
							/>
						)
					: simulationStatus.jobState === StatusState.COMPLETED && (
							<>
								<Typography color='textDisabled'>
									Start: {formatedStartDate}
								</Typography>
								{endTime && (
									<Typography color='textDisabled'>
										End: {formatedEndDate}
									</Typography>
								)}
								<Typography color='textDisabled'>
									Duration: {millisecondsToTimeString(duration)}
								</Typography>
							</>
						)}
			</Box>
		</CardContent>
	);
};
