#!/usr/bin/env node
// Screenshot tour po widokach YAPTIDE UI.
//
// Etapy:
//   S2 — szkielet skryptu, hardening argumentów, izolowany profil Chrome, zapis PNG.
//   S3 — nawigacja po zakładkach (clickNav: enabled + aktywny nav + settle).
//   S4 — wczytywanie przykładów: faza A (macierz kategorii) + faza B (--single-example).
//   S5 — pod-zakładki edytora (geometry/scoring/settings) + dialog eksportu PNG.
//   S6 — Results: pętla estymatorów (results-estimator-tab-*).
//   S7 — stabilizacja: --only (filtr kroków), --cdp-viewport (dokładny viewport), idempotencja.
//   S9 — zrzuty pojedynczych komponentów (panel Details per sekcja) oraz długie zrzuty
//        scrollowanych paneli (Settings) — chwilowe rozszerzenie kontenerów i „bleed” boxu
//        (inline style, przywracane; nie ruszamy węzłów Reacta).
//
// Uruchomienie (aplikacja demo musi działać — `npm run dev`):
//   npm run screenshots            # okno na realnym GPU (zalecane)
//   npm run screenshots:headless   # headless (swiftshader; 3D może być czarne)
//
// Filtr kroków (S7): --views=<k1,k2,...>, gdzie kroki to:
//   examples, editor, editor-export, editor-details, editor-settings-full,
//   simulations, input-files, results, about.
// Bez flagi uruchamiane są wszystkie kroki. Przekazywanie flag przez npm jest zawodne na
// Windows (PowerShell zjada `--`, a npm i tak traktuje je jak własny config), dlatego:
//   node scripts/screenshotTour.mjs --views=results,about   # uniwersalne (zalecane)
//   npm run screenshots -- --views=results,about            # bash/zsh (nie PowerShell)
// `--only` to alias dla wywołania node (przez npm koliduje z własną flagą npm `--only`).
//
// Dokładny viewport (S7): --cdp-viewport ustawia CSS viewport = --size przez CDP,
// niezależnie od chromu okna; wtedy --size opisuje widok, a nie rozmiar okna.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Builder, By, Key, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

// Domyślny katalog wynikowy = ui/screenshots, niezależnie od CWD
// (`npm run screenshots` uruchamia się w katalogu `ui`).
const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultOut = resolve(scriptDir, '..', 'screenshots');

// --- minimalny parser: --flag=value / --flag value / --bool (S2) ---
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

// S7: główna nazwa `--views` (npm ma własną flagę `--only=prod`, która pożera `--only`);
// `--only` zostaje jako alias dla bezpośredniego uruchomienia `node scripts/screenshotTour.mjs`.
const onlySpec = raw.views ?? raw.only;

const args = {
	url: raw.url ?? 'http://localhost:3000',
	out: raw.out ?? defaultOut,
	examples: raw.examples ?? 'common:0,shieldhit:0,fluka:0,geant4:0',
	singleExample: raw['single-example'] ?? 'shieldhit:0',
	size: raw.size ?? '1920x1080',
	scale: raw.scale ?? '1',
	headless: raw.bools.has('headless'),
	cdpViewport: raw.bools.has('cdp-viewport'),
	only: onlySpec ? onlySpec.split(',').map(s => s.trim()).filter(Boolean) : null,
	detailsSims: (raw['details-sims'] ?? '')
		.split(',')
		.map(s => s.trim())
		.filter(Boolean),
	detailsSettings: raw['details-settings'] ?? 'all',
	allowHost: (raw['allow-host'] ?? '').split(',').filter(Boolean)
};

// --- hardening argumentów (S-1, S-2, S-4, S-6 / V1-V4) ---
const outDir = resolve(args.out);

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

// S-6 / V1: aplikacja czyta `window.location.href.split('?')[1]` (LoaderService),
// więc `#?<url>` omija samo `url.search` — odrzucamy też fragment.
if (url.search || url.hash) {
	throw new Error('--url must not contain a query string or fragment');
}

// Walidacja specyfikacji przykładów (N7) — wykorzystywane w S4.
const parseExample = spec => {
	const m = /^(common|shieldhit|fluka|geant4):(\d+)$/.exec(spec.trim());

	if (!m) throw new Error(`bad example spec "${spec}" (expected <sim>:<idx>)`);

	return { sim: m[1], idx: Number(m[2]) };
};

