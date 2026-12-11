import { Button } from '@mui/material';
import Typography from '@mui/material/Typography';

import { StoreContext, useStore } from '../../../services/StoreService';
import { testIds } from '../../../util/testIds';
import { EditorJson } from '../../js/EditorJson';
import { ConcreteDialogProps, CustomDialog } from './CustomDialog';

export function LoadFileDialog({
	onClose,
	validVersion = true,
	data,
	onLoadSuccess
}: ConcreteDialogProps<
	{
		validVersion: boolean;
		data: EditorJson;
		onLoadSuccess?: () => void;
	} & Required<Pick<StoreContext, 'yaptideEditor'>>
>) {
	const { setYaptideEditorFromJSON } = useStore();

	return (
		<CustomDialog
			alert={true}
			onClose={onClose}
			testId='load-file'
			title='Load File Alert'
			contentText={`Loaded data will replace current project data. Are you sure you want to continue?`}
			body={
				!validVersion && (
					<Typography
						variant='body1'
						color='error'
						component={'div'}
						data-testid={testIds.dialogElement('load-file', 'version-warning')}
						sx={{
							marginTop: '1rem',
							fontWeight: 'bold'
						}}>
						<div>
							Warning: This file was created with an older version of this
							application.
						</div>
						Some features may not work as expected.
					</Typography>
				)
			}>
			<Button
				data-testid={testIds.dialogAction('load-file', 'cancel')}
				onClick={onClose}
				color='secondary'
				autoFocus>
				Cancel
			</Button>
			<Button
				disabled={!data}
				data-testid={testIds.dialogAction('load-file', 'confirm')}
				variant='contained'
				color='secondary'
				onClick={() => {
					onClose();

					if (data) {
						setYaptideEditorFromJSON(data);
						onLoadSuccess?.();
					}
				}}>
				Clear and proceed
			</Button>
		</CustomDialog>
	);
}
