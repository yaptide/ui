import { readFileSync } from 'fs';
import { join } from 'path';
import { Box3, Vector3 } from 'three';

import { SetPositionCommand } from '../../../js/commands/SetPositionCommand';
import { EditorJson } from '../../../js/EditorJson';
import { YaptideEditor } from '../../../js/YaptideEditor';
import { WorldZone } from './WorldZone';

// ViewManager needs a WebGL context, which is not available in jsdom
jest.mock('../../../js/viewport/ViewportManager', () => ({
	ViewManager: function ViewManager(this: Record<string, unknown>) {
		this.container = { dom: globalThis.document.createElement('div') };
		this.configurationToJson = () => ({});
		this.fromConfigurationJson = () => {};
	}
}));

// same value as the debounce delay used in WorldZone and BooleanZone
const DEBOUNCE_MS = 200;
const OFFSET = new Vector3(30, -12, 45);

let editor: YaptideEditor;
let worldZone: WorldZone;

const loadExample = async (fileName: string) => {
	const example = JSON.parse(
		readFileSync(join(process.cwd(), 'public', 'examples', fileName), 'utf8')
	) as { input: { inputJson: EditorJson } };
	await editor.fromSerialized(example.input.inputJson);
	// let boolean zones finish their debounced geometry update
	jest.advanceTimersByTime(DEBOUNCE_MS);
};

const expectVectorClose = (actual: Vector3 | number[], expected: Vector3 | number[]) => {
	const a = Array.isArray(actual) ? actual : actual.toArray();
	const e = Array.isArray(expected) ? expected : expected.toArray();
	expect(a).toHaveLength(3);
	a.forEach((value, i) => expect(value).toBeCloseTo(e[i], 5));
};

const zonesBoundingBoxCenter = () =>
	new Box3().setFromObject(editor.zoneManager.zoneContainer).getCenter(new Vector3());

/**
 * Moves every figure by OFFSET using editor commands (as the user would).
 * Boolean zones rebuild their geometry after DEBOUNCE_MS.
 */
const moveAllFigures = () => {
	for (const figure of editor.figureManager.figures)
		editor.execute(new SetPositionCommand(editor, figure, figure.position.clone().add(OFFSET)));
};

beforeEach(async () => {
	jest.useFakeTimers();
	jest.spyOn(console, 'warn').mockImplementation(() => {});

	editor = new YaptideEditor(document.createElement('div'));
	// "Proton beam scattering on lead slab", world zone placed at [0, 0, -20]
	await loadExample('ex3.json');
	worldZone = editor.zoneManager.worldZone;
	// only box shaped world zone can be calculated
	worldZone.geometryType = 'BoxGeometry';
});

afterEach(() => {
	jest.clearAllTimers();
	jest.useRealTimers();
	jest.restoreAllMocks();
});

describe('WorldZone', () => {
	test('example is loaded with world zone position matching its center', () => {
		expect(editor.zoneManager.zones).toHaveLength(2);
		expectVectorClose(worldZone.position, [0, 0, -20]);
		expectVectorClose(worldZone.center, [0, 0, -20]);
	});

	test('calculate updates position to the new center', () => {
		moveAllFigures();
		jest.advanceTimersByTime(DEBOUNCE_MS);
		const expectedCenter = zonesBoundingBoxCenter();
		expectVectorClose(expectedCenter, new Vector3(0, 0, -20).add(OFFSET));

		worldZone.calculate();

		expectVectorClose(worldZone.center, expectedCenter);
		expectVectorClose(worldZone.position, expectedCenter);
	});

	test('calculated position is serialized', () => {
		moveAllFigures();
		jest.advanceTimersByTime(DEBOUNCE_MS);
		worldZone.calculate();
		const expectedCenter = zonesBoundingBoxCenter();

		expectVectorClose(worldZone.toSerialized().geometryData.position, expectedCenter);
		expectVectorClose(
			editor.toSerialized().zoneManager.worldZone.geometryData.position,
			expectedCenter
		);
	});

	test('serialization round trip keeps calculated position and size', () => {
		moveAllFigures();
		jest.advanceTimersByTime(DEBOUNCE_MS);
		worldZone.calculate();
		const expectedCenter = zonesBoundingBoxCenter();

		const restored = WorldZone.fromSerialized(editor, worldZone.toSerialized());

		expectVectorClose(restored.position, expectedCenter);
		expectVectorClose(restored.center, expectedCenter);
		expectVectorClose(restored.size, worldZone.size);
	});

	test('reset moves world zone back to origin', () => {
		moveAllFigures();
		jest.advanceTimersByTime(DEBOUNCE_MS);
		worldZone.calculate();

		worldZone.reset();

		expectVectorClose(worldZone.center, [0, 0, 0]);
		expectVectorClose(worldZone.position, [0, 0, 0]);
		expectVectorClose(worldZone.toSerialized().geometryData.position, [0, 0, 0]);
	});

	test('automatic calculation updates position after figures are moved', () => {
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		moveAllFigures();
		expect(calculateSpy).not.toHaveBeenCalled();
		// zones are rebuilt first, then world zone is recalculated
		jest.advanceTimersByTime(2 * DEBOUNCE_MS);

		expect(calculateSpy).toHaveBeenCalled();
		expectVectorClose(worldZone.position, zonesBoundingBoxCenter());
		expectVectorClose(worldZone.position, new Vector3(0, 0, -20).add(OFFSET));
	});

	test('automatic calculation still works after reset', () => {
		worldZone.reset();
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		editor.signals.sceneGraphChanged.dispatch();
		expect(calculateSpy).not.toHaveBeenCalled();
		jest.advanceTimersByTime(DEBOUNCE_MS);
		expect(calculateSpy).toHaveBeenCalled();

		moveAllFigures();
		jest.advanceTimersByTime(2 * DEBOUNCE_MS);

		expectVectorClose(worldZone.position, zonesBoundingBoxCenter());
		expectVectorClose(worldZone.position, new Vector3(0, 0, -20).add(OFFSET));
	});

	test('automatic calculation still works after editor is cleared and example reloaded', async () => {
		editor.clear();
		await loadExample('ex3.json');
		worldZone.geometryType = 'BoxGeometry';
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		moveAllFigures();
		jest.advanceTimersByTime(2 * DEBOUNCE_MS);

		expect(calculateSpy).toHaveBeenCalled();
		expectVectorClose(worldZone.position, zonesBoundingBoxCenter());
		expectVectorClose(worldZone.position, new Vector3(0, 0, -20).add(OFFSET));
	});

	test('calculation scheduled before reset is cancelled', () => {
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		editor.signals.sceneGraphChanged.dispatch();
		worldZone.reset();
		jest.advanceTimersByTime(5 * DEBOUNCE_MS);

		expect(calculateSpy).not.toHaveBeenCalled();
		expectVectorClose(worldZone.position, [0, 0, 0]);
		expectVectorClose(worldZone.center, [0, 0, 0]);
	});

	test('automatic calculation does not re-run itself when nothing changes', async () => {
		editor.clear();
		await loadExample('ex3.json');
		worldZone.geometryType = 'BoxGeometry';
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		jest.advanceTimersByTime(10 * DEBOUNCE_MS);

		expect(calculateSpy).not.toHaveBeenCalled();
	});
});
