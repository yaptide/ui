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

	test('automatic calculation does not loop when objectChanged triggers sceneGraphChanged', () => {
		// ClippedViewCSG (mocked away here with ViewManager) answers every objectChanged
		// with sceneGraphChanged, which used to schedule the next calculation
		const answerWithSceneGraphChanged = () => editor.signals.sceneGraphChanged.dispatch();
		editor.signals.objectChanged.add(answerWithSceneGraphChanged);
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		jest.advanceTimersByTime(10 * DEBOUNCE_MS);
		expect(calculateSpy).not.toHaveBeenCalled();

		moveAllFigures();
		jest.advanceTimersByTime(10 * DEBOUNCE_MS);
		expect(calculateSpy).toHaveBeenCalledTimes(1);
		expectVectorClose(worldZone.position, new Vector3(0, 0, -20).add(OFFSET));
	});

	test('opening a project without automatic calculation keeps its saved world zone', async () => {
		// ClippedViewCSG (mocked away here with ViewManager) sends sceneGraphChanged when
		// figures and zones are added, which happens while the new project is being loaded
		const answerWithSceneGraphChanged = () => editor.signals.sceneGraphChanged.dispatch();
		editor.signals.figureAdded.add(answerWithSceneGraphChanged);
		editor.signals.zoneAdded.add(answerWithSceneGraphChanged);
		worldZone.autoCalculate = true;
		jest.advanceTimersByTime(DEBOUNCE_MS);

		const example = JSON.parse(
			readFileSync(join(process.cwd(), 'public', 'examples', 'ex3.json'), 'utf8')
		) as { input: { inputJson: EditorJson } };
		const projectB = example.input.inputJson;
		const savedPosition: [number, number, number] = [5, 6, 7];
		projectB.zoneManager.worldZone.autoCalculate = false;
		projectB.zoneManager.worldZone.geometryData.geometryType = 'BoxGeometry';
		projectB.zoneManager.worldZone.geometryData.parameters = {
			width: 40,
			height: 50,
			depth: 60
		};
		projectB.zoneManager.worldZone.geometryData.position = savedPosition;
		// same order as opening a project in the app (StoreService.setYaptideEditorFromJSON)
		editor.clear();
		await editor.fromSerialized(projectB);

		jest.advanceTimersByTime(10 * DEBOUNCE_MS);

		expect(worldZone.autoCalculate).toBe(false);
		expectVectorClose(worldZone.position, savedPosition);
		expectVectorClose(worldZone.size, [40, 50, 60]);
	});

	test('turning automatic calculation off cancels a scheduled calculation', () => {
		worldZone.autoCalculate = true;
		const calculateSpy = jest.spyOn(worldZone, 'calculate');

		moveAllFigures();
		worldZone.autoCalculate = false;
		jest.advanceTimersByTime(10 * DEBOUNCE_MS);

		expect(calculateSpy).not.toHaveBeenCalled();
		expectVectorClose(worldZone.position, [0, 0, -20]);
	});

	test('reset turns automatic calculation off', () => {
		worldZone.autoCalculate = true;

		worldZone.reset();

		expect(worldZone.autoCalculate).toBe(false);
	});

	test('a figure change sent while the helper is being updated schedules a calculation', () => {
		worldZone.autoCalculate = true;
		const scheduleSpy = jest.spyOn(worldZone, 'debouncedCalculate');
		const [figure] = editor.figureManager.figures;
		const changeFigureOnHelperUpdate = (object: unknown) => {
			if (object !== worldZone.helper.allHelpers.BoxGeometry) return;

			editor.signals.objectChanged.remove(changeFigureOnHelperUpdate);
			editor.signals.objectChanged.dispatch(figure);
		};
		editor.signals.objectChanged.add(changeFigureOnHelperUpdate);

		// a change of the world zone is passed on to its outline
		editor.signals.objectChanged.dispatch(worldZone);

		expect(scheduleSpy).toHaveBeenCalled();
	});

	test('hiding a box world zone hides its outline', () => {
		const outline = worldZone.helper.allHelpers.BoxGeometry;
		expect(outline.visible).toBe(true);

		worldZone.visible = false;
		editor.signals.objectChanged.dispatch(worldZone, 'visible');

		expect(outline.visible).toBe(false);
	});

	test('a box world zone saved as hidden is loaded with a hidden outline', () => {
		const json = worldZone.toSerialized();
		json.visible = false;

		worldZone.fromSerialized(json);

		expect(worldZone.helper.allHelpers.BoxGeometry.visible).toBe(false);
	});
});
