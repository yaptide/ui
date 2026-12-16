import { Command } from '../../ThreeEditor/commands/basic/AbstractCommand';
import { ObjectManagementFactory } from '../../ThreeEditor/commands/factories/ObjectManagementFactory';
import { YaptideEditor } from '../../ThreeEditor/js/YaptideEditor';
import { SimulationZone } from '../../ThreeEditor/Simulation/Base/SimulationZone';
import { Detector } from '../../ThreeEditor/Simulation/Detectors/Detector';
import {
	BasicFigure,
	BoxFigure,
	CylinderFigure,
	Geant4Box,
	Geant4Cylinder,
	Geant4Sphere,
	SphereFigure
} from '../../ThreeEditor/Simulation/Figures/BasicFigures';
import { CustomFilter } from '../../ThreeEditor/Simulation/Scoring/CustomFilter';
import { GeantScoringFilter } from '../../ThreeEditor/Simulation/Scoring/GeantScoringFilter';
import { ParticleFilter } from '../../ThreeEditor/Simulation/Scoring/ParticleFilter';
import { ScoringFilter } from '../../ThreeEditor/Simulation/Scoring/ScoringFilter';
import { isOutput, ScoringOutput } from '../../ThreeEditor/Simulation/Scoring/ScoringOutput';
import createScoringOutput from '../../ThreeEditor/Simulation/Scoring/ScoringOutputFactory';
import {
	isScoringQuantity,
	ScoringQuantity
} from '../../ThreeEditor/Simulation/Scoring/ScoringQuantity';
import { BeamModulator } from '../../ThreeEditor/Simulation/SpecialComponents/BeamModulator';
import { CTCube } from '../../ThreeEditor/Simulation/SpecialComponents/CTCube';
import { BooleanZone } from '../../ThreeEditor/Simulation/Zones/BooleanZone';
import { SimulatorType } from '../../types/RequestTypes';

/**
 * A function that returns an array of {@link CommandButtonProps} based on editor instance and condensed data.
 */
export const createCommandButtonProps = (
	editor: YaptideEditor,
	data: CommandButtonTuple[]
): CommandButtonProps[] => {
	return data.map(([label, command, disabled, tooltip]) => ({
		label,
		onClick: () => (command ? editor.execute(command()) : undefined),
		disabled,
		tooltip
	}));
};

/**
 * A function that returns {@link CommandButtonProps} grouped by category.
 * Each category is generated from a const data defined directly in this function.
 */
