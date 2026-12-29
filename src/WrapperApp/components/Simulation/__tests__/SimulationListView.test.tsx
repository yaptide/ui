import { act, ReactNode } from 'react';
import { createRoot, Root } from 'react-dom/client';

import Geant4LocalWorkerSimulationService from '../../../../services/Geant4LocalWorkerSimulationService';
import { OrderBy, OrderType } from '../../../../types/RequestTypes';
import { JobStatusData, StatusState, ValidStatusStates } from '../../../../types/ResponseTypes';
import { PaginatedSimulationCardGrid } from '../SimulationCardGrid';
import { SimulationListFilters } from '../SimulationList/SimulationListFilters';
import {
	buildPageFiltersFromQueryState,
	computeDurationMs,
	DEFAULT_SIMULATION_QUERY_STATE,
	formatSimulatorLabel,
	hasActiveSimulationFilters,
	resetSimulationFilters,
	STATUS_FILTER_TO_STATES,
	validateRangeFilters
} from '../SimulationList/SimulationListHelpers';
import { SimulationListView } from '../SimulationList/SimulationListView';
import { SimulationViewSwitcher } from '../SimulationViewSwitcher';

const mockOnClickLoadResults = jest.fn();
const mockOnClickInputFiles = jest.fn();
const mockOnClickShowError = jest.fn();
const mockOnClickSaveToFile = jest.fn();
const mockOnClickLoadToEditor = jest.fn();

jest.mock('../../../../Geant4Worker/Geant4Worker', () => jest.fn());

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
		statusContrastColor: () => 'success.contrastText',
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

	test('all main column headers drive server orderBy and orderType via onOrderChange', () => {
		const onOrderChange = jest.fn();

		renderNode(
			root,
			<SimulationListView
				simulations={[completedSimulation, runningSimulation]}
				orderBy={OrderBy.START_TIME}
				orderType={OrderType.DESCEND}
				onOrderChange={onOrderChange}
			/>
		);

		const getHeaderSortButton = (label: string) =>
			Array.from(container.querySelectorAll('thead th span[role="button"]')).find(el =>
				el.textContent?.includes(label)
			) as HTMLElement | undefined;

		const startedTh = Array.from(container.querySelectorAll('thead th')).find(th =>
			th.textContent?.includes('Started')
		);

		expect(startedTh?.getAttribute('aria-sort')).toBe('descending');

		// Clicking active Started (DESCEND) toggles to ASCEND
		act(() => getHeaderSortButton('Started')?.click());
		expect(onOrderChange).toHaveBeenCalledWith(OrderType.ASCEND, OrderBy.START_TIME);

		// Clicking other sortable columns requests the right OrderBy and default OrderType
		const expectedColumns: Array<[string, OrderBy, OrderType]> = [
			['Simulation', OrderBy.TITLE, OrderType.ASCEND],
			['Simulator', OrderBy.SIM_TYPE, OrderType.ASCEND],
			['Platform', OrderBy.PLATFORM, OrderType.ASCEND],
			['Status', OrderBy.JOB_STATE, OrderType.ASCEND],
			['Primaries & Tasks', OrderBy.PRIMARIES, OrderType.DESCEND],
			['Duration', OrderBy.DURATION, OrderType.DESCEND]
		];

		for (const [label, expectedOrderBy, expectedOrderType] of expectedColumns) {
			onOrderChange.mockClear();
			act(() => getHeaderSortButton(label)?.click());
			expect(onOrderChange).toHaveBeenCalledWith(expectedOrderType, expectedOrderBy);
		}

		// When sorted by END_TIME in footer, Started header is inactive and clicking switches back to START_TIME DESCEND
		onOrderChange.mockClear();
		renderNode(
			root,
			<SimulationListView
				simulations={[completedSimulation, runningSimulation]}
				orderBy={OrderBy.END_TIME}
				orderType={OrderType.ASCEND}
				onOrderChange={onOrderChange}
			/>
		);

		expect(startedTh?.getAttribute('aria-sort')).toBeNull();
		act(() => getHeaderSortButton('Started')?.click());
		expect(onOrderChange).toHaveBeenCalledWith(OrderType.DESCEND, OrderBy.START_TIME);
	});

	test('shows empty filtered state and calls onResetFilter when active filter returns no rows', () => {
		const onResetFilter = jest.fn();

		renderNode(
			root,
			<SimulationListView
				simulations={[]}
				hasActiveFilter
				onResetFilter={onResetFilter}
			/>
		);

		expect(container.textContent).toContain('No simulations match the current filter');

		const resetBtn = Array.from(container.querySelectorAll('button')).find(
			b => b.textContent === 'Show all simulations'
		);

		expect(resetBtn).toBeDefined();
		act(() => resetBtn?.click());
		expect(onResetFilter).toHaveBeenCalledTimes(1);
	});
});

