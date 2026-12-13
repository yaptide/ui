import { Box, Button, CircularProgress, Typography, useTheme } from '@mui/material';
import { SxProps } from '@mui/material/styles';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useDialog } from '../../../../services/DialogService';
import { useStore } from '../../../../services/StoreService';
import { testIds } from '../../../../util/testIds';

export function EditorTitleBar({ sx }: { sx: SxProps }) {
	const theme = useTheme();
	const { open: openEditProjectDialog, isOpen } = useDialog('editProject');
	const { yaptideEditor } = useStore();
	const [saving, setSaving] = useState(false);
	const [title, setTitle] = useState<string>(yaptideEditor?.config.getKey('project/title'));
	const titleRef = useRef(title);

	const startSave = useCallback(() => {
		setSaving(true);
	}, []);

	const stopSave = useCallback(() => {
		setTimeout(() => setSaving(false), 700);
	}, []);

	useEffect(() => {
		if (!isOpen) {
			const newTitle = yaptideEditor?.config.getKey('project/title');
			setTitle(newTitle);
			titleRef.current = newTitle;
		}
	}, [isOpen, yaptideEditor]);

	useEffect(() => {
		const editor = yaptideEditor;
		editor?.signals.titleChanged.add(setTitle);
		editor?.signals.savingStarted.add(startSave);
		editor?.signals.savingFinished.add(stopSave);

		return () => {
			editor?.signals.titleChanged.remove(setTitle);
			editor?.signals.savingStarted.remove(startSave);
			editor?.signals.savingFinished.remove(stopSave);
		};
	}, [yaptideEditor, startSave, stopSave]);

	return (
		<Box sx={{ ...sx, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
			<Button
				data-testid={testIds.projectTitleButton}
				onClick={() => {
					if (yaptideEditor) {
						openEditProjectDialog({ yaptideEditor });
					}
				}}
				disableRipple
				sx={{ flexWrap: 'wrap', justifyContent: 'center' }}>
				<Typography
					variant='subtitle1'
					component='div'
					align='center'
					role='heading'
					sx={{
						textTransform: 'none',
						color: theme.palette.text.primary,
						maxWidth: { xs: '40vw', lg: 'none' },
						overflowWrap: 'break-word',
						whiteSpace: 'normal'
					}}>
					{title}
				</Typography>
				{saving && (
					<CircularProgress
						size={18}
						sx={{
							ml: 1,
							color: theme.palette.text.primary
						}}
					/>
				)}
			</Button>
		</Box>
	);
}