export const getAddElementButtonProps = (editor: YaptideEditor): GroupedCommandButtonProps => {
	const commandFactory = new ObjectManagementFactory(editor);
	const cfgFiguresTuple: CommandButtonTuple[] = [
		[
			'Box',
			() => {
				return commandFactory.createAddCommand<'figure', BasicFigure>(
					'figure',
					new BoxFigure(editor),
					editor.figureManager
				);
			}
		],
		[
			'Cylinder',
			() => {
				return commandFactory.createAddCommand<'figure', BasicFigure>(
					'figure',
					new CylinderFigure(editor),
					editor.figureManager
				);
			}
		],
		[
			'Sphere',
			() => {
				return commandFactory.createAddCommand<'figure', BasicFigure>(
					'figure',
					new SphereFigure(editor),
					editor.figureManager
				);
			}
		]
	];

	const nestedFiguresTuple: CommandButtonTuple[] = [
		[
			'Box',
			() => {
				return commandFactory.createAddCommand<'figure', BasicFigure>(
					'figure',
					new Geant4Box(editor),
					editor.figureManager
				);
			}
		],
		[
			'Cylinder',
			() => {
				return commandFactory.createAddCommand<'figure', BasicFigure>(
					'figure',
					new Geant4Cylinder(editor),
					editor.figureManager
				);
			}
		],
		[
			'Sphere',
			() => {
				return commandFactory.createAddCommand<'figure', BasicFigure>(
					'figure',
					new Geant4Sphere(editor),
					editor.figureManager
				);
			}
		]
	];

	const zonesTuple: CommandButtonTuple[] = [
		[
			'Boolean Zone',
			() => {
				return commandFactory.createAddCommand<'zone', SimulationZone>(
					'zone',
					new BooleanZone(editor),
					editor.zoneManager
				);
			}
		]
		// Topas is not supported in current version of yaptide
		// ['Tree Zone', undefined, true]
	];

	const detectorsTuple: CommandButtonTuple[] = [
		[
			'Detector',
			() => {
				return commandFactory.createAddCommand(
					'detector',
					new Detector(editor),
					editor.detectorManager
				);
			}
		]
	];

	const specialComponentsTuple: CommandButtonTuple[] = [
		[
			'CT Cube',
			() => {
				return commandFactory.createAddCommand(
					'CTCube',
					new CTCube(editor),
					editor.specialComponentsManager
				);
			},
			editor.specialComponentsManager.CTCubeContainer.children.length > 0
		],
		[
			'Beam Modulator',
			() => {
				return commandFactory.createAddCommand(
					'beamModulator',
					new BeamModulator(editor),
					editor.specialComponentsManager
				);
			},
			editor.specialComponentsManager.beamModulatorContainer.children.length > 0
		]
	];

	const filtersTuple: CommandButtonTuple[] = [];

	switch (editor.contextManager.currentSimulator) {
		// @ts-ignore
		case SimulatorType.SHIELDHIT:
			filtersTuple.push([
				'Custom Filter',
				() => {
					return commandFactory.createAddCommand<'filter', ScoringFilter>(
						'filter',
						new CustomFilter(editor),
						editor.scoringManager
					);
				}
			]);
		// fallthrough
		case SimulatorType.FLUKA:
		case SimulatorType.COMMON:
			filtersTuple.push([
				'Particle Filter',
				() => {
					return commandFactory.createAddCommand<'filter', ScoringFilter>(
						'filter',
						new ParticleFilter(editor),
						editor.scoringManager
					);
				}
			]);

			break;
		case SimulatorType.GEANT4:
			filtersTuple.push([
				'Filter',
				() => {
					return commandFactory.createAddCommand<'filter', ScoringFilter>(
						'filter',
						new GeantScoringFilter(editor),
						editor.scoringManager
					);
				}
			]);

			break;
	}

	const { selected } = editor;
	const quantityTarget = isOutput(selected)
		? selected
		: isScoringQuantity(selected)
			? selected.getParentOutput()
			: undefined;

	const outputsTuple: CommandButtonTuple[] = [
		[
			'Output',
			() => {
				return commandFactory.createAddCommand(
					'output',
					createScoringOutput(editor) as ScoringOutput,
					editor.scoringManager
				);
			}
		],
		[
			'Quantity',
			quantityTarget &&
				(() => {
					return commandFactory.createAddCommand<
						'quantity',
						ScoringQuantity,
						'quantities'
					>('quantity', new ScoringQuantity(editor), quantityTarget);
				}),
			!quantityTarget,
			quantityTarget
				? `Add a quantity to "${quantityTarget.name || 'the selected output'}"`
				: 'Select an output to add a quantity to it'
		]
	];

	const isNested = editor.contextManager.currentSimulator === SimulatorType.GEANT4;
	const hasSpecialComponents = editor.contextManager.currentSimulator === SimulatorType.SHIELDHIT;

	return {
		'Figures': isNested
			? createCommandButtonProps(editor, nestedFiguresTuple)
			: createCommandButtonProps(editor, cfgFiguresTuple),
		'Zones': isNested ? [] : createCommandButtonProps(editor, zonesTuple),
		'Detectors': createCommandButtonProps(editor, detectorsTuple),
		'Special Components': hasSpecialComponents
			? createCommandButtonProps(editor, specialComponentsTuple)
			: [],
		'Filters': createCommandButtonProps(editor, filtersTuple),
		'Outputs': createCommandButtonProps(editor, outputsTuple)
	};
};

//-----------------------------------------UtilityTypes-----------------------------------------//
export type CommandButtonProps = {
	label: string;
	onClick: () => void;
	disabled?: boolean;
	tooltip?: string;
	/** Optional stable id used for E2E selectors (`data-testid`). */
	name?: string;
};
type CommandButtonTuple = [
	label: string,
	command: (() => Command) | undefined,
	disabled?: boolean,
	tooltip?: string
];

type ManagerName = 'Figures' | 'Zones' | 'Detectors' | 'Special Components' | 'Filters' | 'Outputs';

type GroupedCommandButtonProps = Record<ManagerName, CommandButtonProps[]>;
//----------------------------------------------------------------------------------------------//
