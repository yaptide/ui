import CloseIcon from '@mui/icons-material/Close';
import {
	Alert,
	Box,
	Button,
	Chip,
	ChipProps,
	Dialog,
	DialogActions,
	DialogContent,
	DialogTitle,
	FormControlLabel,
	IconButton,
	Stack,
	Switch,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableRow,
	Typography,
	useMediaQuery,
	useTheme
} from '@mui/material';
import { ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';

import {
	buildDiagnosticsReport,
	buildIssueUrl,
	diagnostics,
	formatValue,
	getSessionId,
	getTelemetryConfig,
	isWebVital,
	measurementLabel,
	rateVital,
	RemoteReportingStatus,
	reportToJson,
	TelemetryEntry,
	useDiagnosticsSnapshot,
	useRemoteReporting,
	VitalRating,
	WEB_VITAL_PREFIX,
	WEB_VITALS
} from '../../../observability';
import { ConcreteDialogProps } from '../../../ThreeEditor/components/Dialog/CustomDialog';
import deployInfo from '../../../util/identify/deployInfo.json';
import { testIds } from '../../../util/testIds';

const DIALOG_KEY = 'diagnostics';
const RECENT_EVENTS = 30;

const RATING_COLOR: Record<VitalRating, ChipProps['color']> = {
	'good': 'success',
	'needs-improvement': 'warning',
	'poor': 'error'
};

const RATING_LABEL: Record<VitalRating, string> = {
	'good': 'Good',
	'needs-improvement': 'Needs improvement',
	'poor': 'Poor'
};

const LEVEL_COLOR: Record<TelemetryEntry['level'], ChipProps['color']> = {
	debug: 'default',
	info: 'info',
	warning: 'warning',
	error: 'error',
	fatal: 'error'
};

const REPORTING_TEXT: Record<
	Exclude<RemoteReportingStatus, 'enabled' | 'disabled' | 'awaiting-consent'>,
	string
> = {
	'unconfigured':
		'This build of YAPTIDE does not send error reports anywhere. Use the buttons below to share the report yourself.',
	'blocked-by-browser':
		'Your browser asks websites not to track you (Global Privacy Control or Do Not Track), so YAPTIDE sends no error reports.'
};

const RECORDED = 'What YAPTIDE recorded since this page was loaded.';

const INTRO_TEXT: Record<RemoteReportingStatus, string> = {
	'unconfigured': `${RECORDED} It stays in your browser unless you share it.`,
	'blocked-by-browser': `${RECORDED} It stays in your browser unless you share it.`,
	'awaiting-consent': `${RECORDED} It stays in your browser unless you share it or turn on error reports below.`,
	'disabled': `${RECORDED} It stays in your browser unless you share it or turn on error reports below.`,
	'enabled': `${RECORDED} Errors and timings are also sent as anonymous error reports, which you can turn off below.`
};

function Section({ title, children }: { title: string; children: ReactNode }) {
	const id = useId();

	return (
		<Box
			component='section'
			aria-labelledby={id}
			sx={{ mb: 3 }}>
			<Typography
				id={id}
				variant='h6'
				component='h3'
				sx={{ mb: 1 }}>
				{title}
			</Typography>
			{children}
		</Box>
	);
}

function KeyValue({ label, children }: { label: string; children: ReactNode }) {
	return (
		<Box>
			<Typography
				variant='caption'
				color='text.secondary'
				component='div'>
				{label}
			</Typography>
			<Typography
				variant='body2'
				component='div'
				sx={{ wordBreak: 'break-word' }}>
				{children}
			</Typography>
		</Box>
	);
}

const timeOf = (timestamp: number) => new Date(timestamp).toLocaleTimeString();

export function DiagnosticsDialog({ onClose }: ConcreteDialogProps) {
	const theme = useTheme();
	const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
	const titleId = useId();
	const snapshot = useDiagnosticsSnapshot();
	const { status, setEnabled } = useRemoteReporting();
	const [notice, setNotice] = useState<string>();

	const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

	useEffect(() => () => clearTimeout(noticeTimer.current), []);

	// cleared first, so the same notice twice in a row is announced again
	const announce = (text: string) => {
		setNotice(undefined);
		clearTimeout(noticeTimer.current);
		noticeTimer.current = setTimeout(() => setNotice(text), 50);
	};

	// summaries change together with the snapshot
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const summaries = useMemo(() => diagnostics.summaries(), [snapshot]);
	const measurements = summaries.filter(summary => !isWebVital(summary.name));
	const recentEvents = snapshot.entries.slice(-RECENT_EVENTS).reverse();

	const copyReport = async () => {
		try {
			await navigator.clipboard.writeText(reportToJson(buildDiagnosticsReport()));
			announce('Report copied to the clipboard.');
		} catch {
			announce('Could not copy to the clipboard. Use Download JSON instead.');
		}
	};

	const downloadReport = () => {
		const report = buildDiagnosticsReport();
		const url = URL.createObjectURL(
			new Blob([reportToJson(report)], { type: 'application/json' })
		);
		const link = document.createElement('a');

		link.href = url;
		link.download = `yaptide-diagnostics-${report.generatedAt.replace(/[:.]/g, '-')}.json`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 0);
		announce('Report downloaded.');
	};

	// built on click, so the report is not rebuilt on every new entry
	const reportIssue = () => {
		window.open(buildIssueUrl(buildDiagnosticsReport()), '_blank', 'noopener,noreferrer');
	};

	return (
		<Dialog
			open
			onClose={onClose}
			fullScreen={fullScreen}
			fullWidth
			maxWidth='md'
			aria-labelledby={titleId}
			slotProps={{
				paper: { 'data-testid': testIds.dialog(DIALOG_KEY) } as object
			}}>
			<DialogTitle
				data-testid={testIds.dialogTitle(DIALOG_KEY)}
				sx={{ pr: 6 }}>
				<span id={titleId}>Diagnostics</span>
				<IconButton
					aria-label='Close diagnostics'
					onClick={onClose}
					sx={{ position: 'absolute', right: 8, top: 8 }}>
					<CloseIcon />
				</IconButton>
			</DialogTitle>
			<DialogContent
				dividers
				data-testid={testIds.dialogContent(DIALOG_KEY)}>
				<Typography
					variant='body2'
					sx={{ mb: 2 }}>
					{INTRO_TEXT[status]}
				</Typography>

				<Section title='This session'>
					<Box
						sx={{
							display: 'grid',
							gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
							gap: 2
						}}>
						<KeyValue label='Version'>
							{deployInfo.commit} ({deployInfo.date})
						</KeyValue>
						<KeyValue label='Environment'>{getTelemetryConfig().environment}</KeyValue>
						<KeyValue label='Session'>{getSessionId()}</KeyValue>
						<KeyValue label='Errors'>
							<span data-testid={testIds.dialogElement(DIALOG_KEY, 'error-count')}>
								{snapshot.errorCount}
							</span>
						</KeyValue>
						<KeyValue label='Warnings'>{snapshot.warningCount}</KeyValue>
					</Box>
				</Section>

				<Section title='Page load (Web Vitals)'>
					<Box sx={{ overflowX: 'auto' }}>
						<Table
							size='small'
							aria-label='Web Vitals of this page load'>
							<TableHead>
								<TableRow>
									<TableCell>Metric</TableCell>
									<TableCell align='right'>Value</TableCell>
									<TableCell>Rating</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{WEB_VITALS.map(({ name, label, thresholds }) => {
									const summary = summaries.find(
										s => s.name === `${WEB_VITAL_PREFIX}${name}`
									);
									const rating = summary && rateVital(summary.last, thresholds);

									return (
										<TableRow key={name}>
											<TableCell>
												{label} ({name})
											</TableCell>
											<TableCell align='right'>
												{summary
													? formatValue(summary.last, summary.unit)
													: 'not measured yet'}
											</TableCell>
											<TableCell>
												{rating && (
													<Chip
														size='small'
														color={RATING_COLOR[rating]}
														label={RATING_LABEL[rating]}
													/>
												)}
											</TableCell>
										</TableRow>
									);
								})}
							</TableBody>
						</Table>
					</Box>
				</Section>

				<Section title='Measurements'>
					{measurements.length === 0 ? (
						<Typography variant='body2'>Nothing measured yet.</Typography>
					) : (
						<Box sx={{ overflowX: 'auto' }}>
							<Table
								size='small'
								aria-label='Measurements of this session'>
								<TableHead>
									<TableRow>
										<TableCell>What</TableCell>
										<TableCell align='right'>Count</TableCell>
										<TableCell align='right'>Failed</TableCell>
										<TableCell align='right'>Median</TableCell>
										<TableCell align='right'>95th percentile</TableCell>
										<TableCell align='right'>Last</TableCell>
									</TableRow>
								</TableHead>
								<TableBody>
									{measurements.map(summary => {
										// counters only say how often something happened
										const isCounter = summary.unit === undefined;

										return (
											<TableRow key={summary.name}>
												<TableCell>
													{measurementLabel(summary.name)}
												</TableCell>
												<TableCell align='right'>{summary.count}</TableCell>
												<TableCell align='right'>
													{summary.failures || ''}
												</TableCell>
												<TableCell align='right'>
													{isCounter
														? ''
														: formatValue(summary.p50, summary.unit)}
												</TableCell>
												<TableCell align='right'>
													{isCounter
														? ''
														: formatValue(summary.p95, summary.unit)}
												</TableCell>
												<TableCell align='right'>
													{isCounter
														? ''
														: formatValue(summary.last, summary.unit)}
												</TableCell>
											</TableRow>
										);
									})}
								</TableBody>
							</Table>
						</Box>
					)}
				</Section>

				<Section title='Recent events'>
					{recentEvents.length === 0 ? (
						<Typography variant='body2'>No errors or events recorded.</Typography>
					) : (
						<Box
							component='ol'
							aria-label='Recent events, newest first'
							// scrollable, so keyboard users can scroll it too
							tabIndex={0}
							data-testid={testIds.dialogElement(DIALOG_KEY, 'events')}
							sx={{
								listStyle: 'none',
								p: 0,
								m: 0,
								maxHeight: 280,
								overflowY: 'auto'
							}}>
							{recentEvents.map(entry => (
								<Box
									component='li'
									key={entry.id}
									sx={{
										display: 'flex',
										gap: 1,
										alignItems: 'baseline',
										flexWrap: 'wrap',
										py: 0.5,
										borderBottom: 1,
										borderColor: 'divider'
									}}>
									<Typography
										variant='caption'
										color='text.secondary'
										component='time'
										dateTime={new Date(entry.timestamp).toISOString()}>
										{timeOf(entry.timestamp)}
									</Typography>
									<Chip
										size='small'
										variant='outlined'
										color={LEVEL_COLOR[entry.level]}
										label={entry.level}
									/>
									<Typography
										variant='body2'
										component='code'>
										{entry.name}
									</Typography>
									<Typography
										variant='body2'
										sx={{ flexBasis: { xs: '100%', sm: 'auto' } }}>
										{entry.kind === 'span'
											? `${formatValue(entry.value, entry.unit)}, ${entry.attributes?.outcome}`
											: entry.message}
									</Typography>
								</Box>
							))}
						</Box>
					)}
				</Section>

				<Section title='Error reports'>
					{status === 'enabled' ||
					status === 'disabled' ||
					status === 'awaiting-consent' ? (
						<>
							<FormControlLabel
								control={
									<Switch
										checked={status === 'enabled'}
										onChange={(_, checked) => setEnabled(checked)}
										data-testid={testIds.dialogInput(DIALOG_KEY, 'consent')}
									/>
								}
								label='Send anonymous error reports and performance data'
							/>
							<Typography
								variant='body2'
								color='text.secondary'>
								Reports help us find and fix problems. They contain no personal
								data, no cookies and no project files, and only errors and timings
								of this browser session.
							</Typography>
						</>
					) : (
						<Typography variant='body2'>{REPORTING_TEXT[status]}</Typography>
					)}
				</Section>

				{/* always in the page, so screen readers announce what is put in it */}
				<Box
					role='status'
					aria-live='polite'>
					{notice && (
						<Alert
							severity='info'
							role='none'
							onClose={() => setNotice(undefined)}>
							{notice}
						</Alert>
					)}
				</Box>
			</DialogContent>
			<DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
				<Stack
					direction='row'
					spacing={1}
					useFlexGap
					sx={{ flexWrap: 'wrap', flexGrow: 1 }}>
					<Button
						onClick={reportIssue}
						data-testid={testIds.dialogAction(DIALOG_KEY, 'report-issue')}>
						Report a problem
					</Button>
					<Button
						onClick={copyReport}
						data-testid={testIds.dialogAction(DIALOG_KEY, 'copy')}>
						Copy report
					</Button>
					<Button
						onClick={downloadReport}
						data-testid={testIds.dialogAction(DIALOG_KEY, 'download')}>
						Download JSON
					</Button>
				</Stack>
				<Button
					variant='contained'
					onClick={onClose}
					data-testid={testIds.dialogAction(DIALOG_KEY, 'close')}>
					Close
				</Button>
			</DialogActions>
		</Dialog>
	);
}
