import { Signal } from 'signals';
import * as THREE from 'three';
import { Object3D } from 'three';

import { SimulationPropertiesType } from '../../../types/SimulationProperties';
import { YaptideEditor } from '../../js/YaptideEditor';
import { isSimulationSceneContainer, SimulationSceneContainer } from '../Base/SimulationContainer';
import { SimulationElementJSON } from '../Base/SimulationElement';
import { SimulationElementManager } from '../Base/SimulationManager';
import { SimulationMeshJSON } from '../Base/SimulationMesh';
import {
	BasicFigure,
	BoxFigure,
	CylinderFigure,
	Geant4Box,
	Geant4Cylinder,
	Geant4FigureJSON,
	Geant4Sphere,
	isGeant4Figure,
	SphereFigure
} from './BasicFigures';

type FigureManagerJSON = Omit<
	SimulationElementJSON & {
		figures: SimulationMeshJSON[];
		metadata: Record<string, string | number>;
	},
	never
>;

export const figureLoader = (editor: YaptideEditor) => (json: SimulationMeshJSON) => {
	switch (json.type) {
		case 'BoxFigure':
			return new BoxFigure(editor).fromSerialized(json);
		case 'CylinderFigure':
			return new CylinderFigure(editor).fromSerialized(json);
		case 'SphereFigure':
			return new SphereFigure(editor).fromSerialized(json);
		case 'Geant4Box':
			return new Geant4Box(editor).fromSerialized(json as Geant4FigureJSON);
		case 'Geant4Cylinder':
			return new Geant4Cylinder(editor).fromSerialized(json as Geant4FigureJSON);
		case 'Geant4Sphere':
			return new Geant4Sphere(editor).fromSerialized(json as Geant4FigureJSON);
		default:
			throw new Error(`Unknown figure type: ${json.type}`);
	}
};

export class FigureContainer extends SimulationSceneContainer<BasicFigure> {
	readonly isFigureContainer: true = true;
	constructor(editor: YaptideEditor) {
		super(editor, 'Figures', 'Figures', figureLoader(editor));
	}

	duplicate(): FigureContainer {
		const duplicated = new FigureContainer(this.editor);
		this.children.forEach(child => duplicated.add(child.duplicate()));

		return duplicated;
	}
}

export class FigureManager
	extends THREE.Scene
	implements SimulationPropertiesType, SimulationElementManager<'figure', BasicFigure>
{
	/****************************Private****************************/
	private readonly metadata = {
		version: `0.12`, //update this to current YaptideEditor version when format changes
		type: 'Manager',
		generator: 'FigureManager.toSerialized'
	} satisfies Record<string, string | number>;

	private editor: YaptideEditor;
	private signals: {
		figureAdded: Signal;
		figureRemoved: Signal;
		sceneGraphChanged: Signal;
	};

	private managerType: 'FigureManager' = 'FigureManager';

	private _name: string;
	/***************************************************************/

	/*******************SimulationPropertiesType********************/
	readonly notRemovable: boolean = true;
	readonly notMovable = true;
	readonly notRotatable = true;
	readonly notScalable = true;
	readonly flattenOnOutliner = true;
	readonly isSimulationElement = true;
	readonly isFigureManager: true = true;
	/***************************************************************/

	/*************************FigureMethods*************************/
	figureContainer: SimulationSceneContainer<BasicFigure>;
	get figures() {
		return this.figureContainer.children;
	}

	addFigure(figure: BasicFigure<THREE.BufferGeometry>, parent?: Object3D) {
		// By default Geant4 figures go into the World if there is one
		const [world] = this.figures;
		parent ??= isGeant4Figure(figure) && isGeant4Figure(world) ? world : this.figureContainer;
		parent.add(figure);

		// Names are unique in the whole tree, also for figures copied inside a duplicate
		figure.traverse(child => {
			child.name = this.figureContainer.uniqueNameForChild(child as BasicFigure);
		});

		// A container signals the addition itself, the World is a figure and does not
		if (!isSimulationSceneContainer(parent)) this.editor.signals.objectAdded.dispatch(figure);

		this.editor.select(figure);
		this.editor.signals.figureAdded.dispatch(figure);
		this.editor.signals.sceneGraphChanged.dispatch(figure);
	}

	removeFigure(figure: BasicFigure<THREE.BufferGeometry>) {
		const { parent } = figure;
		parent?.remove(figure);

		// A container signals the removal itself, the World is a figure and does not
		if (parent && !isSimulationSceneContainer(parent))
			this.editor.signals.objectRemoved.dispatch(figure);

		this.editor.deselect();
		this.signals.figureRemoved.dispatch(figure);
		this.signals.sceneGraphChanged.dispatch(figure);
	}

	getFigureByUuid(uuid: string) {
		return this.figures.find(figure => figure.uuid === uuid) ?? null;
	}

	getFigureByName(name: string) {
		return this.figures.find(figure => figure.name === name) ?? null;
	}
	/***************************************************************/

	constructor(editor: YaptideEditor) {
		super();

		this.editor = editor;
		this.name = this._name = 'Figure Manager';

		this.figureContainer = new FigureContainer(editor);

		this.add(this.figureContainer);

		this.signals = editor.signals;
	}

	copy(source: this, recursive?: boolean | undefined) {
		super.copy(source, recursive);

		return this.fromSerialized(source.toSerialized());
	}

	reset() {
		this.name = this._name;
		this.figureContainer.reset();

		return this;
	}

	toSerialized(): FigureManagerJSON {
		const { uuid, name, managerType: type, metadata } = this;

		return {
			uuid,
			name,
			type,
			metadata,
			figures: this.figureContainer.toSerialized()
		};
	}

	fromSerialized(json: FigureManagerJSON) {
		const {
			metadata: { version }
		} = this;
		const { uuid, name, figures, metadata } = json;

		if (!metadata || metadata.version !== version)
			console.warn(`FigureManager version mismatch: ${metadata?.version} !== ${version}`);

		this.uuid = uuid;
		this.name = name;
		this.figureContainer.fromSerialized(figures);

		// Older projects may have the World moved or rotated, but Geant4 places it at the origin
		const [world] = this.figures;

		if (isGeant4Figure(world)) {
			world.position.set(0, 0, 0);
			world.rotation.set(0, 0, 0);
		}

		const dispatchFigureAdded = (object: Object3D) => {
			this.signals.figureAdded.dispatch(object);

			for (const child of object.children) {
				dispatchFigureAdded(child);
			}
		};

		for (const figure of this.figures) {
			dispatchFigureAdded(figure);
		}

		return this;
	}
}

export const isFigureContainer = (x: unknown): x is FigureContainer => x instanceof FigureContainer;

export const isFigureManager = (x: unknown): x is FigureManager => x instanceof FigureManager;
