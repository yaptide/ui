import FolderOffIcon from '@mui/icons-material/FolderOff';
import { Box, CircularProgress, GridProps, Typography, useTheme } from '@mui/material';

import { SimulatorType } from '../../../types/RequestTypes';
import { JobStatusData, SimulationInfo, SimulationInputFiles } from '../../../types/ResponseTypes';
import SimulationCard from './SimulationCard/SimulationCard';
import { SimulationListFilters } from './SimulationList/SimulationListFilters';
import { SimulationListView } from './SimulationList/SimulationListView';
import {
	PageNavigationProps,
	PageParamProps,
	SimulationPaginationFooter
} from './SimulationPanelBar';
import { SimulationsFilterBarProps } from './SimulationsGrid/SimulationsGridTypes';
import { SimulationViewMode } from './SimulationViewSwitcher';

type SimulationCardGridProps = {
	simulations?: JobStatusData[];
	handleLoadResults?: (taskId: string | null, simulation: SimulationInfo) => void;
	handleShowInputFiles?: (inputFiles?: SimulationInputFiles, title?: string) => void;
	handleDelete?: (jobId: string) => void;
	handleCancel?: (jobId: string) => void;
	handleRefresh?: (jobId: string) => void;
	goToEditor?: () => void;
} & GridProps;

export function SimulationCardGrid({
	simulations,
	handleLoadResults,
	handleDelete,
	handleCancel,
	handleRefresh,
	handleShowInputFiles,
	goToEditor
}: SimulationCardGridProps) {
	const theme = useTheme();

	return (
		<Box
			sx={{
				display: 'grid',
				gridTemplateColumns: 'repeat(auto-fit, 320px)',
				gridColumnGap: theme.spacing(1),
				gridRowGap: theme.spacing(1),
				justifyContent: 'center',
				px: theme.spacing(2),
				py: theme.spacing(4)
			}}>
			{simulations ? (
				simulations.length ? (
					simulations.map(simulation => (
						<SimulationCard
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
					))
				) : (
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
				)
			) : (
				<CircularProgress
					sx={{
						marginTop: theme.spacing(4),
						mx: 'auto'
					}}
				/>
			)}
		</Box>
	);
}

type PaginatedCardGridProps = {
	pageData: PageParamProps & PageNavigationProps;
	filterBarData?: SimulationsFilterBarProps;
	viewMode?: SimulationViewMode;
} & Omit<SimulationCardGridProps, 'layout'>;

export function PaginatedSimulationCardGrid({
	pageData,
	filterBarData,
	viewMode = 'grid',
	...simulationCardGridProps
}: PaginatedCardGridProps) {
	const hasActiveFilter = Boolean(filterBarData && filterBarData.statusFilter !== 'all');

	return (
		<Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', height: '100%' }}>
			{filterBarData && (
				<SimulationListFilters
					statusFilter={filterBarData.statusFilter}
					onStatusFilterChange={filterBarData.handleStatusFilterChange}
					totalCount={filterBarData.simulationsCount}
					displayedCount={simulationCardGridProps.simulations?.length}
					pageIdx={pageData.pageIdx}
					pageSize={pageData.pageSize}
				/>
			)}
			{viewMode === 'list' ? (
				<SimulationListView
					{...simulationCardGridProps}
					orderBy={pageData.orderBy}
					orderType={pageData.orderType}
					onOrderChange={(nextOrderType, nextOrderBy) =>
						pageData.handleOrderChange(nextOrderType, nextOrderBy, pageData.pageSize)
					}
					hasActiveFilter={hasActiveFilter}
					onResetFilter={
						filterBarData
							? () => filterBarData.handleStatusFilterChange('all')
							: undefined
					}
				/>
			) : (
				<SimulationCardGrid {...simulationCardGridProps} />
			)}
			<SimulationPaginationFooter {...pageData} />
		</Box>
	);
}

type SimulationsFromBackendProps = PaginatedCardGridProps & {
	isBackendAlive: boolean;
	simulator: SimulatorType;
};

export function PaginatedSimulationsGrid({
	isBackendAlive,
	simulator,
	children,
	...other
}: SimulationsFromBackendProps) {
	return <PaginatedSimulationCardGrid {...other} />;
}
