import { Button, Stack, Switch, Typography, useTheme } from '@mui/material';
import Box from '@mui/material/Box';
import { DataGrid, GridColDef, GridLocaleText } from '@mui/x-data-grid';
import { ChangeEvent, useState } from 'react';

import { isCustomFilterJSON } from '../../../ThreeEditor/Simulation/Scoring/CustomFilter';
import { isParticleFilterJSON } from '../../../ThreeEditor/Simulation/Scoring/ParticleFilter';
import { PARTICLE_CATALOGUE } from '../../../types/ParticleCatalogue';
import { convertToBestUnit } from '../../../util/convertUnits/Units';
import { pages0DToCsv } from '../../../util/csv/Csv';
import { saveString } from '../../../util/File';
import { EstimatorResults } from './ResultsPanel';

export interface TablePage0DItem {
	id: number;
	name: string;
	value: number;
	unit: string;
	filterName: string;
	filterRules: string;
}

const columns: GridColDef[] = [
	{ field: 'id', headerName: 'ID' },
	{ field: 'name', headerName: 'Name' },
	{ field: 'quantity', headerName: 'Quantity', flex: 1 },
	{
		field: 'value',
		headerName: 'Value',
		type: 'number',
		flex: 1,
		valueGetter: (value, row) => formatValue(row.value)
	},
	{ field: 'unit', headerName: 'Unit', width: 100 },
	{ field: 'filterName', headerName: 'Filter name', flex: 1 },
	{ field: 'filterRules', headerName: 'Filter rules', flex: 1 }
];

const localeText: Partial<GridLocaleText> = {
	filterPanelColumn: 'Columns',
	paginationDisplayedRows: ({ from, to, count, estimated }) => {
		if (!estimated) {
			return `${from}–${to} of ${count !== -1 ? count : `more than ${to}`}`;
		}

		const estimatedLabel =
			estimated && estimated > to ? `around ${estimated}` : `more than ${to}`;

		return `${from}–${to} of ${count !== -1 ? count : estimatedLabel}`;
	}
};

const formatValue = (value: number) => {
	const precision = 6;

	if (value >= 0.0001 && value <= 10000) return value.toPrecision(precision);
	else return value.toExponential(precision);
};

export default function TablePage0D(props: { estimator: EstimatorResults }) {
	const theme = useTheme();
	const { estimator } = props;
	const { tablePages: pages } = estimator;

	const [isUnitFixed, setUnitFixed] = useState(false);

	const tablePages: TablePage0DItem[] = pages.map((page, idx) => {
		let convertedValue = isUnitFixed
			? null
			: convertToBestUnit(page.data.values[0], page.data.unit);

		let filterRules = '';

		if (isCustomFilterJSON(page.filterRef)) {
			filterRules =
				page.filterRef?.rules
					.map(rule => `${rule.keyword} ${rule.operator} ${rule.value}`)
					.join('; ') ?? '';
		} else if (isParticleFilterJSON(page.filterRef)) {
			const pdg = page.filterRef.particle_PDG;
			filterRules = PARTICLE_CATALOGUE.find(p => p.pdg === pdg)?.displayName ?? 'Unknown';
		}

		return {
			id: idx,
			name: page.name ?? '',
			quantity: page.data.name,
			value: convertedValue?.val ?? page.data.values[0],
			unit: convertedValue?.unit ?? page.data.unit,
			filterName: page.filterRef?.name ?? '',
			filterRules: filterRules
		};
	});

	console.log(tablePages);

	const handleChangeUnitFixed = (event: ChangeEvent<HTMLInputElement>) => {
		setUnitFixed(event.target.checked);
	};

	const onClickSaveToFile = (pages: TablePage0DItem[]) => {
		saveString(pages0DToCsv(estimator, pages), `table_${estimator.name}.csv`);
	};

	return (
		<Box style={{ margin: theme.spacing(1) }}>
			<Button onClick={() => onClickSaveToFile(tablePages)}>Export table to CSV</Button>
			<Stack
				direction='row'
				spacing={1}
				sx={{
					alignItems: 'center',
					marginLeft: '.5rem'
				}}>
				<Typography>Unit: Auto</Typography>
				<Switch
					checked={isUnitFixed}
					onChange={handleChangeUnitFixed}
					color='primary'
					slotProps={{ input: { 'aria-label': 'Fixed unit' } }}
				/>
				<Typography>Fixed</Typography>
			</Stack>
			<Box>
				<DataGrid
					initialState={{ columns: { columnVisibilityModel: { id: false } } }}
					rows={tablePages}
					columns={columns}
					getRowHeight={() => 40}
					localeText={localeText}
					sx={{
						'fontSize': 12,
						'backgroundColor': 'transparent',
						'& .MuiDataGrid-columnHeaders, & .MuiDataGrid-columnHeader': {
							backgroundColor: 'transparent'
						},
						'& .MuiDataGrid-columnHeader .MuiDataGrid-sortButton': {
							'backgroundColor': 'transparent',
							'&:hover': {
								'backgroundColor': 'var(--IconButton-hoverBg)',
								'@media (hover: none)': {
									backgroundColor: 'transparent'
								}
							}
						},
						'@media (hover: hover)': {
							'& .MuiDataGrid-columnHeader:not(.MuiDataGrid-columnHeader--sorted):hover .MuiDataGrid-sortButton':
								{
									opacity: 0.5
								},
							'& .MuiDataGrid-columnHeader:not(.MuiDataGrid-columnHeader--sorted):hover .MuiDataGrid-sortButton > *':
								{
									opacity: 1
								}
						}
					}}
				/>
			</Box>
		</Box>
	);
}
