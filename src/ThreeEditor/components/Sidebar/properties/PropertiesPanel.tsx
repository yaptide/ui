import { Box, BoxProps } from '@mui/material';
import * as React from 'react';
import { useCallback, useState } from 'react';
import { Object3D } from 'three';

import { useSignal } from '../../../../util/hooks/signals';
import { YaptideEditor } from '../../../js/YaptideEditor';
import { BeamConfiguration } from './category/BeamConfiguration';
import { CommonOutputConfiguration } from './category/CommonOutputConfiguration';
import { CustomFilterConfiguration } from './category/CustomFilterConfiguration';
import { DetectorGrid } from './category/DetectorGrid';
import { GeantHistogramConfiguration } from './category/GeantHistogramConfiguration';
import { GeantOutputConfiguration } from './category/GeantOutputConfiguration';
import { GeantScoringFilterConfiguration } from './category/GeantScoringFilterConfiguration';
import { ObjectConfiguration } from './category/ObjectConfiguration';
import { ObjectDimensions } from './category/ObjectDimensions';
import { ObjectInfo } from './category/ObjectInfo';
import { ObjectMaterial } from './category/ObjectMaterial';
import { ObjectPlacement } from './category/ObjectPlacement';
import { ParticleFilterConfiguration } from './category/ParticleFilterConfiguration';
import { QuantityConfiguration } from './category/QuantityConfiguration';
import { QuantityDifferentialScoring } from './category/QuantityDifferentialScoring';
import { ScoringQuantityMaterialOverrides } from './category/ScoringQuantityMaterialOverrides';
import { ZoneOperations } from './category/ZoneOperations';

export function PropertiesPanel(props: {
	boxProps: BoxProps;
	editor: YaptideEditor;
	dataTestId?: string;
}) {
	const { boxProps, editor, dataTestId } = props;
	const [selectedObject, setSelectedObject] = useState(editor.selected);

	const handleObjectUpdate = useCallback((o: Object3D) => {
		setSelectedObject(o);
	}, []);

	useSignal(editor, 'objectSelected', handleObjectUpdate);

	const panelProps = { editor, object: selectedObject };

	return (
		<Box
			data-testid={dataTestId}
			{...boxProps}>
			{selectedObject && (
				<>
					<ObjectInfo {...panelProps} />
					<ObjectPlacement {...panelProps} />
					<CustomFilterConfiguration {...panelProps} />
					<ParticleFilterConfiguration {...panelProps} />
					<GeantScoringFilterConfiguration {...panelProps} />
					<CommonOutputConfiguration {...panelProps} />
					<GeantOutputConfiguration {...panelProps} />
					<QuantityConfiguration {...panelProps} />
					<QuantityDifferentialScoring {...panelProps} />
					<BeamConfiguration {...panelProps} />
					<ObjectConfiguration {...panelProps} />
					<ObjectDimensions {...panelProps} />
					<DetectorGrid {...panelProps} />
					<ZoneOperations {...panelProps} />
					<ObjectMaterial {...panelProps} />
					<ScoringQuantityMaterialOverrides {...panelProps} />
					<GeantHistogramConfiguration {...panelProps} />
				</>
			)}
		</Box>
	);
}
