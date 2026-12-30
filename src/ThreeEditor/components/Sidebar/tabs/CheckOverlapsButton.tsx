import CloseIcon from '@mui/icons-material/Close';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import { Button, IconButton } from '@mui/material';
import { closeSnackbar, enqueueSnackbar, SnackbarKey, VariantType } from 'notistack';
import { useCallback, useEffect, useRef, useState } from 'react';

import { usePythonConverter } from '../../../../PythonConverter/PythonConverterService';
import {
	HierarchyValidationResult,
	ZoneValidationResult
} from '../../../../PythonConverter/PythonWorker';
import { SimulatorType } from '../../../../types/RequestTypes';
import { useSignal } from '../../../../util/hooks/signals';
import { YaptideEditor } from '../../../js/YaptideEditor';

const MAX_LISTED_PROBLEMS = 10;

function formatZoneProblems({ overlaps, outside_world }: ZoneValidationResult): string[] {
	return [
		...overlaps.map(([a, b]) => `Zones "${a}" and "${b}" overlap`),
		...outside_world.map(zone => `Zone "${zone}" sticks out of the World Zone`)
	];
}

function formatHierarchyProblems({
	overlaps,
	outside_parent
}: HierarchyValidationResult): string[] {
	return [
		...overlaps.map(([a, b]) => `Figures "${a}" and "${b}" overlap`),
		...outside_parent.map(
			([figure, parent]) => `Figure "${figure}" sticks out of its parent "${parent}"`
		)
	];
}

function shortenList(problems: string[]): string[] {
	if (problems.length <= MAX_LISTED_PROBLEMS) return problems;

	return [
		...problems.slice(0, MAX_LISTED_PROBLEMS),
		`...and ${problems.length - MAX_LISTED_PROBLEMS} more`
	];
}

function showMessage(lines: string[], variant: VariantType): SnackbarKey {
	return enqueueSnackbar(<span style={{ whiteSpace: 'pre-line' }}>{lines.join('\n')}</span>, {
		variant,
		persist: true,
		action: key => (
			<IconButton
				aria-label='close'
				color='inherit'
				size='small'
				onClick={() => closeSnackbar(key)}>
				<CloseIcon fontSize='small' />
			</IconButton>
		)
	});
}

export function CheckOverlapsButton({ editor }: { editor: YaptideEditor }) {
	const { isConverterReady, validateZones, validateHierarchy } = usePythonConverter();
	const [isChecking, setIsChecking] = useState(false);
	const messageKey = useRef<SnackbarKey | undefined>(undefined);
	const runId = useRef(0);

	const closeMessage = useCallback(() => {
		runId.current++; // also drops the result of a running check

		if (messageKey.current !== undefined) closeSnackbar(messageKey.current);
		messageKey.current = undefined;
	}, []);

	useSignal(editor, ['editorCleared', 'projectChanged'], closeMessage);

	// close the message when leaving the Geometry tab or the editor
	useEffect(() => closeMessage, [closeMessage]);

	const handleClick = async () => {
		closeMessage();
		const run = runId.current;
		setIsChecking(true);

		try {
			const editorJson = editor.toSerialized();
			const problems =
				editor.contextManager.currentSimulator === SimulatorType.GEANT4
					? formatHierarchyProblems(await validateHierarchy(editorJson))
					: formatZoneProblems(await validateZones(editorJson));

			if (run !== runId.current) return;

			messageKey.current =
				problems.length === 0
					? showMessage(['No overlaps found'], 'success')
					: showMessage(shortenList(problems), 'warning');
		} catch (e) {
			if (run !== runId.current) return;

			console.error(e);
			messageKey.current = showMessage(['Could not check overlaps'], 'error');
		} finally {
			setIsChecking(false);
		}
	};

	return (
		<Button
			variant='contained'
			size='small'
			startIcon={<FactCheckIcon />}
			disableElevation
			disabled={!isConverterReady || isChecking}
			onClick={handleClick}>
			{isChecking ? 'Checking...' : 'Check overlaps'}
		</Button>
	);
}
