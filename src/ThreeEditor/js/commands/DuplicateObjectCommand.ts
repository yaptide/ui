import { ObjectManagementFactory } from '../../commands/factories/ObjectManagementFactory';
import { SimulationElement } from '../../Simulation/Base/SimulationElement';
import { isSimulationZone } from '../../Simulation/Base/SimulationZone';
import { isDetector } from '../../Simulation/Detectors/Detector';
import { isBasicFigure } from '../../Simulation/Figures/BasicFigures';
import { isScoringFilter } from '../../Simulation/Scoring/ScoringFilter';
import { isOutput } from '../../Simulation/Scoring/ScoringOutput';
import { isScoringQuantity } from '../../Simulation/Scoring/ScoringQuantity';
import { YaptideEditor } from '../YaptideEditor';

export const canBeDuplicated = (object: object) => {
	if ('notDuplicatable' in object && object.notDuplicatable === true) return false;

	return (
		isBasicFigure(object) ||
		(isScoringQuantity(object) && object.getParentOutput() !== undefined) ||
		isSimulationZone(object) ||
		isDetector(object) ||
		isOutput(object) ||
		isScoringFilter(object)
	);
};

export const getDuplicateCommand = (editor: YaptideEditor, object: SimulationElement) => {
	const commandFactory = new ObjectManagementFactory(editor);

	const clone = object.duplicate();

	if (isBasicFigure(clone)) {
		// Same parent as the original, as the copied position is relative to it
		return commandFactory.createDuplicateCommand(
			'figure',
			clone,
			editor.figureManager,
			object.parent ?? undefined
		);
	} else if (isScoringQuantity(clone) && isScoringQuantity(object)) {
		const output = object.getParentOutput();

		if (output) return commandFactory.createDuplicateCommand('quantity', clone, output);
	} else if (isSimulationZone(clone)) {
		return commandFactory.createDuplicateCommand('zone', clone, editor.zoneManager);
	} else if (isDetector(clone)) {
		return commandFactory.createDuplicateCommand('detector', clone, editor.detectorManager);
	} else if (isOutput(clone)) {
		return commandFactory.createDuplicateCommand('output', clone, editor.scoringManager);
	} else if (isScoringFilter(clone)) {
		return commandFactory.createDuplicateCommand('filter', clone, editor.scoringManager);
	}

	throw new Error('Command for duplication not implemented');
};
