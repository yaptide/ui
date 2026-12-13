import { YaptideEditor } from '../../ThreeEditor/js/YaptideEditor';
import { SimulatorType } from '../../types/RequestTypes';
import { getAddElementButtonProps } from './CommandButtonProps';

function createEditor(simulator: SimulatorType): YaptideEditor {
	return {
		contextManager: { currentSimulator: simulator },
		specialComponentsManager: {
			CTCubeContainer: { children: [] },
			beamModulatorContainer: { children: [] }
		},
		selected: null
	} as unknown as YaptideEditor;
}

function getLabels(simulator: SimulatorType) {
	return Object.fromEntries(
		Object.entries(getAddElementButtonProps(createEditor(simulator))).map(([group, props]) => [
			group,
			props.map(({ label }) => label)
		])
	);
}

describe('getAddElementButtonProps', () => {
	test.each([
		[
			SimulatorType.COMMON,
			{
				'Figures': ['Box', 'Cylinder', 'Sphere'],
				'Zones': ['Boolean Zone'],
				'Detectors': ['Detector'],
				'Special Components': [],
				'Filters': ['Particle Filter'],
				'Outputs': ['Output', 'Quantity']
			}
		],
		[
			SimulatorType.SHIELDHIT,
			{
				'Figures': ['Box', 'Cylinder', 'Sphere'],
				'Zones': ['Boolean Zone'],
				'Detectors': ['Detector'],
				'Special Components': ['CT Cube', 'Beam Modulator'],
				'Filters': ['Custom Filter', 'Particle Filter'],
				'Outputs': ['Output', 'Quantity']
			}
		],
		[
			SimulatorType.FLUKA,
			{
				'Figures': ['Box', 'Cylinder', 'Sphere'],
				'Zones': ['Boolean Zone'],
				'Detectors': ['Detector'],
				'Special Components': [],
				'Filters': ['Particle Filter'],
				'Outputs': ['Output', 'Quantity']
			}
		],
		[
			SimulatorType.GEANT4,
			{
				'Figures': ['Box', 'Cylinder', 'Sphere'],
				'Zones': [],
				'Detectors': ['Detector'],
				'Special Components': [],
				'Filters': ['Filter'],
				'Outputs': ['Output', 'Quantity']
			}
		]
	])('offers only the objects that %s supports', (simulator, expected) => {
		expect(getLabels(simulator)).toEqual(expected);
	});
});
