import type { TelemetryAttributes, TelemetryEntry, TelemetryLevel } from './diagnosticsBuffer';

export interface ErrorContext {
	level: TelemetryLevel;
	area: string;
	attributes?: TelemetryAttributes;
	handled: boolean;
	/** the message can contain names or values from the user's project */
	projectData?: boolean;
}

export interface InactiveSpan {
	end: (attributes?: TelemetryAttributes) => void;
}

/**
 * A remote destination for telemetry. The application never talks to a vendor SDK directly,
 * so the SDK can be replaced, and it is loaded only when it is going to be used.
 */
export interface TelemetrySink {
	captureError: (error: unknown, context: ErrorContext) => void;
	addBreadcrumb: (entry: TelemetryEntry) => void;
	recordMetric: (
		type: 'count' | 'distribution',
		name: string,
		value: number,
		unit: string | undefined,
		attributes: TelemetryAttributes | undefined
	) => void;
	startSpan: <T>(name: string, attributes: TelemetryAttributes | undefined, fn: () => T) => T;
	startInactiveSpan: (name: string, attributes: TelemetryAttributes | undefined) => InactiveSpan;
	close: () => Promise<void>;
}
