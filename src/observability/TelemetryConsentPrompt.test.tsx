import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SnackbarProvider } from 'notistack';

import { CONSENT_STORAGE_KEY, getConsent, setConsent } from './consent';
import type { TelemetrySink } from './sink';
import { initTelemetry, resetTelemetry, whenSinkSettled } from './telemetry';
import { CONSENT_PROMPT_MESSAGE, TelemetryConsentPrompt } from './TelemetryConsentPrompt';

const CONFIG = {
	enabled: true,
	dsn: 'https://key@glitchtip.example/1',
	environment: 'test',
	release: 'yaptide-ui@test',
	tracesSampleRate: 0,
	tracePropagationTargets: []
};

const renderPrompt = () =>
	render(
		<SnackbarProvider>
			<TelemetryConsentPrompt />
		</SnackbarProvider>
	);

afterEach(async () => {
	setConsent('unset');
	await resetTelemetry();
});

describe('TelemetryConsentPrompt', () => {
	it('asks when the build has a DSN and the user has not decided', async () => {
		const sink = { close: () => Promise.resolve() } as unknown as TelemetrySink;
		const sinkFactory = jest.fn(() => Promise.resolve(sink));
		initTelemetry({ config: CONFIG, sinkFactory });
		renderPrompt();

		fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));

		expect(getConsent()).toBe('granted');
		expect(sinkFactory).toHaveBeenCalled();
		await whenSinkSettled();
	});

	it('remembers a refusal', async () => {
		initTelemetry({ config: CONFIG, sinkFactory: jest.fn() });
		renderPrompt();

		fireEvent.click(await screen.findByRole('button', { name: 'No thanks' }));

		expect(getConsent()).toBe('denied');
	});

	it('closes when the choice is made in another tab', async () => {
		initTelemetry({ config: CONFIG, sinkFactory: jest.fn() });
		renderPrompt();
		await screen.findByText(CONSENT_PROMPT_MESSAGE);

		window.localStorage.setItem(CONSENT_STORAGE_KEY, 'denied');
		act(() => {
			window.dispatchEvent(new StorageEvent('storage', { key: CONSENT_STORAGE_KEY }));
		});

		await waitFor(() => expect(screen.queryByText(CONSENT_PROMPT_MESSAGE)).toBeNull());
	});

	it('does not ask without a DSN', () => {
		initTelemetry({ config: { ...CONFIG, dsn: undefined } });
		renderPrompt();

		expect(screen.queryByText(CONSENT_PROMPT_MESSAGE)).toBeNull();
	});
});
