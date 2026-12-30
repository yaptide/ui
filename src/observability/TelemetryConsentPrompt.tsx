import { Button, Stack } from '@mui/material';
import { SnackbarKey, useSnackbar } from 'notistack';
import { ReactNode, useEffect } from 'react';

import { setConsent, subscribeConsent } from './consent';
import { getRemoteReportingStatus } from './telemetry';

export const CONSENT_PROMPT_MESSAGE =
	'Help improve YAPTIDE by sending anonymous error reports and performance data? They contain no personal data and no project files. You can change this later in Diagnostics.';

/**
 * Asks once for consent to remote reporting, only when the build has a DSN,
 * the user has not decided yet and the browser does not ask to not be tracked.
 */
export function TelemetryConsentPrompt({ children }: { children?: ReactNode }) {
	const { enqueueSnackbar, closeSnackbar } = useSnackbar();

	useEffect(() => {
		if (getRemoteReportingStatus() !== 'awaiting-consent') return;

		const choose = (snackbarKey: SnackbarKey, granted: boolean) => {
			setConsent(granted ? 'granted' : 'denied');
			closeSnackbar(snackbarKey);
		};

		const key = enqueueSnackbar(CONSENT_PROMPT_MESSAGE, {
			variant: 'info',
			// no preventDuplicate: in StrictMode the first snackbar is closed by the cleanup and
			// is still on its way out when the effect runs again, so the second one would be dropped
			persist: true,
			action: snackbarKey => (
				<Stack
					direction='row'
					spacing={1}>
					<Button
						color='inherit'
						size='small'
						variant='outlined'
						onClick={() => choose(snackbarKey, true)}>
						Allow
					</Button>
					<Button
						color='inherit'
						size='small'
						onClick={() => choose(snackbarKey, false)}>
						No thanks
					</Button>
				</Stack>
			)
		});

		// the choice can also be made in the Diagnostics dialog
		const unsubscribe = subscribeConsent(state => {
			if (state !== 'unset') closeSnackbar(key);
		});

		return () => {
			unsubscribe();
			closeSnackbar(key);
		};
	}, [enqueueSnackbar, closeSnackbar]);

	return <>{children}</>;
}
