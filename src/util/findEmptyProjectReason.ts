import { EditorJson } from '../ThreeEditor/js/EditorJson';
import { CommonScoringOutputJSON } from '../ThreeEditor/Simulation/Scoring/CommonScoringOutput';
import { SCORING_TYPE_ENUM } from '../ThreeEditor/Simulation/Scoring/ScoringOutputTypes';
import { BooleanZoneJSON } from '../ThreeEditor/Simulation/Zones/BooleanZone';
import { SimulatorType } from '../types/RequestTypes';

export const ZONE_SIMULATORS = [SimulatorType.SHIELDHIT, SimulatorType.FLUKA];

const BLACK_HOLE_ICRU = 0;
const VACUUM_ICRU = 1000;
const EMPTY_MATERIAL_ICRUS = [BLACK_HOLE_ICRU, VACUUM_ICRU];

const WORLD_ZONE_SIZE_PARAMETERS = ['width', 'height', 'depth', 'radius'];

type OutputJSON = Pick<
	CommonScoringOutputJSON,
	'name' | 'quantities' | 'detectorUuid' | 'zoneUuid' | 'scoringType'
>;

type ZoneJSON = { name: string } & Partial<Pick<BooleanZoneJSON, 'unionOperations'>>;

const isPositiveNumber = (value: unknown) => Number(value) > 0;

const hasFigures = (zone: ZoneJSON) => (zone.unionOperations ?? []).flat().length > 0;

const isRealMaterial = ({ icru }: { icru: number }) => !EMPTY_MATERIAL_ICRUS.includes(icru);

// Geant4 has no zones and a fixed world, so only SHIELD-HIT12A and FLUKA are checked.
function findGeometryReason(editorJson: EditorJson, simulator: SimulatorType): string | undefined {
	const usesZones = ZONE_SIMULATORS.includes(simulator);

	if (!usesZones) return undefined;

	const { zoneManager, materialManager } = editorJson;
	const zones: ZoneJSON[] = zoneManager.zones;

	// A zone without figures is not supported by SHIELD-HIT12A or FLUKA, so it is caught here.
	// SHIELD-HIT12A never finishes: it stays on the first primary particle.
	// FLUKA gets a region without a body expression.
	const zoneWithoutFigures = zones.find(zone => !hasFigures(zone));

	if (zoneWithoutFigures)
		return `Add a figure to zone "${zoneWithoutFigures.name}" in its Zone Operations`;

	if (simulator === SimulatorType.SHIELDHIT) {
		// SHIELD-HIT12A needs at least one material in mat.dat, where vacuum and black hole
		// are not written. Without one it stops with "mat.dat seems to be empty".
		const hasRealMaterial = materialManager.materials.some(isRealMaterial);

		if (!hasRealMaterial)
			return 'SHIELD-HIT12A needs a material other than vacuum: add a zone or change the World Zone material';
	}

	// Both simulators need the World Zone to enclose the geometry. With a zero size,
	// SHIELD-HIT12A stays on the first primary particle (box) or stops with
	// "Too many particles lost in undefined zones" (cylinder).
	// Calculate fits it to the zones, so it is suggested only when there are zones.
	const worldZoneSize = Object.entries(zoneManager.worldZone.geometryData.parameters).filter(
		([key]) => WORLD_ZONE_SIZE_PARAMETERS.includes(key)
	);

	const worldZoneHasSize = worldZoneSize.every(([, value]) => isPositiveNumber(value));

	if (!worldZoneHasSize) {
		const hasZones = zones.length > 0;

		return hasZones
			? 'Set the World Zone size: enter its dimensions or use Calculate to fit it to the zones'
			: 'Set the World Zone size: enter its dimensions';
	}

	return undefined;
}

// Scoring checks, for every simulator.
function findScoringReason(editorJson: EditorJson): string | undefined {
	const { scoringManager, detectorManager, zoneManager } = editorJson;
	const outputs: OutputJSON[] = scoringManager.outputs;

	// SHIELD-HIT12A stops with "No 'Output' keyword found", and FLUKA has nothing to score.
	if (outputs.length === 0) return 'Add an output with a quantity in the Scoring tab';

	// SHIELD-HIT12A stops with "No 'Quantity' set in estimator", even when other outputs
	// are complete. FLUKA writes no scoring card for the output, so it has no result.
	const outputWithoutQuantities = outputs.find(output => output.quantities.length === 0);

	if (outputWithoutQuantities)
		return `Add a quantity to output "${outputWithoutQuantities.name}" or remove the output`;

	// SHIELD-HIT12A crashes with a segmentation fault on an output without a detector,
	// FLUKA skips the output, and the converter rejects a detector that was removed.
	// The World Zone is not in `zones`, as in the editor's zone picker.
	const detectorUuids = new Set(detectorManager.detectors.map(detector => detector.uuid));
	const zoneUuids = new Set(zoneManager.zones.map(zone => zone.uuid));

	for (const output of outputs) {
		const isZoneOutput = output.scoringType === SCORING_TYPE_ENUM.ZONE;
		const hasZone = !!output.zoneUuid && zoneUuids.has(output.zoneUuid);
		const hasDetector = !!output.detectorUuid && detectorUuids.has(output.detectorUuid);

		if (isZoneOutput && !hasZone) return `Select a zone for output "${output.name}"`;

		if (!isZoneOutput && !hasDetector) return `Select a detector for output "${output.name}"`;
	}

	return undefined;
}

// Returns the first reason the project cannot run (geometry before scoring), or undefined.
export function findEmptyProjectReason(
	editorJson: EditorJson,
	simulator: SimulatorType
): string | undefined {
	const { figureManager, zoneManager, detectorManager, scoringManager } = editorJson;

	// A new project gets one message about both tabs, not the World Zone size first.
	const projectParts = [
		figureManager.figures,
		zoneManager.zones,
		detectorManager.detectors,
		scoringManager.outputs
	];

	const isEmptyProject = projectParts.every(part => part.length === 0);

	if (isEmptyProject)
		return 'The project is empty: build the geometry in the Geometry tab and add an output with a quantity in the Scoring tab';

	return findGeometryReason(editorJson, simulator) ?? findScoringReason(editorJson);
}
