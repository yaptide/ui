import { fireEvent, render, screen } from '@testing-library/react';

import * as File from '../util/File';
import { AppErrorBoundary } from './AppErrorBoundary';
import { readTelemetryConfig } from './config';
import { buildDiagnosticsReport } from './report';
import { rootErrorHandlers } from './rootErrorHandlers';
import { diagnostics, initTelemetry, resetTelemetry } from './telemetry';

function Broken(): never {
	throw new Error('render failed for a@b.co');
}

beforeEach(() => {
	jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(async () => {
	jest.restoreAllMocks();
	await resetTelemetry();
});

describe('AppErrorBoundary', () => {
	it('shows the error screen instead of a blank page and reports the error', () => {
		render(
			<AppErrorBoundary>
				<Broken />
			</AppErrorBoundary>,
			{ onCaughtError: rootErrorHandlers.onCaughtError }
		);

		const fallback = screen.getByTestId('app-error-fallback');

		expect(fallback.textContent).toContain('Something went wrong');
		// the screen shows the scrubbed message, not the e-mail address
		expect(fallback.textContent).toContain('Error: render failed for [redacted]');
		expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();

		const [entry] = diagnostics.getSnapshot().entries;

		expect(entry).toMatchObject({ kind: 'error', level: 'fatal', name: 'react' });
		expect(String(entry.attributes?.componentStack)).toContain('Broken');
	});

	it('saves the diagnostics as a file when the clipboard is not available', async () => {
		const saveString = jest.spyOn(File, 'saveString').mockImplementation(() => undefined);
		render(
			<AppErrorBoundary>
				<Broken />
			</AppErrorBoundary>
		);

		fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));

		expect(await screen.findByText(/saved as a file/)).toBeTruthy();
		expect(saveString).toHaveBeenCalledWith(
			expect.stringContaining('"recentEvents"'),
			expect.stringMatching(/^yaptide-diagnostics-.+\.json$/)
		);
	});

	it('logs the component stack to the console', () => {
		render(
			<AppErrorBoundary>
				<Broken />
			</AppErrorBoundary>,
			{ onCaughtError: rootErrorHandlers.onCaughtError }
		);

		expect(console.error).toHaveBeenCalledWith(
			expect.any(Error),
			expect.stringContaining('Broken')
		);
	});

	it('offers no diagnostics when telemetry is turned off', () => {
		initTelemetry({ config: { ...readTelemetryConfig({}), enabled: false } });
		render(
			<AppErrorBoundary>
				<Broken />
			</AppErrorBoundary>,
			{ onCaughtError: rootErrorHandlers.onCaughtError }
		);

		expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Copy diagnostics' })).toBeNull();
		expect(screen.queryByText(/^Session /)).toBeNull();
		expect(diagnostics.getSnapshot().entries).toHaveLength(0);
	});

	it('renders its children when nothing fails', () => {
		const { container } = render(
			<AppErrorBoundary>
				<p>fine</p>
			</AppErrorBoundary>
		);

		expect(container.textContent).toBe('fine');
		expect(diagnostics.getSnapshot().entries).toHaveLength(0);
	});
});

describe('buildDiagnosticsReport', () => {
	it('describes the app, the session, the browser and recent events', () => {
		diagnostics.push({ kind: 'error', level: 'error', name: 'converter', message: 'x' });
		diagnostics.push({ kind: 'span', level: 'info', name: 'convert', value: 10 });

		const report = buildDiagnosticsReport(Date.parse('2026-12-06T12:00:00Z'));

		expect(report).toMatchObject({
			generatedAt: '2026-12-06T12:00:00.000Z',
			app: { release: expect.stringMatching(/^yaptide-ui@/) },
			session: { id: expect.any(String), remoteReporting: expect.any(String) },
			browser: { userAgent: expect.any(String), online: expect.any(Boolean) },
			counts: { errors: 1, warnings: 0 },
			metrics: [expect.objectContaining({ name: 'convert', count: 1 })]
		});
		expect(report.recentEvents).toHaveLength(2);
	});
});
