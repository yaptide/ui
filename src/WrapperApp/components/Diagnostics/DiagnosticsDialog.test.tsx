import { act, fireEvent, render, screen, within } from '@testing-library/react';

import { getConsent, setConsent } from '../../../observability/consent';
import {
	captureError,
	diagnostics,
	initTelemetry,
	log,
	measure,
	recordMetric,
	resetTelemetry
} from '../../../observability/telemetry';
import { testIds } from '../../../util/testIds';
import { DiagnosticsDialog } from './DiagnosticsDialog';

const CONFIG = {
	dsn: 'https://key@glitchtip.example/1',
	environment: 'test-env',
	release: 'yaptide-ui@test',
	tracesSampleRate: 0,
	tracePropagationTargets: []
};

const fakeSinkFactory = () =>
	Promise.resolve({
		captureError: jest.fn(),
		addBreadcrumb: jest.fn(),
		recordMetric: jest.fn(),
		startSpan: <T,>(_name: string, _attributes: unknown, fn: () => T) => fn(),
		startInactiveSpan: () => ({ end: jest.fn() }),
		close: () => Promise.resolve()
	});

afterEach(async () => {
	setConsent('unset');
	await resetTelemetry();
});

describe('DiagnosticsDialog', () => {
	it('shows the session, the errors, the measurements and the Web Vitals', () => {
		captureError(new Error('conversion failed for a@b.co'), { area: 'converter' });
		log('warning', 'http', 'GET /jobs failed: NetworkError');
		measure('converter.convert', () => 1, { simulator: 'fluka' });
		recordMetric('web_vital.LCP', 5000, { unit: 'millisecond' });

		render(<DiagnosticsDialog onClose={jest.fn()} />);

		expect(
			screen.getByTestId(testIds.dialogElement('diagnostics', 'error-count')).textContent
		).toBe('1');

		const events = within(screen.getByTestId(testIds.dialogElement('diagnostics', 'events')));

		expect(events.getByText('Error: conversion failed for [redacted]')).toBeTruthy();
		expect(events.getByText('GET /jobs failed: NetworkError')).toBeTruthy();
		expect(screen.getByText('Conversion to input files')).toBeTruthy();

		const lcpRow = screen.getByRole('row', { name: /Largest Contentful Paint/ });

		expect(within(lcpRow).getByText('5.00 s')).toBeTruthy();
		expect(within(lcpRow).getByText('Poor')).toBeTruthy();
	});

	it('updates while it is open', () => {
		render(<DiagnosticsDialog onClose={jest.fn()} />);

		expect(screen.getByText('No errors or events recorded.')).toBeTruthy();

		act(() => captureError(new Error('later')));

		expect(screen.getByText('Error: later')).toBeTruthy();
	});

	it('says that nothing is sent when the build has no DSN', () => {
		initTelemetry({ config: { ...CONFIG, dsn: undefined } });
		render(<DiagnosticsDialog onClose={jest.fn()} />);

		expect(screen.getByText(/does not send error reports anywhere/)).toBeTruthy();
		expect(screen.queryByRole('switch')).toBeNull();
	});

	it('lets the user opt in and out of error reports', () => {
		initTelemetry({ config: CONFIG, sinkFactory: fakeSinkFactory });
		render(<DiagnosticsDialog onClose={jest.fn()} />);

		const toggle = screen.getByRole('switch', {
			name: 'Send anonymous error reports and performance data'
		}) as HTMLInputElement;

		expect(toggle.checked).toBe(false);

		fireEvent.click(toggle);

		expect(getConsent()).toBe('granted');
		expect(toggle.checked).toBe(true);

		fireEvent.click(toggle);

		expect(getConsent()).toBe('denied');
		expect(toggle.checked).toBe(false);
	});

	it('opens a prefilled GitHub issue and closes', () => {
		const open = jest.spyOn(window, 'open').mockImplementation(() => null);
		const onClose = jest.fn();
		render(<DiagnosticsDialog onClose={onClose} />);

		fireEvent.click(screen.getByTestId(testIds.dialogAction('diagnostics', 'report-issue')));

		expect(open).toHaveBeenCalledWith(
			expect.stringMatching(/^https:\/\/github\.com\/yaptide\/ui\/issues\/new\?/),
			'_blank',
			'noopener,noreferrer'
		);

		fireEvent.click(screen.getByTestId(testIds.dialogAction('diagnostics', 'close')));

		expect(onClose).toHaveBeenCalled();
		open.mockRestore();
	});

	it('says whether reports leave the browser', () => {
		initTelemetry({ config: CONFIG, sinkFactory: fakeSinkFactory });
		render(<DiagnosticsDialog onClose={jest.fn()} />);

		expect(
			screen.getByText(/It stays in your browser unless you share it or turn on/)
		).toBeTruthy();

		act(() => setConsent('granted'));

		expect(screen.getByText(/also sent as anonymous error reports/)).toBeTruthy();
	});

	it('downloads the report as JSON and announces it', async () => {
		const createObjectURL = jest.fn(() => 'blob:report');
		const click = jest
			.spyOn(HTMLAnchorElement.prototype, 'click')
			.mockImplementation(() => undefined);
		Object.assign(URL, { createObjectURL, revokeObjectURL: jest.fn() });
		diagnostics.push({ kind: 'log', level: 'info', name: 'x', message: 'y' });

		render(<DiagnosticsDialog onClose={jest.fn()} />);
		fireEvent.click(screen.getByTestId(testIds.dialogAction('diagnostics', 'download')));

		expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
		expect(click).toHaveBeenCalled();
		expect(await screen.findByText('Report downloaded.')).toBeTruthy();
		expect(screen.getByRole('status').textContent).toContain('Report downloaded.');

		click.mockRestore();
	});
});
