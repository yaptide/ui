import { createTheme, ThemeProvider } from '@mui/material/styles';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import * as THREE from 'three';

import { SimulationPropertiesType } from '../../../types/SimulationProperties';
import { isMovable } from '../../../util/hooks/useKeyboardEditorControls';
import { ObjectPlacement } from '../../components/Sidebar/properties/category/ObjectPlacement';
import { getDuplicateCommand } from '../../js/commands/DuplicateObjectCommand';
import { MoveObjectCommand } from '../../js/commands/MoveObjectCommand';
import { MoveObjectInTreeCommand } from '../../js/commands/MoveObjectInTreeCommand';
import { SetValueCommand } from '../../js/commands/SetValueCommand';
import { YaptideEditor } from '../../js/YaptideEditor';
import {
	BasicFigure,
	BoxFigure,
	CylinderFigure,
	Geant4Box,
	Geant4Cylinder,
	Geant4Sphere,
	SphereFigure
} from './BasicFigures';
import { FigureManager } from './FigureManager';

type Geant4Figure = Geant4Box | Geant4Cylinder | Geant4Sphere;
type Geant4FigureClass = typeof Geant4Box | typeof Geant4Cylinder | typeof Geant4Sphere;
type BasicFigureClass = typeof BoxFigure | typeof CylinderFigure | typeof SphereFigure;

const signalStub = () => ({ add: jest.fn(), remove: jest.fn(), dispatch: jest.fn() });

// Minimal stand-in for YaptideEditor: the real one needs a WebGL viewport.
// Only what figures, FigureManager and the tree commands touch is provided.
const createEditor = () => {
	const signals: Record<string, ReturnType<typeof signalStub>> = {};
	const mock = {
		signals: new Proxy(signals, {
			get: (target, name: string) => (target[name] = target[name] ?? signalStub())
		}),
		selected: null as THREE.Object3D | null,
		select: (object: THREE.Object3D | null) => {
			mock.selected = object;
		},
		execute: (command: { execute: () => void }) => command.execute(),
		unit: { name: 'cm', multiplier: 1 }
	};
	const editor = mock as unknown as YaptideEditor;
	editor.figureManager = new FigureManager(editor);

	return editor;
};

const geant4Classes: [string, Geant4FigureClass][] = [
	['Geant4Box', Geant4Box],
	['Geant4Cylinder', Geant4Cylinder],
	['Geant4Sphere', Geant4Sphere]
];

const basicClasses: [string, BasicFigureClass][] = [
	['BoxFigure', BoxFigure],
	['CylinderFigure', CylinderFigure],
	['SphereFigure', SphereFigure]
];

// Spheres are never rotatable (SphereFigure.notRotatable), regardless of their place in the tree
const expectedChildNotRotatable = (figure: BasicFigure) => figure instanceof SphereFigure;

let editor: YaptideEditor;

beforeEach(() => {
	editor = createEditor();
});

/** World > child > grandchild, all of the given Geant4 type, added like the UI does */
const buildTree = (Figure: Geant4FigureClass) => {
	const world = new Figure(editor);
	const child = new Figure(editor);
	const grandchild = new Figure(editor);
	editor.figureManager.addFigure(world);
	world.add(child);
	child.add(grandchild);

	return { world, child, grandchild };
};

