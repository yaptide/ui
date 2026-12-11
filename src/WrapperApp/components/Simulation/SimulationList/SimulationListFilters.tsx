import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import CloseIcon from '@mui/icons-material/Close';
import DataUsageOutlinedIcon from '@mui/icons-material/DataUsageOutlined';
import EventAvailableOutlinedIcon from '@mui/icons-material/EventAvailableOutlined';
import SearchIcon from '@mui/icons-material/Search';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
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
import { ReactNode, useState } from 'react';

import {
	countActiveRangeFilters,
	DurationFilterUnit,
	formatSimulatorLabel,
	hasAnyActiveFilter,
	INITIAL_SIMULATION_FILTERS,
	parseDateBoundaryMs,
	parseOptionalNumber,
	SimulationListFilterState,
	SimulationStatusFilter
} from './SimulationListHelpers';

export interface SimulationListFiltersProps {
	filters: SimulationListFilterState;
	onChange: (next: SimulationListFilterState) => void;
	statusCounts: Record<SimulationStatusFilter, number>;
	simulatorCounts: Record<string, number>;
	platformCounts: Record<string, number>;
	totalCount: number;
	filteredCount: number;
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

const DURATION_UNITS: Array<{ value: DurationFilterUnit; label: string }> = [
	{ value: 's', label: 'sec' },
	{ value: 'min', label: 'min' },
	{ value: 'h', label: 'hr' }
];

function FilterSectionCard({
	icon,
	title,
	hasValue,
	isInvalid = false,
	onClear,
	children
}: {
	icon: ReactNode;
	title: string;
	hasValue: boolean;
	isInvalid?: boolean;
	onClear: () => void;
	children: ReactNode;
}) {
	const theme = useTheme();

	return (
		<Box
			sx={{
				p: 1.25,
				borderRadius: 1,
				border: 1,
				borderColor: isInvalid
					? theme.palette.error.main
					: hasValue
						? alpha(theme.palette.primary.main, 0.45)
						: theme.palette.divider,
				backgroundColor: theme.palette.background.paper,
				transition: theme.transitions.create(['border-color', 'background-color'], {
					duration: theme.transitions.duration.shortest
				})
			}}>
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'space-between',
					mb: 1,
					minHeight: 20
				}}>
				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						gap: 0.75,
						color: isInvalid
							? theme.palette.error.main
							: hasValue
								? theme.palette.primary.main
								: theme.palette.text.secondary
					}}>
					{icon}
					<Typography
						variant='caption'
						sx={{
							fontWeight: 700,
							textTransform: 'uppercase',
							letterSpacing: '0.05em',
							color: 'inherit',
							lineHeight: 1
						}}>
						{title}
					</Typography>
				</Box>
				{hasValue && (
					<IconButton
						size='small'
						aria-label={`Clear ${title} filter`}
						onClick={onClear}
						sx={{ p: 0.25 }}>
						<CloseIcon sx={{ fontSize: 14 }} />
					</IconButton>
				)}
			</Box>
			{children}
			{isInvalid && (
				<Typography
					variant='caption'
					color='error'
					sx={{ display: 'block', mt: 0.5, fontSize: '0.7rem' }}>
					“From” should be less than or equal to “To”
				</Typography>
			)}
		</Box>
	);
}

function formatDateChipValue(value: string): string {
	return value.trim().replace('T', ' ');
}

function formatRangeSummary(from: string, to: string, suffix = ''): string {
	const trimmedFrom = from.trim();
	const trimmedTo = to.trim();
	const unit = suffix ? ` ${suffix}` : '';

	if (trimmedFrom && trimmedTo) return `${trimmedFrom} – ${trimmedTo}${unit}`;
	if (trimmedFrom) return `≥ ${trimmedFrom}${unit}`;

	return `≤ ${trimmedTo}${unit}`;
}