const exampleMatrix = args.examples.split(',').map(parseExample);
const singleExample = parseExample(args.singleExample);

// S7: filtr kroków (--only) — stały zbiór nazw; brak flagi = wszystkie kroki.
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

// S9: walidacja trybów zrzutów komponentów.
const DETAILS_SETTINGS_MODES = ['all', 'shieldhit', 'none'];

if (!DETAILS_SETTINGS_MODES.includes(args.detailsSettings)) {
	throw new Error(
		`bad --details-settings: ${args.detailsSettings} (allowed: ${DETAILS_SETTINGS_MODES.join(', ')})`
	);
}

// Utwórz katalog wynikowy dopiero po walidacji argumentów (P-1).
mkdirSync(outDir, { recursive: true });

// --- izolowany profil Chrome (S-3) ---
const profileDir = mkdtempSync(join(tmpdir(), 'yaptide-shots-'));
const options = new chrome.Options().addArguments(
	`--window-size=${width},${height}`,
	// Z `--cdp-viewport` skalę ustawia CDP (deviceScaleFactor), więc nie dublujemy jej flagą.
	...(args.cdpViewport ? [] : [`--force-device-scale-factor=${args.scale}`]),
	`--user-data-dir=${profileDir}`,
	'--no-first-run',
	'--no-default-browser-check',
	...(args.headless ? ['--headless=new', '--enable-unsafe-swiftshader'] : [])
);

// --- selektory i helpery (S3) ---
const byTestId = id => By.css(`[data-testid="${id}"]`);
const activeNav = id => By.css(`[data-testid="${id}"][aria-current="page"]`);
const settle = ms => new Promise(r => setTimeout(r, ms ?? 1500));
const kebab = v =>
	v
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.toLowerCase();

// Nav item jest wyłączony przez MUI przez `aria-disabled="true"` (Results przed danymi),
// a Selenium `isEnabled()` sprawdza tylko atrybut HTML `disabled` — sam nie wystarcza.
const navDisabled = async el =>
	(await el.getAttribute('aria-disabled')) === 'true' || !(await el.isEnabled());

let driver;

