import { CONSENT_STORAGE_KEY, getConsent, setConsent, subscribeConsent } from './consent';

afterEach(() => {
	jest.restoreAllMocks();
	setConsent('unset');
});

describe('consent', () => {
	it('starts undecided and remembers the choice in localStorage', () => {
		expect(getConsent()).toBe('unset');

		setConsent('granted');

		expect(getConsent()).toBe('granted');
		expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('granted');

		setConsent('unset');

		expect(window.localStorage.getItem(CONSENT_STORAGE_KEY)).toBeNull();
	});

	it('ignores unknown stored values', () => {
		window.localStorage.setItem(CONSENT_STORAGE_KEY, 'maybe');

		expect(getConsent()).toBe('unset');
	});

	it('notifies subscribers until they unsubscribe', () => {
		const listener = jest.fn();
		const unsubscribe = subscribeConsent(listener);

		setConsent('denied');

		expect(listener).toHaveBeenCalledWith('denied');

		unsubscribe();
		setConsent('granted');

		expect(listener).toHaveBeenCalledTimes(1);
	});

	it('keeps the choice for this page load when storage is blocked', () => {
		jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});

		jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});

		setConsent('denied');

		expect(getConsent()).toBe('denied');
	});

	it('follows a choice made in another tab', () => {
		const listener = jest.fn();
		const unsubscribe = subscribeConsent(listener);

		window.localStorage.setItem(CONSENT_STORAGE_KEY, 'granted');
		window.dispatchEvent(new StorageEvent('storage', { key: CONSENT_STORAGE_KEY }));

		expect(listener).toHaveBeenCalledWith('granted');

		window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));

		expect(listener).toHaveBeenCalledTimes(1);

		unsubscribe();
	});
});
