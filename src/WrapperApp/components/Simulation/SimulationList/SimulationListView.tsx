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

import { OrderBy, OrderType } from '../../../../types/RequestTypes';
import {
	JobStatusData,
	SimulationInfo,
	SimulationInputFiles
} from '../../../../types/ResponseTypes';
import { SimulationListRow } from './SimulationListRow';

export interface SimulationListViewProps {
	simulations?: JobStatusData[];
	orderBy?: OrderBy;
	orderType?: OrderType;
	onOrderChange?: (orderType: OrderType, orderBy: OrderBy) => void;
	hasActiveFilter?: boolean;
	onResetFilter?: () => void;
	handleLoadResults?: (taskId: string | null, simulation: SimulationInfo) => void;
	handleShowInputFiles?: (inputFiles?: SimulationInputFiles, title?: string) => void;
	handleDelete?: (jobId: string) => void;
	handleCancel?: (jobId: string) => void;
	handleRefresh?: (jobId: string) => void;
	goToEditor?: () => void;
}

interface SortableColumnConfig {
	orderBy: OrderBy;
	label: string;
	defaultOrderType: OrderType;
	align?: 'left' | 'right';
}

const SORTABLE_COLUMNS: SortableColumnConfig[] = [
	{ orderBy: OrderBy.TITLE, label: 'Simulation', defaultOrderType: OrderType.ASCEND },
	{ orderBy: OrderBy.SIM_TYPE, label: 'Simulator', defaultOrderType: OrderType.ASCEND },
	{ orderBy: OrderBy.PLATFORM, label: 'Platform', defaultOrderType: OrderType.ASCEND },
	{ orderBy: OrderBy.JOB_STATE, label: 'Status', defaultOrderType: OrderType.ASCEND },
	{ orderBy: OrderBy.PRIMARIES, label: 'Primaries & Tasks', defaultOrderType: OrderType.DESCEND },
	{ orderBy: OrderBy.START_TIME, label: 'Started', defaultOrderType: OrderType.DESCEND },
	{
		orderBy: OrderBy.DURATION,
		label: 'Duration',
		defaultOrderType: OrderType.DESCEND,
		align: 'right'
	}
];

export function SimulationListView({
	simulations,
	orderBy,
	orderType,
	onOrderChange,
	hasActiveFilter = false,
	onResetFilter,
	handleLoadResults,
	handleDelete,
	handleCancel,
	handleRefresh,
	handleShowInputFiles,
	goToEditor
}: SimulationListViewProps) {
	const theme = useTheme();

	const handleColumnSortClick = (column: SortableColumnConfig) => {
		if (!onOrderChange) return;

		if (orderBy === column.orderBy) {
			const nextOrderType =
				orderType === OrderType.ASCEND ? OrderType.DESCEND : OrderType.ASCEND;

			onOrderChange(nextOrderType, column.orderBy);

			return;
		}

		onOrderChange(column.defaultOrderType, column.orderBy);
	};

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
		if (hasActiveFilter) {
			return (
				<Box
					sx={{
						width: '100%',
						px: theme.spacing(2),
						py: theme.spacing(2),
						boxSizing: 'border-box'
					}}>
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
							No simulations match the current filter
						</Typography>
						{onResetFilter && (
							<Button
								size='small'
								variant='outlined'
								onClick={onResetFilter}>
								Show all simulations
							</Button>
						)}
					</Paper>
				</Box>
			);
		}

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
						minWidth: 1080,
						tableLayout: 'fixed'
					}}>
					<colgroup>
						<col style={{ width: '44px' }} />
						<col />
						<col style={{ width: '122px' }} />
						<col style={{ width: '96px' }} />
						<col style={{ width: '112px' }} />
						<col style={{ width: '175px' }} />
						<col style={{ width: '148px' }} />
						<col style={{ width: '86px' }} />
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
							{SORTABLE_COLUMNS.map(column => {
								const isActive = orderBy === column.orderBy;
								const direction: 'asc' | 'desc' = isActive
									? orderType === OrderType.ASCEND
										? 'asc'
										: 'desc'
									: column.defaultOrderType === OrderType.ASCEND
										? 'asc'
										: 'desc';

								return (
									<TableCell
										key={column.orderBy}
										align={column.align}
										sortDirection={
											onOrderChange && isActive ? direction : false
										}>
										{onOrderChange ? (
											<TableSortLabel
												active={isActive}
												direction={direction}
												onClick={() => handleColumnSortClick(column)}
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
												{column.label}
											</TableSortLabel>
										) : (
											column.label
										)}
									</TableCell>
								);
							})}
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