try {
	driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();

	// S7: dokładny CSS viewport przez CDP (niezależny od chromu okna i pasków przeglądarki).
	// Bez tego --size jest rozmiarem okna, a realny viewport jest mniejszy.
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

	// CRA/webpack-dev-server pokazuje pełnoekranową nakładkę ostrzeżeń (nie błędów),
	// która przechwytuje kliknięcia i zasłania zrzuty — usuwamy ją przed interakcją.
	// P5: to samo dotyczy `react-error-overlay` (nieprzechwycony błąd runtime, np. sieciowy
	// flake pyodide/micropip w demo) — dlatego wołamy to też tuż przed KAŻDYM zrzutem.
	const dismissOverlay = () =>
		driver.executeScript(`
			document.getElementById('webpack-dev-server-client-overlay')?.remove();
			document
				.querySelectorAll('iframe[id^="webpack-dev-server-client-overlay"]')
				.forEach(e => e.remove());
			document.querySelector('react-error-overlay')?.remove();
		`);

	// S7/P4/P6: „szum" wizualny, który nie powinien trafiać na zrzuty dokumentacji — toasty
	// notistack („Demo mode enabled.”) oraz czerwony komunikat detekcji konwertera
	// („Couldn't check the input files…", pojawia się przy sieciowym flake'u pyodide/PyPI).
	// Ukrywamy je WYŁĄCZNIE w tej sesji przeglądarki (wstrzyknięty <style>), nie ruszając
	// węzłów Reacta (ręczne usuwanie węzłów Reacta crashuje aplikację — patrz P3). Styl żyje
	// tylko w tourze, a przeładowanie strony go kasuje — dlatego wołane po KAŻDYM `driver.get`.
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

	// P3: nav itemy są w MUI Tooltip (placement='right'); po kliknięciu przycisk zostaje
	// sfokusowany/zhoverowany i tooltip zasłania widok. Blur + odjazd kursora w neutralny
	// narożnik zamykają tooltip „po dobroci" (NIE usuwamy węzłów [role="tooltip"] ręcznie —
	// są zarządzane przez Reacta i ich ręczne usunięcie powoduje crash aplikacji).
	const parkPointer = async () => {
		await driver.executeScript(
			'if (document.activeElement && document.activeElement.blur) document.activeElement.blur();'
		);
		await driver.actions().move({ x: 2, y: 2, origin: 'viewport' }).perform();
		await settle(250);
	};

	// OD-6: stałe nazwy plików (bez numeru kroku) — idempotencja między uruchomieniami.
	const shoot = async name => {
		await parkPointer();
		// P5: usuń ewentualną nakładkę błędu CRA tuż przed zrzutem (pojawia się asynchronicznie,
		// np. przy sieciowym flake'u pyodide) — zrzut ma pokazywać aplikację, nie overlay.
		await dismissOverlay();
		const b64 = await driver.takeScreenshot();

		writeFileSync(join(outDir, `${name}.png`), Buffer.from(b64, 'base64'));
	};

	// S9: „bleed" wokół kadru komponentu — 5px wyżej u góry, 5px dalej w prawo, 5px niżej
	// u dołu, żeby komponent nie wyglądał na ucięty.
	const BLEED = 5;

	// Lewy margines jest większy niż pozostały „bleed" — odpowiada wewnętrznemu paddingowi
	// sidebara w aplikacji (theme.spacing(1) = 8px), dzięki czemu kadr nie jest przyklejony
	// do lewej krawędzi (tak było widać wcześniej).
	const LEFT_BLEED = 8;

	// Przywraca viewport po chwilowym podniesieniu jego wysokości na czas zrzutu.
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

	// Zrzut pojedynczego komponentu w takiej postaci, w jakiej jest wyrenderowany.
	// UWAGA: `Page.captureScreenshot` z `clip` w tej wersji Chromium przelicza layout do
	// rozmiaru kadru — responsywna aplikacja „rozciąga” wtedy sidebar/akordeony. Dlatego
	// zamiast tego chwilowo powiększamy box elementu o `BLEED` (padding góra/prawo/dół,
	// `content-box`, stała szerokość — treść bez zmian) i używamy wbudowanego
	// `element.takeScreenshot()`. Dla elementów wyższych niż viewport podnosimy WYSOKOŚĆ
	// viewportu (szerokość bez zmian — brak poziomego reflow) i przywracamy po zrzucie.
	const captureElementBox = async (name, el) => {
		await driver.executeScript(`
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
			// Lewy margines: rozszerzamy box w lewo (ujemny margin) i zwracamy treść na
			// miejsce (padding), żeby zawartość nie przesunęła się w prawo.
			el.style.setProperty('margin-left', (ml - ${LEFT_BLEED}) + 'px', 'important');
			el.style.setProperty('padding-left', (pl + ${LEFT_BLEED}) + 'px', 'important');
			el.style.setProperty('padding-right', (pr + ${BLEED}) + 'px', 'important');
			el.style.setProperty('padding-top', (pt + ${BLEED}) + 'px', 'important');
			el.style.setProperty('padding-bottom', (pb + ${BLEED}) + 'px', 'important');
		`, el);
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

				// Szerokość bez zmian (brak poziomego reflow) — zwiększamy tylko wysokość.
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

	// S9: zrzut POJEDYNCZEGO komponentu w takiej postaci, w jakiej jest wyrenderowany (bez
	// rozszerzania kontenerów) — box elementu z „bleedem”.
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

	// S9: chwilowe rozszerzenie targetu na czas zrzutu — przodkowie (zdejmujemy
	// height/overflow/max-height, żeby ujawnić uciętą treść) oraz potomkowie (ujawniamy
	// wewnętrzne scrollery, np. PropertiesPanel `overflowY:auto`). Zmieniamy wyłącznie
	// inline style i przywracamy w `finally` — nie ruszamy węzłów Reacta (P3).
	const expandForCapture = async el => {
		await driver.executeScript(`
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
		`, el);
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

	// S9: „długi" zrzut scrollowanego komponentu — rozszerzamy kontenery, potem zrzut boxu.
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

	// Klik nawigacji: czeka na enabled (Results dopiero po danych, P-2), klika,
	// czeka na aktywny nav item i dodatkowy settle (P-4).
	const clickNav = async value => {
		const id = `nav-item-${kebab(value)}`;

		await dismissOverlay();
		// P-2: czekaj, aż item przestanie być wyłączony (Results dopiero po danych / S4).
		await driver.wait(
			async () => !(await navDisabled(await driver.findElement(byTestId(id)))),
			10_000
		);
		await (await driver.findElement(byTestId(id))).click();
		await driver.wait(until.elementLocated(activeNav(id)), 15_000);
		await settle();
	};

	// Pierwszy WIDOCZNY element pasujący do selektora (N1/N2) — ukryte panele
	// TabPanel zostają w DOM (`display:none`), więc `elementLocated` nie wystarcza.
	// `findElements` wymaga lokalizatora (By), nie gołego stringa CSS.
	const waitAnyVisible = (selector, timeout = 15_000) => {
		const locator = typeof selector === 'string' ? By.css(selector) : selector;

		return driver.wait(async () => {
			for (const el of await driver.findElements(locator)) {
				if (await el.isDisplayed()) return el;
			}

			return false;
		}, timeout);
	};

	// P1: w zakładkach Geometry/Scoring akordeony startują zwinięte, gdy nic nie jest
	// zaznaczone. Rozwijamy wszystkie, klikając podsumowania z `aria-expanded="false"`
	// (testid `editor-sidebar-accordion-*`), aż nie zostanie żadne zwinięte.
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

	// Dialog jest warunkowy (metadata.type === 'Editor'). Czekamy na jego zamontowanie;
	// zawężona obsługa błędów: ignorujemy wyłącznie brak dialogu (TimeoutError), resztę propagujemy.
	const confirmLoadFileDialog = async () => {
		let dialog;

		try {
			dialog = await driver.wait(until.elementLocated(byTestId('dialog-load-file')), 12_000);
		} catch (e) {
			if (e.name !== 'TimeoutError') throw e;

			console.warn('[tour] no load-file dialog for this example (no editor JSON?) — continuing');

			return;
		}

		await driver.wait(until.elementIsVisible(dialog), 5_000);
		// P2: `elementIsVisible` zwraca true już w trakcie animacji Fade (opacity < 1),
		// więc dajemy czas na pełne, nieprzezroczyste otwarcie modala przed zrzutem.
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

	// Wczytanie jednego przykładu z zakładki Examples (wspólne dla faz A i B).
	const loadExample = async (sim, idx) => {
		await clickNav('examples');
		await dismissOverlay();
		await driver.findElement(byTestId(`examples-chip-${sim}-${idx}`)).click();
		await confirmLoadFileDialog();
		await settle();
	};

	// S5 (opcja): dialog eksportu PNG z widoku edytora — sam zrzut UI, bez pobierania pliku.
	// Powrót do stanu wyjściowego klawiszem Escape (MUI Dialog zamyka się na Escape).
	const captureExportDialog = async () => {
		try {
			await dismissOverlay();
			await driver.findElement(byTestId('menu-view')).click();
			const option = await driver.wait(until.elementLocated(byTestId('export-image')), 10_000);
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

	// S9: sekcje (scope), dla których robimy zrzut Details — pierwszy element sekcji.
	// Świadomie pomijamy `world-zone` (świat ma inne Details niż zone'y) i `special-components`
	// (w przykładach domyślnie puste). `hierarchy` występuje tylko u Geant4, reszta per symulator
	// — brak sekcji jest tolerowany (owszem, tylko warn).
	const DETAILS_SCOPES = {
		geometry: ['figures', 'zones', 'detectors', 'hierarchy'],
		scoring: ['filters', 'outputs']
	};

	// Pierwszy WIDOCZNY wiersz drzewa o danym prefiksie testid. Drzewo re-renderuje po
	// selekcji (unieważnia uchwyty), dlatego szukamy od nowa po stringu, nie po elemencie.
	const firstVisibleByPrefix = async prefix => {
		for (const el of await driver.findElements(By.css(`[data-testid^="${prefix}"]`))) {
			if (await el.isDisplayed()) return el;
		}

		return null;
	};

	const captureDetails = async sim => {
		for (const tab of ['geometry', 'scoring']) {
			await dismissOverlay();
			await driver.findElement(byTestId(`editor-sidebar-tab-${tab}`)).click();
			await settle(400);
			await expandAllAccordions();

			for (const scope of DETAILS_SCOPES[tab]) {
				const name = `editor-${sim}-${tab}-${scope}-details`;
				const item = await firstVisibleByPrefix(`editor-sidebar-tree-item-${kebab(scope)}-`);

				if (!item) {
					console.warn(`[tour] details: no items for ${sim}/${tab}/${scope} — skipping`);

					continue;
				}

				await item.click();
				await waitAnyVisible(byTestId('editor-sidebar-details'));
				await driver.executeScript(
					`const d = document.querySelector('[data-testid="editor-sidebar-details"]');
					 if (d) {
					 	d.scrollTop = 0;
					 	d.querySelectorAll('*').forEach(e => { e.scrollTop = 0; });
					 }`
				);
				await settle(300);

				// S9: pojedynczy zrzut „widoczny”. Wariant `-full` generujemy wyłącznie dla
				// zakładki Settings (`captureSettingsFull`) — dla Details był w większości
				// przypadków duplikatem, więc go nie tworzymy.
				await shootElement(name, byTestId('editor-sidebar-details'));
			}
		}
	};

	// S9: długi zrzut CAŁEJ zakładki Settings (w shield-hit12a jest ucinana ze względu na
	// długość — Beam + Physics). `editor-<sim>-settings-full`.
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

	// --- start ---
	await driver.get(args.url);
	await driver.wait(until.elementLocated(byTestId('nav-drawer')), 15_000);
	await settle(2_000);
	await dismissOverlay();
	await hideNoise();

	if (want('examples')) {
		await clickNav('examples');
		await shoot('examples');
	}

	// Faza A — macierz: każdy przykład odświeża Edytor innym panelem właściwości.
	if (want('editor')) {
		for (const { sim, idx } of exampleMatrix) {
			await loadExample(sim, idx);
			await clickNav('editor');
			await waitAnyVisible('[role="tabpanel"] canvas'); // widoczna kanwa edytora
			await settle();
			await dismissOverlay();
			await shoot(`editor-${sim}`);

			// S5: pod-zakładki panelu właściwości edytora (Z3: editor-sidebar-tab-*).
			for (const tab of ['geometry', 'scoring', 'settings']) {
				await dismissOverlay();
				await driver.findElement(byTestId(`editor-sidebar-tab-${tab}`)).click();
				await settle(400);

				// P1: Settings to formularze (nie akordeony drzewa) — rozwijamy tylko geometry/scoring.
				if (tab !== 'settings') await expandAllAccordions();
				await shoot(`editor-${sim}-${tab}`);
			}
		}
	}

	// S5 (opcja): dialog eksportu PNG wymaga otwartego edytora.
	if (want('editor-export')) {
		if (!want('editor')) {
			await loadExample(singleExample.sim, singleExample.idx);
			await clickNav('editor');
			await waitAnyVisible('[role="tabpanel"] canvas');
			await settle();
		}

		await captureExportDialog();
	}

	// S9: zrzuty panelu „Details" (pierwszy element każdej sekcji) oraz długi zrzut Settings.
	// Niezależne od kroku `editor` — same wczytują przykład, więc działają też solo
	// (`--views=editor-details`). Macierz można zawęzić przez `--details-sims`.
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

	// Faza B — świeży stan z jednym konkretnym przykładem (reset narosłych wpisów symulacji).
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
			await waitAnyVisible(byTestId('input-editor-generate')); // panel dojrzał
			await dismissOverlay();
			await shoot('input-files');
		}

		if (want('results')) {
			await clickNav('results');
			await waitAnyVisible('svg.jsroot'); // jsroot renderuje SVG (nie canvas): <svg class="jsroot ...">
			await settle(1_500); // jsroot rysuje leniwie
			await dismissOverlay();
			await shoot('results');

			// S6: pętla estymatorów (Z3: results-estimator-tab-*). Re-find po indeksie — klik
			// przełącza zakładkę, a re-render unieważnia wcześniej pobrane referencje.
			const estimatorTabs = await driver.findElements(
				By.css('[data-testid^="results-estimator-tab-"]')
			);

			console.log(`[tour] estimator tabs: ${estimatorTabs.length}`);

			for (let i = 0; i < estimatorTabs.length; i++) {
				await dismissOverlay();
				await (await driver.findElement(byTestId(`results-estimator-tab-${i}`))).click();
				await settle(800); // jsroot przerysowuje wybraną wielkość
				await dismissOverlay();
				await shoot(`results-${i}`);
			}
		}

		if (want('about')) {
			await clickNav('about');
			await shoot('about');
		}
	}
} finally {
	if (driver) await driver.quit();

	try {
		rmSync(profileDir, { recursive: true, force: true });
	} catch (e) {
		console.warn('[tour] profile cleanup skipped:', e.message); // N4: EBUSY na Windows
	}
}
