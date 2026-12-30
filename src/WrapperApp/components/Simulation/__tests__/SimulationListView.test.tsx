import { act, ReactNode } from 'react';
import { createRoot, Root } from 'react-dom/client';

import { OrderBy, OrderType } from '../../../../types/RequestTypes';
import { JobStatusData, StatusState } from '../../../../types/ResponseTypes';
import { PaginatedSimulationCardGrid } from '../SimulationCardGrid';
import { computeDurationMs } from '../SimulationList/SimulationListHelpers';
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
	// Mirrors the real helper: a pending job which is preparing datasets is shown as PREPARING.
	getSimulationDisplayState: (simulationStatus: {
		localData?: boolean;
		jobState?: string;
		datasetPreparation?: unknown;
	}) => {
		if (simulationStatus.localData) return 'LOCAL';

		if (simulationStatus.jobState === 'PENDING' && simulationStatus.datasetPreparation) {
			return 'PREPARING';
		}

		return simulationStatus.jobState;
	},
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
		expect(container.textContent).toContain('COMPLETED');
		expect(container.textContent).toContain('RUNNING');
		expect(container.textContent).toContain('100,000');
		expect(container.textContent).toContain('4/4 tasks finished');
		expect(container.textContent).toContain('50%');

		// Job ID and configuration metadata stay hidden until the row is expanded
		expect(container.textContent).not.toContain('job-12345678-abcd-efgh');
		expect(container.textContent).not.toContain('shieldhit');
		expect(container.textContent).not.toContain('DIRECT');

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
		const durationCell = cells?.[5];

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