export function SimulationListFilters({
	filters,
	onChange,
	statusCounts,
	simulatorCounts,
	platformCounts,
	totalCount,
	filteredCount
}: SimulationListFiltersProps) {
	const theme = useTheme();
	const [showAdvanced, setShowAdvanced] = useState(false);

	const activeRangeCount = countActiveRangeFilters(filters);
	const anyActive = hasAnyActiveFilter(filters);

	const update = (patch: Partial<SimulationListFilterState>) => {
		onChange({ ...filters, ...patch });
	};

	const handleStatusClick = (status: SimulationStatusFilter) => {
		if (status === 'all') {
			update({ status: 'all' });

			return;
		}

		update({ status: filters.status === status ? 'all' : status });
	};

	const handleSimulatorClick = (simulator: string) => {
		if (simulator === 'all') {
			update({ simulator: 'all' });

			return;
		}

		update({ simulator: filters.simulator === simulator ? 'all' : simulator });
	};

	const handlePlatformClick = (platform: string) => {
		if (platform === 'all') {
			update({ platform: 'all' });

			return;
		}

		update({ platform: filters.platform === platform ? 'all' : platform });
	};

	const simulatorOptions = Object.keys(simulatorCounts).map(key => ({
		id: key,
		label: key === 'all' ? 'All' : (formatSimulatorLabel(key) ?? key),
		count: simulatorCounts[key] ?? 0
	}));

	const platformOptions = Object.keys(platformCounts).map(key => ({
		id: key,
		label: key === 'all' ? 'All' : key,
		count: platformCounts[key] ?? 0
	}));

	const hasStartFilter = Boolean(filters.startFrom.trim() || filters.startTo.trim());
	const hasEndFilter = Boolean(filters.endFrom.trim() || filters.endTo.trim());
	const hasDurationFilter = Boolean(filters.durationMin.trim() || filters.durationMax.trim());
	const hasSizeFilter = Boolean(filters.sizeMin.trim() || filters.sizeMax.trim());

	const startFromMs = parseDateBoundaryMs(filters.startFrom, 'from');
	const startToMs = parseDateBoundaryMs(filters.startTo, 'to');
	const isStartRangeInvalid =
		startFromMs !== undefined && startToMs !== undefined && startFromMs > startToMs;

	const endFromMs = parseDateBoundaryMs(filters.endFrom, 'from');
	const endToMs = parseDateBoundaryMs(filters.endTo, 'to');
	const isEndRangeInvalid =
		endFromMs !== undefined && endToMs !== undefined && endFromMs > endToMs;

	const durationMinVal = parseOptionalNumber(filters.durationMin);
	const durationMaxVal = parseOptionalNumber(filters.durationMax);
	const isDurationRangeInvalid =
		durationMinVal !== undefined &&
		durationMaxVal !== undefined &&
		durationMinVal > durationMaxVal;

	const sizeMinVal = parseOptionalNumber(filters.sizeMin);
	const sizeMaxVal = parseOptionalNumber(filters.sizeMax);
	const isSizeRangeInvalid =
		sizeMinVal !== undefined && sizeMaxVal !== undefined && sizeMinVal > sizeMaxVal;

	const makeDateFieldSlotProps = (ariaLabel: string) => ({
		inputLabel: { shrink: true },
		htmlInput: {
			'aria-label': ariaLabel,
			'style': { colorScheme: theme.palette.mode }
		}
	});

	const compactInputSx = {
		'& .MuiInputBase-input': {
			fontSize: '0.8rem',
			py: 0.75
		},
		'& .MuiInputLabel-root': {
			fontSize: '0.8rem'
		}
	};

	return (
		<Paper
			variant='outlined'
			sx={{
				mb: 1.5,
				borderRadius: 1.5,
				borderColor: theme.palette.divider,
				overflow: 'hidden'
			}}>
			{/* Primary Row: Status Pills + Search + Range Filters Toggle */}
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
				{/* Status filter pills */}
				<Box
					role='group'
					aria-label='Filter by status'
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.75
					}}>
					{STATUS_OPTIONS.map(option => {
						const active = filters.status === option.id;
						const count = statusCounts[option.id] ?? 0;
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
											gap: 0.65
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
										<Box
											component='span'
											sx={{
												px: 0.6,
												py: 0.05,
												borderRadius: 10,
												fontSize: '0.68rem',
												fontWeight: 600,
												fontVariantNumeric: 'tabular-nums',
												backgroundColor: active
													? alpha(accent, 0.2)
													: theme.palette.mode === 'dark'
														? 'rgba(255, 255, 255, 0.08)'
														: 'rgba(0, 0, 0, 0.06)',
												color: active
													? accent
													: theme.palette.text.secondary
											}}>
											{count}
										</Box>
									</Box>
								}
								sx={{
									'height': 28,
									'fontWeight': active ? 600 : 500,
									'fontSize': '0.78rem',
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

				{/* Right controls: search, advanced filter toggle, reset */}
				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.75,
						ml: 'auto'
					}}>
					<TextField
						size='small'
						value={filters.search}
						onChange={e => update({ search: e.target.value })}
						placeholder='Search title or ID…'
						slotProps={{
							htmlInput: { 'aria-label': 'Search simulations' },
							input: {
								startAdornment: (
									<InputAdornment position='start'>
										<SearchIcon
											sx={{
												fontSize: 16,
												color: theme.palette.text.secondary
											}}
										/>
									</InputAdornment>
								),
								endAdornment: filters.search ? (
									<InputAdornment position='end'>
										<IconButton
											size='small'
											aria-label='Clear search'
											onClick={() => update({ search: '' })}
											sx={{ p: 0.25 }}>
											<CloseIcon sx={{ fontSize: 14 }} />
										</IconButton>
									</InputAdornment>
								) : undefined
							}
						}}
						sx={{
							'width': { xs: '100%', sm: 185 },
							'& .MuiInputBase-input': {
								fontSize: '0.8rem',
								py: 0.55
							}
						}}
					/>

					<Button
						size='small'
						variant={activeRangeCount > 0 ? 'contained' : 'outlined'}
						color={showAdvanced || activeRangeCount > 0 ? 'primary' : 'inherit'}
						startIcon={<TuneIcon sx={{ fontSize: 16 }} />}
						aria-expanded={showAdvanced}
						onClick={() => setShowAdvanced(prev => !prev)}
						sx={{
							height: 30,
							px: 1.25,
							textTransform: 'none',
							fontWeight: 600,
							fontSize: '0.78rem',
							borderColor:
								!showAdvanced && activeRangeCount === 0
									? theme.palette.divider
									: undefined,
							color:
								!showAdvanced && activeRangeCount === 0
									? theme.palette.text.secondary
									: undefined,
							backgroundColor:
								showAdvanced && activeRangeCount === 0
									? alpha(theme.palette.primary.main, 0.08)
									: undefined
						}}>
						Filters{activeRangeCount > 0 ? ` (${activeRangeCount})` : ''}
					</Button>

					{anyActive && (
						<Button
							size='small'
							variant='text'
							color='inherit'
							onClick={() => onChange(INITIAL_SIMULATION_FILTERS)}
							sx={{
								height: 30,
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

			{/* Secondary Row: Simulator & Platform filter pills */}
			<Box
				sx={{
					display: 'flex',
					alignItems: 'center',
					flexWrap: 'wrap',
					gap: 1.5,
					px: 1.5,
					py: 0.75,
					borderTop: 1,
					borderColor: alpha(theme.palette.divider, 0.7),
					backgroundColor:
						theme.palette.mode === 'dark'
							? 'rgba(255, 255, 255, 0.015)'
							: 'rgba(0, 0, 0, 0.012)'
				}}>
				{/* Simulator pills */}
				<Box
					role='group'
					aria-label='Filter by simulator'
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.65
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
						Simulator
					</Typography>
					{simulatorOptions.map(option => {
						const active = filters.simulator === option.id;
						const accent = theme.palette.primary.main;

						return (
							<Chip
								key={option.id}
								size='small'
								clickable
								aria-pressed={active}
								onClick={() => handleSimulatorClick(option.id)}
								label={
									<Box
										sx={{
											display: 'inline-flex',
											alignItems: 'center',
											gap: 0.55
										}}>
										<span>{option.label}</span>
										<Box
											component='span'
											sx={{
												px: 0.55,
												py: 0.05,
												borderRadius: 10,
												fontSize: '0.66rem',
												fontWeight: 600,
												fontVariantNumeric: 'tabular-nums',
												backgroundColor: active
													? alpha(accent, 0.2)
													: theme.palette.mode === 'dark'
														? 'rgba(255, 255, 255, 0.08)'
														: 'rgba(0, 0, 0, 0.06)',
												color: active
													? accent
													: theme.palette.text.secondary
											}}>
											{option.count}
										</Box>
									</Box>
								}
								sx={{
									'height': 25,
									'fontWeight': active ? 600 : 500,
									'fontSize': '0.75rem',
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

				<Divider
					orientation='vertical'
					flexItem
					sx={{ display: { xs: 'none', sm: 'block' }, my: 0.25 }}
				/>

				{/* Platform pills */}
				<Box
					role='group'
					aria-label='Filter by platform'
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.65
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
						Platform
					</Typography>
					{platformOptions.map(option => {
						const active = filters.platform === option.id;
						const accent = theme.palette.secondary.main;

						return (
							<Chip
								key={option.id}
								size='small'
								clickable
								aria-pressed={active}
								onClick={() => handlePlatformClick(option.id)}
								label={
									<Box
										sx={{
											display: 'inline-flex',
											alignItems: 'center',
											gap: 0.55
										}}>
										<span>{option.label}</span>
										<Box
											component='span'
											sx={{
												px: 0.55,
												py: 0.05,
												borderRadius: 10,
												fontSize: '0.66rem',
												fontWeight: 600,
												fontVariantNumeric: 'tabular-nums',
												backgroundColor: active
													? alpha(accent, 0.2)
													: theme.palette.mode === 'dark'
														? 'rgba(255, 255, 255, 0.08)'
														: 'rgba(0, 0, 0, 0.06)',
												color: active
													? accent
													: theme.palette.text.secondary
											}}>
											{option.count}
										</Box>
									</Box>
								}
								sx={{
									'height': 25,
									'fontWeight': active ? 600 : 500,
									'fontSize': '0.75rem',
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
			</Box>

			{/* Active range chips strip when advanced drawer is collapsed */}
			{!showAdvanced && activeRangeCount > 0 && (
				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						flexWrap: 'wrap',
						gap: 0.75,
						px: 1.5,
						pb: 1
					}}>
					{hasStartFilter && (
						<Chip
							size='small'
							variant='outlined'
							color='primary'
							label={`Started: ${formatRangeSummary(
								formatDateChipValue(filters.startFrom),
								formatDateChipValue(filters.startTo)
							)}`}
							onDelete={() => update({ startFrom: '', startTo: '' })}
							sx={{ height: 24, fontSize: '0.72rem' }}
						/>
					)}
					{hasEndFilter && (
						<Chip
							size='small'
							variant='outlined'
							color='primary'
							label={`Ended: ${formatRangeSummary(
								formatDateChipValue(filters.endFrom),
								formatDateChipValue(filters.endTo)
							)}`}
							onDelete={() => update({ endFrom: '', endTo: '' })}
							sx={{ height: 24, fontSize: '0.72rem' }}
						/>
					)}
					{hasDurationFilter && (
						<Chip
							size='small'
							variant='outlined'
							color='primary'
							label={`Duration: ${formatRangeSummary(
								filters.durationMin,
								filters.durationMax,
								filters.durationUnit
							)}`}
							onDelete={() => update({ durationMin: '', durationMax: '' })}
							sx={{ height: 24, fontSize: '0.72rem' }}
						/>
					)}
					{hasSizeFilter && (
						<Chip
							size='small'
							variant='outlined'
							color='primary'
							label={`Size: ${formatRangeSummary(
								filters.sizeMin,
								filters.sizeMax,
								'primaries'
							)}`}
							onDelete={() => update({ sizeMin: '', sizeMax: '' })}
							sx={{ height: 24, fontSize: '0.72rem' }}
						/>
					)}
				</Box>
			)}

			{/* Collapsible Range Filters Panel */}
			<Collapse
				in={showAdvanced}
				timeout='auto'>
				<Divider />
				<Box
					sx={{
						p: 1.5,
						backgroundColor:
							theme.palette.mode === 'dark'
								? 'rgba(255, 255, 255, 0.02)'
								: 'rgba(0, 0, 0, 0.015)'
					}}>
					<Box
						sx={{
							display: 'grid',
							gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 410px), 1fr))',
							gap: 1.25
						}}>
						{/* Start date from - to */}
						<FilterSectionCard
							icon={<CalendarTodayOutlinedIcon sx={{ fontSize: 15 }} />}
							title='Start date'
							hasValue={hasStartFilter}
							isInvalid={isStartRangeInvalid}
							onClear={() => update({ startFrom: '', startTo: '' })}>
							<Box
								sx={{
									display: 'grid',
									gridTemplateColumns: {
										xs: '1fr',
										sm: 'repeat(2, minmax(0, 1fr))'
									},
									gap: 1
								}}>
								<TextField
									size='small'
									type='datetime-local'
									label='From'
									error={isStartRangeInvalid}
									value={filters.startFrom}
									onChange={e => update({ startFrom: e.target.value })}
									slotProps={makeDateFieldSlotProps('Start date from')}
									sx={compactInputSx}
								/>
								<TextField
									size='small'
									type='datetime-local'
									label='To'
									error={isStartRangeInvalid}
									value={filters.startTo}
									onChange={e => update({ startTo: e.target.value })}
									slotProps={makeDateFieldSlotProps('Start date to')}
									sx={compactInputSx}
								/>
							</Box>
						</FilterSectionCard>

						{/* End time from - to */}
						<FilterSectionCard
							icon={<EventAvailableOutlinedIcon sx={{ fontSize: 15 }} />}
							title='End time'
							hasValue={hasEndFilter}
							isInvalid={isEndRangeInvalid}
							onClear={() => update({ endFrom: '', endTo: '' })}>
							<Box
								sx={{
									display: 'grid',
									gridTemplateColumns: {
										xs: '1fr',
										sm: 'repeat(2, minmax(0, 1fr))'
									},
									gap: 1
								}}>
								<TextField
									size='small'
									type='datetime-local'
									label='From'
									error={isEndRangeInvalid}
									value={filters.endFrom}
									onChange={e => update({ endFrom: e.target.value })}
									slotProps={makeDateFieldSlotProps('End time from')}
									sx={compactInputSx}
								/>
								<TextField
									size='small'
									type='datetime-local'
									label='To'
									error={isEndRangeInvalid}
									value={filters.endTo}
									onChange={e => update({ endTo: e.target.value })}
									slotProps={makeDateFieldSlotProps('End time to')}
									sx={compactInputSx}
								/>
							</Box>
						</FilterSectionCard>

						{/* Duration from - to */}
						<FilterSectionCard
							icon={<TimerOutlinedIcon sx={{ fontSize: 15 }} />}
							title='Duration'
							hasValue={hasDurationFilter}
							isInvalid={isDurationRangeInvalid}
							onClear={() => update({ durationMin: '', durationMax: '' })}>
							<Box
								sx={{
									display: 'grid',
									gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) 78px',
									gap: 1
								}}>
								<TextField
									size='small'
									type='number'
									label='From'
									placeholder='0'
									error={isDurationRangeInvalid}
									value={filters.durationMin}
									onChange={e => update({ durationMin: e.target.value })}
									slotProps={{
										inputLabel: { shrink: true },
										htmlInput: {
											'min': 0,
											'step': 'any',
											'aria-label': 'Duration from'
										}
									}}
									sx={compactInputSx}
								/>
								<TextField
									size='small'
									type='number'
									label='To'
									placeholder='∞'
									error={isDurationRangeInvalid}
									value={filters.durationMax}
									onChange={e => update({ durationMax: e.target.value })}
									slotProps={{
										inputLabel: { shrink: true },
										htmlInput: {
											'min': 0,
											'step': 'any',
											'aria-label': 'Duration to'
										}
									}}
									sx={compactInputSx}
								/>
								<Select
									size='small'
									value={filters.durationUnit}
									inputProps={{ 'aria-label': 'Duration unit' }}
									onChange={e =>
										update({
											durationUnit: e.target.value as DurationFilterUnit
										})
									}
									sx={{
										'& .MuiSelect-select': {
											fontSize: '0.8rem',
											py: 0.75
										}
									}}>
									{DURATION_UNITS.map(unit => (
										<MenuItem
											key={unit.value}
											value={unit.value}>
											{unit.label}
										</MenuItem>
									))}
								</Select>
							</Box>
						</FilterSectionCard>

						{/* Size (Primaries) from - to */}
						<FilterSectionCard
							icon={<DataUsageOutlinedIcon sx={{ fontSize: 15 }} />}
							title='Size (Primaries)'
							hasValue={hasSizeFilter}
							isInvalid={isSizeRangeInvalid}
							onClear={() => update({ sizeMin: '', sizeMax: '' })}>
							<Box
								sx={{
									display: 'grid',
									gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
									gap: 1
								}}>
								<TextField
									size='small'
									type='number'
									label='From'
									placeholder='0'
									error={isSizeRangeInvalid}
									value={filters.sizeMin}
									onChange={e => update({ sizeMin: e.target.value })}
									slotProps={{
										inputLabel: { shrink: true },
										htmlInput: {
											'min': 0,
											'step': 1,
											'aria-label': 'Size from'
										}
									}}
									sx={compactInputSx}
								/>
								<TextField
									size='small'
									type='number'
									label='To'
									placeholder='∞'
									error={isSizeRangeInvalid}
									value={filters.sizeMax}
									onChange={e => update({ sizeMax: e.target.value })}
									slotProps={{
										inputLabel: { shrink: true },
										htmlInput: {
											'min': 0,
											'step': 1,
											'aria-label': 'Size to'
										}
									}}
									sx={compactInputSx}
								/>
							</Box>
						</FilterSectionCard>
					</Box>
				</Box>
			</Collapse>

			{/* Result count bar when filters narrow down the list */}
			{anyActive && (
				<Box
					sx={{
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'space-between',
						px: 1.5,
						py: 0.6,
						borderTop: 1,
						borderColor: theme.palette.divider,
						backgroundColor:
							theme.palette.mode === 'dark'
								? 'rgba(255, 255, 255, 0.025)'
								: 'rgba(0, 0, 0, 0.02)'
					}}>
					<Typography
						variant='caption'
						color='text.secondary'
						sx={{ fontVariantNumeric: 'tabular-nums' }}>
						Showing <strong>{filteredCount}</strong> of <strong>{totalCount}</strong>{' '}
						{totalCount === 1 ? 'simulation' : 'simulations'}
					</Typography>
				</Box>
			)}
		</Paper>
	);
}
