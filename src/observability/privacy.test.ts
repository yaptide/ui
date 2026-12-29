import {
	FILTERED,
	isTrackingDisallowedByBrowser,
	REDACTED,
	scrubText,
	scrubUrl,
	scrubValue,
	setRedactedValues,
	stripProjectValues,
	summarizeMessage
} from './privacy';

afterEach(() => setRedactedValues([]));

describe('scrubUrl', () => {
	it('drops the query string and the hash', () => {
		expect(scrubUrl('https://yaptide.example/api/jobs?job_id=1&token=abc#x')).toBe(
			'https://yaptide.example/api/jobs'
		);
		expect(scrubUrl('/auth/callback#state=s&code=c')).toBe('/auth/callback');
	});

	it('keeps a URL without a query as it is', () => {
		expect(scrubUrl('https://yaptide.example/static/js/main.js')).toBe(
			'https://yaptide.example/static/js/main.js'
		);
	});
});

describe('scrubText', () => {
	it('removes e-mail addresses', () => {
		expect(scrubText('user jan.kowalski@uj.edu.pl failed')).toBe(`user ${REDACTED} failed`);
	});

	it('removes JWTs and authorization header values', () => {
		const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJl';

		expect(scrubText(`token ${jwt}`)).toBe(`token ${FILTERED}`);
		expect(scrubText('Authorization: Bearer abc.def-123')).toBe(
			`Authorization: Bearer ${FILTERED}`
		);
	});

	it('removes Keycloak parameters and query strings from URLs in text', () => {
		expect(
			scrubText('Failed to fetch https://kc.example/realms/x?code=123&session_state=456')
		).toBe('Failed to fetch https://kc.example/realms/x');

		expect(scrubText('redirect #state=abc&code=def')).toBe(
			`redirect #state=${FILTERED}&code=${FILTERED}`
		);
	});

	it('removes secrets written as key=value outside URLs', () => {
		expect(scrubText('Conversion failed: token=abc123, password = hunter2')).toBe(
			`Conversion failed: token=${FILTERED}, password = ${FILTERED}`
		);
		// ordinary words stay
		expect(scrubText('state=RUNNING code=1')).toBe('state=RUNNING code=1');
	});

	it('removes secrets written as JSON or Python dictionary entries', () => {
		expect(
			scrubText('{"username": "x", "password": "hunter 2", "refresh_token": "abc.def"}')
		).toBe(`{"username": "x", "password": "${FILTERED}", "refresh_token": "${FILTERED}"}`);

		expect(scrubText("{'accessToken': 'abc', 'passwd': 12}")).toBe(
			`{'accessToken': '${FILTERED}', 'passwd': ${FILTERED}}`
		);
		expect(scrubText('{"state": "FAILED"}')).toBe('{"state": "FAILED"}');
	});

	it('removes values registered as personal, such as the username', () => {
		setRedactedValues(['jkowalski', undefined, null, 'ab']);

		expect(scrubText('jkowalski has no access; jkowalski logged out')).toBe(
			`${REDACTED} has no access; ${REDACTED} logged out`
		);
		// values shorter than 3 characters would blank out ordinary words
		expect(scrubText('about')).toBe('about');
	});

	it('removes registered values in any letter case', () => {
		setRedactedValues(['marta']);

		expect(scrubText('Marta, MARTA and marta')).toBe(
			`${REDACTED}, ${REDACTED} and ${REDACTED}`
		);
	});

	it('leaves the placeholders intact when a registered value is part of them', () => {
		setRedactedValues(['act', 'filter']);

		expect(scrubText('user act, mail a@b.co, token=abc')).toBe(
			`user ${REDACTED}, mail ${REDACTED}, token=${FILTERED}`
		);
	});

	it('removes registered values only as whole words', () => {
		setRedactedValues(['Max', 'Łukasz']);

		expect(scrubText('Max: Maximum call stack size exceeded')).toBe(
			`${REDACTED}: Maximum call stack size exceeded`
		);

		expect(scrubText('user_max, Łukaszowi, łukasz')).toBe(
			`user_${REDACTED}, Łukaszowi, ${REDACTED}`
		);
	});

	it('treats registered values literally, not as patterns', () => {
		setRedactedValues(['a.b*c']);

		expect(scrubText('a.b*c and axbbc')).toBe(`${REDACTED} and axbbc`);
	});
});

