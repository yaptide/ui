import { DiagnosticsBuffer, percentile } from './diagnosticsBuffer';

describe('percentile', () => {
	it('uses the nearest rank', () => {
		const sorted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

		expect(percentile(sorted, 50)).toBe(5);
		expect(percentile(sorted, 95)).toBe(10);
		expect(percentile(sorted, 0)).toBe(1);
		expect(percentile([], 50)).toBeNaN();
	});
});

describe('DiagnosticsBuffer', () => {
	it('keeps only the most recent entries', () => {
		const buffer = new DiagnosticsBuffer(3);

		for (let i = 0; i < 5; i++) buffer.push({ kind: 'log', level: 'info', name: `n${i}` });

		expect(buffer.getSnapshot().entries.map(e => e.name)).toEqual(['n2', 'n3', 'n4']);
	});

	it('keeps metrics out of the events and reuses their copy', () => {
		const buffer = new DiagnosticsBuffer();
		buffer.push({ kind: 'log', level: 'info', name: 'a' });
		const before = buffer.getSnapshot();

		buffer.push({ kind: 'metric', level: 'info', name: 'http.client.duration', value: 5 });

		expect(buffer.getSnapshot()).not.toBe(before);
		expect(buffer.getSnapshot().entries).toBe(before.entries);
		expect(buffer.summaries()).toEqual([
			expect.objectContaining({ name: 'http.client.duration', count: 1 })
		]);
	});

	it('counts errors and warnings, also those that left the window', () => {
		const buffer = new DiagnosticsBuffer(1);

		buffer.push({ kind: 'error', level: 'error', name: 'a' });
		buffer.push({ kind: 'error', level: 'fatal', name: 'b' });
		buffer.push({ kind: 'log', level: 'warning', name: 'c' });

		expect(buffer.getSnapshot()).toMatchObject({ errorCount: 2, warningCount: 1 });
	});

	it('returns the same snapshot until something changes', () => {
		const buffer = new DiagnosticsBuffer();
		const listener = jest.fn();
		const unsubscribe = buffer.subscribe(listener);
		const first = buffer.getSnapshot();

		expect(buffer.getSnapshot()).toBe(first);

		buffer.push({ kind: 'log', level: 'info', name: 'x' });

		expect(buffer.getSnapshot()).not.toBe(first);
		expect(listener).toHaveBeenCalledTimes(1);

		unsubscribe();
		buffer.push({ kind: 'log', level: 'info', name: 'y' });

		expect(listener).toHaveBeenCalledTimes(1);
	});

	it('summarises metrics and spans by name', () => {
		const buffer = new DiagnosticsBuffer();

		[100, 300, 200].forEach(value =>
			buffer.push({
				kind: 'span',
				level: 'info',
				name: 'convert',
				value,
				unit: 'millisecond'
			})
		);

		buffer.push({
			kind: 'span',
			level: 'warning',
			name: 'convert',
			value: 400,
			unit: 'millisecond',
			attributes: { outcome: 'error' }
		});
		buffer.push({ kind: 'metric', level: 'info', name: 'web_vital.CLS', value: 0.1 });
		buffer.push({ kind: 'log', level: 'info', name: 'convert' });

		expect(buffer.summaries()).toEqual([
			{
				name: 'convert',
				unit: 'millisecond',
				count: 4,
				failures: 1,
				min: 100,
				max: 400,
				mean: 250,
				p50: 200,
				p95: 400,
				last: 400
			},
			expect.objectContaining({ name: 'web_vital.CLS', count: 1, last: 0.1 })
		]);
	});

	it('counts failed requests and simulations as failures', () => {
		const buffer = new DiagnosticsBuffer();

		[
			{ status_class: '2xx' },
			{ status_class: '4xx' },
			{ status_class: '5xx' },
			{ status_class: 'failed' },
			{ status_class: 'aborted' }
		].forEach(attributes =>
			buffer.push({ kind: 'metric', level: 'info', name: 'http', value: 1, attributes })
		);

		['COMPLETED', 'FAILED', 'CANCELED'].forEach(state =>
			buffer.push({
				kind: 'metric',
				level: 'info',
				name: 'simulation',
				value: 1,
				attributes: { state }
			})
		);

		expect(buffer.summaries()).toEqual([
			expect.objectContaining({ name: 'http', count: 5, failures: 2 }),
			expect.objectContaining({ name: 'simulation', count: 3, failures: 1 })
		]);
	});

	it('bases percentiles on the most recent samples but counts all of them', () => {
		const buffer = new DiagnosticsBuffer(10, 2);

		[1000, 1, 2].forEach(value =>
			buffer.push({ kind: 'metric', level: 'info', name: 'm', value })
		);

		expect(buffer.summaries()[0]).toMatchObject({ count: 3, max: 2, last: 2 });
	});

	it('aggregates metrics without adding them to the events', () => {
		const buffer = new DiagnosticsBuffer(2);

		buffer.push({ kind: 'error', level: 'error', name: 'kept' });

		for (let i = 0; i < 10; i++)
			buffer.push({ kind: 'metric', level: 'info', name: 'http', value: i });

		expect(buffer.getSnapshot().entries.map(e => e.name)).toEqual(['kept']);
		expect(buffer.summaries()[0]).toMatchObject({ name: 'http', count: 10 });
	});

	it('empties everything on clear', () => {
		const buffer = new DiagnosticsBuffer();

		buffer.push({ kind: 'error', level: 'error', name: 'a', value: 1 });
		buffer.push({ kind: 'metric', level: 'info', name: 'm', value: 1 });
		buffer.clear();

		expect(buffer.getSnapshot()).toMatchObject({ entries: [], errorCount: 0 });
		expect(buffer.summaries()).toEqual([]);
	});
});
