/**
 * Removes personal data and secrets from everything telemetry records,
 * before it is kept in the diagnostics buffer or sent to a remote server.
 */

export const REDACTED = '[redacted]';
export const FILTERED = '[filtered]';

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const AUTH_HEADER_VALUE = /\b(Bearer|Basic)\s+[\w\-.~+/]+=*/gi;
const SECRET_PARAM =
	/([?&#;](?:code|state|session_state|access_token|refresh_token|id_token|token|password|auth)=)[^&#\s"']*/gi;

// secrets written as `key=value` or `"key": "value"` anywhere in a text, e.g. in an echoed
// request or a log line; `code` and `state` only in URLs (above), elsewhere they are ordinary words
const SECRET_ASSIGNMENT =
	/(\b(?:(?:access|refresh|id)_?token|api_?key|token|passw(?:or)?d|secret|auth)["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^&#\s"',;})]+)/gi;
const URL_IN_TEXT = /\bhttps?:\/\/[^\s"'<>()]+/gi;
// Keycloak's `code` and `state` are caught in URLs by SECRET_PARAM; as object keys they are
// ordinary words (e.g. the state of a simulation)
const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|session_state/i;

let redactedValues: string[] = [];

/**
 * Values that must never leave the browser, for example the logged-in username.
 * They are replaced only as whole words, and values shorter than 3 characters are ignored,
 * so they do not blank out parts of ordinary words.
 */
export function setRedactedValues(values: ReadonlyArray<string | null | undefined>) {
	redactedValues = values.filter(
		(value): value is string => typeof value === 'string' && value.length >= 3
	);
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PLACEHOLDERS = new RegExp(`(${[REDACTED, FILTERED].map(escapeRegExp).join('|')})`);

const keepQuotes = (match: string, prefix: string) => {
	const value = match.slice(prefix.length);
	const quote = value[0] === '"' || value[0] === "'" ? value[0] : '';

	return `${prefix}${quote}${FILTERED}${quote}`;
};

/** Keeps the origin and path of a URL and drops its query string and hash. */
export function scrubUrl(url: string): string {
	const withoutQuery = url.split(/[?#]/)[0];

	return withoutQuery === url ? url : withoutQuery;
}

export function scrubText(text: string): string {
	let result = text
		.replace(URL_IN_TEXT, url => scrubUrl(url))
		.replace(SECRET_PARAM, `$1${FILTERED}`)
		.replace(SECRET_ASSIGNMENT, keepQuotes)
		.replace(JWT, FILTERED)
		.replace(AUTH_HEADER_VALUE, `$1 ${FILTERED}`)
		.replace(EMAIL, REDACTED);

	for (const value of redactedValues) {
		const pattern = new RegExp(
			`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`,
			'giu'
		);

		result = result
			.split(PLACEHOLDERS)
			.map((part, index) => (index % 2 === 1 ? part : part.replace(pattern, REDACTED)))
			.join('');
	}

	return result;
}

export const MAX_MESSAGE_LENGTH = 1000;

const PYTHON_TRACEBACK = 'Traceback (most recent call last)';

/**
 * Pyodide errors carry the whole Python traceback in their message. The frames are indented;
 * the first line after them names the exception and says what went wrong, e.g.
 * `ValueError: Zone 2 has no material`. With chained exceptions the last traceback counts.
 */
function shortenPythonTraceback(text: string) {
	const start = text.indexOf(PYTHON_TRACEBACK);

	if (start < 0) return text;

	const lines = text
		.slice(text.lastIndexOf(PYTHON_TRACEBACK))
		.split('\n')
		.slice(1)
		.filter(line => line.trim().length > 0);
	const exception = lines.find(line => !/^\s/.test(line)) ?? lines.pop() ?? '';

	return `${text.slice(0, start)}${exception.trim()}`;
}

/**
 * A scrubbed message short enough for a report. Error messages can carry whole stack traces
 * or echoed input: a Python traceback is reduced to its exception line, and the result is cut to
 * `MAX_MESSAGE_LENGTH` characters.
 */
export function summarizeMessage(text: string): string {
	const scrubbed = scrubText(shortenPythonTraceback(text));

	return scrubbed.length > MAX_MESSAGE_LENGTH
		? `${scrubbed.slice(0, MAX_MESSAGE_LENGTH - 1)}…`
		: scrubbed;
}

const EXCEPTION_TYPE = /(?:^|\s)([A-Z][\w.]*(?:Error|Exception|Warning)):/g;

export const exceptionType = (message: string) =>
	Array.from(summarizeMessage(message).matchAll(EXCEPTION_TYPE)).at(-1)?.[1];

const MAX_STRIPPED_LENGTH = 300;
// innermost quoted or bracketed parts, e.g. `'Box 1'`, `[<Filter name=...>]`, `{'x': 1}`
const QUOTED_OR_BRACKETED = new RegExp(
	String.raw`(?<![\p{L}\p{N}])'[^'\n]*'|"[^"\n]*"|\[[^[\]]*\]|\{[^{}]*\}|\([^()]*\)|<[^<>]*>`,
	'gu'
);

/**
 * A message without the values it quotes: what is in quotes or brackets is replaced by `…`,
 * so `No scoring filter with uuid 1 in [Filter(name='Protons')]` becomes
 * `No scoring filter with uuid 1 in …`. Used for messages that can carry project data.
 */
export function stripProjectValues(text: string): string {
	let result = summarizeMessage(text);
	let previous: string | undefined;

	// from the inside out, so nested brackets go too
	while (previous !== result) {
		previous = result;
		result = result.replace(QUOTED_OR_BRACKETED, '…');
	}

	return result.length > MAX_STRIPPED_LENGTH
		? `${result.slice(0, MAX_STRIPPED_LENGTH - 1)}…`
		: result;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
	if (typeof value !== 'object' || value === null) return false;

	const proto = Object.getPrototypeOf(value);

	return proto === Object.prototype || proto === null;
};

const MAX_DEPTH = 12;

const isSecretValue = (value: unknown): boolean =>
	['string', 'number', 'bigint', 'boolean'].includes(typeof value) ||
	(Array.isArray(value) && value.every(isSecretValue));

/**
 * Scrubs every string in plain objects and arrays, and filters values under keys that look
 * like secrets. Class instances (errors, dates, typed arrays) are left as they are.
 */
export function scrubValue<T>(value: T, depth = 0): T {
	if (typeof value === 'string') return scrubText(value) as T;

	if (depth >= MAX_DEPTH) return value;

	if (Array.isArray(value)) return value.map(item => scrubValue(item, depth + 1)) as T;

	if (isPlainObject(value)) {
		const result: Record<string, unknown> = {};

		for (const [key, item] of Object.entries(value))
			result[key] =
				SECRET_KEY.test(key) && isSecretValue(item)
					? FILTERED
					: scrubValue(item, depth + 1);

		return result as T;
	}

	return value;
}

type NavigatorWithPrivacy = Pick<Navigator, 'doNotTrack'> & { globalPrivacyControl?: boolean };

/** True when the browser asks sites not to track the user (Global Privacy Control or Do Not Track). */
export function isTrackingDisallowedByBrowser(
	nav: NavigatorWithPrivacy | undefined = typeof navigator === 'undefined' ? undefined : navigator
) {
	if (!nav) return false;

	return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || nav.doNotTrack === 'yes';
}
