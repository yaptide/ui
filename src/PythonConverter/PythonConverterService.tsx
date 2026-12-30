import * as Comlink from 'comlink';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';

import { captureError, measure, startTimer } from '../observability';
import { createGenericContext } from '../services/GenericContext';
import { EditorJson } from '../ThreeEditor/js/EditorJson';
import { SimulatorType } from '../types/RequestTypes';
import { SimulationInputFiles } from '../types/ResponseTypes';
import {
	fromConverterDetection,
	RequiredInputFiles,
	SimulatorDetection
} from '../WrapperApp/components/InputEditor/simulatorDetection';
import { HierarchyValidationResult, PythonWorker, ZoneValidationResult } from './PythonWorker';

declare global {
	interface Window {
		loadPyodide: any;
		pyodide: any;
	}
}
export interface PythonConverterProps {
	children?: ReactNode;
	loadPyodide?: any;
	onLoad?: (pyodide: any) => void;
}

export interface PythonConverterContext {
	convertJSON: (
		editorJson: EditorJson,
		simulator: SimulatorType
	) => Promise<Map<keyof RemoveIndex<SimulationInputFiles>, string>>;
	detectSimulators: (files: Record<string, string>) => Promise<SimulatorDetection>;
	requiredInputFiles: () => Promise<RequiredInputFiles>;
	validateZones: (editorJson: EditorJson) => Promise<ZoneValidationResult>;
	validateHierarchy: (editorJson: EditorJson) => Promise<HierarchyValidationResult>;
	isConverterReady: boolean;
}

const [usePythonConverter, PythonConverterContextProvider] =
	createGenericContext<PythonConverterContext>();

const PYODIDE_LOADED = 'PYODIDE_LOADED';

async function measureOverlapCheck<T>(check: () => Promise<T>) {
	try {
		return await measure('converter.check_overlaps', check);
	} catch (error) {
		captureError(error, {
			area: 'converter',
			level: 'warning',
			attributes: { stage: 'check_overlaps' },
			projectData: true
		});

		throw error;
	}
}

/**
 *	PythonConverter  is react wrapper for pyodide.js and converter module.
 *	There can be only one instance of PythonConverter in the whole application.
 */
const PythonConverter = (props: PythonConverterProps) => {
	const workerRef = useRef<Comlink.Remote<PythonWorker> | null>(null);

	useEffect(() => {
		const worker = new Worker(new URL('./PythonWorker.ts', import.meta.url));
		const initTimer = startTimer('converter.pyodide_init');

		// e.g. the Pyodide script from the CDN failed to load; such errors do not reach Comlink
		worker.addEventListener('error', event => {
			// reported here, so it does not reach the window's handler as a second error
			event.preventDefault();
			initTimer.end('error');
			captureError(event.error ?? new Error(event.message || 'Python worker failed'), {
				area: 'converter',
				attributes: { stage: 'worker' }
			});
		});

		workerRef.current = Comlink.wrap<PythonWorker>(worker);

		workerRef.current
			.initPyodide(
				Comlink.proxy(() => {
					initTimer.end('ok');
					document.dispatchEvent(new CustomEvent(PYODIDE_LOADED));
				})
			)
			.catch(error => {
				initTimer.end('error');
				captureError(error, {
					area: 'converter',
					attributes: { stage: 'pyodide_init' }
				});
			});

		return () => {
			workerRef.current?.close();
		};
	}, []);

	const [isConverterReady, setConverterReady] = useState(false);

	const checkIfConvertReady = useCallback(async () => {
		return !!(workerRef.current && (await workerRef.current.checkConverter()));
	}, []);

	useEffect(() => {
		const handleLoad = async () => {
			setConverterReady(await checkIfConvertReady());
		};

		document.addEventListener(PYODIDE_LOADED, handleLoad);

		return () => {
			document.removeEventListener(PYODIDE_LOADED, handleLoad);
		};
	});

	const convertJSON = async (editorJSON: EditorJson, simulator: SimulatorType) => {
		try {
			return await measure(
				'converter.convert',
				() => workerRef.current!.convertJSON(editorJSON, simulator),
				{ simulator }
			);
		} catch (error) {
			captureError(error, {
				area: 'converter',
				level: 'warning',
				attributes: { stage: 'convert', simulator },
				// Python errors quote the project's figures, filters and names
				projectData: true
			});

			throw error;
		}
	};

	const detectSimulators = useCallback(
		async (files: Record<string, string>) =>
			fromConverterDetection(
				await measure('converter.detect', () => workerRef.current!.detectSimulators(files))
			),
		[]
	);

	const requiredInputFiles = useCallback(
		async () => (await workerRef.current!.requiredInputFiles()) as RequiredInputFiles,
		[]
	);

	const validateZones = useCallback(
		(editorJson: EditorJson) =>
			measureOverlapCheck(() => workerRef.current!.validateZones(editorJson)),
		[]
	);

	const validateHierarchy = useCallback(
		(editorJson: EditorJson) =>
			measureOverlapCheck(() => workerRef.current!.validateHierarchy(editorJson)),
		[]
	);

	const value: PythonConverterContext = {
		convertJSON,
		detectSimulators,
		requiredInputFiles,
		validateZones,
		validateHierarchy,
		isConverterReady
	};

	return (
		<PythonConverterContextProvider value={value}>
			{props.children}
		</PythonConverterContextProvider>
	);
};

export { PythonConverter as PythonConverterService, usePythonConverter };
