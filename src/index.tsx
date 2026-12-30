import './index.css';

import React from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import {
	AppErrorBoundary,
	initTelemetry,
	reportWebVitals,
	rootErrorHandlers
} from './observability';

initTelemetry();
reportWebVitals();

const container = document.getElementById('root');

if (container) {
	const root = createRoot(container, rootErrorHandlers);
	root.render(
		<React.StrictMode>
			<AppErrorBoundary>
				<App />
			</AppErrorBoundary>
		</React.StrictMode>
	);
}
