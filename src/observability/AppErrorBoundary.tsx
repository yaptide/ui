import { Alert, AlertTitle, Box, Button, Stack, Typography } from '@mui/material';
import { Component, ReactNode, useState } from 'react';

import { saveString } from '../util/File';
import { buildDiagnosticsReport, reportToJson } from './report';
import { describeError, getSessionId, getTelemetryConfig } from './telemetry';

export function AppErrorFallback({ error }: { error: unknown }) {
	const [outcome, setOutcome] = useState<'copied' | 'saved' | 'failed' | undefined>();
	const { enabled } = getTelemetryConfig();

	const copyReport = async () => {
		const report = reportToJson(buildDiagnosticsReport());

		try {
			await navigator.clipboard.writeText(report);
			setOutcome('copied');

			return;
		} catch {}

		try {
			saveString(report, `yaptide-diagnostics-${getSessionId()}.json`);
			setOutcome('saved');
		} catch {
			setOutcome('failed');
		}
	};

	return (
		<Box
			component='main'
			sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
			<Alert
				severity='error'
				role='alert'
				data-testid='app-error-fallback'
				sx={{ maxWidth: 640 }}>
				<AlertTitle>Something went wrong</AlertTitle>
				<Typography
					variant='body2'
					sx={{ mb: 1 }}>
					YAPTIDE stopped because of an unexpected error. With autosave on, the editor
					keeps your project in this browser, so reloading the page usually brings it
					back.
				</Typography>
				<Typography
					variant='body2'
					component='pre'
					sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12, mb: 1 }}>
					{describeError(error)}
				</Typography>
				{enabled && (
					<Typography
						variant='caption'
						component='p'
						sx={{ mb: 2 }}>
						Session {getSessionId()}
					</Typography>
				)}
				<Stack
					direction='row'
					spacing={1}
					sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
					<Button
						variant='contained'
						color='error'
						onClick={() => window.location.reload()}>
						Reload
					</Button>
					{enabled && (
						<>
							<Button
								color='error'
								onClick={copyReport}>
								Copy diagnostics
							</Button>
							<Typography
								variant='caption'
								role='status'>
								{outcome === 'copied' && 'Copied to the clipboard.'}
								{outcome === 'saved' &&
									'The clipboard is not available, so the diagnostics were saved as a file.'}
								{outcome === 'failed' && 'Could not copy or save the diagnostics.'}
							</Typography>
						</>
					)}
				</Stack>
			</Alert>
		</Box>
	);
}

type State = { error?: unknown; hasError: boolean };

/**
 * Shows `AppErrorFallback` instead of a blank page when rendering fails.
 * The error itself is reported by the `onCaughtError` handler of the React root.
 */
export class AppErrorBoundary extends Component<{ children?: ReactNode }, State> {
	state: State = { hasError: false };

	static getDerivedStateFromError(error: unknown): State {
		return { error, hasError: true };
	}

	render() {
		if (this.state.hasError) return <AppErrorFallback error={this.state.error} />;

		return this.props.children;
	}
}
