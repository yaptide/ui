import GridViewIcon from '@mui/icons-material/GridView';
import ViewHeadlineIcon from '@mui/icons-material/ViewHeadline';
import { Box, ToggleButton, Tooltip } from '@mui/material';

import { StyledExclusiveToggleButtonGroup } from '../../../shared/components/StyledExclusiveToggleButtonGroup';

export type SimulationViewMode = 'grid' | 'list';

interface SimulationViewSwitcherProps {
	viewMode: SimulationViewMode;
	onChange: (viewMode: SimulationViewMode) => void;
}

export function SimulationViewSwitcher({ viewMode, onChange }: SimulationViewSwitcherProps) {
	return (
		<StyledExclusiveToggleButtonGroup
			value={viewMode}
			aria-label='Simulation view mode'
			onChange={(_, nextMode: SimulationViewMode | null) => {
				if (nextMode !== null) {
					onChange(nextMode);
				}
			}}
			sx={{
				'& .MuiToggleButtonGroup-lastButton, & .MuiToggleButtonGroup-firstButton': {
					px: 1.25,
					py: 0.75
				}
			}}>
			<ToggleButton
				value='grid'
				aria-label='Gallery view'>
				<Tooltip title='Gallery view'>
					<Box
						component='span'
						sx={{ display: 'inline-flex' }}>
						<GridViewIcon fontSize='small' />
					</Box>
				</Tooltip>
			</ToggleButton>
			<ToggleButton
				value='list'
				aria-label='List view'>
				<Tooltip title='List view'>
					<Box
						component='span'
						sx={{ display: 'inline-flex' }}>
						<ViewHeadlineIcon fontSize='small' />
					</Box>
				</Tooltip>
			</ToggleButton>
		</StyledExclusiveToggleButtonGroup>
	);
}
