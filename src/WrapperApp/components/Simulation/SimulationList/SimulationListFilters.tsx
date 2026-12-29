import ClearIcon from '@mui/icons-material/Clear';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import SearchIcon from '@mui/icons-material/Search';
import TuneIcon from '@mui/icons-material/Tune';
import {
	alpha,
	Box,
	Button,
	Chip,
	Collapse,
	Divider,
	IconButton,
	InputAdornment,
	MenuItem,
	Paper,
	Select,
	TextField,
	Theme,
	Typography,
	useTheme
} from '@mui/material';
import { useEffect, useRef, useState } from 'react';

import {
	countActiveRangeFilters,
	DurationUnit,
	hasActiveSimulationFilters,
	PLATFORM_FILTER_OPTIONS,
	SimulationListQueryState,
	SimulationStatusFilter,
	SIMULATOR_FILTER_OPTIONS,
	validateRangeFilters
} from './SimulationListHelpers';

export interface SimulationListFiltersProps {
	queryState: SimulationListQueryState;
	onFiltersChange: (patch: Partial<SimulationListQueryState>) => void;
	onResetFilters: () => void;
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

const SEARCH_DEBOUNCE_MS = 300;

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

function formatRangeSummary(from: string, to: string, suffix = ''): string {
	const suffixText = suffix ? ` ${suffix}` : '';

	if (from && to) return `${from} – ${to}${suffixText}`;
	if (from) return `≥ ${from}${suffixText}`;

	return `≤ ${to}${suffixText}`;
}

export function SimulationListFilters({
	queryState,
	onFiltersChange,
	onResetFilters,
	totalCount,
	displayedCount,
	pageIdx,
	pageSize
}: SimulationListFiltersProps) {
	const theme = useTheme();
	const [showRangeFilters, setShowRangeFilters] = useState(false);
	const [searchInput, setSearchInput] = useState(queryState.searchQuery);
	const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		setSearchInput(queryState.searchQuery);
	}, [queryState.searchQuery]);

	useEffect(() => {
		return () => {
			if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
		};
	}, []);

	const rangeErrors = validateRangeFilters(queryState);
	const activeRangeCount = countActiveRangeFilters(queryState);
	const hasActiveFilters = hasActiveSimulationFilters(queryState);

	const handleStatusClick = (status: SimulationStatusFilter) => {
		if (status === 'all') {
			onFiltersChange({ statusFilter: 'all' });

			return;
		}

		onFiltersChange({
			statusFilter: queryState.statusFilter === status ? 'all' : status
		});
	};

	const handleSimulatorClick = (simulatorId: string) => {
		if (simulatorId === 'all') {
			onFiltersChange({ simulatorFilter: 'all' });

			return;
		}

		onFiltersChange({
			simulatorFilter: queryState.simulatorFilter === simulatorId ? 'all' : simulatorId
		});
	};

	const handlePlatformClick = (platformId: string) => {
		if (platformId === 'all') {
			onFiltersChange({ platformFilter: 'all' });

			return;
		}

		onFiltersChange({
			platformFilter: queryState.platformFilter === platformId ? 'all' : platformId
		});
	};

	const handleSearchChange = (nextValue: string) => {
		setSearchInput(nextValue);

		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current);
		}

		debounceTimerRef.current = setTimeout(() => {
			debounceTimerRef.current = null;
			onFiltersChange({ searchQuery: nextValue });
		}, SEARCH_DEBOUNCE_MS);
	};

	const handleSearchSubmitNow = (value: string) => {
		if (debounceTimerRef.current) {
			clearTimeout(debounceTimerRef.current);
			debounceTimerRef.current = null;
		}

		setSearchInput(value);
		onFiltersChange({ searchQuery: value });
	};

	const pillLabelSx = {
		fontWeight: 700,
		fontSize: '0.68rem',
		textTransform: 'uppercase' as const,
		letterSpacing: '0.05em',
		color: theme.palette.text.secondary,
		mr: 0.25
	};

	const neutralPillSx = (active: boolean) => ({
		'height': 26,
		'fontWeight': active ? 600 : 500,
		'fontSize': '0.76rem',
		'borderRadius': 1.5,
		'border': 1,
		'borderColor': active ? alpha(theme.palette.primary.main, 0.6) : theme.palette.divider,
		'backgroundColor': active ? alpha(theme.palette.primary.main, 0.12) : 'transparent',
		'color': active ? theme.palette.text.primary : 'text.secondary',
		'&:hover': {
			backgroundColor: active
				? alpha(theme.palette.primary.main, 0.18)
				: theme.palette.action.hover
		}
	});

	const rangeCardSx = {
		p: 1.25,
		borderRadius: 1,
		border: 1,
		borderColor: theme.palette.divider,
		backgroundColor:
			theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : 'rgba(0, 0, 0, 0.015)',
		display: 'flex',
		flexDirection: 'column' as const,
		gap: 0.75
	};

	const activeRangeChips: Array<{
		id: string;
		label: string;
		onClear: () => void;
	}> = [];

	if (queryState.startDateFrom || queryState.startDateTo) {
		activeRangeChips.push({
			id: 'startDate',
			label: `Start: ${formatRangeSummary(queryState.startDateFrom, queryState.startDateTo)}`,
			onClear: () => onFiltersChange({ startDateFrom: '', startDateTo: '' })
		});
	}

	if (queryState.endDateFrom || queryState.endDateTo) {
		activeRangeChips.push({
			id: 'endDate',
			label: `End: ${formatRangeSummary(queryState.endDateFrom, queryState.endDateTo)}`,
			onClear: () => onFiltersChange({ endDateFrom: '', endDateTo: '' })
		});
	}

	if (queryState.durationFrom || queryState.durationTo) {
		activeRangeChips.push({
			id: 'duration',
			label: `Duration: ${formatRangeSummary(
				queryState.durationFrom,
				queryState.durationTo,
				queryState.durationUnit
			)}`,
			onClear: () => onFiltersChange({ durationFrom: '', durationTo: '' })
		});
	}

	if (queryState.primariesFrom || queryState.primariesTo) {
		activeRangeChips.push({
			id: 'primaries',
			label: `Primaries: ${formatRangeSummary(
				queryState.primariesFrom,
				queryState.primariesTo
			)}`,
			onClear: () => onFiltersChange({ primariesFrom: '', primariesTo: '' })
		});
	}

	return (
		<Paper
			variant='outlined'
			sx={{
				mx: 2,
				mt: 2,
				borderRadius: 1.5,
				borderColor: theme.palette.divider
			}}>
			{/* Row 1: Status pills + total count + Range filters toggle + Reset */}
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
						sx={pillLabelSx}>
						Status
					</Typography>
					{STATUS_OPTIONS.map(option => {
						const active = queryState.statusFilter === option.id;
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
						flexWrap: 'wrap',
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
					<Button
						size='small'
						variant={showRangeFilters || activeRangeCount > 0 ? 'outlined' : 'text'}
						color={activeRangeCount > 0 ? 'primary' : 'inherit'}
						aria-expanded={showRangeFilters}
						startIcon={<TuneIcon sx={{ fontSize: 16 }} />}
						endIcon={
							showRangeFilters ? (
								<ExpandLessIcon sx={{ fontSize: 16 }} />
							) : (
								<ExpandMoreIcon sx={{ fontSize: 16 }} />
							)
						}
						onClick={() => setShowRangeFilters(prev => !prev)}
						sx={{
							height: 28,
							px: 1.1,
							textTransform: 'none',
							fontSize: '0.76rem'
						}}>
						{activeRangeCount > 0 ? `Filters (${activeRangeCount})` : 'Filters'}
					</Button>
					{hasActiveFilters && (
						<Button
							size='small'
							variant='text'
							color='inherit'
							onClick={() => {
								if (debounceTimerRef.current) {
									clearTimeout(debounceTimerRef.current);
									debounceTimerRef.current = null;
								}

								setSearchInput('');
								onResetFilters();
							}}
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

			<Divider />

			{/* Row 2: Search + Simulator pills + Platform pills */}
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					flexWrap: 'wrap',
					gap: 1.5,
					px: 1.5,
					py: 1
				}}>
				<TextField
					size='small'
					value={searchInput}
					onChange={e => handleSearchChange(e.target.value)}
					onKeyDown={e => {
						if (e.key === 'Enter') {
							handleSearchSubmitNow(searchInput);
						}
					}}
					placeholder='Search title or Job ID'
					sx={{
						'minWidth': 210,
						'flex': '1 1 220px',
						'maxWidth': 320,
						'& .MuiInputBase-root': {
							height: 30,
							fontSize: '0.8rem'
						}
					}}
					slotProps={{
						htmlInput: { 'aria-label': 'Search simulations by title or Job ID' },
						input: {
							startAdornment: (
								<InputAdornment position='start'>
									<SearchIcon
										sx={{ fontSize: 16, color: theme.palette.text.secondary }}
									/>
								</InputAdornment>
							),
							endAdornment: searchInput ? (
								<InputAdornment position='end'>
									<IconButton
										size='small'
										aria-label='Clear search'
										onClick={() => handleSearchSubmitNow('')}
										edge='end'>
										<ClearIcon sx={{ fontSize: 15 }} />
									</IconButton>
								</InputAdornment>
							) : undefined
						}
					}}
				/>

				<Box
					role='group'
					aria-label='Filter by simulator'
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.6
					}}>
					<Typography
						variant='caption'
						sx={pillLabelSx}>
						Simulator
					</Typography>
					{SIMULATOR_FILTER_OPTIONS.map(option => {
						const active = queryState.simulatorFilter === option.id;

						return (
							<Chip
								key={option.id}
								size='small'
								clickable
								aria-pressed={active}
								label={option.label}
								onClick={() => handleSimulatorClick(option.id)}
								sx={neutralPillSx(active)}
							/>
						);
					})}
				</Box>

				<Box
					role='group'
					aria-label='Filter by platform'
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.6
					}}>
					<Typography
						variant='caption'
						sx={pillLabelSx}>
						Platform
					</Typography>
					{PLATFORM_FILTER_OPTIONS.map(option => {
						const active = queryState.platformFilter === option.id;

						return (
							<Chip
								key={option.id}
								size='small'
								clickable
								aria-pressed={active}
								label={option.label}
								onClick={() => handlePlatformClick(option.id)}
								sx={neutralPillSx(active)}
							/>
						);
					})}
				</Box>
			</Box>

			{/* Active range filter summary chips when collapsed */}
			{!showRangeFilters && activeRangeChips.length > 0 && (
				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.75,
						px: 1.5,
						pb: 1
					}}>
					{activeRangeChips.map(chip => (
						<Chip
							key={chip.id}
							size='small'
							label={chip.label}
							onDelete={chip.onClear}
							sx={{ fontSize: '0.74rem', height: 24 }}
						/>
					))}
				</Box>
			)}

			{/* Collapsible Range Filters */}
			<Collapse
				in={showRangeFilters}
				unmountOnExit>
				<Divider />
				<Box
					sx={{
						display: 'grid',
						gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
						gap: 1.25,
						p: 1.5
					}}>
					{/* Start date range */}
					<Box sx={rangeCardSx}>
						<Typography
							variant='caption'
							sx={pillLabelSx}>
							Start date
						</Typography>
						<TextField
							size='small'
							type='datetime-local'
							label='From'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: { 'aria-label': 'Start date from' }
							}}
							value={queryState.startDateFrom}
							error={Boolean(rangeErrors.startDateError)}
							onChange={e => onFiltersChange({ startDateFrom: e.target.value })}
						/>
						<TextField
							size='small'
							type='datetime-local'
							label='To'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: { 'aria-label': 'Start date to' }
							}}
							value={queryState.startDateTo}
							error={Boolean(rangeErrors.startDateError)}
							helperText={rangeErrors.startDateError}
							onChange={e => onFiltersChange({ startDateTo: e.target.value })}
						/>
					</Box>

					{/* End date range */}
					<Box sx={rangeCardSx}>
						<Typography
							variant='caption'
							sx={pillLabelSx}>
							End time
						</Typography>
						<TextField
							size='small'
							type='datetime-local'
							label='From'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: { 'aria-label': 'End time from' }
							}}
							value={queryState.endDateFrom}
							error={Boolean(rangeErrors.endDateError)}
							onChange={e => onFiltersChange({ endDateFrom: e.target.value })}
						/>
						<TextField
							size='small'
							type='datetime-local'
							label='To'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: { 'aria-label': 'End time to' }
							}}
							value={queryState.endDateTo}
							error={Boolean(rangeErrors.endDateError)}
							helperText={rangeErrors.endDateError}
							onChange={e => onFiltersChange({ endDateTo: e.target.value })}
						/>
					</Box>

					{/* Duration range */}
					<Box sx={rangeCardSx}>
						<Box
							sx={{
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'space-between',
								gap: 1
							}}>
							<Typography
								variant='caption'
								sx={pillLabelSx}>
								Duration
							</Typography>
							<Select
								size='small'
								value={queryState.durationUnit}
								inputProps={{ 'aria-label': 'Duration unit' }}
								onChange={e =>
									onFiltersChange({
										durationUnit: e.target.value as DurationUnit
									})
								}
								sx={{
									'height': 24,
									'fontSize': '0.75rem',
									'& .MuiSelect-select': { py: 0.25, px: 1 }
								}}>
								<MenuItem value='sec'>sec</MenuItem>
								<MenuItem value='min'>min</MenuItem>
								<MenuItem value='hr'>hr</MenuItem>
							</Select>
						</Box>
						<TextField
							size='small'
							type='number'
							label='Min'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: { 'min': 0, 'aria-label': 'Minimum duration' }
							}}
							value={queryState.durationFrom}
							error={Boolean(rangeErrors.durationError)}
							onChange={e => onFiltersChange({ durationFrom: e.target.value })}
						/>
						<TextField
							size='small'
							type='number'
							label='Max'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: { 'min': 0, 'aria-label': 'Maximum duration' }
							}}
							value={queryState.durationTo}
							error={Boolean(rangeErrors.durationError)}
							helperText={rangeErrors.durationError}
							onChange={e => onFiltersChange({ durationTo: e.target.value })}
						/>
					</Box>

					{/* Primaries range */}
					<Box sx={rangeCardSx}>
						<Typography
							variant='caption'
							sx={pillLabelSx}>
							Size (Primaries)
						</Typography>
						<TextField
							size='small'
							type='number'
							label='Min'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: {
									'min': 0,
									'step': 1,
									'aria-label': 'Minimum primaries'
								}
							}}
							value={queryState.primariesFrom}
							error={Boolean(rangeErrors.primariesError)}
							onChange={e => onFiltersChange({ primariesFrom: e.target.value })}
						/>
						<TextField
							size='small'
							type='number'
							label='Max'
							slotProps={{
								inputLabel: { shrink: true },
								htmlInput: {
									'min': 0,
									'step': 1,
									'aria-label': 'Maximum primaries'
								}
							}}
							value={queryState.primariesTo}
							error={Boolean(rangeErrors.primariesError)}
							helperText={rangeErrors.primariesError}
							onChange={e => onFiltersChange({ primariesTo: e.target.value })}
						/>
					</Box>
				</Box>
			</Collapse>
		</Paper>
	);
}
