import { enqueueSnackbar } from 'notistack';

import { EditorJson } from '../ThreeEditor/js/EditorJson';
import { describeScoringProblems } from '../ThreeEditor/Simulation/Scoring/scoringProblems';

export function reportScoringProblems(editorJson: EditorJson, title: string): boolean {
	const problems = describeScoringProblems(editorJson);

	if (!problems) return false;

	enqueueSnackbar(`${title}\n${problems}`, {
		variant: 'error',
		autoHideDuration: 10000,
		style: { whiteSpace: 'pre-line' }
	});

	return true;
}
