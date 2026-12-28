export interface KeycloakEnv {
	baseUrl?: string;
	realm?: string;
	clientId?: string;
}

export interface KeycloakClientConfig {
	url: string;
	realm: string;
	clientId: string;
}

export type KeycloakConfigResult =
	| { status: 'disabled' }
	| { status: 'configured'; config: KeycloakClientConfig }
	| { status: 'incomplete'; message: string };

const INCOMPLETE_CONFIG_MESSAGE =
	'Incomplete Keycloak configuration: REACT_APP_KEYCLOAK_BASE_URL requires ' +
	'REACT_APP_KEYCLOAK_REALM and REACT_APP_KEYCLOAK_CLIENT_ID.';

/** Evaluates Keycloak environment variables into an explicit configuration state. */
export function resolveKeycloakConfig(env: KeycloakEnv): KeycloakConfigResult {
	if (!env.baseUrl) return { status: 'disabled' };
	if (!env.realm) return { status: 'incomplete', message: INCOMPLETE_CONFIG_MESSAGE };
	if (!env.clientId) return { status: 'incomplete', message: INCOMPLETE_CONFIG_MESSAGE };

	return {
		status: 'configured',
		config: {
			url: `${env.baseUrl}/auth/`,
			realm: env.realm,
			clientId: env.clientId
		}
	};
}
