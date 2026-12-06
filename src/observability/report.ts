import deployInfo from '../util/identify/deployInfo.json';
import { MetricSummary, TelemetryEntry } from './diagnosticsBuffer';
import { scrubValue } from './privacy';
import {
	diagnostics,
	getRemoteReportingStatus,
	getSessionId,
	getSessionStartedAt,
	getTelemetryConfig,
	RemoteReportingStatus
} from './telemetry';

export interface DiagnosticsReport {
	generatedAt: string;
	app: {
		release: string;
		commit: string;
		branch: string;
		buildDate: string;
		environment: string;
	};
	session: {
		id: string;
		startedAt: string;
		durationSeconds: number;
		remoteReporting: RemoteReportingStatus;
	};
	browser: {
		userAgent: string;
		language: string;
		viewport: string;
		devicePixelRatio: number;
		hardwareConcurrency?: number;
		deviceMemoryGb?: number;
		online: boolean;
		crossOriginIsolated: boolean;
	};
	counts: { errors: number; warnings: number };
	metrics: MetricSummary[];
	recentEvents: TelemetryEntry[];
}

const MAX_EVENTS_IN_REPORT = 100;

/** Everything the diagnostics buffer knows about this page load, already scrubbed. */
export function buildDiagnosticsReport(now = Date.now()): DiagnosticsReport {
	const config = getTelemetryConfig();
	const snapshot = diagnostics.getSnapshot();
	const nav = navigator as Navigator & { deviceMemory?: number };

	return scrubValue({
		generatedAt: new Date(now).toISOString(),
		app: {
			release: config.release,
			commit: deployInfo.commit,
			branch: deployInfo.branch,
			buildDate: deployInfo.date,
			environment: config.environment
		},
		session: {
			id: getSessionId(),
			startedAt: new Date(getSessionStartedAt()).toISOString(),
			durationSeconds: Math.round((now - getSessionStartedAt()) / 1000),
			remoteReporting: getRemoteReportingStatus()
		},
		browser: {
			userAgent: nav.userAgent,
			language: nav.language,
			viewport: `${window.innerWidth}x${window.innerHeight}`,
			devicePixelRatio: window.devicePixelRatio,
			hardwareConcurrency: nav.hardwareConcurrency,
			deviceMemoryGb: nav.deviceMemory,
			online: nav.onLine,
			crossOriginIsolated: window.crossOriginIsolated === true
		},
		counts: { errors: snapshot.errorCount, warnings: snapshot.warningCount },
		metrics: diagnostics.summaries(),
		recentEvents: snapshot.entries.slice(-MAX_EVENTS_IN_REPORT)
	});
}

export const reportToJson = (report: DiagnosticsReport) => JSON.stringify(report, null, 2);
