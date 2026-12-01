import { Box, CircularProgress, Typography, useTheme } from '@mui/material';
import { useState } from 'react';

import { useConfig } from '../../../config/ConfigService';
import { useAuth } from '../../../services/AuthService';
import {
	canChooseLoginMethod,
	chooseLoginScreen,
	LoginMethod,
	LoginOptions,
	LoginScreen
} from './chooseLoginScreen';
import LocalLoginPanel from './LocalLoginPanel';
import SsoLoginPanel from './SsoLoginPanel';

function renderLoginScreen(
	screen: LoginScreen,
	canSwitch: boolean,
	onChooseMethod: (method: LoginMethod) => void
) {
	switch (screen) {
		case 'sso':
			return (
				<SsoLoginPanel
					onUseLocalLogin={canSwitch ? () => onChooseMethod('local') : undefined}
				/>
			);
		case 'local':
			return <LocalLoginPanel onBack={canSwitch ? () => onChooseMethod('sso') : undefined} />;
		case 'waitingForServer':
			return <CircularProgress />;
		case 'noLoginMethod':
			return (
				<Typography>
					No login method is available. The server does not accept local accounts, and
					this build has no SSO configured. For local development, start the backend with
					ENABLE_LOCAL_USERS=true. For SSO, configure REACT_APP_KEYCLOAK_BASE_URL,
					REACT_APP_KEYCLOAK_REALM and REACT_APP_KEYCLOAK_CLIENT_ID.
				</Typography>
			);
	}
}

export default function LoginPanel() {
	const theme = useTheme();
	const { ssoEnabled } = useConfig();
	const { localLoginStatus } = useAuth();
	const [userChoice, setUserChoice] = useState<LoginMethod>('sso');

	const options: LoginOptions = {
		sso: ssoEnabled,
		local: localLoginStatus
	};
	const loginScreen = chooseLoginScreen(options, userChoice);
	const canSwitch = canChooseLoginMethod(options);

	return (
		<Box
			sx={{
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
				height: '80%'
			}}>
			<Box
				sx={{
					display: 'flex',
					flexDirection: 'column',
					alignItems: 'center',
					justifyContent: 'center',
					padding: theme.spacing(4),
					borderRadius: theme.spacing(1),
					backgroundColor: theme.palette.accordion.main,
					gap: theme.spacing(1)
				}}>
				{renderLoginScreen(loginScreen, canSwitch, setUserChoice)}
			</Box>
		</Box>
	);
}
