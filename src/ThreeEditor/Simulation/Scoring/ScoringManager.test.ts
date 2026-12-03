import { YaptideEditor } from '../../js/YaptideEditor';
import { CommonScoringOutput } from './CommonScoringOutput';
import { GeantScoringOutput } from './GeantScoringOutput';

let editor: YaptideEditor;

beforeEach(() => {
	editor = new YaptideEditor(document.createElement('div'));
});

describe('getTakenDetectors', () => {
	test('lists detectors of common and Geant4 outputs', () => {
		const [first, second] = [
			editor.detectorManager.createDetector(),
			editor.detectorManager.createDetector()
		];
		const common = new CommonScoringOutput(editor);
		const geant = new GeantScoringOutput(editor);
		common.detector = first;
		geant.detector = second;
		editor.scoringManager.addOutput(common);
		editor.scoringManager.addOutput(geant);
		editor.scoringManager.addOutput(new CommonScoringOutput(editor));

		expect(editor.scoringManager.getTakenDetectors()).toEqual([first.uuid, second.uuid]);
	});

	test('skips removed detectors', () => {
		const detector = editor.detectorManager.createDetector();
		const output = new CommonScoringOutput(editor);
		output.detector = detector;
		editor.scoringManager.addOutput(output);

		editor.detectorManager.removeDetector(detector);

		expect(editor.scoringManager.getTakenDetectors()).toEqual([]);
	});
});

describe('GeantScoringOutput.getDetectorOptions', () => {
	test('hides detectors taken by other outputs', () => {
		const [taken, own, free] = [
			editor.detectorManager.createDetector(),
			editor.detectorManager.createDetector(),
			editor.detectorManager.createDetector()
		];
		const other = new GeantScoringOutput(editor);
		const output = new GeantScoringOutput(editor);
		other.detector = taken;
		output.detector = own;
		editor.scoringManager.addOutput(other);
		editor.scoringManager.addOutput(output);

		expect(Object.keys(output.getDetectorOptions())).toEqual([own.uuid, free.uuid]);
	});
});
