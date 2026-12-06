/**
 * The user's choice about sending anonymous error reports and performance data.
 * Kept in localStorage; storage that is blocked or unavailable counts as "no choice yet".
 */

export type ConsentState = 'granted' | 'denied' | 'unset';

export const CONSENT_STORAGE_KEY = 'yaptide.telemetry.consent';

const listeners = new Set<(state: ConsentState) => void>();

// the choice made on this page load, used when localStorage cannot be written
let pageLoadChoice: ConsentState | undefined;

export function getConsent(): ConsentState {
	try {
		const value = window.localStorage.getItem(CONSENT_STORAGE_KEY);

		if (value === 'granted' || value === 'denied') return value;
	} catch {
		// fall through to the choice made on this page load
	}

	return pageLoadChoice ?? 'unset';
}

export function setConsent(state: ConsentState) {
	pageLoadChoice = state;

	try {
		if (state === 'unset') window.localStorage.removeItem(CONSENT_STORAGE_KEY);
		else window.localStorage.setItem(CONSENT_STORAGE_KEY, state);
	} catch {
		// the choice still applies to this page load
	}

	listeners.forEach(listener => listener(state));
}

// a choice made in another tab of the app applies here too
const onStorage = (event: StorageEvent) => {
	if (event.key !== CONSENT_STORAGE_KEY && event.key !== null) return;

	pageLoadChoice = undefined;
	const state = getConsent();
	listeners.forEach(listener => listener(state));
};

export function subscribeConsent(listener: (state: ConsentState) => void) {
	if (listeners.size === 0 && typeof window !== 'undefined')
		window.addEventListener('storage', onStorage);

	listeners.add(listener);

	return () => {
		listeners.delete(listener);

		if (listeners.size === 0 && typeof window !== 'undefined')
			window.removeEventListener('storage', onStorage);
	};
}