describe('SimulationListFilters', () => {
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

	test('renders status, simulator, platform pills without per-page counts, and displays backend total range', () => {
		const onFiltersChange = jest.fn();
		const onResetFilters = jest.fn();

		renderNode(
			root,
			<SimulationListFilters
				queryState={DEFAULT_SIMULATION_QUERY_STATE}
				onFiltersChange={onFiltersChange}
				onResetFilters={onResetFilters}
				totalCount={27}
				displayedCount={10}
				pageIdx={2}
				pageSize={10}
			/>
		);

		expect(container.textContent).toContain('Showing 11–20 of 27 simulations');

		const statusGroup = container.querySelector('[aria-label="Filter by status"]');
		const statusPills = Array.from(
			statusGroup?.querySelectorAll('[role="button"]') ?? []
		) as HTMLElement[];

		// Pill labels do not include misleading current-page count badges
		expect(statusPills.map(p => p.textContent)).toEqual([
			'All',
			'Running',
			'Pending',
			'Finished',
			'Failed',
			'Canceled'
		]);

		act(() => statusPills[4].click());
		expect(onFiltersChange).toHaveBeenCalledWith({ statusFilter: 'failed' });

		// Simulator pills derived from SimulatorType
		const simGroup = container.querySelector('[aria-label="Filter by simulator"]');
		const simPills = Array.from(
			simGroup?.querySelectorAll('[role="button"]') ?? []
		) as HTMLElement[];

		expect(simPills.map(p => p.textContent)).toEqual([
			'All',
			'SHIELD-HIT12A',
			'Fluka',
			'Geant4'
		]);
		onFiltersChange.mockClear();
		act(() => simPills[2].click());
		expect(onFiltersChange).toHaveBeenCalledWith({ simulatorFilter: 'fluka' });

		// Platform pills
		const platformGroup = container.querySelector('[aria-label="Filter by platform"]');
		const platformPills = Array.from(
			platformGroup?.querySelectorAll('[role="button"]') ?? []
		) as HTMLElement[];

		expect(platformPills.map(p => p.textContent)).toEqual(['All', 'DIRECT', 'BATCH']);
		onFiltersChange.mockClear();
		act(() => platformPills[2].click());
		expect(onFiltersChange).toHaveBeenCalledWith({ platformFilter: 'BATCH' });

		// Clicking already-active status pill toggles back to 'all', and Reset calls onResetFilters
		onFiltersChange.mockClear();
		renderNode(
			root,
			<SimulationListFilters
				queryState={{ ...DEFAULT_SIMULATION_QUERY_STATE, statusFilter: 'failed' }}
				onFiltersChange={onFiltersChange}
				onResetFilters={onResetFilters}
				totalCount={3}
				displayedCount={3}
				pageIdx={1}
				pageSize={10}
			/>
		);

		expect(container.textContent).toContain('3 simulations');

		const activeFailedPill = Array.from(
			container.querySelectorAll('[aria-label="Filter by status"] [role="button"]')
		).find(el => el.textContent === 'Failed') as HTMLElement | undefined;

		act(() => activeFailedPill?.click());
		expect(onFiltersChange).toHaveBeenCalledWith({ statusFilter: 'all' });

		const resetBtn = Array.from(container.querySelectorAll('button')).find(
			b => b.textContent === 'Reset'
		);

		expect(resetBtn).toBeDefined();
		act(() => resetBtn?.click());
		expect(onResetFilters).toHaveBeenCalledTimes(1);
	});

	test('expands range filters drawer and shows validation error for inverted ranges', () => {
		const onFiltersChange = jest.fn();
		const onResetFilters = jest.fn();

		renderNode(
			root,
			<SimulationListFilters
				queryState={{
					...DEFAULT_SIMULATION_QUERY_STATE,
					durationFrom: '100',
					durationTo: '20',
					durationUnit: 'sec'
				}}
				onFiltersChange={onFiltersChange}
				onResetFilters={onResetFilters}
				totalCount={5}
				displayedCount={5}
				pageIdx={1}
				pageSize={10}
			/>
		);

		// Collapsed state displays badge count and summary chip
		expect(container.textContent).toContain('Filters (1)');
		expect(container.textContent).toContain('Duration: 100 – 20 sec');

		const toggleBtn = Array.from(container.querySelectorAll('button')).find(b =>
			b.textContent?.includes('Filters (1)')
		);

		expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');
		act(() => toggleBtn?.click());
		expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
		expect(container.textContent).toContain('Min must be ≤ Max');
	});
});

