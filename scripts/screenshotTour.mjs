#!/usr/bin/env node
// Screenshots of YAPTIDE UI views (Selenium/Chrome) for documentation.
//
// Default mode (baseline): loads the examples from `--examples` and shoots every step.
// `--views=<n1,...>` filters steps: examples, editor, editor-export, editor-details,
// editor-settings-full, simulations, input-files, results, about (no flag = all).
//
// `--interactive` mode: opens a controlled browser at `--url`; the user sets the state
// (login, project, simulator, results) and types `start`. The tour detects the active simulator
// and available views, shoots them, then returns to the prompt (loop until `done`).
// Details sections are shot per element (`editor-<sim>-<tab>-<scope>-details-<element>`).
// Output: `<out>/live`. Requires a terminal and windowed mode.
//
// Run (the app must be running — `npm run dev` or `npm start`):
//   npm run screenshots            # windowed on a real GPU (recommended)
//   npm run screenshots:headless   # headless (swiftshader; 3D may be black)
//   npm run screenshots:interactive
// `--cdp-viewport` sets the CSS viewport = `--size` via CDP (independent of the window frame).

import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import { Builder, By, Key, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

// Default output directory: ui/screenshots (independent of CWD).
const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultOut = resolve(scriptDir, '..', 'screenshots');

// Argument parser: --flag=value, --flag value or --flag (boolean).
const parseArgs = argv => {
	const out = { bools: new Set() };

	for (let i = 2; i < argv.length; i++) {
		const a = argv[i];

		if (!a.startsWith('--')) continue;
		const eq = a.indexOf('=');
		const key = eq === -1 ? a.slice(2) : a.slice(2, eq);

		if (eq !== -1) out[key] = a.slice(eq + 1);
		else if (argv[i + 1] && !argv[i + 1].startsWith('--')) out[key] = argv[++i];
		else out.bools.add(key);
	}

	return out;
};

const raw = parseArgs(process.argv);

// `--views` is the primary name; `--only` is an alias (npm has its own `--only` flag).
const onlySpec = raw.views ?? raw.only;

const args = {
	url: raw.url ?? 'http://localhost:3000',
	out: raw.out ?? defaultOut,
	examples: raw.examples ?? 'common:0,shieldhit:0,fluka:0,geant4:0',
	singleExample: raw['single-example'] ?? 'shieldhit:0',
	size: raw.size ?? '1920x1080',
	scale: raw.scale ?? '1',
	headless: raw.bools.has('headless'),
	interactive: raw.bools.has('interactive'),
	cdpViewport: raw.bools.has('cdp-viewport'),
	only: onlySpec
		? onlySpec
				.split(',')
				.map(s => s.trim())
				.filter(Boolean)
		: null,
	detailsSims: (raw['details-sims'] ?? '')
		.split(',')
		.map(s => s.trim())
		.filter(Boolean),
	detailsSettings: raw['details-settings'] ?? 'all',
	allowHost: (raw['allow-host'] ?? '').split(',').filter(Boolean)
};

// Argument validation.
// `let`, because `--interactive` mode redirects shots to `<out>/live`.
let outDir = resolve(args.out);

const sizeMatch = /^(\d+)x(\d+)$/.exec(args.size);
const width = sizeMatch && Number(sizeMatch[1]);
const height = sizeMatch && Number(sizeMatch[2]);

if (!width || !height || width > 8192 || height > 8192) {
	throw new Error(`bad --size: ${args.size} (expected WxH, W,H <= 8192)`);
}

const scaleValue = Number(args.scale);

if (!Number.isFinite(scaleValue) || scaleValue < 1 || scaleValue > 3) {
	throw new Error(`bad --scale: ${args.scale} (expected 1-3)`);
}

const url = new URL(args.url);
const LOCAL = ['localhost', '127.0.0.1', '[::1]'];

if (!['http:', 'https:'].includes(url.protocol)) {
	throw new Error(`bad --url protocol: ${url.protocol} (only http/https)`);
}

if (!LOCAL.includes(url.hostname) && !args.allowHost.includes(url.hostname)) {
	throw new Error(`host "${url.hostname}" not allowed (pass --allow-host=${url.hostname})`);
}

// The app reads the query string from the full href (LoaderService), so we reject the fragment too.
if (url.search || url.hash) {
	throw new Error('--url must not contain a query string or fragment');
}

// Example spec: `<sim>:<idx>`.
const parseExample = spec => {
	const m = /^(common|shieldhit|fluka|geant4):(\d+)$/.exec(spec.trim());

	if (!m) throw new Error(`bad example spec "${spec}" (expected <sim>:<idx>)`);

	return { sim: m[1], idx: Number(m[2]) };
};

const exampleMatrix = args.examples.split(',').map(parseExample);
const singleExample = parseExample(args.singleExample);

// Allowed steps; no `--views` = all.
const ALL_STEPS = [
	'examples',
	'editor',
	'editor-export',
	'editor-details',
	'editor-settings-full',
	'simulations',
	'input-files',
	'results',
	'about'
];

if (args.only) {
	const unknown = args.only.filter(s => !ALL_STEPS.includes(s));

	if (unknown.length) {
		throw new Error(`bad --only: ${unknown.join(', ')} (allowed: ${ALL_STEPS.join(', ')})`);
	}
}

const want = step => !args.only || args.only.includes(step);

// Allowed `--details-settings` modes.
const DETAILS_SETTINGS_MODES = ['all', 'shieldhit', 'none'];

if (!DETAILS_SETTINGS_MODES.includes(args.detailsSettings)) {
	throw new Error(
		`bad --details-settings: ${args.detailsSettings} (allowed: ${DETAILS_SETTINGS_MODES.join(', ')})`
	);
}

// Create the output directory after argument validation.
mkdirSync(outDir, { recursive: true });

// Isolated Chrome profile (fresh on every run).
const profileDir = mkdtempSync(join(tmpdir(), 'yaptide-shots-'));
const options = new chrome.Options().addArguments(
	`--window-size=${width},${height}`,
	// With `--cdp-viewport` the scale is set by CDP, so we don't duplicate it with a flag.
	...(args.cdpViewport ? [] : [`--force-device-scale-factor=${args.scale}`]),
	`--user-data-dir=${profileDir}`,
	'--no-first-run',
	'--no-default-browser-check',
	...(args.headless ? ['--headless=new', '--enable-unsafe-swiftshader'] : [])
);

// Selectors and helpers.
const byTestId = id => By.css(`[data-testid="${id}"]`);
const activeNav = id => By.css(`[data-testid="${id}"][aria-current="page"]`);
const settle = ms => new Promise(r => setTimeout(r, ms ?? 1500));
const kebab = v =>
	v
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.toLowerCase();

// MUI disables nav items via `aria-disabled`; `isEnabled()` alone doesn't detect it.
const navDisabled = async el =>
	(await el.getAttribute('aria-disabled')) === 'true' || !(await el.isEnabled());

let driver;

try {
	driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();

	// Exact CSS viewport via CDP (without it `--size` is the window size and the viewport is smaller).
	if (args.cdpViewport) {
		await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
			width,
			height,
			deviceScaleFactor: scaleValue,
			mobile: false
		});
	}

	console.log(
		`[tour] size=${width}x${height} scale=${args.scale} ` +
			`${args.headless ? 'headless' : 'windowed'}${args.cdpViewport ? ' cdp-viewport' : ''}`
	);
	console.log(`[tour] steps: ${args.only ? args.only.join(', ') : 'all'}`);

	// Removes CRA overlays (dev-server, react-error-overlay) that cover the view; also called
	// before every shot.
	const dismissOverlay = () =>
		driver.executeScript(`
			document.getElementById('webpack-dev-server-client-overlay')?.remove();
			document
				.querySelectorAll('iframe[id^="webpack-dev-server-client-overlay"]')
				.forEach(e => e.remove());
			document.querySelector('react-error-overlay')?.remove();
		`);

	// Hides visual "noise" (toasts, detection-error message) with an injected <style>. Doesn't touch
	// React nodes (removing them crashes the app), and a page reload clears the style —
	// so it's called after every `driver.get`.
	const hideNoise = () =>
		driver.executeScript(`
			if (!document.getElementById('tour-hide-noise')) {
				const s = document.createElement('style');
				s.id = 'tour-hide-noise';
				s.textContent =
					'.notistack-SnackbarContainer{display:none !important}' +
					'[data-testid="input-editor-detection-error"]{display:none !important}';
				document.head.appendChild(s);
			}
		`);

	// Closes MUI tooltips: blur the active element and move the cursor away (we don't remove
	// tooltip nodes — they belong to React).
	const parkPointer = async () => {
		await driver.executeScript(
			'if (document.activeElement && document.activeElement.blur) document.activeElement.blur();'
		);
		await driver.actions().move({ x: 2, y: 2, origin: 'viewport' }).perform();
		await settle(250);
	};

	// Shot of the whole window to `<out>/<name>.png`.
	const shoot = async name => {
		await parkPointer();
		await dismissOverlay();
		const b64 = await driver.takeScreenshot();

		writeFileSync(join(outDir, `${name}.png`), Buffer.from(b64, 'base64'));
	};

	// Component frame margin (top/right/bottom) so it doesn't look cut off.
	const BLEED = 5;

	// Larger left margin (matches the sidebar padding: theme.spacing(1) = 8px).
	const LEFT_BLEED = 8;

	// Restores the viewport after the temporary change in `captureElementBox`.
	const restoreViewport = async () => {
		if (args.cdpViewport) {
			await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
				width,
				height,
				deviceScaleFactor: scaleValue,
				mobile: false
			});
		} else {
			await driver.sendDevToolsCommand('Emulation.clearDeviceMetricsOverride', {});
		}

		await settle(150);
	};

	// Shot of the rendered component. `Page.captureScreenshot` with `clip` reflows the layout to the
	// frame size (stretches the sidebar/accordions), so instead we grow the element box by
	// `BLEED` and use `element.takeScreenshot()`. For elements taller than the viewport we raise
	// only the viewport HEIGHT (no horizontal reflow) and restore it after the shot.
	const captureElementBox = async (name, el) => {
		await driver.executeScript(
			`
			const el = arguments[0];
			window.__tourPad = [el, el.getAttribute('style')];
			const cs = getComputedStyle(el);
			const pl = parseFloat(cs.paddingLeft) || 0;
			const pr = parseFloat(cs.paddingRight) || 0;
			const pt = parseFloat(cs.paddingTop) || 0;
			const pb = parseFloat(cs.paddingBottom) || 0;
			const ml = parseFloat(cs.marginLeft) || 0;
			const contentW = el.clientWidth - pl - pr;
			el.style.setProperty('box-sizing', 'content-box', 'important');
			el.style.setProperty('width', contentW + 'px', 'important');
			// Extend the box to the left (negative margin) and push the content back with padding.
			el.style.setProperty('margin-left', (ml - ${LEFT_BLEED}) + 'px', 'important');
			el.style.setProperty('padding-left', (pl + ${LEFT_BLEED}) + 'px', 'important');
			el.style.setProperty('padding-right', (pr + ${BLEED}) + 'px', 'important');
			el.style.setProperty('padding-top', (pt + ${BLEED}) + 'px', 'important');
			el.style.setProperty('padding-bottom', (pb + ${BLEED}) + 'px', 'important');
		`,
			el
		);
		await settle(150);

		const measure = () =>
			driver.executeScript(
				`const r = arguments[0].getBoundingClientRect();
				 return { right: r.right, bottom: r.bottom, iw: window.innerWidth, ih: window.innerHeight };`,
				el
			);

		let resized = false;

		try {
			for (let i = 0; i < 3; i++) {
				const m = await measure();

				if (m.right <= m.iw - 1 && m.bottom <= m.ih - 1) break;

				// Raise only the height (changing the width causes reflow).
				await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
					width: Math.ceil(m.iw),
					height: Math.ceil(Math.max(m.ih, m.bottom + 8)),
					deviceScaleFactor: scaleValue,
					mobile: false
				});
				resized = true;
				await settle(300);
			}

			const b64 = await el.takeScreenshot();

			writeFileSync(join(outDir, `${name}.png`), Buffer.from(b64, 'base64'));
		} finally {
			await driver.executeScript(`
				if (window.__tourPad) {
					const [n, s] = window.__tourPad;
					if (s === null) n.removeAttribute('style');
					else n.setAttribute('style', s);
					window.__tourPad = null;
				}
			`);

			if (resized) await restoreViewport();
		}
	};

	// Shot of the component as rendered (box with "bleed", without expanding).
	const shootElement = async (name, locator) => {
		await parkPointer();
		await dismissOverlay();
		const el = await waitAnyVisible(locator);
		await driver.executeScript(
			'arguments[0].scrollIntoView({ block: "center", inline: "nearest" });',
			el
		);
		await settle(300);
		await parkPointer();
		await dismissOverlay();
		await captureElementBox(name, el);
	};

	// Temporarily expands ancestors (reveals clipped content) and descendants (inner scrollbars)
	// via inline styles; restored in `finally`, without touching React nodes.
	const expandForCapture = async el => {
		await driver.executeScript(
			`
			const el = arguments[0];
			const touched = [];
			const remember = n => touched.push([n, n.getAttribute('style')]);
			for (let n = el; n; n = n.parentElement) {
				const cs = getComputedStyle(n);
				if (cs.overflowY !== 'visible' || cs.overflow !== 'visible' ||
					cs.height !== 'auto' || cs.maxHeight !== 'none') {
					remember(n);
					n.style.setProperty('overflow', 'visible', 'important');
					n.style.setProperty('height', 'auto', 'important');
					n.style.setProperty('max-height', 'none', 'important');
				}
			}
			el.querySelectorAll('*').forEach(n => {
				const cs = getComputedStyle(n);
				if (cs.overflowY !== 'visible' || cs.maxHeight !== 'none') {
					remember(n);
					n.style.setProperty('overflow', 'visible', 'important');
					n.style.setProperty('max-height', 'none', 'important');
				}
			});
			window.__tourExpand = touched;
		`,
			el
		);
		await settle(150);
	};

	const restoreAfterCapture = () =>
		driver.executeScript(`
			(window.__tourExpand || []).forEach(([n, s]) => {
				if (s === null) n.removeAttribute('style');
				else n.setAttribute('style', s);
			});
			window.__tourExpand = null;
		`);

	// "Long" shot: expands containers, then shoots the box.
	const shootElementExpanded = async (name, locator) => {
		await parkPointer();
		await dismissOverlay();
		const el = await waitAnyVisible(locator);
		await expandForCapture(el);

		try {
			await parkPointer();
			await dismissOverlay();
			await captureElementBox(name, el);
		} finally {
			await restoreAfterCapture();
		}
	};

	// Nav item click: waits for it to become enabled, clicks, then waits for the active state.
	const clickNav = async value => {
		const id = `nav-item-${kebab(value)}`;

		await dismissOverlay();
		await driver.wait(
			async () => !(await navDisabled(await driver.findElement(byTestId(id)))),
			10_000
		);
		await (await driver.findElement(byTestId(id))).click();
		await driver.wait(until.elementLocated(activeNav(id)), 15_000);
		await settle();
	};

	// First visible element for a selector (hidden TabPanels stay in the DOM, so
	// `elementLocated` alone isn't enough).
	const waitAnyVisible = (selector, timeout = 15_000) => {
		const locator = typeof selector === 'string' ? By.css(selector) : selector;

		return driver.wait(async () => {
			for (const el of await driver.findElements(locator)) {
				if (await el.isDisplayed()) return el;
			}

			return false;
		}, timeout);
	};

	// Expands all accordions (`aria-expanded="false"`), since they start collapsed.
	const expandAllAccordions = async () => {
		for (let guard = 0; guard < 20; guard++) {
			const candidates = await driver.findElements(
				By.css('[data-testid^="editor-sidebar-accordion-"][aria-expanded="false"]')
			);

			let target;

			for (const el of candidates) {
				if (await el.isDisplayed()) {
					target = el;

					break;
				}
			}

			if (!target) return;

			await target.click();
			await settle(350);
		}

		console.warn('[tour] expandAllAccordions: guard hit — some sections may stay collapsed');
	};

	// The load dialog is conditional; a missing dialog (TimeoutError) is ignored, other errors
	// propagate.
	const confirmLoadFileDialog = async () => {
		let dialog;

		try {
			dialog = await driver.wait(until.elementLocated(byTestId('dialog-load-file')), 12_000);
		} catch (e) {
			if (e.name !== 'TimeoutError') throw e;

			console.warn(
				'[tour] no load-file dialog for this example (no editor JSON?) — continuing'
			);

			return;
		}

		await driver.wait(until.elementIsVisible(dialog), 5_000);
		// Time for the Fade animation to finish before the shot.
		await settle(1_500);
		await dismissOverlay();
		await shoot('load-dialog');
		await driver.findElement(byTestId('dialog-load-file-confirm')).click();

		try {
			await driver.wait(until.stalenessOf(dialog), 15_000);
		} catch (e) {
			if (e.name !== 'TimeoutError' && e.name !== 'StaleElementReferenceError') throw e;
		}
	};

	// Load an example from the Examples tab.
	const loadExample = async (sim, idx) => {
		await clickNav('examples');
		await dismissOverlay();
		await driver.findElement(byTestId(`examples-chip-${sim}-${idx}`)).click();
		await confirmLoadFileDialog();
		await settle();
	};

	// Shot of the PNG export dialog (without downloading the file); closed with Escape.
	const captureExportDialog = async () => {
		try {
			await dismissOverlay();
			await driver.findElement(byTestId('menu-view')).click();
			const option = await driver.wait(
				until.elementLocated(byTestId('export-image')),
				10_000
			);
			await driver.wait(until.elementIsVisible(option), 10_000);
			await option.click();
			const dialog = await driver.wait(
				until.elementLocated(byTestId('dialog-export-image')),
				10_000
			);
			await driver.wait(until.elementIsVisible(dialog), 10_000);
			await settle(500);
			await dismissOverlay();
			await shoot('editor-export-dialog');
			await driver.actions().sendKeys(Key.ESCAPE).perform();
			await driver.wait(until.stalenessOf(dialog), 10_000);
		} catch (e) {
			console.warn('[tour] export dialog step skipped:', e.message);
		}
	};

	// Sections (scopes) to shoot in Details — the first element of each. We skip `world-zone`
	// and `special-components`; a missing section is tolerated (warn only).
	const DETAILS_SCOPES = {
		geometry: ['figures', 'zones', 'detectors', 'hierarchy'],
		scoring: ['filters', 'outputs']
	};

	// Visible tree rows for a testid prefix, with the element name read from the row (falling back
	// to the testid slug). The tree re-renders, so we re-find by testid before each click.
	const treeItems = async prefix => {
		const items = [];

		for (const el of await driver.findElements(By.css(`[data-testid^="${prefix}"]`))) {
			if (!(await el.isDisplayed())) continue;

			const testid = await el.getAttribute('data-testid');
			const label = await driver.executeScript(
				'return arguments[0].querySelector("span")?.textContent?.trim() ?? "";',
				el
			);
			const rest = testid.slice(prefix.length);
			const m = /^(.*)-\d+$/.exec(rest);

			items.push({ testid, name: label || (m ? m[1] : rest) });
		}

		return items;
	};

	// Details shots. Baseline: one shot per section (first element). With `all` (interactive):
	// one shot per element, named `...-details-<element>` (element name used as-is).
	const captureDetails = async (sim, { all = false } = {}) => {
		for (const tab of ['geometry', 'scoring']) {
			await dismissOverlay();
			await driver.findElement(byTestId(`editor-sidebar-tab-${tab}`)).click();
			await settle(400);
			await expandAllAccordions();

			for (const scope of DETAILS_SCOPES[tab]) {
				const prefix = `editor-sidebar-tree-item-${kebab(scope)}-`;
				const items = await treeItems(prefix);

				if (!items.length) {
					console.warn(`[tour] details: no items for ${sim}/${tab}/${scope} — skipping`);

					continue;
				}

				const seen = new Set();

				for (const { testid, name: label } of all ? items : items.slice(0, 1)) {
					const base = `editor-${sim}-${tab}-${scope}-details`;
					let name = base;

					if (all) {
						const safe = label.replace(/[/\\:*?"<>|]/g, '-');
						let unique = safe;

						for (let n = 2; seen.has(unique); n++) unique = `${safe}-${n}`;

						seen.add(unique);
						name = `${base}-${unique}`;
					}

					await driver.findElement(byTestId(testid)).click();
					await waitAnyVisible(byTestId('editor-sidebar-details'));
					await driver.executeScript(
						`const d = document.querySelector('[data-testid="editor-sidebar-details"]');
					 if (d) {
					 	d.scrollTop = 0;
					 	d.querySelectorAll('*').forEach(e => { e.scrollTop = 0; });
					 }`
					);
					await settle(300);

					// Only the "visible" shot — we make `-full` only for Settings.
					await shootElement(name, byTestId('editor-sidebar-details'));
				}
			}
		}
	};

	// Long shot of the whole Settings tab (`editor-<sim>-settings-full`).
	const captureSettingsFull = async sim => {
		await dismissOverlay();
		await driver.findElement(byTestId('editor-sidebar-tab-settings')).click();
		await settle(400);
		await waitAnyVisible(byTestId('editor-sidebar-settings'));
		await settle(300);
		await shootElementExpanded(
			`editor-${sim}-settings-full`,
			byTestId('editor-sidebar-settings')
		);
	};

	// Interactive mode (--interactive): a separate path that doesn't run the baseline. The user
	// sets the state manually and types `start`; after the shots we return to the prompt (loop).
	const MAIN_VIEWS = [
		{ value: 'examples', label: 'examples' },
		{ value: 'editor', label: 'editor' },
		{ value: 'simulations', label: 'simulations' },
		{ value: 'inputFiles', label: 'input-files' },
		{ value: 'results', label: 'results' },
		{ value: 'about', label: 'about' }
	];

	// Nav item status: 'available' | 'disabled' | 'missing'.
	const viewStatus = async value => {
		for (const el of await driver.findElements(byTestId(`nav-item-${kebab(value)}`))) {
			if (!(await el.isDisplayed())) continue;

			return (await navDisabled(el)) ? 'disabled' : 'available';
		}

		return 'missing';
	};

	// Active simulator from the `simulator-controls-select` button (name: Common / SHIELD-HIT12A /
	// FLUKA / Geant4). The header is in the Editor tab.
	const detectSimulator = async () => {
		try {
			const el = await waitAnyVisible(byTestId('simulator-controls-select'), 5_000);
			const text = (await el.getText()).replace(/\s+/g, ' ').trim().toLowerCase();

			if (text.includes('shield')) return 'shieldhit';
			if (text.includes('fluka')) return 'fluka';
			if (text.includes('geant')) return 'geant4';
			if (text.includes('common')) return 'common';
		} catch (e) {
			console.warn(`[interactive] simulator detection failed: ${e.message}`);
		}

		return 'unknown';
	};

	// Detected state: available views + active simulator.
	const detectState = async () => {
		const available = [];
		const skipped = [];

		for (const view of MAIN_VIEWS) {
			const status = await viewStatus(view.value);

			if (status === 'available') available.push(view);
			else skipped.push({ ...view, status });
		}

		let sim = 'unknown';

		if (available.some(v => v.value === 'editor')) {
			await clickNav('editor');
			sim = await detectSimulator();
		}

		return { sim, available, skipped };
	};

	// Editor shots for the current state (without loading an example).
	const captureEditor = async sim => {
		await clickNav('editor');
		await waitAnyVisible('[role="tabpanel"] canvas');
		await settle();
		await dismissOverlay();
		await shoot(`editor-${sim}`);

		for (const tab of ['geometry', 'scoring', 'settings']) {
			await dismissOverlay();
			await driver.findElement(byTestId(`editor-sidebar-tab-${tab}`)).click();
			await settle(400);

			if (tab !== 'settings') await expandAllAccordions();
			await shoot(`editor-${sim}-${tab}`);
		}
	};

	// Isolates a step: a failure in one view doesn't stop the rest.
	const attempt = async (label, fn) => {
		try {
			await fn();
		} catch (e) {
			console.warn(`[interactive] ${label} failed: ${e.message}`);
		}
	};

	// Shots of all available views for the current state (missing sections are skipped by
	// `captureDetails`).
	const captureLive = async state => {
		for (const view of state.available) {
			if (view.value === 'editor') continue;

			await attempt(`view "${view.label}"`, async () => {
				await clickNav(view.value);

				if (view.value === 'inputFiles')
					await waitAnyVisible(byTestId('input-editor-generate'));

				if (view.value === 'results') {
					await waitAnyVisible('svg.jsroot');
					await settle(1_500);
				}

				await dismissOverlay();
				await shoot(view.label);

				if (view.value === 'results') {
					const tabs = await driver.findElements(
						By.css('[data-testid^="results-estimator-tab-"]')
					);

					for (let i = 0; i < tabs.length; i++) {
						await dismissOverlay();
						await (
							await driver.findElement(byTestId(`results-estimator-tab-${i}`))
						).click();
						await settle(800);
						await dismissOverlay();
						await shoot(`results-${i}`);
					}
				}
			});
		}

		if (state.available.some(v => v.value === 'editor')) {
			await attempt('editor screen', () => captureEditor(state.sim));
			await attempt('editor details', () => captureDetails(state.sim, { all: true }));
			await attempt('editor settings', () => captureSettingsFull(state.sim));
		}
	};

	const countPngs = () => readdirSync(outDir).filter(f => f.endsWith('.png')).length;

	// Restores the target window size before the shots (the user may have changed it) so the
	// resolution matches the baseline.
	const resetWindowSize = async () => {
		try {
			await driver.manage().window().setRect({ width, height });
			await settle(300);
		} catch (e) {
			console.warn(`[interactive] could not set window size: ${e.message}`);
		}
	};

	// App ready for interaction: window size, nav drawer, overlays and noise. Called after
	// `driver.get` and after returning from the prompt (login reloads the page and clears the style).
	const ensureAppReady = async () => {
		await resetWindowSize();

		try {
			await driver.wait(until.elementLocated(byTestId('nav-drawer')), 20_000);
		} catch (e) {
			console.warn(
				'[interactive] nav drawer not found (still loading, or not logged in?) — continuing'
			);
		}

		await settle(1_000);
		await dismissOverlay();
		await hideNoise();
	};

	const runInteractive = async () => {
		outDir = join(outDir, 'live');
		mkdirSync(outDir, { recursive: true });

		if (args.headless)
			console.warn(
				'[interactive] --headless is not usable here (you must see/click the window)'
			);

		await driver.get(args.url);
		await ensureAppReady();

		console.log(`[interactive] Controlled browser opened at ${args.url}`);
		console.log(
			'[interactive] Set the app up in that window (log in, load a project, pick the simulator, load results if needed).'
		);
		console.log(`[interactive] Screenshots will be saved to ${outDir}`);

		const rl = createInterface({ input: process.stdin, output: process.stdout });

		let pending = null;
		let closed = false;

		rl.on('close', () => {
			closed = true;

			if (pending) {
				const resolve = pending;

				pending = null;
				resolve('done');
			}
		});

		const ask = question =>
			new Promise(resolve => {
				if (closed) return resolve('done');

				pending = resolve;
				rl.question(question, answer => {
					pending = null;
					resolve(answer.trim().toLowerCase());
				});
			});

		for (;;) {
			const cmd = await ask(
				'[interactive] Type "start" to capture the current state, or "done" to finish: '
			);

			if (['done', 'cancel', 'quit', 'exit', 'q'].includes(cmd)) break;

			if (cmd !== 'start') {
				console.log(`[interactive] Unknown command "${cmd}". Use "start" or "done".`);

				continue;
			}

			try {
				await ensureAppReady();

				const state = await detectState();

				console.log(`[interactive] Detected simulator: ${state.sim}`);
				console.log(
					`[interactive] Available views: ${state.available.map(v => v.label).join(', ') || '(none)'}`
				);

				if (state.skipped.length)
					console.log(
						`[interactive] Skipped views: ${state.skipped
							.map(v => `${v.label} (${v.status})`)
							.join(', ')}`
					);

				const before = countPngs();

				console.log('[interactive] Capturing...');
				await captureLive(state);
				console.log(`[interactive] Saved ${countPngs() - before} screenshot(s).`);
			} catch (e) {
				console.error(`[interactive] Capture failed: ${e.message}`);
			}

			console.log(
				'[interactive] Change the app state if you want, then type "start" again, or "done" to finish.'
			);
		}

		if (!closed) rl.close();

		console.log('[interactive] Done.');
	};

	// Baseline (default mode). `--interactive` has a separate path (above) and doesn't run
	// the steps below.
	if (args.interactive) {
		await runInteractive();
	} else {
		await driver.get(args.url);
		await driver.wait(until.elementLocated(byTestId('nav-drawer')), 15_000);
		await settle(2_000);
		await dismissOverlay();
		await hideNoise();

		if (want('examples')) {
			await clickNav('examples');
			await shoot('examples');
		}

		// Phase A: editor shots for each example.
		if (want('editor')) {
			for (const { sim, idx } of exampleMatrix) {
				await loadExample(sim, idx);
				await clickNav('editor');
				await waitAnyVisible('[role="tabpanel"] canvas'); // visible editor canvas
				await settle();
				await dismissOverlay();
				await shoot(`editor-${sim}`);

				// Sub-tabs of the editor properties panel.
				for (const tab of ['geometry', 'scoring', 'settings']) {
					await dismissOverlay();
					await driver.findElement(byTestId(`editor-sidebar-tab-${tab}`)).click();
					await settle(400);

					// Settings are forms — we only expand geometry/scoring.
					if (tab !== 'settings') await expandAllAccordions();
					await shoot(`editor-${sim}-${tab}`);
				}
			}
		}

		// The PNG export dialog needs the editor open.
		if (want('editor-export')) {
			if (!want('editor')) {
				await loadExample(singleExample.sim, singleExample.idx);
				await clickNav('editor');
				await waitAnyVisible('[role="tabpanel"] canvas');
				await settle();
			}

			await captureExportDialog();
		}

		// "Details" panel shots and the long Settings shot. Independent of the `editor` step (they
		// load the example themselves). The matrix is narrowed by `--details-sims`.
		const wantEditorDetails = want('editor-details');
		const wantEditorSettingsFull = want('editor-settings-full');

		if (wantEditorDetails || wantEditorSettingsFull) {
			const detailsMatrix = args.detailsSims.length
				? exampleMatrix.filter(e => args.detailsSims.includes(e.sim))
				: exampleMatrix;

			for (const { sim, idx } of detailsMatrix) {
				await loadExample(sim, idx);
				await clickNav('editor');
				await waitAnyVisible('[role="tabpanel"] canvas');
				await settle();

				const settingsWantedForSim =
					args.detailsSettings === 'all' ||
					(args.detailsSettings === 'shieldhit' && sim === 'shieldhit');

				if (wantEditorSettingsFull && settingsWantedForSim) {
					await captureSettingsFull(sim);
				}

				if (wantEditorDetails) await captureDetails(sim);
			}
		}

		// Phase B: fresh state with a single example (resets accumulated simulation entries).
		const needsData = want('simulations') || want('input-files') || want('results');

		if (needsData || want('about')) {
			await driver.get(args.url);
			await driver.wait(until.elementLocated(byTestId('nav-drawer')), 15_000);
			await settle(2_000);
			await dismissOverlay();
			await hideNoise();

			if (needsData) await loadExample(singleExample.sim, singleExample.idx);

			if (want('simulations')) {
				await clickNav('simulations');
				await shoot('simulations');
			}

			if (want('input-files')) {
				await clickNav('inputFiles');
				await waitAnyVisible(byTestId('input-editor-generate'));
				await dismissOverlay();
				await shoot('input-files');
			}

			if (want('results')) {
				await clickNav('results');
				await waitAnyVisible('svg.jsroot'); // jsroot renders SVG, not canvas
				await settle(1_500); // jsroot draws lazily
				await dismissOverlay();
				await shoot('results');

				// Estimator loop; re-find by index, because a re-render invalidates references.
				const estimatorTabs = await driver.findElements(
					By.css('[data-testid^="results-estimator-tab-"]')
				);

				console.log(`[tour] estimator tabs: ${estimatorTabs.length}`);

				for (let i = 0; i < estimatorTabs.length; i++) {
					await dismissOverlay();
					await (
						await driver.findElement(byTestId(`results-estimator-tab-${i}`))
					).click();
					await settle(800); // jsroot redraws the selected quantity
					await dismissOverlay();
					await shoot(`results-${i}`);
				}
			}

			if (want('about')) {
				await clickNav('about');
				await shoot('about');
			}
		}
	}
} finally {
	if (driver) await driver.quit();

	try {
		rmSync(profileDir, { recursive: true, force: true });
	} catch (e) {
		console.warn('[tour] profile cleanup skipped:', e.message); // EBUSY on Windows
	}
}
