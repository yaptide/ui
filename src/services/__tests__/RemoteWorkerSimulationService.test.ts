import { KyInstance } from 'ky';

import { EditorJson } from '../../ThreeEditor/js/EditorJson';
import { OrderBy, OrderType } from '../../types/RequestTypes';
import { StatusState } from '../../types/ResponseTypes';
import RemoteWorkerSimulationService, {
	recreateRefsInResults
} from '../RemoteWorkerSimulationService';
import { resolveStoredPages } from '../storedPages';

jest.mock('../storedPages', () => ({ resolveStoredPages: jest.fn() }));

type Request = { url: string; searchParams?: Record<string, string> | URLSearchParams };

/** A backend with one estimator whose pages are listed by dimension, answering every request it gets */
function backend(pagesMetadata: { pageDimension: number; pageName: string; pageNumber: number }[]) {
	const requests: Request[] = [];
	const ky = {
		get: (url: string, options: { searchParams?: Request['searchParams'] } = {}) => {
			requests.push({ url, searchParams: options.searchParams });
			const body = (() => {
				switch (url) {
					case 'inputs':
						return { input: {}, message: '' };
					case 'estimators':
						return { estimatorsMetadata: [{ name: 'dose', pagesMetadata }] };

					case 'results': {
						const params = options.searchParams as URLSearchParams | undefined;
						const numbers = params?.get?.('page_numbers') ?? '';

						return {
							message: '',
							estimators: [],
							// "2-3,5" style ranges
							pages: numbers
								.split(',')
								.filter(Boolean)
								.flatMap(range => {
									const [start, end = start] = range.split('-').map(Number);

									return Array.from(
										{ length: end - start + 1 },
										(_, i) => start + i
									);
								})
								.map(pageNumber => ({ metadata: { pageNumber } }))
						};
					}

					default:
						return {};
				}
			})();

			return { json: async () => body };
		}
	} as unknown as KyInstance;

	return { service: new RemoteWorkerSimulationService(ky), requests };
}

const completed = { jobId: 'job', jobState: StatusState.COMPLETED } as never;

const pageRequests = (requests: Request[]) =>
	requests
		.filter(request => request.url === 'results')
		.map(request => (request.searchParams as URLSearchParams).get('page_numbers'));

describe('pages loaded with a simulation', () => {
	// inline pages: the reader gives them back as they are
	beforeEach(() =>
		(resolveStoredPages as jest.Mock).mockImplementation(async (pages: unknown[]) => pages)
	);

	test('only the 0D and 1D pages load with the first estimator; 2D and 3D wait until shown', async () => {
		const { service, requests } = backend([
			{ pageDimension: 0, pageName: 'Dose', pageNumber: 0 },
			{ pageDimension: 1, pageName: 'Depth dose', pageNumber: 1 },
			{ pageDimension: 2, pageName: 'Dose map', pageNumber: 2 },
			{ pageDimension: 3, pageName: 'Volume', pageNumber: 3 }
		]);

		const data = await service.getFullSimulationData(completed);

		expect(pageRequests(requests)).toEqual(['0', '1']);
		expect(data?.estimators.map(estimator => estimator.name)).toEqual(['dose']);
		expect(data?.estimators[0].pages).toHaveLength(2);
	});

	test('opening a simulation again does not add pages to the cached ones', async () => {
		const { service } = backend([
			{ pageDimension: 0, pageName: 'Dose', pageNumber: 0 },
			{ pageDimension: 1, pageName: 'Depth dose', pageNumber: 1 }
		]);

		await service.getFullSimulationData(completed);
		await service.getFullSimulationData(completed);
		const data = await service.getFullSimulationData(completed);

		expect(data?.estimators[0].pages).toHaveLength(2);
	});

	test('an estimator of maps only still comes, with no pages yet', async () => {
		const { service, requests } = backend([
			{ pageDimension: 2, pageName: 'yz profile', pageNumber: 0 }
		]);

		const data = await service.getFullSimulationData(completed);

		expect(pageRequests(requests)).toEqual([]);
		expect(data?.estimators).toEqual([{ name: 'dose', pages: [] }]);
	});

	test('pages of an estimator go through the stored pages reader', async () => {
		const { service } = backend([]);
		const controller = new AbortController();

		await service.getEstimatorsPages(
			{ jobId: 'job', estimatorName: 'dose', pageNumbers: [2, 3] },
			controller.signal
		);

		expect(resolveStoredPages).toHaveBeenCalledWith(
			[{ metadata: { pageNumber: 2 } }, { metadata: { pageNumber: 3 } }],
			controller.signal
		);
	});
});

describe('results of the editor outputs', () => {
	const output = (uuid: string, name: string) => ({ uuid, name, quantities: [] });
	const inputJson = {
		scoringManager: {
			outputs: [output('a', 'dose'), output('b', 'dose'), output('c', 'fluence')],
			filters: []
		}
	} as unknown as EditorJson;

	test('estimators in any order get the outputs they were scored by', () => {
		const estimators = recreateRefsInResults(inputJson, [
			{ name: 'fluence', outputUuid: 'c', pages: [] },
			{ name: 'dose', outputUuid: 'b', pages: [] },
			{ name: 'dose', outputUuid: 'a', pages: [] }
		]);

		expect(estimators.map(estimator => estimator.scoringOutputJsonRef?.uuid)).toEqual([
			'c',
			'b',
			'a'
		]);
	});

	test('results without output uuids are matched by name, and a mismatch is reported', () => {
		const error = jest.spyOn(console, 'error').mockImplementation(() => {});

		const estimators = recreateRefsInResults(inputJson, [
			{ name: 'other', pages: [] },
			{ name: 'fluence', pages: [] }
		]);

		expect(estimators.map(estimator => estimator.scoringOutputJsonRef?.uuid)).toEqual([
			undefined,
			'c'
		]);
		expect(error).toHaveBeenCalledWith('Estimator other matches no output of the simulation');
		error.mockRestore();
	});
});

describe('getPageContents query parameters', () => {
	test('serializes column sorting and optional filters as snake_case query params', async () => {
		const { service, requests } = backend([]);

		await service.getPageContents(
			2,
			10,
			OrderType.ASCEND,
			OrderBy.PRIMARIES,
			[StatusState.RUNNING, StatusState.COMPLETED],
			undefined,
			{
				simTypes: ['shieldhit', 'fluka'],
				platforms: ['BATCH'],
				search: 'proton',
				startTimeFrom: '2026-12-01T00:00:00.000Z',
				durationMin: 60,
				durationMax: 300,
				primariesMin: 1000,
				primariesMax: 50000
			}
		);

		expect(requests).toHaveLength(1);
		expect(requests[0].url).toBe('user/simulations');
		expect(requests[0].searchParams).toEqual({
			page_idx: 2,
			page_size: 10,
			order_type: 'ascend',
			order_by: 'primaries',
			job_state: 'RUNNING,COMPLETED',
			sim_type: 'shieldhit,fluka',
			platform: 'BATCH',
			search: 'proton',
			start_time_from: '2026-12-01T00:00:00.000Z',
			duration_min: 60,
			duration_max: 300,
			primaries_min: 1000,
			primaries_max: 50000
		});
	});
});