describe('summarizeMessage', () => {
	it('scrubs and cuts long messages', () => {
		const summary = summarizeMessage(`mail a@b.co ${'x'.repeat(5000)}`);

		expect(summary).toHaveLength(1000);
		expect(summary.startsWith(`mail ${REDACTED}`)).toBe(true);
		expect(summary.endsWith('…')).toBe(true);
	});

	it('keeps short messages as they are', () => {
		expect(summarizeMessage('Conversion failed')).toBe('Conversion failed');
	});
});

describe('stripProjectValues', () => {
	it('keeps the wording of a converter error without the quoted values', () => {
		expect(
			stripProjectValues(
				"ValueError: No scoring filter with uuid 1 in [Filter(name='Protons', rules=[{'a': 1}])]."
			)
		).toBe('ValueError: No scoring filter with uuid 1 in ….');

		expect(stripProjectValues('Unexpected solid figure type: <BoxFigure "My box">')).toBe(
			'Unexpected solid figure type: …'
		);
	});

	it('does not take an apostrophe inside a word for a quote', () => {
		expect(stripProjectValues("ValueError: Can't find filter 'Protons' in zone")).toBe(
			"ValueError: Can't find filter … in zone"
		);
	});

	it('reduces a Python traceback to its last line first', () => {
		expect(
			stripProjectValues(
				'PythonError: Traceback (most recent call last):\n  File "x.py"\nKeyError: \'Tumour\''
			)
		).toBe('PythonError: KeyError: …');
	});

	it('keeps the exception line of a traceback with a multi-line message', () => {
		expect(
			summarizeMessage(
				'Traceback (most recent call last):\n  File "x.py", line 1\n    run()\nValueError: a\nmore detail\n'
			)
		).toBe('ValueError: a');
	});

	it('takes the exception of the last traceback of chained exceptions', () => {
		expect(
			summarizeMessage(
				'PythonError: Traceback (most recent call last):\n  File "a.py"\nKeyError: x\n\nDuring handling of the above exception, another exception occurred:\n\nTraceback (most recent call last):\n  File "b.py"\nValueError: y'
			)
		).toBe('PythonError: ValueError: y');
	});
});

describe('scrubValue', () => {
	it('scrubs nested strings and filters secret-looking keys', () => {
		const value = {
			message: 'mail me at a@b.co',
			nested: [{ url: 'https://x.example/p?q=1' }],
			password: 'hunter2',
			accessToken: 'abc',
			state: 'FAILED',
			count: 3,
			pin: { passcode: 1234, tokens: ['a', 'b'] }
		};

		expect(scrubValue(value)).toEqual({
			message: `mail me at ${REDACTED}`,
			nested: [{ url: 'https://x.example/p' }],
			password: FILTERED,
			accessToken: FILTERED,
			state: 'FAILED',
			count: 3,
			pin: { passcode: FILTERED, tokens: FILTERED }
		});
	});

	it('does not modify its input or class instances', () => {
		const error = new Error('a@b.co');
		const value = { error, text: 'a@b.co' };
		const scrubbed = scrubValue(value);

		expect(value.text).toBe('a@b.co');
		expect(scrubbed.error).toBe(error);
	});
});

describe('isTrackingDisallowedByBrowser', () => {
	it.each([
		[{ globalPrivacyControl: true, doNotTrack: null }, true],
		[{ doNotTrack: '1' }, true],
		[{ doNotTrack: 'yes' }, true],
		[{ doNotTrack: '0' }, false],
		[{ doNotTrack: null }, false]
	])('%p -> %p', (nav, expected) => {
		expect(isTrackingDisallowedByBrowser(nav as Navigator)).toBe(expected);
	});
});