describe('Geant4 World figure', () => {
	describe.each(geant4Classes)('%s', (_, Figure) => {
		test('top-level figure (World) is not movable, rotatable or duplicatable', () => {
			const { world } = buildTree(Figure);

			expect(world.parent).toBe(editor.figureManager.figureContainer);
			expect(world.notMovable).toBe(true);
			expect(world.notRotatable).toBe(true);
			expect(world.notDuplicatable).toBe(true);
		});

		test('child and grandchild figures are movable and rotatable (sphere never rotatable)', () => {
			const { child, grandchild } = buildTree(Figure);

			for (const figure of [child, grandchild]) {
				expect(figure.notMovable).toBe(false);
				expect(figure.notRotatable).toBe(expectedChildNotRotatable(figure));
			}
		});

		test('flags are live prototype getters, not own instance properties', () => {
			const { world, child } = buildTree(Figure);

			for (const figure of [world, child]) {
				expect('notMovable' in figure).toBe(true);
				expect(Object.getOwnPropertyDescriptor(figure, 'notMovable')).toBeUndefined();
			}

			const descriptor = Object.getOwnPropertyDescriptor(Figure.prototype, 'notMovable');
			expect(typeof descriptor?.get).toBe('function');

			// Geant4Sphere keeps the inherited SphereFigure.notRotatable = true instance field
			const hasRotatableGetter = Figure !== Geant4Sphere;
			expect(Object.getOwnPropertyDescriptor(world, 'notRotatable') === undefined).toBe(
				hasRotatableGetter
			);

			expect(
				typeof Object.getOwnPropertyDescriptor(Figure.prototype, 'notRotatable')?.get
			).toBe(hasRotatableGetter ? 'function' : 'undefined');
		});

		test('flags follow the figure when it is reparented with MoveObjectInTreeCommand', () => {
			const { world, child } = buildTree(Figure);

			// child dragged in the outliner to the top level becomes a World
			const toTop = new MoveObjectInTreeCommand(editor, child, 1, null);
			toTop.execute();
			expect(child.parent).toBe(editor.figureManager.figureContainer);
			expect(child.notMovable).toBe(true);
			expect(child.notRotatable).toBe(true);

			toTop.undo();
			expect(child.parent).toBe(world);
			expect(child.notMovable).toBe(false);
			expect(child.notRotatable).toBe(expectedChildNotRotatable(child));

			// World dragged into another top-level figure stops being a World
			// (a second top-level figure exists only in older projects, addFigure would put it inside the World)
			const other = new Figure(editor);
			editor.figureManager.figureContainer.add(other);
			expect(other.notMovable).toBe(true);

			new MoveObjectInTreeCommand(editor, world, 0, other).execute();
			expect(world.parent).toBe(other);
			expect(world.notMovable).toBe(false);
			expect(world.notRotatable).toBe(expectedChildNotRotatable(world));
		});

		test('flags follow the figure when it is reparented with MoveObjectCommand', () => {
			const { world, child } = buildTree(Figure);
			const container = editor.figureManager.figureContainer;

			const command = new MoveObjectCommand(editor, child, container);
			command.execute();
			expect(child.notMovable).toBe(true);

			command.undo();
			expect(child.parent).toBe(world);
			expect(child.notMovable).toBe(false);
		});

		test('clone() and copy() do not freeze the flags', () => {
			const { world, child } = buildTree(Figure);

			// a detached figure is not a World
			const clonedChild = child.clone();
			expect(clonedChild.parent).toBeNull();
			expect(clonedChild.notMovable).toBe(false);
			world.add(clonedChild);
			expect(clonedChild.notMovable).toBe(false);
			expect(Object.getOwnPropertyDescriptor(clonedChild, 'notMovable')).toBeUndefined();

			const copiedWorld = new Figure(editor).copy(world, false);
			child.add(copiedWorld);
			expect(copiedWorld.notMovable).toBe(false);
			expect(copiedWorld.notRotatable).toBe(expectedChildNotRotatable(copiedWorld));
		});
	});

	test('mixed tree loaded from JSON keeps World locked and children editable', () => {
		const world = new Geant4Box(editor);
		const cylinder = new Geant4Cylinder(editor);
		const sphere = new Geant4Sphere(editor);
		const box = new Geant4Box(editor);
		editor.figureManager.addFigure(world);
		world.add(cylinder);
		cylinder.add(sphere);
		world.add(box);
		cylinder.position.set(1, 2, 3);

		const json = JSON.parse(JSON.stringify(editor.figureManager.toSerialized())) as ReturnType<
			FigureManager['toSerialized']
		>;

		const loadedEditor = createEditor();
		loadedEditor.figureManager.fromSerialized(json);

		const [loadedWorld] = loadedEditor.figureManager.figures as Geant4Figure[];
		const [loadedCylinder, loadedBox] = loadedWorld.children as Geant4Figure[];
		const [loadedSphere] = loadedCylinder.children as Geant4Figure[];

		expect(loadedWorld).toBeInstanceOf(Geant4Box);
		expect(loadedCylinder).toBeInstanceOf(Geant4Cylinder);
		expect(loadedSphere).toBeInstanceOf(Geant4Sphere);
		expect(loadedCylinder.position.toArray()).toEqual([1, 2, 3]);

		expect(loadedWorld.notMovable).toBe(true);
		expect(loadedWorld.notRotatable).toBe(true);

		expect(loadedCylinder.notMovable).toBe(false);
		expect(loadedCylinder.notRotatable).toBe(false);
		expect(loadedBox.notMovable).toBe(false);
		expect(loadedBox.notRotatable).toBe(false);
		expect(loadedSphere.notMovable).toBe(false);
		expect(loadedSphere.notRotatable).toBe(true);

		for (const figure of [loadedWorld, loadedCylinder, loadedBox, loadedSphere])
			expect(Object.getOwnPropertyDescriptor(figure, 'notMovable')).toBeUndefined();
	});

	test('new figures go into the World and get names unique in the whole tree', () => {
		const world = new Geant4Box(editor);
		const first = new Geant4Box(editor);
		const second = new Geant4Box(editor);
		editor.figureManager.addFigure(world);
		editor.figureManager.addFigure(first);
		editor.figureManager.addFigure(second);

		expect(first.parent).toBe(world);
		expect(second.parent).toBe(world);
		expect([world.name, first.name, second.name]).toEqual(['Box', 'Box_1', 'Box_2']);

		// renaming a figure inside the World to a taken name
		editor.execute(new SetValueCommand(editor, second, 'name', 'Box_1'));
		expect(second.name).toBe('Box_2');
	});

	test('a duplicated nested figure stays under the same parent, its children get unique names', () => {
		const world = new Geant4Box(editor);
		const parent = new Geant4Box(editor);
		const child = new Geant4Box(editor);
		editor.figureManager.addFigure(world);
		editor.figureManager.addFigure(parent);
		parent.add(child);
		child.name = 'Inner';

		const command = getDuplicateCommand(editor, parent);
		command?.execute();

		const copy = world.children.find(figure => figure !== parent);
		expect(copy?.parent).toBe(world);
		expect(copy?.children[0].name).toBe('Inner_1');

		// a figure nested deeper stays in its parent too
		getDuplicateCommand(editor, child)?.execute();
		expect(parent.children).toHaveLength(2);
	});

	test('World moved or rotated in an older project is reset when loaded', () => {
		const world = new Geant4Box(editor);
		const child = new Geant4Box(editor);
		editor.figureManager.addFigure(world);
		world.add(child);
		world.position.set(5, 0, 0);
		world.rotation.set(0, 0, Math.PI / 4);
		child.position.set(1, 2, 3);

		const json = JSON.parse(JSON.stringify(editor.figureManager.toSerialized())) as ReturnType<
			FigureManager['toSerialized']
		>;

		const loadedEditor = createEditor();
		loadedEditor.figureManager.fromSerialized(json);

		const [loadedWorld] = loadedEditor.figureManager.figures;
		expect(loadedWorld.position.toArray()).toEqual([0, 0, 0]);
		expect(loadedWorld.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
		// children keep their placement relative to the World, as the converter uses it
		expect(loadedWorld.children[0].position.toArray()).toEqual([1, 2, 3]);
	});

	test.each(basicClasses)('non-Geant4 %s is unaffected', (_, Figure) => {
		const top = new Figure(editor);
		const nested = new Figure(editor);
		editor.figureManager.addFigure(top);
		top.add(nested);

		for (const figure of [top, nested] as SimulationPropertiesType[]) {
			expect('notMovable' in figure).toBe(false);
			expect(figure.notMovable).toBeFalsy();
			expect(Boolean(figure.notRotatable)).toBe(Figure === SphereFigure);
		}

		expect(isMovable(top)).toBe(true);
		expect(isMovable(nested)).toBe(true);
	});
});

describe('consumers of the World flags', () => {
	test('isMovable (Edit > Move to Center, keyboard controls) rejects only the World', () => {
		const { world, child, grandchild } = buildTree(Geant4Box);

		expect(isMovable(world)).toBe(false);
		expect(isMovable(child)).toBe(true);
		expect(isMovable(grandchild)).toBe(true);
	});

	describe('ObjectPlacement sidebar', () => {
		const theme = createTheme({
			palette: { accordion: { main: '#e9e9e9' } },
			dimensions: { navDrawerWidth: 200 }
		});
		let container: HTMLDivElement;
		let root: Root;

		beforeAll(() => {
			(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
		});

		beforeEach(() => {
			container = document.createElement('div');
			document.body.appendChild(container);
			root = createRoot(container);
		});

		afterEach(() => {
			act(() => root.unmount());
			container.remove();
		});

		const placementText = (object: BasicFigure) => {
			// React's own act around a plain root: this test does not use Testing Library
			// eslint-disable-next-line testing-library/no-unnecessary-act
			act(() =>
				root.render(
					<ThemeProvider theme={theme}>
						<ObjectPlacement
							editor={editor}
							object={object}
						/>
					</ThemeProvider>
				)
			);

			return container.textContent ?? '';
		};

		test.each(geant4Classes)('%s World has no Position or Rotation fields', (_, Figure) => {
			const { world } = buildTree(Figure);

			const fields = placementText(world);
			expect(fields).not.toContain('Position');
			expect(fields).not.toContain('Rotation');
		});

		test.each(geant4Classes)(
			'%s child has Position (and Rotation unless a sphere)',
			(_, Figure) => {
				const { child } = buildTree(Figure);

				const fields = placementText(child);
				expect(fields).toContain('Position');
				expect(fields.includes('Rotation')).toBe(Figure !== Geant4Sphere);
			}
		);
	});
});
