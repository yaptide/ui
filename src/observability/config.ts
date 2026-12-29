import deployInfo from '../util/identify/deployInfo.json';

export interface TelemetryConfig {
	enabled: boolean;
	/** DSN of a Sentry-compatible server (GlitchTip or Sentry). Without it nothing is sent anywhere. */
	dsn?: string;
	environment: string;
	release: string;
	/** Share of sessions that record performance traces, between 0 and 1. */
	tracesSampleRate: number;
	/**
	 * Origins or URL prefixes that receive the `sentry-trace` and `baggage` headers.
	 * Empty by default: the backend's CORS allows only `Content-Type` and `Authorization`,
	 * so sending these headers to it would fail every preflight request.
	 */
	tracePropagationTargets: string[];
}

type Env = Partial<Record<string, string>>;

export const DEFAULT_TRACES_SAMPLE_RATE = 0.1;

export function parseSampleRate(raw: string | undefined, fallback = DEFAULT_TRACES_SAMPLE_RATE) {
	if (raw === undefined || raw.trim() === '') return fallback;

	const value = Number(raw);

	if (!Number.isFinite(value)) return fallback;

	return Math.min(1, Math.max(0, value));
}

export function parseList(raw: string | undefined) {
	return (raw ?? '')
		.split(',')
		.map(item => item.trim())
		.filter(item => item.length > 0);
}

const OFF_VALUES = ['false', '0', 'off'];

export const parseEnabled = (raw: string | undefined) =>
	!OFF_VALUES.includes(raw?.trim().toLowerCase() ?? '');

export function readTelemetryConfig(env: Env = process.env): TelemetryConfig {
	const target = env.REACT_APP_TARGET === 'demo' ? 'demo' : 'full';
	const deployment = env.REACT_APP_DEPLOYMENT || 'prod';

	return {
		enabled: parseEnabled(env.REACT_APP_TELEMETRY),
		dsn: env.REACT_APP_SENTRY_DSN?.trim() || undefined,
		environment: env.REACT_APP_TELEMETRY_ENVIRONMENT?.trim() || `${target}-${deployment}`,
		release: `yaptide-ui@${deployInfo.commit}`,
		tracesSampleRate: parseSampleRate(env.REACT_APP_TELEMETRY_TRACES_SAMPLE_RATE),
		tracePropagationTargets: parseList(env.REACT_APP_TELEMETRY_TRACE_PROPAGATION_TARGETS)
	};
}
