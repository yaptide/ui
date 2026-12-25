import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

import { readTelemetryConfig } from './config';
import { diagnostics, initTelemetry, resetTelemetry } from './telemetry';
import { recordWebVital, reportWebVitals } from './webVitals';

jest.mock('web-vitals', () => ({
	onCLS: jest.fn(),
	onFCP: jest.fn(),
	onINP: jest.fn(),
	onLCP: jest.fn(),
	onTTFB: jest.fn()
}));

afterEach(async () => {
	jest.clearAllMocks();
	await resetTelemetry();
});

describe('web vitals', () => {
	it('records times in milliseconds and CLS without a unit', () => {
		recordWebVital({ name: 'LCP', value: 1800, rating: 'good', navigationType: 'navigate' });
		recordWebVital({
			name: 'CLS',
			value: 0.12,
			rating: 'needs-improvement',
			navigationType: 'reload'
		});

		expect(diagnostics.summaries()).toEqual([
			expect.objectContaining({ name: 'web_vital.CLS', unit: 'none', last: 0.12 }),
			expect.objectContaining({ name: 'web_vital.LCP', unit: 'millisecond', last: 1800 })
		]);
	});

	it('listens to the Core Web Vitals and loading milestones', () => {
		reportWebVitals();

		for (const listen of [onCLS, onINP, onLCP, onFCP, onTTFB])
			expect(listen).toHaveBeenCalledWith(recordWebVital);
	});

	it('listens to nothing when telemetry is turned off', () => {
		initTelemetry({ config: { ...readTelemetryConfig({}), enabled: false } });
		reportWebVitals();

		for (const listen of [onCLS, onINP, onLCP, onFCP, onTTFB])
			expect(listen).not.toHaveBeenCalled();
	});
});
