import { act, ReactNode } from 'react';
import { createRoot, Root } from 'react-dom/client';

import { OrderBy, OrderType } from '../../../../types/RequestTypes';
import { JobStatusData, StatusState } from '../../../../types/ResponseTypes';
import { PaginatedSimulationCardGrid } from '../SimulationCardGrid';
import {
	computeDurationMs,
	countByPlatformFilter,
	countBySimulatorFilter,
	countByStatusFilter,
	filterSimulations,
	INITIAL_SIMULATION_FILTERS,
	sortSimulations
} from '../SimulationList/SimulationListHelpers';
import { SimulationListView } from '../SimulationList/SimulationListView';
import { SimulationViewSwitcher } from '../SimulationViewSwitcher';

const mockOnClickLoadResults = jest.fn();
const mockOnClickInputFiles = jest.fn();
const mockOnClickShowError = jest.fn();
const mockOnClickSaveToFile = jest.fn();
const mockOnClickLoadToEditor = jest.fn();

jest.mock('../../../../services/StoreService', () => ({
	useStore: () => ({
		yaptideEditor: {},
		resultsSimulationData: undefined
	})
}));

jest.mock('../SimulationCard/SimulationCardHelpers', () => ({
	__esModule: true,
	default: () => ({
		statusColor: () => 'success.main',
		onClickLoadResults: mockOnClickLoadResults,
		onClickInputFiles: mockOnClickInputFiles,
		onClickShowError: mockOnClickShowError,
		onClickSaveToFile: mockOnClickSaveToFile,
		onClickLoadToEditor: mockOnClickLoadToEditor
	})
}));

jest.mock('copy-to-clipboard', () => jest.fn(() => true));

