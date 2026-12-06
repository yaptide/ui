export { AppErrorBoundary, AppErrorFallback } from './AppErrorBoundary';
export { type ConsentState, getConsent, setConsent, subscribeConsent } from './consent';
export type { MetricSummary, TelemetryAttributes, TelemetryEntry } from './diagnosticsBuffer';
export {
	buildIssueUrl,
	formatValue,
	isWebVital,
	measurementLabel,
	rateVital,
	type VitalRating,
	WEB_VITALS
} from './diagnosticsFormat';
export { setRedactedValues } from './privacy';
export { buildDiagnosticsReport, type DiagnosticsReport, reportToJson } from './report';
export { rootErrorHandlers } from './rootErrorHandlers';
export {
	captureError,
	describeError,
	diagnostics,
	getRemoteReportingStatus,
	getSessionId,
	getTelemetryConfig,
	incrementCounter,
	initTelemetry,
	log,
	measure,
	recordMetric,
	type RemoteReportingStatus,
	startTimer,
	type Timer
} from './telemetry';
export { TelemetryConsentPrompt } from './TelemetryConsentPrompt';
export { useDiagnosticsSnapshot, useErrorCount, useRemoteReporting } from './useDiagnostics';
export { reportWebVitals, WEB_VITAL_PREFIX } from './webVitals';
