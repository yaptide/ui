import { Builder, By, Key, until, WebDriver, WebElement } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome';

// NOTE: like the other selenium suites in this repository, this test requires the dev server to be
// running on http://localhost:3000. It cannot run without a live application.
describe('View menu - Export view as PNG', () => {
	let driver: WebDriver;

	const DIALOG_TITLE_ID = 'export-view-as-png-dialog-title';
	const DIALOG_CONTENT_ID = 'export-view-as-png-dialog-content';

	beforeAll(async () => {
		driver = await new Builder()
			.forBrowser('chrome')
			.setChromeOptions(
				new chrome.Options().addArguments(
					'--window-size=1920,1080',
					'--headless=new',
					'--no-sandbox',
					'--enable-unsafe-swiftshader',
					'--use-gl=angle',
					'--use-angle=swiftshader'
				) as chrome.Options
			)
			.build();
	}, 30_000);

	afterAll(async () => {
		await driver.quit();
	}, 30_000);

	/**
	 * Opens the "Export view as PNG" dialog through the UI and returns it.
	 * Shared by every case below so the navigation steps are not duplicated.
	 */
	async function openExportDialog(driver: WebDriver): Promise<WebElement> {
		await driver.get('http://localhost:3000');

		// Open the Editor screen
		await driver.wait(until.elementLocated(By.xpath("//div[@aria-label = 'Editor']")), 10_000);
		const editorButton = await driver.findElement(By.xpath("//div[@aria-label = 'Editor']"));
		await driver.wait(until.elementIsEnabled(editorButton), 10_000);
		await editorButton.click();

		// View > Export view as PNG…
		const viewMenuButton = await driver.wait(
			until.elementLocated(By.xpath("//button[@data-testid = 'menu-view']")),
			10_000
		);
		await viewMenuButton.click();

		const exportOption = await driver.wait(
			until.elementLocated(By.xpath("//li[@data-testid = 'export-image']")),
			10_000
		);
		await driver.wait(until.elementIsVisible(exportOption), 10_000);
		await exportOption.click();

		const dialog = await driver.wait(
			until.elementLocated(
				By.xpath(
					`//div[(@role = 'dialog' or @role = 'alertdialog') and @aria-labelledby = '${DIALOG_TITLE_ID}' and @aria-describedby = '${DIALOG_CONTENT_ID}']`
				)
			),
			10_000
		);
		await driver.wait(until.elementIsVisible(dialog), 10_000);

		return dialog;
	}

	test('opens the dialog and exports the active view as PNG', async () => {
		const dialog = await openExportDialog(driver);

		// The dialog is inserted into the DOM before its enter transition finishes, so wait for the
		// title text to actually render instead of reading it immediately (avoids an empty getText()).
		const titleElement = await dialog.findElement(By.id(DIALOG_TITLE_ID));

		await driver.wait(until.elementTextIs(titleElement, 'Export view as PNG'), 10_000);
		expect(await titleElement.getText()).toBe('Export view as PNG');

		// Default file name follows yaptide-<view>-<YYYYMMDD-HHmmss>.png
		const fileNameInput = await dialog.findElement(
			By.xpath(".//fieldset[.//*[contains(text(), 'File name')]]/preceding-sibling::input")
		);
		expect(await fileNameInput.getAttribute('value')).toMatch(/^yaptide-3d-\d{8}-\d{6}\.png$/);

		await dialog.findElement(By.xpath(".//button[contains(text(),'Download')]")).click();

		// The success notification confirms the export ran end to end. The actual file download is
		// verified manually to avoid download-directory flakiness.
		await driver.wait(
			until.elementLocated(By.xpath("//*[contains(text(), 'View exported as PNG.')]")),
			15_000
		);

		// The notification alone does not prove an image was produced, so exercise the export
		// pipeline directly through the editor global and assert it returns a real, non-empty bitmap.
		const exportedSize = await driver.executeScript<{ width: number; height: number }>(
			"return window.YAPTIDE_EDITOR.viewManager.exportViewImage('active')" +
				'.then(result => ({ width: result.width, height: result.height }));'
		);
		expect(exportedSize.width).toBeGreaterThan(0);
		expect(exportedSize.height).toBeGreaterThan(0);
	}, 60_000);

	test('pressing Enter in the file name field exports without reloading the page', async () => {
		const dialog = await openExportDialog(driver);

		const fileNameInput = await dialog.findElement(
			By.xpath(".//fieldset[.//*[contains(text(), 'File name')]]/preceding-sibling::input")
		);

		// A marker that would be lost on a full page reload: pressing Enter must not implicitly
		// submit the form (no reload) but must still run the export.
		await driver.executeScript('window.__exportEnterMarker = true;');

		await fileNameInput.click();
		await fileNameInput.sendKeys(Key.ENTER);

		await driver.wait(
			until.elementLocated(By.xpath("//*[contains(text(), 'View exported as PNG.')]")),
			15_000
		);

		expect(
			await driver.executeScript<boolean>('return window.__exportEnterMarker === true;')
		).toBe(true);
		expect(await driver.getCurrentUrl()).not.toContain('?');
	}, 60_000);

	test('defaults to object-only export and disables the grid/helpers switches', async () => {
		const dialog = await openExportDialog(driver);

		const labelByText = (text: string) =>
			dialog.findElement(By.xpath(`.//label[.//*[contains(text(), '${text}')]]`));

		const checkboxInputByLabel = async (text: string) =>
			(await labelByText(text)).findElement(By.css("input[type='checkbox']"));

		const objectOnly = await checkboxInputByLabel('Only simulation geometry');
		const grid = await checkboxInputByLabel('Include grid');
		const helpers = await checkboxInputByLabel('Include helper objects');

		// Object-only is the base export, so the grid/helpers switches start disabled.
		expect(await objectOnly.isSelected()).toBe(true);
		expect(await grid.isEnabled()).toBe(false);
		expect(await helpers.isEnabled()).toBe(false);

		// Turning it off makes the grid/helpers switches available again.
		await (await labelByText('Only simulation geometry')).click();
		await driver.wait(async () => await grid.isEnabled(), 5_000);
		expect(await helpers.isEnabled()).toBe(true);
	}, 60_000);
});
