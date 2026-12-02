import type { KeycloakEnv } from './keycloakConfig';
import { resolveKeycloakConfig } from './keycloakConfig';

describe('resolveKeycloakConfig', () => {
	const env = (overrides: Partial<KeycloakEnv> = {}): KeycloakEnv => ({
		baseUrl: 'https://keycloak.example.com',
		realm: 'yaptide',
		clientId: 'yaptide-app',
		...overrides
	});

	it('returns configured client settings when all variables are provided', () => {
		expect(resolveKeycloakConfig(env())).toEqual({
			status: 'configured',
			config: {
				url: 'https://keycloak.example.com/auth/',
				realm: 'yaptide',
				clientId: 'yaptide-app'
			}
		});
	});

	it('returns disabled when baseUrl is missing', () => {
		expect(resolveKeycloakConfig(env({ baseUrl: undefined }))).toEqual({
			status: 'disabled'
		});
	});

	it('returns disabled when all variables are missing', () => {
		expect(resolveKeycloakConfig({})).toEqual({
			status: 'disabled'
		});
	});

	it('returns incomplete when realm is missing', () => {
		expect(resolveKeycloakConfig(env({ realm: undefined }))).toMatchObject({
			status: 'incomplete'
		});
	});

	it('returns incomplete when clientId is missing', () => {
		expect(resolveKeycloakConfig(env({ clientId: undefined }))).toMatchObject({
			status: 'incomplete'
		});
	});

	it('returns incomplete when both realm and clientId are missing', () => {
		expect(resolveKeycloakConfig(env({ realm: undefined, clientId: undefined }))).toMatchObject(
			{
				status: 'incomplete'
			}
		);
	});
});
