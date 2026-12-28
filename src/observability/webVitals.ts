import { Metric, onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

import { getTelemetryConfig, recordMetric } from './telemetry';

export const WEB_VITAL_PREFIX = 'web_vital.';

export function recordWebVital(
	metric: Pick<Metric, 'name' | 'value' | 'rating' | 'navigationType'>
) {
	recordMetric(`${WEB_VITAL_PREFIX}${metric.name}`, metric.value, {
		// CLS is a unitless score, the others are times
		unit: metric.name === 'CLS' ? 'none' : 'millisecond',
		attributes: { rating: metric.rating, navigation_type: metric.navigationType }
	});
}

/** Records the Core Web Vitals and the loading milestones of this page load. */
export function reportWebVitals() {
	if (!getTelemetryConfig().enabled) return;

	onCLS(recordWebVital);
	onINP(recordWebVital);
	onLCP(recordWebVital);
	onFCP(recordWebVital);
	onTTFB(recordWebVital);
}
