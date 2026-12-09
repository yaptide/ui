import { Signal } from 'signals';
import * as THREE from 'three';
import { Color, MeshBasicMaterial, Object3D, Vector3 } from 'three';
import { debounce } from 'throttle-debounce';

import {
	AdditionalGeometryDataType,
	getGeometryData
} from '../../../../util/AdditionalGeometryData';
import { SerializableState } from '../../../js/EditorJson';
import { YaptideEditor } from '../../../js/YaptideEditor';
import { SimulationElement } from '../../Base/SimulationElement';
import SimulationMaterial from '../../Materials/SimulationMaterial';
import { WorldZoneHelper } from './WorldZoneHelper';

export const BOUNDING_ZONE_TYPE = [
	'SphereGeometry',
	'HollowCylinderGeometry',
	'BoxGeometry'
] as const;

export type WorldZoneType = (typeof BOUNDING_ZONE_TYPE)[number];

export interface WorldZoneJSON {
	uuid: string;
	type: string;
	name: string;
	marginMultiplier: number;
	autoCalculate: boolean;
	materialUuid: string;
	geometryData: AdditionalGeometryDataType;
	visible: boolean;
}

const _materialDefault = new THREE.MeshBasicMaterial({
	transparent: true,
	opacity: 0.5,
	wireframe: true
});

const _defaultColor = 0xff0000;

export class WorldZone extends SimulationElement implements SerializableState<WorldZoneJSON> {
	readonly notRemovable: boolean = true;
	get notMovable() {
		// custom get function to conditionally return notMoveable property;
		return this.autoCalculate && this.canCalculate();
	}

	readonly notRotatable = true;
	readonly notScalable = true;
	readonly notVisibleChildren = true;
	readonly notDraggable = true;
	readonly notDuplicatable = true;

	editor: YaptideEditor;

	private _material: MeshBasicMaterial;
	private _simulationMaterial: SimulationMaterial;

	readonly isWorldZone: true = true;

	private _autoCalculate: boolean;
	private _geometryType: WorldZoneType = 'BoxGeometry';
	private _helper!: WorldZoneHelper;
	public get helperMesh(): THREE.Mesh {
		return this._helper.getMeshByType(this.geometryType);
	}

	// the object drawn for the current shape
	private get helperOutline(): Object3D {
		return this._helper.allHelpers[this.geometryType];
	}

	public set helper(value: WorldZoneHelper) {
		this._helper = value;
	}

	public get helper(): WorldZoneHelper {
		return this._helper;
	}

	private signals: {
		objectChanged: Signal<THREE.Object3D>;
		sceneGraphChanged: Signal;
		objectSelected: Signal<THREE.Object3D>;
		autocalculateChanged: Signal<boolean>;
	};

	readonly debouncedCalculate = debounce(
		200,
		() => {
			if (this.autoCalculate) this.calculate();
		},
		{ atBegin: false }
	);

	// ignore signals caused by calculate()'s own changes
	private isCalculating = false;

	constructor(editor: YaptideEditor) {
		super(editor, 'World Zone', 'WorldZone');
		this.name = 'World Zone';
		this._material = _materialDefault;
		this._autoCalculate = false;
		this.editor = editor;
		this.signals = editor.signals;

		this._simulationMaterial = editor.materialManager.worldZoneDefaultMaterial; // Use VACUUM as default
		this._simulationMaterial.increment();

		// watch for changes on material color
		const materialColorHandler = {
			get: (target: Color, prop: keyof Color) => {
				const result = Reflect.get(this.simulationMaterial.color, prop);

				return result;
			}
		};

		const proxyColor = new Proxy(new Color(_defaultColor), materialColorHandler);
		this._material.color = proxyColor;

		this.helper = new WorldZoneHelper(editor, this._material);
		this.geometryType = 'BoxGeometry';

		editor.sceneHelpers.add(this.helper);

		// ignore only the outline's own objectChanged signal, not other changes sent meanwhile
		let dispatchedOutline: Object3D | undefined;
		const handleSignal = (object: Object3D) => {
			if (object !== undefined && object === dispatchedOutline) return;

			if (this.autoCalculate && !isWorldZone(object)) {
				if (!this.isCalculating) this.debouncedCalculate();
			} else if (object === this) {
				const outline = this.helperOutline;
				outline.visible = object.visible;
				dispatchedOutline = outline;

				try {
					this.signals.objectChanged.dispatch(outline);
				} finally {
					dispatchedOutline = undefined;
				}
			}
		};
		this.signals.objectChanged.add(handleSignal);
		this.signals.sceneGraphChanged.add(handleSignal);
	}

