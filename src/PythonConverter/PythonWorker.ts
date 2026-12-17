/* eslint-disable class-methods-use-this */
/* eslint-disable no-restricted-globals */
import * as Comlink from 'comlink';

import { EditorJson } from '../ThreeEditor/js/EditorJson';
import { SimulatorType } from '../types/RequestTypes';
import { SimulationInputFiles } from '../types/ResponseTypes';

// as for now there is no reasonable npm package for pyodide
// CND method is suggested in https://pyodide.org/en/stable/usage/downloading-and-deploying.html
importScripts('https://cdn.jsdelivr.net/pyodide/v0.25.0/full/pyodide.js');

/** Names of zones that overlap or stick out of the World Zone, found by the converter. */
export interface ZoneValidationResult {
	overlaps: [string, string][];
	outside_world: string[];
}

/** Names of sibling figures that overlap and of figures sticking out of their parent, found by the converter. */
export interface HierarchyValidationResult {
	overlaps: [string, string][];
	outside_parent: [string, string][];
}

export interface PythonWorker {
	initPyodide: (onReady: () => void) => void;
	close: () => void;
	runPython: <T>(string: string) => T;
	checkConverter: () => boolean;

	convertJSON: (
		editorJson: EditorJson,
		simulator: SimulatorType
	) => Promise<Map<keyof RemoveIndex<SimulationInputFiles>, string>>;
	detectSimulators: (files: Record<string, string>) => unknown;
	requiredInputFiles: () => unknown;
	validateZones: (editorJson: EditorJson) => ZoneValidationResult;
	validateHierarchy: (editorJson: EditorJson) => HierarchyValidationResult;
}

const pythonCheckConverterCode = `
def checkIfConverterReady():
	try:
		from converter.api import run_parser
		print("module 'converter' is installed")
		return True
	except ModuleNotFoundError:
		print("module 'converter' is not installed")
		return False
checkIfConverterReady()
`;

type PyProxy = {
	toJs: (options: { dict_converter: typeof Object.fromEntries }) => unknown;
	destroy: () => void;
};

const toJsAndDestroy = (proxy: PyProxy) => {
	try {
		return proxy.toJs({ dict_converter: Object.fromEntries });
	} finally {
		proxy.destroy();
	}
};

class PythonWorkerBase implements PythonWorker {
	readonly isPythonWorker: true = true;
	async initPyodide(onReady: () => void) {
		const pyodide = await self.loadPyodide();
		self.pyodide = pyodide;

		console.log(pyodide.runPython('import sys\nsys.version'));

		await pyodide.loadPackage(['micropip']);

		const converterFolder = process.env.PUBLIC_URL + '/libs/converter/dist/';
		const jsonUrl = converterFolder + 'yaptide_converter.json';

		const json = await (await fetch(jsonUrl)).json();
		const { fileName: converterFileName } =
			typeof json === 'object' && json && 'fileName' in json ? json : { fileName: undefined };

		if (!converterFileName) throw new Error('converterFileName is not defined');

		await pyodide.runPythonAsync(`			
import micropip
await micropip.install('${process.env.PUBLIC_URL}/libs/converter/dist/${converterFileName}') 
print(micropip.list())
			`);
		onReady();
	}

	close() {
		self.close();
	}

	runPython(string: string) {
		return self.pyodide.runPython(string);
	}

	checkConverter() {
		return self.pyodide.runPython(pythonCheckConverterCode);
	}

	convertJSON(editorJson: object, simulator: SimulatorType) {
		const pythonConverterCode = `
		import os
		from converter.api import run_parser
		from converter.api import get_parser_from_str
		def convertJson(editor_json, parser_name = '${simulator}'):
			parser=get_parser_from_str(parser_name)
			return run_parser(parser, editor_json.to_py(), None, True)
		convertJson`;

		return self.pyodide.runPython(pythonConverterCode)(editorJson).toJs();
	}

	private detectSimulatorsInPython?: (files: Record<string, string>) => PyProxy;

	detectSimulators(files: Record<string, string>) {
		this.detectSimulatorsInPython ??= self.pyodide.runPython(
			'from converter.api import detect_simulators\nlambda files: detect_simulators(files.to_py())'
		);

		return toJsAndDestroy(this.detectSimulatorsInPython!(files));
	}

	requiredInputFiles() {
		return toJsAndDestroy(
			self.pyodide.runPython(
				'from converter.api import REQUIRED_INPUT_FILES\nREQUIRED_INPUT_FILES'
			)
		);
	}

	private validateZonesInPython?: (editorJson: object) => PyProxy;

	validateZones(editorJson: object) {
		this.validateZonesInPython ??= self.pyodide.runPython(
			'from converter.api import validate_zones\nlambda editor_json: validate_zones(editor_json.to_py())'
		);

		return toJsAndDestroy(this.validateZonesInPython!(editorJson)) as ZoneValidationResult;
	}

	private validateHierarchyInPython?: (editorJson: object) => PyProxy;

	validateHierarchy(editorJson: object) {
		this.validateHierarchyInPython ??= self.pyodide.runPython(
			'from converter.api import validate_hierarchy\nlambda editor_json: validate_hierarchy(editor_json.to_py())'
		);

		return toJsAndDestroy(
			this.validateHierarchyInPython!(editorJson)
		) as HierarchyValidationResult;
	}
}

const worker = new PythonWorkerBase();

Comlink.expose(worker);
