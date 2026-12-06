import { useCallback, useSyncExternalStore } from 'react';

import { getConsent, setConsent, subscribeConsent } from './consent';
import { diagnostics, getRemoteReportingStatus } from './telemetry';

/** The diagnostics buffer, re-rendering on every new entry. */
export function useDiagnosticsSnapshot() {
	return useSyncExternalStore(diagnostics.subscribe, diagnostics.getSnapshot);
}

const getErrorCount = () => diagnostics.getSnapshot().errorCount;

/** Only the number of errors, so a component re-renders when it changes, not on every entry. */
export function useErrorCount() {
	return useSyncExternalStore(diagnostics.subscribe, getErrorCount);
}

/** Whether reports are sent, and a setter for the user's choice. */
export function useRemoteReporting() {
	// the status depends on the consent, so re-read it whenever the consent changes
	useSyncExternalStore(subscribeConsent, getConsent);

	const setEnabled = useCallback((enabled: boolean) => {
		setConsent(enabled ? 'granted' : 'denied');
	}, []);

	return { status: getRemoteReportingStatus(), setEnabled };
}