describe('SimulationListHelpers filter builders & validation', () => {
	test('maps query state to backend page filters and validates From > To', () => {
		const filters = buildPageFiltersFromQueryState({
			...DEFAULT_SIMULATION_QUERY_STATE,
			simulatorFilter: 'fluka',
			platformFilter: 'BATCH',
			searchQuery: '  proton  ',
			durationFrom: '2',
			durationTo: '5',
			durationUnit: 'min',
			primariesFrom: '1000',
			primariesTo: '50000'
		});

		expect(filters).toEqual({
			simTypes: ['fluka'],
			platforms: ['BATCH'],
			search: 'proton',
			durationMin: 120,
			durationMax: 300,
			primariesMin: 1000,
			primariesMax: 50000
		});

		const invertedState = {
			...DEFAULT_SIMULATION_QUERY_STATE,
			startDateFrom: '2026-12-10T12:00',
			startDateTo: '2026-12-09T12:00',
			primariesFrom: '5000',
			primariesTo: '1000'
		};

		const errors = validateRangeFilters(invertedState);

		expect(errors.startDateError).toBeDefined();
		expect(errors.primariesError).toBeDefined();

		const builtInverted = buildPageFiltersFromQueryState(invertedState);

		expect(builtInverted.startTimeFrom).toBeUndefined();
		expect(builtInverted.primariesMin).toBeUndefined();

		expect(hasActiveSimulationFilters(DEFAULT_SIMULATION_QUERY_STATE)).toBe(false);
		expect(hasActiveSimulationFilters(invertedState)).toBe(true);

		const reset = resetSimulationFilters({
			...invertedState,
			orderBy: OrderBy.DURATION,
			orderType: OrderType.ASCEND,
			pageSize: 18
		});

		expect(hasActiveSimulationFilters(reset)).toBe(false);
		expect(reset.orderBy).toBe(OrderBy.DURATION);
		expect(reset.orderType).toBe(OrderType.ASCEND);
		expect(reset.pageSize).toBe(18);
	});
});

