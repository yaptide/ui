import FolderOffIcon from '@mui/icons-material/FolderOff';
import {
	Box,
	CircularProgress,
	Paper,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Typography,
	useTheme
} from '@mui/material';

import {
	JobStatusData,
	SimulationInfo,
	SimulationInputFiles
} from '../../../../types/ResponseTypes';
import { SimulationListRow } from './SimulationListRow';

export interface SimulationListViewProps {
	simulations?: JobStatusData[];
	handleLoadResults?: (taskId: string | null, simulation: SimulationInfo) => void;
	handleShowInputFiles?: (inputFiles?: SimulationInputFiles, title?: string) => void;
	handleDelete?: (jobId: string) => void;
	handleCancel?: (jobId: string) => void;
	handleRefresh?: (jobId: string) => void;
	goToEditor?: () => void;
}

export function SimulationListView({
	simulations,
	handleLoadResults,
	handleDelete,
	handleCancel,
	handleRefresh,
	handleShowInputFiles,
	goToEditor
}: SimulationListViewProps) {
	const theme = useTheme();

	if (!simulations) {
		return (
			<Box
				sx={{
					display: 'flex',
					justifyContent: 'center',
					px: theme.spacing(2),
					py: theme.spacing(4)
				}}>
				<CircularProgress sx={{ marginTop: theme.spacing(4) }} />
			</Box>
		);
	}

	if (simulations.length === 0) {
		return (
			<Box
				sx={{
					display: 'flex',
					justifyContent: 'center',
					px: theme.spacing(2),
					py: theme.spacing(4)
				}}>
				<Typography
					variant='h5'
					sx={{
						color: theme.palette.text.disabled,
						textAlign: 'center',
						width: '100%',
						p: theme.spacing(8, 4),
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center'
					}}>
					<FolderOffIcon
						sx={{
							m: theme.spacing(0, 2),
							pb: theme.spacing(0.5),
							fontSize: theme.spacing(4)
						}}
					/>
					No simulations found
				</Typography>
			</Box>
		);
	}

	return (
		<Box
			sx={{
				width: '100%',
				px: theme.spacing(2),
				py: theme.spacing(2),
				boxSizing: 'border-box'
			}}>
			<TableContainer
				component={Paper}
				variant='outlined'
				sx={{
					borderColor: theme.palette.divider,
					borderRadius: 1,
					overflowX: 'auto'
				}}>
				<Table
					size='small'
					aria-label='Simulations list'
					sx={{
						minWidth: 900,
						tableLayout: 'fixed'
					}}>
					<colgroup>
						<col style={{ width: '44px' }} />
						<col />
						<col style={{ width: '112px' }} />
						<col style={{ width: '175px' }} />
						<col style={{ width: '148px' }} />
						<col style={{ width: '82px' }} />
						<col style={{ width: '240px' }} />
					</colgroup>
					<TableHead>
						<TableRow
							sx={{
								'backgroundColor':
									theme.palette.mode === 'dark'
										? 'rgba(255, 255, 255, 0.04)'
										: 'rgba(0, 0, 0, 0.03)',
								'& > th': {
									fontWeight: 700,
									fontSize: '0.75rem',
									textTransform: 'uppercase',
									letterSpacing: '0.04em',
									color: theme.palette.text.secondary,
									py: 1.25,
									whiteSpace: 'nowrap'
								},
								'& > th:not(:first-of-type)': {
									px: 1
								}
							}}>
							<TableCell
								sx={{ pl: 0.5, pr: 0 }}
								aria-label='Expand'
							/>
							<TableCell>Simulation</TableCell>
							<TableCell>Status</TableCell>
							<TableCell>Primaries &amp; Tasks</TableCell>
							<TableCell>Started</TableCell>
							<TableCell align='right'>Duration</TableCell>
							<TableCell align='right'>Actions</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{simulations.map(simulation => (
							<SimulationListRow
								key={simulation.jobId}
								simulationStatus={simulation}
								loadResults={
									handleLoadResults &&
									(taskId => handleLoadResults(taskId, simulation))
								}
								handleDelete={handleDelete}
								handleCancel={handleCancel}
								handleRefresh={handleRefresh}
								showInputFiles={handleShowInputFiles}
								goToEditor={goToEditor}
							/>
						))}
					</TableBody>
				</Table>
			</TableContainer>
		</Box>
	);
}