jest.mock('date-fns/format', () => ({
	formatDate: (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ')
}));

const completedSimulation: JobStatusData = {
	jobId: 'job-12345678-abcd-efgh',
	title: 'Proton Bragg Peak',
	startTime: '2026-12-06T12:00:00Z',
	endTime: '2026-12-06T12:05:30Z',
	jobState: StatusState.COMPLETED,
	message: 'Finished successfully',
	metadata: {
		platform: 'DIRECT',
		server: 'Yaptide',
		inputType: 'editor',
		simType: 'shieldhit'
	},
	jobTasksStatus: [
		{
			taskId: 1,
			taskState: StatusState.COMPLETED,
			requestedPrimaries: 100000,
			simulatedPrimaries: 100000,
			startTime: '2026-12-06T12:00:00Z',
			endTime: '2026-12-06T12:05:30Z'
		}
	],
	jobTasksSummary: {
		ntasks: 4,
		requestedPrimaries: 100000,
		simulatedPrimaries: 100000,
		taskStates: {
			COMPLETED: 4
		}
	}
};

const runningSimulation: JobStatusData = {
	jobId: 'job-running-9999',
	title: 'Geant4 Carbon Beam',
	startTime: '2026-12-06T13:00:00Z',
	jobState: StatusState.RUNNING,
	metadata: {
		platform: 'BATCH',
		server: 'Ares',
		inputType: 'files',
		simType: 'Geant4'
	},
	jobTasksStatus: [
		{
			taskId: 1,
			taskState: StatusState.RUNNING,
			requestedPrimaries: 10000,
			simulatedPrimaries: 5000,
			estimatedTime: { hours: '00', minutes: '02', seconds: '15' }
		}
	]
};

function renderNode(root: Root, node: ReactNode) {
	// React's own act around a plain root: this test does not use Testing Library
	// eslint-disable-next-line testing-library/no-unnecessary-act
	act(() => {
		root.render(node);
	});
}

describe('SimulationViewSwitcher', () => {
	let container: HTMLDivElement;
	let root: Root;

	beforeAll(() => {
		(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	});

	beforeEach(() => {
		container = document.createElement('div');
		document.body.appendChild(container);
		root = createRoot(container);
	});

	afterEach(() => {
		act(() => root.unmount());
		container.remove();
	});

	test('switches between gallery and list views and ignores deselecting the active mode', () => {
		const onChange = jest.fn();

		renderNode(
			root,
			<SimulationViewSwitcher
				viewMode='grid'
				onChange={onChange}
			/>
		);

		const gridBtn = container.querySelector<HTMLButtonElement>(
			'button[aria-label="Gallery view"]'
		);

		const listBtn = container.querySelector<HTMLButtonElement>(
			'button[aria-label="List view"]'
		);

		expect(gridBtn?.getAttribute('aria-pressed')).toBe('true');
		expect(listBtn?.getAttribute('aria-pressed')).toBe('false');

		// Clicking active grid button should not trigger onChange with null
		act(() => gridBtn?.click());
		expect(onChange).not.toHaveBeenCalled();

		// Clicking list button switches to list view
		act(() => listBtn?.click());
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith('list');
	});
});

describe('SimulationListView', () => {
	let container: HTMLDivElement;
	let root: Root;

	beforeAll(() => {
		(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
	});

	beforeEach(() => {
		container = document.createElement('div');
		document.body.appendChild(container);
		root = createRoot(container);
		jest.clearAllMocks();
	});

	afterEach(() => {
		act(() => root.unmount());
		container.remove();
	});

	test('renders loading indicator when simulations are undefined', () => {
		renderNode(root, <SimulationListView simulations={undefined} />);
		expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
	});

	test('renders empty state when simulations array is empty', () => {
		renderNode(root, <SimulationListView simulations={[]} />);
		expect(container.textContent).toContain('No simulations found');
	});

	test('renders simulation details in list rows and expands full breakdown on click', () => {
		const handleDelete = jest.fn();
		const handleCancel = jest.fn();
		const handleLoadResults = jest.fn();
		const handleShowInputFiles = jest.fn();

		renderNode(
			root,
			<SimulationListView
				simulations={[completedSimulation, runningSimulation]}
				handleDelete={handleDelete}
				handleCancel={handleCancel}
				handleLoadResults={handleLoadResults}
				handleShowInputFiles={handleShowInputFiles}
			/>
		);

		expect(container.textContent).toContain('Proton Bragg Peak');
		expect(container.textContent).toContain('Geant4 Carbon Beam');
		expect(container.textContent).toContain('SHIELD-HIT12A');
		expect(container.textContent).toContain('Geant4');
		expect(container.textContent).toContain('DIRECT');
		expect(container.textContent).toContain('BATCH');
		expect(container.textContent).toContain('COMPLETED');
		expect(container.textContent).toContain('RUNNING');
		expect(container.textContent).toContain('100,000');
		expect(container.textContent).toContain('4/4 tasks finished');
		expect(container.textContent).toContain('50%');

		// Job ID, server, and status message stay hidden until the row is expanded
		expect(container.textContent).not.toContain('job-12345678-abcd-efgh');
		expect(container.textContent).not.toContain('Yaptide');
		expect(container.textContent).not.toContain('Finished successfully');

		// Full Job ID, configuration metadata, and status message appear after expanding the first row
		const expandButtons = container.querySelectorAll<HTMLButtonElement>(
			'button[aria-label="Expand simulation details"]'
		);

		expect(expandButtons.length).toBe(2);

		act(() => expandButtons[0].click());
		expect(container.textContent).toContain('job-12345678-abcd-efgh');
		expect(container.textContent).toContain('shieldhit');
		expect(container.textContent).toContain('DIRECT');
		expect(container.textContent).toContain('Finished successfully');
		expect(container.textContent).toContain('COMPLETED: 4');
		// Completed simulations omit the empty ETA column in Tasks Breakdown
		expect(container.textContent).not.toContain('ETA');

		// Expanding running simulation shows per-task breakdown table with ETA
		act(() => expandButtons[1].click());
		expect(container.textContent).toContain('Tasks Breakdown (1)');
		expect(container.textContent).toContain('ETA');
		expect(container.textContent).toContain('00:02:15');
	});

	test('triggers row action handlers in list view', () => {
		const handleDelete = jest.fn();
		const handleCancel = jest.fn();
		const handleRefresh = jest.fn();
		const handleLoadResults = jest.fn();
		const handleShowInputFiles = jest.fn();

		renderNode(
			root,
			<SimulationListView
				simulations={[completedSimulation, runningSimulation]}
				handleDelete={handleDelete}
				handleCancel={handleCancel}
				handleRefresh={handleRefresh}
				handleLoadResults={handleLoadResults}
				handleShowInputFiles={handleShowInputFiles}
			/>
		);

		const loadResultsBtn = Array.from(container.querySelectorAll('button')).find(
			b => b.textContent === 'Load Results'
		);

		const cancelBtn = Array.from(container.querySelectorAll('button')).find(
			b => b.textContent === 'Cancel'
		);

		const deleteBtn = container.querySelector<HTMLButtonElement>(
			'button[aria-label="delete simulation"]'
		);

		const refreshBtn = container.querySelector<HTMLButtonElement>(
			'button[aria-label="refresh simulation"]'
		);

		act(() => {
			loadResultsBtn?.click();
			cancelBtn?.click();
			deleteBtn?.click();
			refreshBtn?.click();
		});

		expect(mockOnClickLoadResults).toHaveBeenCalledTimes(1);
		expect(handleCancel).toHaveBeenCalledWith(runningSimulation.jobId);
		expect(handleDelete).toHaveBeenCalledWith(completedSimulation.jobId);
		expect(handleRefresh).toHaveBeenCalledWith(runningSimulation.jobId);
	});

	test('PaginatedSimulationCardGrid defaults to gallery view and renders table in list view', () => {
		const pageData = {
			pageCount: 1,
			pageIdx: 1,
			pageSize: 10,
			orderType: OrderType.DESCEND,
			orderBy: OrderBy.START_TIME,
			handlePageChange: jest.fn(),
			handleOrderChange: jest.fn()
		};

		renderNode(
			root,
			<PaginatedSimulationCardGrid
				simulations={[completedSimulation]}
				pageData={pageData}
			/>
		);

		// Default gallery view does not render the list table
		expect(container.querySelector('table[aria-label="Simulations list"]')).toBeNull();
		expect(container.textContent).toContain('Proton Bragg Peak');

		// List view renders the simulations list table
		renderNode(
			root,
			<PaginatedSimulationCardGrid
				simulations={[completedSimulation]}
				pageData={pageData}
				viewMode='list'
			/>
		);

		expect(container.querySelector('table[aria-label="Simulations list"]')).not.toBeNull();
		expect(container.textContent).toContain('Proton Bragg Peak');
	});

	test('shows em-dash for duration and ended time on canceled simulation without endTime', () => {
		const canceledSimulation: JobStatusData = {
			jobId: 'job-canceled-0001',
			title: 'Canceled Local Geant4',
			startTime: '2026-12-06T12:00:00Z',
			jobState: StatusState.CANCELED,
			metadata: {
				platform: 'DIRECT',
				server: 'Local',
				inputType: 'editor',
				simType: 'Geant4'
			}
		};

		renderNode(root, <SimulationListView simulations={[canceledSimulation]} />);

		const bodyRow = container.querySelector('tbody tr');
		const cells = bodyRow?.querySelectorAll('td');
		const durationCell = cells?.[7];

		expect(durationCell?.textContent).toBe('—');

		const expandBtn = container.querySelector<HTMLButtonElement>(
			'button[aria-label="Expand simulation details"]'
		);

		act(() => expandBtn?.click());

		expect(container.textContent).not.toContain('In progress');
	});

	test('applies narrow padding to the expand column cells in header and body', () => {
		renderNode(root, <SimulationListView simulations={[completedSimulation]} />);

		const headerExpandCell = container.querySelector<HTMLTableCellElement>(
			'thead tr th:first-of-type'
		);

		const bodyExpandCell = container.querySelector<HTMLTableCellElement>(
			'tbody tr:first-of-type td:first-of-type'
		);

		expect(headerExpandCell).not.toBeNull();
		expect(bodyExpandCell).not.toBeNull();

		const headerStyle = getComputedStyle(headerExpandCell!);
		const bodyStyle = getComputedStyle(bodyExpandCell!);

		expect(headerStyle.paddingLeft).toBe('4px');
		expect(headerStyle.paddingRight).toBe('0px');
		expect(bodyStyle.paddingLeft).toBe('4px');
		expect(bodyStyle.paddingRight).toBe('0px');
	});

	test('sorts rows by every main column header and toggles direction', () => {
		const canceledSimulation: JobStatusData = {
			jobId: 'job-canceled-0001',
			title: 'Alpha Canceled',
			startTime: '2026-12-06T11:00:00Z',
			jobState: StatusState.CANCELED,
			metadata: {
				platform: 'DIRECT',
				server: 'Local',
				inputType: 'editor',
				simType: 'Geant4'
			}
		};

		const shortCompletedSimulation: JobStatusData = {
			jobId: 'job-short-0002',
			title: 'Zeta Short Run',
			startTime: '2026-12-06T12:30:00Z',
			endTime: '2026-12-06T12:31:00Z',
			jobState: StatusState.COMPLETED,
			metadata: {
				platform: 'DIRECT',
				server: 'Yaptide',
				inputType: 'editor',
				simType: 'shieldhit'
			},
			jobTasksSummary: {
				ntasks: 1,
				requestedPrimaries: 500,
				simulatedPrimaries: 500,
				taskStates: { COMPLETED: 1 }
			}
		};

		const sims = [completedSimulation, shortCompletedSimulation, canceledSimulation];

		const getRenderedTitles = () =>
			Array.from(container.querySelectorAll('tbody tr')).reduce<string[]>((acc, row) => {
				const cells = row.querySelectorAll('td');

				// Skip expandable details rows (colSpan=7 -> single td)
				if (cells.length > 1) {
					acc.push(cells[1].textContent ?? '');
				}

				return acc;
			}, []);

		const clickHeader = (label: string) => {
			const btn = Array.from(container.querySelectorAll('thead th span[role="button"]')).find(
				el => el.textContent?.includes(label)
			) as HTMLElement | undefined;

			expect(btn).toBeDefined();
			act(() => btn?.click());
		};

		renderNode(
			root,
			<SimulationListView
				simulations={sims}
				orderBy={OrderBy.START_TIME}
				orderType={OrderType.DESCEND}
			/>
		);

		// Initially preserves incoming order
		expect(getRenderedTitles()).toEqual([
			'Proton Bragg Peak',
			'Zeta Short Run',
			'Alpha Canceled'
		]);

		// Simulation (title): asc then desc
		clickHeader('Simulation');
		expect(getRenderedTitles()).toEqual([
			'Alpha Canceled',
			'Proton Bragg Peak',
			'Zeta Short Run'
		]);
		clickHeader('Simulation');
		expect(getRenderedTitles()).toEqual([
			'Zeta Short Run',
			'Proton Bragg Peak',
			'Alpha Canceled'
		]);

		// Simulator: asc (Geant4 before SHIELD-HIT12A) then desc
		clickHeader('Simulator');
		expect(getRenderedTitles()[0]).toBe('Alpha Canceled');
		clickHeader('Simulator');
		expect(getRenderedTitles()[2]).toBe('Alpha Canceled');

		// Platform: all 3 are DIRECT here, verify clicking header activates sort cleanly
		clickHeader('Platform');
		const platformTh = Array.from(container.querySelectorAll('thead th')).find(th =>
			th.textContent?.includes('Platform')
		);

		expect(platformTh?.getAttribute('aria-sort')).toBe('ascending');
		clickHeader('Platform');
		expect(platformTh?.getAttribute('aria-sort')).toBe('descending');

		// Status: asc (CANCELED before COMPLETED) then desc
		clickHeader('Status');
		expect(getRenderedTitles()[0]).toBe('Alpha Canceled');
		clickHeader('Status');
		expect(getRenderedTitles()[2]).toBe('Alpha Canceled');

		// Primaries & Tasks: desc (100k, 500, missing last) then asc (500, 100k, missing last)
		clickHeader('Primaries & Tasks');
		expect(getRenderedTitles()).toEqual([
			'Proton Bragg Peak',
			'Zeta Short Run',
			'Alpha Canceled'
		]);
		clickHeader('Primaries & Tasks');
		expect(getRenderedTitles()).toEqual([
			'Zeta Short Run',
			'Proton Bragg Peak',
			'Alpha Canceled'
		]);

		// Started: desc (12:30, 12:00, 11:00) then asc (11:00, 12:00, 12:30)
		clickHeader('Started');
		expect(getRenderedTitles()).toEqual([
			'Zeta Short Run',
			'Proton Bragg Peak',
			'Alpha Canceled'
		]);
		clickHeader('Started');
		expect(getRenderedTitles()).toEqual([
			'Alpha Canceled',
			'Proton Bragg Peak',
			'Zeta Short Run'
		]);

		// Duration: desc (5m30s, 1m, missing last) then asc (1m, 5m30s, missing last)
		clickHeader('Duration');
		expect(getRenderedTitles()).toEqual([
			'Proton Bragg Peak',
			'Zeta Short Run',
			'Alpha Canceled'
		]);
		clickHeader('Duration');
		expect(getRenderedTitles()).toEqual([
			'Zeta Short Run',
			'Proton Bragg Peak',
			'Alpha Canceled'
		]);

		// Changing footer orderBy/orderType resets local column sort to incoming order
		renderNode(
			root,
			<SimulationListView
				simulations={sims}
				orderBy={OrderBy.END_TIME}
				orderType={OrderType.DESCEND}
			/>
		);

		expect(getRenderedTitles()).toEqual([
			'Proton Bragg Peak',
			'Zeta Short Run',
			'Alpha Canceled'
		]);
	});

	test('filters rows by status pills, displays empty filtered state, and clears filters', () => {
		const canceledSimulation: JobStatusData = {
			jobId: 'job-canceled-0001',
			title: 'Canceled Local Geant4',
			startTime: '2026-12-06T11:00:00Z',
			jobState: StatusState.CANCELED,
			metadata: {
				platform: 'DIRECT',
				server: 'Local',
				inputType: 'editor',
				simType: 'Geant4'
			}
		};

		renderNode(
			root,
			<SimulationListView
				simulations={[completedSimulation, runningSimulation, canceledSimulation]}
			/>
		);

		const getRenderedTitles = () =>
			Array.from(container.querySelectorAll('tbody tr')).reduce<string[]>((acc, row) => {
				const cells = row.querySelectorAll('td');

				if (cells.length > 1) {
					acc.push(cells[1].textContent ?? '');
				}

				return acc;
			}, []);

		const clickStatusPill = (label: string) => {
			const group = container.querySelector('[aria-label="Filter by status"]');
			const chip = Array.from(group?.querySelectorAll('[role="button"]') ?? []).find(el =>
				el.textContent?.startsWith(label)
			) as HTMLElement | undefined;

			expect(chip).toBeDefined();
			act(() => chip?.click());
		};

		clickStatusPill('Finished');
		expect(getRenderedTitles()).toEqual(['Proton Bragg Peak']);
		expect(container.textContent).toContain('Showing 1 of 3 simulations');

		clickStatusPill('Running');
		expect(getRenderedTitles()).toEqual(['Geant4 Carbon Beam']);

		clickStatusPill('Canceled');
		expect(getRenderedTitles()).toEqual(['Canceled Local Geant4']);

		clickStatusPill('Failed');
		expect(container.textContent).toContain('No simulations match the current filters');

		const clearBtn = Array.from(container.querySelectorAll('button')).find(
			b => b.textContent === 'Clear all filters'
		);

		expect(clearBtn).toBeDefined();
		act(() => clearBtn?.click());
		expect(getRenderedTitles()).toEqual([
			'Proton Bragg Peak',
			'Geant4 Carbon Beam',
			'Canceled Local Geant4'
		]);

		// Filter by Simulator pill
		const clickGroupPill = (groupLabel: string, pillPrefix: string) => {
			const group = container.querySelector(`[aria-label="${groupLabel}"]`);
			const chip = Array.from(group?.querySelectorAll('[role="button"]') ?? []).find(el =>
				el.textContent?.startsWith(pillPrefix)
			) as HTMLElement | undefined;

			expect(chip).toBeDefined();
			act(() => chip?.click());
		};

		clickGroupPill('Filter by simulator', 'SHIELD-HIT12A');
		expect(getRenderedTitles()).toEqual(['Proton Bragg Peak']);

		clickGroupPill('Filter by simulator', 'Geant4');
		expect(getRenderedTitles()).toEqual(['Geant4 Carbon Beam', 'Canceled Local Geant4']);

		// Combine with Platform pill
		clickGroupPill('Filter by platform', 'BATCH');
		expect(getRenderedTitles()).toEqual(['Geant4 Carbon Beam']);

		// Reset all filters
		const resetBtn = Array.from(container.querySelectorAll('button')).find(
			b => b.textContent === 'Reset'
		);

		expect(resetBtn).toBeDefined();
		act(() => resetBtn?.click());
		expect(getRenderedTitles()).toEqual([
			'Proton Bragg Peak',
			'Geant4 Carbon Beam',
			'Canceled Local Geant4'
		]);

		// Expanding advanced Filters reveals date/time, duration, and size range inputs
		const filtersBtn = Array.from(container.querySelectorAll('button')).find(b =>
			b.textContent?.startsWith('Filters')
		);

		expect(filtersBtn).toBeDefined();
		act(() => filtersBtn?.click());
		expect(container.querySelectorAll('input[type="datetime-local"]').length).toBe(4);
		expect(container.querySelectorAll('input[type="number"]').length).toBe(4);
	});
});

describe('filterSimulations', () => {
	const pendingSim: JobStatusData = {
		jobId: 'job-pending-1',
		title: 'Pending Job',
		startTime: '2026-12-06T10:00:00Z',
		jobState: StatusState.PENDING,
		metadata: { platform: 'BATCH', server: 'Ares', inputType: 'editor', simType: 'shieldhit' }
	};

	const mergingSim: JobStatusData = {
		jobId: 'job-merging-2',
		title: 'Merging Job',
		startTime: '2026-12-06T11:00:00Z',
		jobState: StatusState.MERGING_RUNNING,
		metadata: { platform: 'BATCH', server: 'Ares', inputType: 'editor', simType: 'shieldhit' },
		jobTasksSummary: {
			ntasks: 2,
			requestedPrimaries: 25000,
			simulatedPrimaries: 25000,
			taskStates: { COMPLETED: 2 }
		}
	};

	const failedSim: JobStatusData = {
		jobId: 'job-failed-3',
		title: 'Failed Job',
		startTime: '2026-12-06T14:00:00Z',
		endTime: '2026-12-06T14:00:45Z',
		jobState: StatusState.FAILED,
		metadata: { platform: 'DIRECT', server: 'Yaptide', inputType: 'files', simType: 'fluka' },
		jobTasksSummary: {
			ntasks: 1,
			requestedPrimaries: 5000,
			simulatedPrimaries: 100,
			taskStates: { FAILED: 1 }
		}
	};

	const canceledSim: JobStatusData = {
		jobId: 'job-canceled-4',
		title: 'Canceled Job',
		startTime: '2026-12-06T15:00:00Z',
		jobState: StatusState.CANCELED,
		metadata: { platform: 'DIRECT', server: 'Local', inputType: 'editor', simType: 'Geant4' }
	};

	const allSims = [
		completedSimulation,
		runningSimulation,
		pendingSim,
		mergingSim,
		failedSim,
		canceledSim
	];

	test('counts statuses, simulators, and platforms accurately across all categories', () => {
		expect(countByStatusFilter(allSims)).toEqual({
			all: 6,
			running: 2,
			pending: 1,
			finished: 1,
			failed: 1,
			canceled: 1
		});

		expect(countBySimulatorFilter(allSims)).toEqual({
			all: 6,
			shieldhit: 3,
			fluka: 1,
			geant4: 2
		});

		expect(countByPlatformFilter(allSims)).toEqual({
			all: 6,
			DIRECT: 3,
			BATCH: 3
		});
	});

	test('filters by simulator and platform', () => {
		expect(
			filterSimulations(allSims, {
				...INITIAL_SIMULATION_FILTERS,
				simulator: 'fluka'
			}).map(s => s.jobId)
		).toEqual([failedSim.jobId]);

		expect(
			filterSimulations(allSims, {
				...INITIAL_SIMULATION_FILTERS,
				simulator: 'shieldhit',
				platform: 'BATCH'
			}).map(s => s.jobId)
		).toEqual([pendingSim.jobId, mergingSim.jobId]);
	});

	test('filters by start date, end time, duration with units, size, and search', () => {
		const fixedNowMs = new Date('2026-12-06T13:10:00Z').getTime();

		// Start date range
		expect(
			filterSimulations(
				allSims,
				{
					...INITIAL_SIMULATION_FILTERS,
					startFrom: '2026-12-06T12:00:00Z',
					startTo: '2026-12-06T14:00:00Z'
				},
				fixedNowMs
			).map(s => s.jobId)
		).toEqual([completedSimulation.jobId, runningSimulation.jobId, failedSim.jobId]);

		// End time range excludes jobs without endTime
		expect(
			filterSimulations(
				allSims,
				{
					...INITIAL_SIMULATION_FILTERS,
					endFrom: '2026-12-06T12:00:00Z',
					endTo: '2026-12-06T13:00:00Z'
				},
				fixedNowMs
			).map(s => s.jobId)
		).toEqual([completedSimulation.jobId]);

		// Duration range in minutes (completedSimulation = 5.5m, runningSimulation = 10m, failedSim = 0.75m)
		expect(
			filterSimulations(
				allSims,
				{
					...INITIAL_SIMULATION_FILTERS,
					durationMin: '5',
					durationMax: '12',
					durationUnit: 'min'
				},
				fixedNowMs
			).map(s => s.jobId)
		).toEqual([completedSimulation.jobId, runningSimulation.jobId]);

		// Size (requested primaries) range
		expect(
			filterSimulations(
				allSims,
				{
					...INITIAL_SIMULATION_FILTERS,
					sizeMin: '10000',
					sizeMax: '50000'
				},
				fixedNowMs
			).map(s => s.jobId)
		).toEqual([runningSimulation.jobId, mergingSim.jobId]);

		// Search matches jobId or title case-insensitively
		expect(
			filterSimulations(
				allSims,
				{
					...INITIAL_SIMULATION_FILTERS,
					search: 'bragg'
				},
				fixedNowMs
			).map(s => s.jobId)
		).toEqual([completedSimulation.jobId]);
	});
});

describe('sortSimulations', () => {
	test('sorts numeric titles naturally and keeps missing durations at the end', () => {
		const sim2: JobStatusData = {
			...completedSimulation,
			jobId: 'sim-2',
			title: 'Run 2',
			startTime: '2026-12-06T12:00:00Z',
			endTime: '2026-12-06T12:02:00Z'
		};

		const sim10: JobStatusData = {
			...completedSimulation,
			jobId: 'sim-10',
			title: 'Run 10',
			startTime: '2026-12-06T12:00:00Z',
			endTime: '2026-12-06T12:01:00Z'
		};

		const simNoDuration: JobStatusData = {
			...completedSimulation,
			jobId: 'sim-canceled',
			title: 'Run 1',
			jobState: StatusState.CANCELED,
			endTime: undefined
		};

		expect(
			sortSimulations([sim10, sim2, simNoDuration], 'title', 'asc').map(s => s.title)
		).toEqual(['Run 1', 'Run 2', 'Run 10']);

		expect(
			sortSimulations([simNoDuration, sim2, sim10], 'duration', 'asc').map(s => s.jobId)
		).toEqual(['sim-10', 'sim-2', 'sim-canceled']);

		expect(
			sortSimulations([simNoDuration, sim10, sim2], 'duration', 'desc').map(s => s.jobId)
		).toEqual(['sim-2', 'sim-10', 'sim-canceled']);
	});
});

describe('computeDurationMs', () => {
	test('uses endTime when provided regardless of state', () => {
		expect(
			computeDurationMs('2026-12-06T12:00:00Z', '2026-12-06T12:05:30Z', StatusState.COMPLETED)
		).toBe(330_000);

		expect(
			computeDurationMs('2026-12-06T12:00:00Z', '2026-12-06T12:01:00Z', StatusState.CANCELED)
		).toBe(60_000);
	});

	test('falls back to now only for non-terminal states without endTime', () => {
		const startTime = new Date(Date.now() - 5_000).toISOString();

		for (const state of [
			StatusState.PENDING,
			StatusState.RUNNING,
			StatusState.MERGING_QUEUED,
			StatusState.MERGING_RUNNING
		]) {
			const duration = computeDurationMs(startTime, undefined, state);

			expect(duration).toBeDefined();
			expect(duration).toBeGreaterThanOrEqual(4_000);
		}
	});

	test('returns undefined for terminal or unknown states without endTime', () => {
		const startTime = '2026-12-06T12:00:00Z';

		for (const state of [
			StatusState.COMPLETED,
			StatusState.FAILED,
			StatusState.CANCELED,
			StatusState.LOCAL,
			StatusState.UNKNOWN,
			undefined
		]) {
			expect(computeDurationMs(startTime, undefined, state)).toBeUndefined();
		}
	});
});
