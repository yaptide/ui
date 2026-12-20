import type { ErrorInfo, RootOptions } from 'react-dom/client';

import { captureError, log } from './telemetry';

// the component stack can be long; the first frames say where the error happened
const MAX_COMPONENT_STACK_LENGTH = 1500;

const componentStack = (errorInfo: ErrorInfo) =>
	errorInfo.componentStack?.trim().slice(0, MAX_COMPONENT_STACK_LENGTH) ?? '';

/** Error hooks of the React 19 root, so render errors reach telemetry. */
export const rootErrorHandlers: Pick<
	RootOptions,
	'onCaughtError' | 'onUncaughtError' | 'onRecoverableError'
> = {
	// caught by an error boundary, e.g. AppErrorBoundary showing the error screen
	onCaughtError: (error, errorInfo) => {
		captureError(error, {
			area: 'react',
			level: 'fatal',
			attributes: { componentStack: componentStack(errorInfo) }
		});
		console.error(error, errorInfo.componentStack);
	},
	onUncaughtError: (error, errorInfo) => {
		captureError(error, {
			area: 'react',
			level: 'fatal',
			handled: false,
			attributes: { componentStack: componentStack(errorInfo) }
		});
		console.error(error, errorInfo.componentStack);
	},
	// React recovered on its own (e.g. a hydration mismatch); worth knowing, not an error
	onRecoverableError: error => {
		log('warning', 'react.recoverable', error instanceof Error ? error.message : String(error));
	}
};
