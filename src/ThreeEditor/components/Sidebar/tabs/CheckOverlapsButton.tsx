import CloseIcon from '@mui/icons-material/Close';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import { Button, IconButton } from '@mui/material';
import { closeSnackbar, enqueueSnackbar, SnackbarKey, VariantType } from 'notistack';
import { useRef, useState } from 'react';

import { usePythonConverter } from '../../../../PythonConverter/PythonConverterService';
import { ZoneValidationResult } from '../../../../PythonConverter/PythonWorker';
import { YaptideEditor } from '../../../js/YaptideEditor';

function formatProblems({ overlaps, outside_world }: ZoneValidationResult): string[] {
	return [
		...overlaps.map(([a, b]) => `Zones "${a}" and "${b}" overlap`),
		...outside_world.map(zone => `Zone "${zone}" sticks out of the World Zone`)
	];
}

// the message stays until closed, so the zone names can be looked up in the editor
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

/** Checks zones for overlaps and for parts outside of the World Zone, on request. */
export function CheckOverlapsButton({ editor }: { editor: YaptideEditor }) {
	const { isConverterReady, validateZones } = usePythonConverter();
	const [isChecking, setIsChecking] = useState(false);
	// message of the previous check, closed when checking again
	const messageKey = useRef<SnackbarKey | undefined>(undefined);

	const handleClick = async () => {
		if (messageKey.current !== undefined) closeSnackbar(messageKey.current);
		setIsChecking(true);

		try {
			const problems = formatProblems(await validateZones(editor.toSerialized()));

			messageKey.current =
				problems.length === 0
					? showMessage(['No overlaps found'], 'success')
					: showMessage(problems, 'warning');
		} catch (e) {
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
