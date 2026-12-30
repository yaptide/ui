import { act, fireEvent, render, screen } from '@testing-library/react';
import { SnackbarProvider } from 'notistack';
import { Signal } from 'signals';

import { SimulatorType } from '../../../../types/RequestTypes';
import { YaptideEditor } from '../../../js/YaptideEditor';
import { CheckOverlapsButton } from './CheckOverlapsButton';

const mockConverter = {
	isConverterReady: true,
	validateZones: jest.fn(),
	validateHierarchy: jest.fn()
};

jest.mock('../../../../PythonConverter/PythonConverterService', () => ({
	usePythonConverter: () => mockConverter
}));

const createEditor = (currentSimulator = SimulatorType.SHIELDHIT) =>
	({
		signals: { editorCleared: new Signal(), projectChanged: new Signal() },
		contextManager: { currentSimulator },
		toSerialized: () => ({})
	}) as unknown as YaptideEditor;

const renderButton = (editor: YaptideEditor) => {
	const ui = (showButton: boolean) => (
		<SnackbarProvider>{showButton && <CheckOverlapsButton editor={editor} />}</SnackbarProvider>
	);
	const { rerender } = render(ui(true));

	return { unmountButton: () => rerender(ui(false)) };
};

const clickCheck = () => fireEvent.click(screen.getByRole('button', { name: 'Check overlaps' }));

describe('CheckOverlapsButton', () => {
	beforeEach(() => {
		mockConverter.validateZones.mockResolvedValue({ overlaps: [], outside_world: [] });
	});

	test('reports a geometry without problems', async () => {
		renderButton(createEditor());
		clickCheck();

		expect(await screen.findByText('No overlaps found')).toBeTruthy();
	});

	test('lists problems with zones', async () => {
		mockConverter.validateZones.mockResolvedValue({
			overlaps: [['A', 'B']],
			outside_world: ['C']
		});
		renderButton(createEditor());
		clickCheck();

		expect(await screen.findByText(/Zones "A" and "B" overlap/)).toBeTruthy();
		expect(screen.getByText(/Zone "C" sticks out of the World Zone/)).toBeTruthy();
		expect(mockConverter.validateHierarchy).not.toHaveBeenCalled();
	});

	test('lists problems with the Geant4 hierarchy', async () => {
		mockConverter.validateHierarchy.mockResolvedValue({
			overlaps: [['A', 'B']],
			outside_parent: [['C', 'World']]
		});
		renderButton(createEditor(SimulatorType.GEANT4));
		clickCheck();

		expect(await screen.findByText(/Figures "A" and "B" overlap/)).toBeTruthy();
		expect(screen.getByText(/Figure "C" sticks out of its parent "World"/)).toBeTruthy();
		expect(mockConverter.validateZones).not.toHaveBeenCalled();
	});

	test('reports a failed check', async () => {
		const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
		mockConverter.validateZones.mockRejectedValue(new Error('Python error'));
		renderButton(createEditor());
		clickCheck();

		expect(await screen.findByText('Could not check overlaps')).toBeTruthy();
		consoleError.mockRestore();
	});

	describe('late result', () => {
		let finishCheck: () => Promise<void>;

		beforeEach(() => {
			mockConverter.validateZones.mockReturnValue(
				new Promise(resolve => {
					finishCheck = () =>
						act(async () => resolve({ overlaps: [], outside_world: [] }));
				})
			);
		});

		test('is dropped when another project is loaded', async () => {
			const editor = createEditor();
			renderButton(editor);
			clickCheck();
			act(() => editor.signals.projectChanged.dispatch());
			await finishCheck();

			await screen.findByRole('button', { name: 'Check overlaps' });
			expect(screen.queryByText('No overlaps found')).toBeNull();
		});

		test('is dropped when the button is unmounted', async () => {
			const { unmountButton } = renderButton(createEditor());
			clickCheck();
			unmountButton();
			await finishCheck();

			expect(screen.queryByText('No overlaps found')).toBeNull();
		});
	});
});
