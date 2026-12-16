import { alpha, Box, Button, Chip, Paper, Theme, Typography, useTheme } from '@mui/material';

import { SimulationStatusFilter } from './SimulationListHelpers';

export interface SimulationListFiltersProps {
	statusFilter: SimulationStatusFilter;
	onStatusFilterChange: (next: SimulationStatusFilter) => void;
	totalCount?: number;
	displayedCount?: number;
	pageIdx?: number;
	pageSize?: number;
}

interface StatusOption {
	id: SimulationStatusFilter;
	label: string;
	getColor: (theme: Theme) => string;
}

const STATUS_OPTIONS: StatusOption[] = [
	{ id: 'all', label: 'All', getColor: theme => theme.palette.primary.main },
	{ id: 'running', label: 'Running', getColor: theme => theme.palette.info.main },
	{ id: 'pending', label: 'Pending', getColor: theme => theme.palette.secondary.main },
	{ id: 'finished', label: 'Finished', getColor: theme => theme.palette.success.main },
	{ id: 'failed', label: 'Failed', getColor: theme => theme.palette.error.main },
	{ id: 'canceled', label: 'Canceled', getColor: theme => theme.palette.grey[600] }
];

function formatTotalSummary(
	totalCount: number,
	displayedCount?: number,
	pageIdx = 1,
	pageSize = 10
): string {
	if (totalCount === 0) return '0 simulations';

	if (displayedCount !== undefined && displayedCount > 0 && totalCount > displayedCount) {
		const start = (pageIdx - 1) * pageSize + 1;
		const end = Math.min(start + displayedCount - 1, totalCount);

		return `Showing ${start}–${end} of ${totalCount} simulations`;
	}

	return `${totalCount} ${totalCount === 1 ? 'simulation' : 'simulations'}`;
}

export function SimulationListFilters({
	statusFilter,
	onStatusFilterChange,
	totalCount,
	displayedCount,
	pageIdx,
	pageSize
}: SimulationListFiltersProps) {
	const theme = useTheme();

	const handleStatusClick = (status: SimulationStatusFilter) => {
		if (status === 'all') {
			onStatusFilterChange('all');

			return;
		}

		onStatusFilterChange(statusFilter === status ? 'all' : status);
	};

	return (
		<Paper
			variant='outlined'
			sx={{
				mx: 2,
				mt: 2,
				borderRadius: 1.5,
				borderColor: theme.palette.divider
			}}>
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'space-between',
					flexWrap: 'wrap',
					gap: 1,
					px: 1.5,
					py: 1
				}}>
				<Box
					role='group'
					aria-label='Filter by status'
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.7
					}}>
					<Typography
						variant='caption'
						sx={{
							fontWeight: 700,
							fontSize: '0.68rem',
							textTransform: 'uppercase',
							letterSpacing: '0.05em',
							color: theme.palette.text.secondary,
							mr: 0.25
						}}>
						Status
					</Typography>
					{STATUS_OPTIONS.map(option => {
						const active = statusFilter === option.id;
						const accent = option.getColor(theme);

						return (
							<Chip
								key={option.id}
								size='small'
								clickable
								aria-pressed={active}
								onClick={() => handleStatusClick(option.id)}
								label={
									<Box
										sx={{
											display: 'inline-flex',
											alignItems: 'center',
											gap: 0.6
										}}>
										{option.id !== 'all' && (
											<Box
												component='span'
												sx={{
													width: 7,
													height: 7,
													borderRadius: '50%',
													backgroundColor: accent,
													flexShrink: 0
												}}
											/>
										)}
										<span>{option.label}</span>
									</Box>
								}
								sx={{
									'height': 26,
									'fontWeight': active ? 600 : 500,
									'fontSize': '0.76rem',
									'borderRadius': 1.5,
									'border': 1,
									'borderColor': active
										? alpha(accent, 0.6)
										: theme.palette.divider,
									'backgroundColor': active ? alpha(accent, 0.12) : 'transparent',
									'color': active ? theme.palette.text.primary : 'text.secondary',
									'&:hover': {
										backgroundColor: active
											? alpha(accent, 0.18)
											: theme.palette.action.hover
									}
								}}
							/>
						);
					})}
				</Box>

				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						gap: 1,
						ml: 'auto'
					}}>
					{totalCount !== undefined && (
						<Typography
							variant='caption'
							color='text.secondary'
							sx={{ fontVariantNumeric: 'tabular-nums' }}>
							{formatTotalSummary(totalCount, displayedCount, pageIdx, pageSize)}
						</Typography>
					)}
					{statusFilter !== 'all' && (
						<Button
							size='small'
							variant='text'
							color='inherit'
							onClick={() => onStatusFilterChange('all')}
							sx={{
								height: 26,
								minWidth: 'auto',
								px: 1,
								textTransform: 'none',
								fontSize: '0.76rem',
								color: theme.palette.text.secondary
							}}>
							Reset
						</Button>
					)}
				</Box>
			</Box>
		</Paper>
	);
}