describe('Geant4LocalWorkerSimulationService getPageContents filtering and sorting', () => {
	const createMockWorker = (state: StatusState, startIso: string, endIso?: string) => ({
		getState: () => state,
		getStartTime: () => startIso,
		getEndTime: () => endIso,
		getProgress: () => 0,
		getSimulatedPrimaries: () => 0
	});

	test('filters across all local jobs before pagination and sorts all columns', async () => {
		const service = new Geant4LocalWorkerSimulationService({} as never);
		const svcAny = service as unknown as {
			workers: Record<string, ReturnType<typeof createMockWorker>>;
			jobsMetadata: Record<string, { title: string; inputType: string }>;
			numPrimaries: Record<string, number>;
		};

		svcAny.workers = {
			'job-a': createMockWorker(
				StatusState.COMPLETED,
				'2026-12-01T10:00:00Z',
				'2026-12-01T10:00:20Z'
			),
			'job-b': createMockWorker(StatusState.RUNNING, '2026-12-02T10:00:00Z'),
			'job-c': createMockWorker(StatusState.CANCELED, '2026-12-03T10:00:00Z')
		};

		svcAny.jobsMetadata = {
			'job-a': { title: 'Alpha Proton', inputType: 'editor' },
			'job-b': { title: 'Gamma Water', inputType: 'editor' },
			'job-c': { title: 'Beta Carbon', inputType: 'editor' }
		};

		svcAny.numPrimaries = {
			'job-a': 2000,
			'job-b': 50000
		};

		// Search filter across all jobs
		const searchRes = await service.getPageContents(
			1,
			10,
			OrderType.DESCEND,
			OrderBy.START_TIME,
			ValidStatusStates,
			undefined,
			{ search: 'carbon' }
		);

		expect(searchRes.simulationsCount).toBe(1);
		expect(searchRes.simulations.map(s => s.jobId)).toEqual(['job-c']);

		// Non-matching simulator filter excludes Geant4 jobs
		const simRes = await service.getPageContents(
			1,
			10,
			OrderType.DESCEND,
			OrderBy.START_TIME,
			ValidStatusStates,
			undefined,
			{ simTypes: ['fluka'] }
		);

		expect(simRes.simulationsCount).toBe(0);

		// Semantic status order: RUNNING -> COMPLETED -> CANCELED
		const stateRes = await service.getPageContents(
			1,
			10,
			OrderType.ASCEND,
			OrderBy.JOB_STATE,
			ValidStatusStates
		);

		expect(stateRes.simulations.map(s => s.jobId)).toEqual(['job-b', 'job-a', 'job-c']);

		// Primaries sort places job without primaries last regardless of direction
		const primRes = await service.getPageContents(
			1,
			10,
			OrderType.DESCEND,
			OrderBy.PRIMARIES,
			ValidStatusStates
		);

		expect(primRes.simulations.map(s => s.jobId)).toEqual(['job-b', 'job-a', 'job-c']);

		// Title sort ascending
		const titleRes = await service.getPageContents(
			1,
			10,
			OrderType.ASCEND,
			OrderBy.TITLE,
			ValidStatusStates
		);

		expect(titleRes.simulations.map(s => s.jobId)).toEqual(['job-a', 'job-c', 'job-b']);
	});
});

describe('SimulationListHelpers mappings', () => {
	test('maps status filters to backend StatusState arrays', () => {
		expect(STATUS_FILTER_TO_STATES.all).toEqual(ValidStatusStates);
		expect(STATUS_FILTER_TO_STATES.running).toEqual([
			StatusState.RUNNING,
			StatusState.MERGING_QUEUED,
			StatusState.MERGING_RUNNING
		]);
		expect(STATUS_FILTER_TO_STATES.pending).toEqual([StatusState.PENDING]);
		expect(STATUS_FILTER_TO_STATES.finished).toEqual([StatusState.COMPLETED]);
		expect(STATUS_FILTER_TO_STATES.failed).toEqual([StatusState.FAILED]);
		expect(STATUS_FILTER_TO_STATES.canceled).toEqual([StatusState.CANCELED]);
	});

	test('formats simulator labels from SimulatorType without hardcoding unsupported simulators', () => {
		expect(formatSimulatorLabel('shieldhit')).toBe('SHIELD-HIT12A');
		expect(formatSimulatorLabel('fluka')).toBe('Fluka');
		expect(formatSimulatorLabel('Geant4')).toBe('Geant4');
		expect(formatSimulatorLabel('custom_sim')).toBe('custom_sim');
		expect(formatSimulatorLabel('')).toBeUndefined();
		expect(formatSimulatorLabel(undefined)).toBeUndefined();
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
