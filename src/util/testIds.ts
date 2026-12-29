// Central registry of `data-testid` values.
// Conventions:
//  - all values are kebab-case,
//  - no UI copy and no file names are used as discriminators,
//  - values must be unique across the whole DOM (hidden TabPanels stay mounted),
//  - format: `<area>-<component>-<element>[-<discriminator>]`.

const kebab = (value: string) =>
	value
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.toLowerCase();

// Stable domain keys for the code editors, so `data-testid` does not depend on file names.
const INPUT_FILE_DOMAIN_KEYS: Record<string, string> = {
	'geometry.gdml': 'geometry',
	'run.mac': 'run',
	'fl_sim.inp': 'fluka-sim',
	'geo.dat': 'geometry-dat',
	'beam.dat': 'beam',
	'detect.dat': 'detector',
	'mat.dat': 'materials',
	'sobp.dat': 'sobp',
	'info.json': 'info',
	'topas_config.txt': 'topas-config'
};

// Warn at most once per file name: `inputFileEditor` runs on every render.
const warnedInputFiles = new Set<string>();

export const testIds = {
	navDrawer: 'nav-drawer',
	navItem: (value: string) => `nav-item-${kebab(value)}`,
	examplesSection: (simulator: string) => `examples-section-${kebab(simulator)}`,
	examplesChip: (simulator: string, index: number) =>
		`examples-chip-${kebab(simulator)}-${index}`,
	dialog: (key: string) => `dialog-${key}`,
	dialogTitle: (key: string) => `dialog-${key}-title`,
	dialogContent: (key: string) => `dialog-${key}-content`,
	dialogAction: (key: string, action: string) => `dialog-${key}-${action}`,
	dialogInput: (key: string, field: string) => `dialog-${key}-input-${field}`,
	dialogElement: (key: string, element: string) => `dialog-${key}-element-${element}`,
	menuButton: (name: string) => `menu-${name}`,
	menuPopup: (name: string) => `menu-${name}-content`,
	// NOTE: menu *items* are identified by `CommandButtonProps.name` set on each option
	// (e.g. 'project-new', 'export-image') and rendered as `data-testid={option.name}` by
	// MenuPosition. This is the one documented exception to the central registry above:
	// the value lives on the command, not here.
	simulatorStatus: 'simulator-controls-status',
	simulatorSelect: 'simulator-controls-select',
	simulatorRun: 'simulator-controls-run',
	simulatorPopover: 'simulator-controls-popover',
	simulatorOption: (simulator: string) => `simulator-option-${kebab(simulator)}`,
	inputEditorGenerate: 'input-editor-generate',
	inputEditorDetectionError: 'input-editor-detection-error',
	inputFileEditor: (fileName: string, scope: string, index?: number) => {
		const key = INPUT_FILE_DOMAIN_KEYS[fileName];

		if (!key && process.env.NODE_ENV !== 'production' && !warnedInputFiles.has(fileName)) {
			warnedInputFiles.add(fileName);
			// eslint-disable-next-line no-console
			console.warn(
				`[testIds] No domain key for input file "${fileName}". ` +
					`Falling back to "input-file-editor-${kebab(scope)}-file-${index}". ` +
					`Add the file to INPUT_FILE_DOMAIN_KEYS in src/util/testIds.ts.`
			);
		}

		return `input-file-editor-${kebab(scope)}-${key ?? `file-${index}`}`;
	},
	editorSidebarTab: (name: string) => `editor-sidebar-tab-${kebab(name)}`,
	editorSidebarAccordion: (name: string) => `editor-sidebar-accordion-${kebab(name)}`,
	editorSidebarDetails: 'editor-sidebar-details',
	editorSidebarSettings: 'editor-sidebar-settings',
	editorSidebarTreeItem: (scope: string, name: string, index: number) =>
		`editor-sidebar-tree-item-${kebab(scope)}-${kebab(name)}-${index}`,
	resultsEstimatorTab: (index: number) => `results-estimator-tab-${index}`,
	projectTitleButton: 'project-title-button'
} as const;
