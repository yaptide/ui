import { createTheme } from '@mui/material';
import { styled, StyledEngineProvider, ThemeProvider } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { MaterialDesignContent, SnackbarProvider } from 'notistack';
import { cloneElement, JSX, ReactElement, useMemo } from 'react';
import * as THREE from 'three';

import { ConfigProvider } from './config/ConfigService';
import { TelemetryConsentPrompt } from './observability';
import { PythonConverterService } from './PythonConverter/PythonConverterService';
import { Auth } from './services/AuthService';
import { DialogProvider } from './services/DialogService';
import { Geant4DatasetContextProvider } from './services/Geant4DatasetContextProvider';
import { Geant4LocalWorkerSimulationContextProvider } from './services/Geant4LocalWorkerSimulationContextProvider';
import { InputFilesProvider } from './services/InputFilesContextProvider';
import { KeycloakAuth } from './services/KeycloakAuthService';
import { Loader } from './services/LoaderService';
import { RemoteWorkerSimulationContextProvider } from './services/RemoteWorkerSimulationContextProvider';
import { Store } from './services/StoreService';
import { YaptideEditor } from './ThreeEditor/js/YaptideEditor';
import WrapperApp from './WrapperApp/WrapperApp';

declare module '@mui/material/styles' {
	// add new variables to the theme type
	interface TypeBackground {
		secondary: string;
	}

	interface Palette {
		accordion: Palette['primary'];
	}

	interface PaletteOptions {
		accordion?: PaletteOptions['primary'];
	}

	interface ThemeOptions {
		dimensions: {
			navDrawerWidth: number;
		};
	}
	interface Theme extends ThemeOptions {}
}

declare global {
	interface Window {
		editor: YaptideEditor;
		THREE: typeof THREE;
	}
}

/**
 * Renders a tree of React elements by reducing the `services` array from right to left and cloning each element with the accumulated children.
 * @param services An array of React elements to be rendered as a tree.
 * @param children The root element of the tree.
 * @returns The root element with all the services rendered as children.
 */
function ServiceTree({ services, children }: { services: ReactElement[]; children: JSX.Element }) {
	return services.reduceRight((acc, service) => {
		return cloneElement(service, {}, acc);
	}, children);
}

const SnackbarContent = styled(MaterialDesignContent)(({ theme }) => ({
	'&.notistack-MuiContent-success': {
		backgroundColor: theme.palette.success.main,
		color: theme.palette.success.contrastText
	},
	'&.notistack-MuiContent-error': {
		backgroundColor: theme.palette.error.main,
		color: theme.palette.error.contrastText
	},
	'&.notistack-MuiContent-info': {
		backgroundColor: theme.palette.info.main,
		color: theme.palette.info.contrastText
	},
	'&.notistack-MuiContent-warning': {
		backgroundColor: theme.palette.warning.main,
		color: theme.palette.warning.contrastText
	}
}));

const ROVING_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

function App() {
	const prefersDarkMode = useMediaQuery('(prefers-color-scheme: dark)');
	const theme = useMemo(
		() =>
			createTheme({
				shape: {
					borderRadius: 8
				},
				palette: {
					mode: prefersDarkMode ? 'dark' : 'light',
					background: {
						default: prefersDarkMode ? '#101010' : '#ddd'
					},
					primary: {
						main: prefersDarkMode ? '#2EB376' : '#1E734C',
						contrastText: prefersDarkMode ? '#101010' : '#FFFFFF'
					},
					secondary: {
						main: prefersDarkMode ? '#C4A9F2' : '#674D99',
						contrastText: prefersDarkMode ? '#101010' : '#FFFFFF'
					},
					accordion: {
						main: prefersDarkMode ? '#343434' : '#e9e9e9'
					},
					error: {
						main: prefersDarkMode ? '#F23636' : '#B32828',
						contrastText: prefersDarkMode ? '#101010' : '#FFFFFF'
					},
					success: {
						main: prefersDarkMode ? '#3EA642' : '#1B7345',
						contrastText: prefersDarkMode ? '#101010' : '#FFFFFF'
					},
					info: {
						main: prefersDarkMode ? '#0288D1' : '#0A5899',
						contrastText: prefersDarkMode ? '#101010' : '#FFFFFF'
					},
					warning: {
						main: prefersDarkMode ? '#E68A00' : '#8F4E00',
						contrastText: prefersDarkMode ? '#101010' : '#FFFFFF'
					}
				},
				typography: {
					fontSize: 11
				},
				dimensions: {
					navDrawerWidth: 200
				},
				components: {
					MuiToggleButton: {
						defaultProps: {
							tabIndex: 0,
							onKeyDown: event => {
								if (ROVING_KEYS.includes(event.key)) event.stopPropagation();
							}
						}
					},
					MuiAutocomplete: {
						defaultProps: {
							onMouseDownCapture: event => {
								const target = event.target;

								if (
									event.button !== 0 &&
									target instanceof HTMLInputElement &&
									target.classList.contains('MuiAutocomplete-input')
								)
									target.dispatchEvent(
										new MouseEvent('mousedown', { bubbles: true, button: 0 })
									);
							}
						}
					}
				},
				cssVariables: true
			}),
		[prefersDarkMode]
	);
	window.THREE ??= THREE;

	return (
		<ServiceTree
			services={[
				<ConfigProvider />,
				<StyledEngineProvider injectFirst />,
				<ThemeProvider theme={theme} />,
				<SnackbarProvider
					maxSnack={3}
					Components={{
						success: SnackbarContent,
						error: SnackbarContent,
						info: SnackbarContent,
						warning: SnackbarContent
					}}
				/>,
				<TelemetryConsentPrompt />,
				<KeycloakAuth />,
				<Store />,
				<Geant4DatasetContextProvider />,
				<DialogProvider />,
				<Auth />,
				<RemoteWorkerSimulationContextProvider />,
				<PythonConverterService />,
				<InputFilesProvider />,
				<Geant4LocalWorkerSimulationContextProvider />,
				<Loader />
			]}>
			<WrapperApp />
		</ServiceTree>
	);
}

export default App;
