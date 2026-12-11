import FilterAltOffOutlinedIcon from '@mui/icons-material/FilterAltOffOutlined';
import FolderOffIcon from '@mui/icons-material/FolderOff';
import {
	Box,
	Button,
	CircularProgress,
	Paper,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	TableSortLabel,
	Typography,
	useTheme
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';

import { OrderBy, OrderType } from '../../../../types/RequestTypes';
import {
	JobStatusData,
	SimulationInfo,
	SimulationInputFiles
} from '../../../../types/ResponseTypes';
import { SimulationListFilters } from './SimulationListFilters';
import {
	countByPlatformFilter,
	countBySimulatorFilter,
	countByStatusFilter,
	DEFAULT_SORT_DIRECTION,
	filterSimulations,
	INITIAL_SIMULATION_FILTERS,
	SimulationListFilterState,
	SimulationSortColumn,
	SortDirection,
	sortSimulations
} from './SimulationListHelpers';
import { SimulationListRow } from './SimulationListRow';

export interface SimulationListViewProps {
	simulations?: JobStatusData[];
	orderBy?: OrderBy;
	orderType?: OrderType;
	handleLoadResults?: (taskId: string | null, simulation: SimulationInfo) => void;
	handleShowInputFiles?: (inputFiles?: SimulationInputFiles, title?: string) => void;
	handleDelete?: (jobId: string) => void;
	handleCancel?: (jobId: string) => void;
	handleRefresh?: (jobId: string) => void;
	goToEditor?: () => void;
}

const SORTABLE_COLUMNS: Array<{
	id: SimulationSortColumn;
	label: string;
	align?: 'left' | 'right';
}> = [
	{ id: 'title', label: 'Simulation' },
	{ id: 'simulator', label: 'Simulator' },
	{ id: 'platform', label: 'Platform' },
	{ id: 'status', label: 'Status' },
	{ id: 'primaries', label: 'Primaries & Tasks' },
	{ id: 'startTime', label: 'Started' },
	{ id: 'duration', label: 'Duration', align: 'right' }
];

export function SimulationListView({
	simulations,
	orderBy,
	orderType,
	handleLoadResults,
	handleDelete,
	handleCancel,
	handleRefresh,
	handleShowInputFiles,
	goToEditor
}: SimulationListViewProps) {
	const theme = useTheme();
	const [filters, setFilters] = useState<SimulationListFilterState>(INITIAL_SIMULATION_FILTERS);
	const [sort, setSort] = useState<{
		column: SimulationSortColumn;
		direction: SortDirection;
	} | null>(null);

	// Reset local column sort when the user changes the server/footer ordering controls
	useEffect(() => {
		setSort(null);
	}, [orderBy, orderType]);

	const handleSort = (column: SimulationSortColumn) => {
		setSort(prev => {
			if (prev?.column === column) {
				return {
					column,
					direction: prev.direction === 'asc' ? 'desc' : 'asc'
				};
			}

			return {
				column,
				direction: DEFAULT_SORT_DIRECTION[column]
			};
		});
	};

	const statusCounts = useMemo(() => countByStatusFilter(simulations ?? []), [simulations]);
	const simulatorCounts = useMemo(() => countBySimulatorFilter(simulations ?? []), [simulations]);
	const platformCounts = useMemo(() => countByPlatformFilter(simulations ?? []), [simulations]);

	const filteredSimulations = useMemo(() => {
		if (!simulations) return undefined;

		return filterSimulations(simulations, filters);
	}, [simulations, filters]);

	const displayedSimulations = useMemo(() => {
		if (!filteredSimulations || !sort) return filteredSimulations;

		return sortSimulations(filteredSimulations, sort.column, sort.direction);
	}, [filteredSimulations, sort]);

	if (!simulations || !displayedSimulations) {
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
			<SimulationListFilters
				filters={filters}
				onChange={setFilters}
				statusCounts={statusCounts}
				simulatorCounts={simulatorCounts}
				platformCounts={platformCounts}
				totalCount={simulations.length}
				filteredCount={displayedSimulations.length}
			/>

			{displayedSimulations.length === 0 ? (
				<Paper
					variant='outlined'
					sx={{
						borderColor: theme.palette.divider,
						borderRadius: 1,
						p: 5,
						display: 'flex',
						flexDirection: 'column',
						alignItems: 'center',
						gap: 1.5,
						textAlign: 'center'
					}}>
					<FilterAltOffOutlinedIcon
						sx={{ fontSize: 36, color: theme.palette.text.disabled }}
					/>
					<Typography
						variant='subtitle1'
						color='text.secondary'>
						No simulations match the current filters
					</Typography>
					<Button
						size='small'
						variant='outlined'
						onClick={() => setFilters(INITIAL_SIMULATION_FILTERS)}>
						Clear all filters
					</Button>
				</Paper>
			) : (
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
							minWidth: 1180,
							tableLayout: 'fixed'
						}}>
						<colgroup>
							<col style={{ width: '44px' }} />
							<col />
							<col style={{ width: '130px' }} />
							<col style={{ width: '104px' }} />
							<col style={{ width: '116px' }} />
							<col style={{ width: '180px' }} />
							<col style={{ width: '148px' }} />
							<col style={{ width: '110px' }} />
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
								{SORTABLE_COLUMNS.map(col => {
									const isActive = sort?.column === col.id;
									const direction = isActive
										? sort.direction
										: DEFAULT_SORT_DIRECTION[col.id];

									return (
										<TableCell
											key={col.id}
											align={col.align}
											sortDirection={isActive ? sort.direction : false}>
											<TableSortLabel
												active={isActive}
												direction={direction}
												onClick={() => handleSort(col.id)}
												sx={{
													'color': 'inherit',
													'&:hover': {
														color: theme.palette.text.primary
													},
													'&.Mui-active': {
														color: theme.palette.text.primary
													},
													'& .MuiTableSortLabel-icon': {
														fontSize: '1rem'
													}
												}}>
												{col.label}
											</TableSortLabel>
										</TableCell>
									);
								})}
								<TableCell align='right'>Actions</TableCell>
							</TableRow>
						</TableHead>
						<TableBody>
							{displayedSimulations.map(simulation => (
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
			)}
		</Box>
	);
}
