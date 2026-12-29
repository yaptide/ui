import MenuIcon from '@mui/icons-material/Menu';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import { styled, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { SyntheticEvent, useEffect, useState } from 'react';

import { useConfig } from '../config/ConfigService';
import { useAuth } from '../services/AuthService';
import { useStore } from '../services/StoreService';
import { EditorToolbar } from '../ThreeEditor/components/Editor/EditorToolbar';
import SceneEditor from '../ThreeEditor/components/Editor/SceneEditor';
import { EditorSidebar } from '../ThreeEditor/components/Sidebar/EditorSidebar';
import { SimulationFetchSource, SimulatorType } from '../types/RequestTypes';
import { FullSimulationData } from '../types/SimulationService';
import { camelCaseToNormalText } from '../util/camelCaseToSentenceCase';
import HeaderPanel from './components/Header/HeaderPanel';
import InputEditorPanel from './components/InputEditor/InputEditorPanel';
import LoginPanel from './components/Login/LoginPanel';
import { NavDrawerContext } from './components/NavPanel/NavDrawerContext';
import NavPanel from './components/NavPanel/NavPanel';
import { AboutPanel } from './components/Panels/AboutPanel';
import { ExamplePanel } from './components/Panels/ExamplePanel';
import { TabPanel } from './components/Panels/TabPanel';
import ResultsPanel from './components/Results/ResultsPanel';
import { Geant4DatasetsType } from './components/Simulation/Geant4DatasetDownload';
import { RunSimulationFunctionType } from './components/Simulation/RunSimulationForm';
import RunSimulationPanel from './components/Simulation/RunSimulationPanel';
import {
	DEFAULT_SIMULATION_QUERY_STATE,
	SimulationListQueryState
} from './components/Simulation/SimulationList/SimulationListHelpers';
import SimulationPanel from './components/Simulation/SimulationPanel';
import { SimulationViewMode } from './components/Simulation/SimulationViewSwitcher';
import { useRunGeant4LocalWorkerSimulation } from './UseRunGeant4LocalWorkerSimulation';
import { useRunRemoteWorkerSimulation } from './UseRunRemoteWorkerSimulation';

// Width of the navigation drawer (the desktop grid column and the overlay share this value).
const NAV_DRAWER_WIDTH = 200;
// Vertical space (px) taken by the header, grid gaps and padding in the stacked layout (below `md`).
// Keeps the content row at least a full viewport tall while the sidebar stacks in the row below it.
const MOBILE_CONTENT_VERTICAL_OFFSET = 180;

const StyledAppGrid = styled(Box)(({ theme }) => ({
	background: theme.palette.background.default,
	display: 'grid',
	width: '100%',
	height: '100vh',
	gridTemplateColumns: `[drawer-start] ${NAV_DRAWER_WIDTH}px [drawer-end content-start] 1fr [content-end sidebar-start] 370px [sidebar-end]`,
	gridTemplateRows: '[header-start] 52px [header-end content-start] auto [content-end]',
	gap: 8,
	padding: 8,
	boxSizing: 'border-box',
	// Below `lg` the navigation menu is hidden (NavPanel becomes an overlay), so the drawer
	// column is dropped and the content takes its place; the sidebar stays next to it.
	[theme.breakpoints.down('lg')]: {
		gridTemplateColumns: '[content-start] 1fr [content-end sidebar-start] 370px [sidebar-end]',
		gridTemplateRows:
			'[header-start] minmax(52px, auto) [header-end content-start] 1fr [content-end]'
	},
	// Below `md` the layout stacks: the sidebar merges into the content column and drops to a
	// new row below it, so the container height must grow with content.
	[theme.breakpoints.down('md')]: {
		height: 'auto',
		minHeight: '100vh',
		gridTemplateColumns:
			'[drawer-start drawer-end content-start sidebar-start] 1fr [content-end sidebar-end]',
		gridTemplateRows: `[header-start] minmax(52px, auto) [header-end content-start] minmax(calc(100vh - ${MOBILE_CONTENT_VERTICAL_OFFSET}px), 1fr) [content-end sidebar-row-start] auto [sidebar-row-end]`
	}
}));

function WrapperApp() {
	const { demoMode } = useConfig();
	const auth = useAuth();
	const { yaptideEditor, resultsSimulationData } = useStore();
	const [displayedSimulationData, setDisplayedSimulationData] = useState<
		FullSimulationData | undefined
	>();
	const { isAuthorized, logout } = useAuth();
	const [tabsValue, setTabsValue] = useState('editor');
	const theme = useTheme();
	// Below `lg` the navigation menu collapses into the hamburger button + overlay.
	const isNavCollapsed = useMediaQuery(theme.breakpoints.down('lg'));

	// Controls visibility of the NavPanel overlay shown when the navigation menu is collapsed.
	const [mobileNavOpen, setMobileNavOpen] = useState(false);

	const [
		simulationPanelPresentedSimulationsSource,
		setSimulationPanelPresentedSimulationsSource
	] = useState<SimulationFetchSource>('local');

	const [simulationPanelViewMode, setSimulationPanelViewMode] =
		useState<SimulationViewMode>('grid');

	const [simulationPanelQueryState, setSimulationPanelQueryState] =
		useState<SimulationListQueryState>(DEFAULT_SIMULATION_QUERY_STATE);

	useEffect(() => {
		setSimulationPanelPresentedSimulationsSource(
			auth.isAuthorized && !demoMode ? 'remote' : 'local'
		);
	}, [auth, demoMode]);

	const handleChange = (event: SyntheticEvent, newValue: string) => {
		if (newValue === 'login' && isAuthorized) logout();
		setTabsValue(newValue);
	};

	useEffect(() => {
		if (!isAuthorized && !demoMode) setTabsValue('login');
		else setTabsValue('editor');
	}, [demoMode, isAuthorized]);

	useEffect(() => {
		if (
			tabsValue === 'simulations' || // simulations finishes when user has Simulations tab open
			resultsSimulationData?.source === 'onSelect' || // manually selected the results to display
			resultsSimulationData?.source === 'onLoad' // user loads different project
		) {
			setDisplayedSimulationData(resultsSimulationData?.data);

			if (resultsSimulationData && resultsSimulationData.source !== 'onLoad') {
				// when loading new project, we don't want to jump to results
				setTabsValue('results');
			}
		}
	}, [resultsSimulationData]);

	useEffect(() => {
		if (isAuthorized && tabsValue === 'login') setTabsValue('editor');
	}, [isAuthorized, tabsValue]);

	useEffect(() => {
		//The document.title is used by web browser to display a name on the browser tab.
		//There we would like to see the name extracted from a tabsValue, which can suggest user in which tab of our application is at the moment.
		//We want to make the text which be a title as a normal text, not camel case text, to make it similar to values of tabs user can see on navbar.
		document.title = camelCaseToNormalText(tabsValue); //e.g. we've got 'inputFiles' as a value of tabsValue and this function converts this value to 'Input Files'
	}, [tabsValue]);

	const runRemoteWorkerSimulation = useRunRemoteWorkerSimulation();
	const runGeant4LocalWorkerSimulation = useRunGeant4LocalWorkerSimulation();
	const runSimulation: RunSimulationFunctionType = (...args) => {
		const [, , , , , , simulator] = args;

		return (
			simulator === SimulatorType.GEANT4
				? runGeant4LocalWorkerSimulation
				: runRemoteWorkerSimulation
		)(...args);
	};

	const [geant4DatasetType, setGeant4DatasetType] = useState<Geant4DatasetsType>(
		Geant4DatasetsType.FULL
	);

	// Closes the mobile overlay after a tab is selected.
	const handleMobileNavChange = (event: SyntheticEvent, newValue: string) => {
		handleChange(event, newValue);
		setMobileNavOpen(false);
	};

	return (
		<NavDrawerContext value={tabsValue}>
			<StyledAppGrid>
				{/* Hamburger button: shown while the navigation menu is collapsed (below `lg`), hidden while the drawer is open. */}
				{isNavCollapsed && !mobileNavOpen && (
					<IconButton
						onClick={() => setMobileNavOpen(true)}
						aria-label='open navigation menu'
						size='large'
						sx={{
							'position': 'fixed',
							'bottom': 20,
							'left': 10,
							'zIndex': theme.zIndex.drawer + 1,
							'backgroundColor': 'background.paper',
							'boxShadow': 1,
							'borderRadius': theme.spacing(1),
							'&:hover': {
								backgroundColor: theme.palette.action.hover
							}
						}}>
						<MenuIcon fontSize='large' />
					</IconButton>
				)}

				{!isNavCollapsed && (
					<TabPanel
						sx={{
							gridColumn: 'drawer-start / drawer-end',
							gridRow: 'header-start / content-end'
						}}>
						<NavPanel
							handleChange={handleChange}
							tabsValue={tabsValue}
						/>
					</TabPanel>
				)}

				{/* NavPanel overlay (navigation menu collapsed), closes on backdrop click or tab selection */}
				{isNavCollapsed && (
					<Drawer
						anchor='left'
						open={mobileNavOpen}
						onClose={() => setMobileNavOpen(false)}
						ModalProps={{ keepMounted: true }}
						slotProps={{
							paper: {
								elevation: 1,
								sx: {
									borderStyle: 'solid',
									borderWidth: 1,
									borderColor: 'divider'
								}
							}
						}}>
						<Box sx={{ width: NAV_DRAWER_WIDTH, height: '100%' }}>
							<NavPanel
								handleChange={handleMobileNavChange}
								tabsValue={tabsValue}
							/>
						</Box>
					</Drawer>
				)}

				{/* Login screen */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / sidebar-end',
						gridRow: 'header-start / content-end'
					}}
					forTabs={['login']}>
					<LoginPanel />
				</TabPanel>
				{/* end Login screen */}

				{/* Examples screen */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / sidebar-end',
						gridRow: 'header-start / content-end'
					}}
					forTabs={['examples']}
					persistent>
					<ExamplePanel setTabsValue={setTabsValue} />
				</TabPanel>
				{/* end Examples screen*/}

				{/* Editor screen */}
				{/* Editor header */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / content-end',
						gridRow: 'header-start / header-end'
					}}
					forTabs={['editor']}>
					<HeaderPanel handleTabChange={setTabsValue} />
				</TabPanel>

				{/* Editor content */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / content-end',
						gridRow: 'content-start / content-end',
						position: 'relative'
					}}
					forTabs={['editor']}
					persistent>
					<SceneEditor focus={tabsValue === 'editor'} />
					<EditorToolbar
						editor={yaptideEditor}
						sx={{ position: 'absolute', top: 40, right: 10 }}
					/>
				</TabPanel>

				{/* Editor sidebar - drops below the content below `md` instead of a full-height column */}
				<TabPanel
					sx={{
						gridColumn: 'sidebar-start / sidebar-end',
						gridRow: {
							xs: 'sidebar-row-start / sidebar-row-end',
							md: 'header-start / content-end'
						}
					}}
					forTabs={['editor']}>
					{yaptideEditor && <EditorSidebar editor={yaptideEditor} />}
				</TabPanel>
				{/* end Editor screen */}

				{/* Simulations screen */}
				{/* Content panel lists recent simulations */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / content-end',
						gridRow: 'header-start / content-end'
					}}
					forTabs={['simulations']}>
					<SimulationPanel
						goToEditor={() => setTabsValue('editor')}
						source={simulationPanelPresentedSimulationsSource}
						setSource={setSimulationPanelPresentedSimulationsSource}
						viewMode={simulationPanelViewMode}
						setViewMode={setSimulationPanelViewMode}
						queryState={simulationPanelQueryState}
						setQueryState={setSimulationPanelQueryState}
					/>
				</TabPanel>

				{/* Simulations sidebar hosts a form to run the simulation and a list of running simulations */}
				{/* It's also visible in Results screen for quick access to interrupt and rerun the simulation */}
				{/* Drops below the content below `md` instead of a fixed 370px column */}
				<TabPanel
					sx={{
						gridColumn: 'sidebar-start / sidebar-end',
						gridRow: {
							xs: 'sidebar-row-start / sidebar-row-end',
							md: 'header-start / content-end'
						}
					}}
					forTabs={['simulations', 'inputFiles', 'results']}
					persistentIfVisited>
					<RunSimulationPanel
						editorJson={yaptideEditor?.toSerialized()}
						runSimulation={runSimulation}
						setSource={setSimulationPanelPresentedSimulationsSource}
						geant4DatasetType={geant4DatasetType}
						setGeant4DatasetType={setGeant4DatasetType}
					/>
				</TabPanel>
				{/* end Simulations screen */}

				{/* Input files screen */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / content-end',
						gridRow: 'header-start / content-end'
					}}
					forTabs={['inputFiles']}
					persistentIfVisited>
					<InputEditorPanel />
				</TabPanel>
				{/* end Input files screen */}

				{/* Results screen */}

				{/* Content panel show the results of selected simulation */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / content-end',
						gridRow: 'header-start / content-end'
					}}
					forTabs={['results']}
					persistent>
					<ResultsPanel simulation={displayedSimulationData} />
				</TabPanel>

				{/* Includes simulations sidebar to view running simulations, switch between partial results, or stop and rerun */}
				{/* end Results screen */}

				{/* About screen */}
				<TabPanel
					sx={{
						gridColumn: 'content-start / sidebar-end',
						gridRow: 'header-start / content-end'
					}}
					forTabs={['about']}
					persistentIfVisited>
					<AboutPanel />
				</TabPanel>
				{/* end About screen */}
			</StyledAppGrid>
		</NavDrawerContext>
	);
}

export default WrapperApp;