	get material(): MeshBasicMaterial {
		return this._simulationMaterial;
	}

	get simulationMaterial(): SimulationMaterial {
		return this._simulationMaterial;
	}

	set simulationMaterial(value: SimulationMaterial) {
		this._simulationMaterial.decrement();
		this._simulationMaterial = value;
		this._material.color.setHex(value.color.getHex());
		this._simulationMaterial.increment();
	}

	get geometry() {
		return this.helperMesh.geometry;
	}

	get geometryType() {
		return this._geometryType;
	}

	set geometryType(value: WorldZoneType) {
		this._geometryType = value;
		this.helper.geometryType = value;
	}

	get autoCalculate(): boolean {
		return this._autoCalculate;
	}

	set autoCalculate(value: boolean) {
		this._autoCalculate = value;

		if (this._autoCalculate) this.calculate();
		else this.debouncedCalculate.cancel({ upcomingOnly: true });
		this.signals.autocalculateChanged.dispatch(value);
	}

	get center() {
		return this._helper.center;
	}

	set center(value: Vector3) {
		this._helper.updateHelper(value, this.size);
		this.position.copy(value);
	}

	get size() {
		return this._helper.size;
	}

	set size(value: Vector3) {
		this._helper.updateHelper(this.center, value);
	}

	canCalculate(): boolean {
		return this._geometryType === 'BoxGeometry';
	}

	calculate(): void {
		if (!this.canCalculate()) return;

		const object = this.editor.zoneManager.zoneContainer;
		this.helper.calculateFromObject(object);
		this.updatePosition();
		this.isCalculating = true;

		try {
			this.editor.signals.objectChanged.dispatch(this, 'size');
		} finally {
			this.isCalculating = false;
		}
	}

	updatePosition(): void {
		this.position.copy(this.center);
	}

	reset(): void {
		this.debouncedCalculate.cancel({ upcomingOnly: true });
		this._autoCalculate = false;

		this._material.color.set(_defaultColor);
		this.name = 'World Zone';
		this._simulationMaterial = this.editor.materialManager.worldZoneDefaultMaterial; // Reset to VACUUM
		this._simulationMaterial.increment();
		this.geometryType = 'BoxGeometry';
		this.helper.reset();
		this.updatePosition();
	}

	addHelpersToSceneHelpers(): void {
		this.editor.sceneHelpers.add(this._helper);
	}

	removeHelpersFromSceneHelpers(): void {
		this.editor.sceneHelpers.remove(this._helper);
	}

	toSerialized() {
		const { uuid: materialUuid } = this.simulationMaterial;
		const geometryData = getGeometryData(this.helper.getMeshByType(this.geometryType));
		geometryData.position = this.position.toArray();
		const jsonObject: WorldZoneJSON = {
			uuid: this.uuid,
			type: this.type,
			name: this.name,
			marginMultiplier: this.helper.marginMultiplier,
			autoCalculate: this.autoCalculate,
			materialUuid,
			visible: this.visible,
			geometryData
		};

		return jsonObject;
	}

	fromSerialized(data: WorldZoneJSON) {
		const {
			geometryData: { position, parameters, geometryType },
			name,
			marginMultiplier,
			autoCalculate,
			materialUuid,
			visible
		} = data;
		const center = new Vector3().fromArray(position);
		const { width, height, depth, radius } = parameters as Record<string, number>;
		const size = new Vector3(width ?? radius, height ?? radius, depth ?? radius);
		this.geometryType = geometryType as WorldZoneType;
		this.name = name;
		this.helper.marginMultiplier = marginMultiplier;
		this.helper.updateHelper(center, size);
		this.position.copy(center);

		this.autoCalculate = autoCalculate;
		this.simulationMaterial =
			this.editor.materialManager.getMaterialByUuid(materialUuid) ??
			this.editor.materialManager.defaultMaterial;

		this.visible = visible;
		this.helperOutline.visible = visible;

		return this;
	}

	static fromSerialized(editor: YaptideEditor, data: WorldZoneJSON) {
		return new WorldZone(editor).fromSerialized(data);
	}

	copy(source: this, recursive = true) {
		super.copy(source, recursive);

		return this;
	}

	clone(recursive: boolean) {
		return new WorldZone(this.editor).copy(this, recursive) as this;
	}
}

export const isWorldZone = (x: unknown): x is WorldZone => x instanceof WorldZone;
