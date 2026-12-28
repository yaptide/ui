import { Backdrop, CircularProgress, Theme, Typography } from '@mui/material';
import { KeycloakTokenParsed } from 'keycloak-js';
import ky, { HTTPError, KyInstance } from 'ky';
import { useSnackbar } from 'notistack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useConfig } from '../config/ConfigService';
import { setRedactedValues } from '../observability';
import { createHttpTelemetry } from '../observability/httpInstrumentation';
import { RequestAuthLogin, RequestAuthLogout, RequestAuthRefresh } from '../types/RequestTypes';
import {
	ResponseAuthLogin,
	ResponseAuthRefresh,
	ResponseAuthStatus,
	ResponseRoot,
	YaptideResponse
} from '../types/ResponseTypes';
import { hasFields } from '../util/customGuards';
import useIntervalAsync from '../util/hooks/useIntervalAsync';
import { snakeToCamelCase } from '../util/Notation/Notation';
import { useDialog } from './DialogService';
import { createGenericContext, GenericContextProviderProps } from './GenericContext';
import { useKeycloakAuth } from './KeycloakAuthService';

type AuthUser = Pick<ResponseAuthStatus, 'username' | 'source'>;

const isAuthUser = (obj: unknown): obj is AuthUser => {
	return hasFields<string>(obj, 'username') && typeof obj.username === 'string';
};

const isYaptideResponse = (obj: unknown): obj is YaptideResponse => {
	return hasFields<string>(obj, 'message') && typeof obj.message === 'string';
};

const parseYaptideResponseMessage = (obj: unknown): string =>
	isYaptideResponse(obj) ? obj.message : [obj].toString();

const load = <T extends unknown = unknown>(
	key: string,
	guard: (obj: unknown) => obj is T = (obj): obj is T => true
): T | null => {
	const item = localStorage.getItem(key);

	try {
		const data = JSON.parse(`[${item}]`);
		const obj = Array.isArray(data) && data.length === 1 ? data[0] : null;

		if (guard(obj)) return obj;

		return null;
	} catch {
		return null;
	}
};

const save = (key: string, value: unknown) => {
	if (value === undefined) return;

	return localStorage.setItem(key, JSON.stringify(value));
};

const getRefreshDelay = (exp: number) => Math.max((exp - new Date().getTime()) / 3, 1000);

enum StorageKey {
	USER = 'editor.user'
}
/** Whether the backend accepts local username-and-password accounts. */
export type LocalLoginStatus = 'checking' | 'enabled' | 'disabled';

export interface AuthContext {
	user: AuthUser | null;
	isAuthorized: boolean;
	isServerReachable: boolean;
	localLoginStatus: LocalLoginStatus;
	login: (...args: RequestAuthLogin) => void;
	logout: (...args: RequestAuthLogout) => void;
	refresh: (...args: RequestAuthRefresh) => void;
	authKy: KyInstance;
}

const [useAuth, AuthContextProvider] = createGenericContext<AuthContext>();
const ignored_messages = [
	'No token provided',
	'Job with provided ID does not exist',
	'Logfiles are unavailable'
];

const Auth = ({ children }: GenericContextProviderProps) => {
	const { backendUrl, demoMode } = useConfig();
	const [user, setUser] = useState<AuthUser | null>(load(StorageKey.USER, isAuthUser));
	const userRef = useRef(user);
	const [reachInterval, setReachInterval] = useState<number>();
	const [refreshInterval, setRefreshInterval] = useState<number | undefined>(180000); // 3 minutes in ms default interval for refresh token
	const { keycloak, initialized } = useKeycloakAuth();
	const [keyCloakInterval, setKeyCloakInterval] = useState<number>();
	const [isServerReachable, setIsServerReachable] = useState<boolean | null>(null);
	const [localLoginStatus, setLocalLoginStatus] = useState<LocalLoginStatus>('checking');
	const { enqueueSnackbar } = useSnackbar();
	const { open: openRejectKeycloakUserDialog } = useDialog('rejectKeycloak');
	const { open: openRejectKeycloakRefreshUserDialog } = useDialog('rejectKeycloakRefresh');

	const isAuthorized = useMemo(() => user !== null || demoMode, [demoMode, user]);

	// names of the logged-in user never reach telemetry
	const tokenParsed = keycloak?.tokenParsed;
	useEffect(() => {
		setRedactedValues([
			user?.username,
			tokenParsed?.preferred_username,
			tokenParsed?.name,
			tokenParsed?.email
		]);
	}, [user, tokenParsed]);

	useEffect(() => {
		setReachInterval(isServerReachable ? 180000 : undefined);
	}, [isServerReachable]);

	const httpTelemetry = useMemo(
		() => createHttpTelemetry(backendUrl, { retriesEveryStatus: true }),
		[backendUrl]
	);

	const kyRef = useMemo(
		() =>
			ky.create({
				credentials: 'include',
				prefix: backendUrl,
				fetch: httpTelemetry.fetch,
				parseJson: (text: string, { response }) => {
					if (text === '' && response.ok) return text;
					const json = JSON.parse(text);

					if (typeof json === 'object' && json) return snakeToCamelCase(json, true);
					console.warn('Could not parse JSON: ', text);

					return text;
				},
				hooks: {
					beforeError: httpTelemetry.hooks.beforeError,
					afterResponse: [
						// first, so it records the response before the hook below rejects it
						...httpTelemetry.hooks.afterResponse,
						async ({ request, options, response, retryCount }) => {
							try {
								if (response?.status === 403)
									enqueueSnackbar('Please log in again.', { variant: 'warning' });

								if (response?.status > 300) {
									const message = await response
										.json()
										.then(parseYaptideResponseMessage)
										.catch(() => undefined);

									if (message && !ignored_messages.includes(message))
										enqueueSnackbar(message, {
											variant: 'error'
										});

									return await Promise.reject(response);
								}
							} catch (error) {
								const { limit, methods } = options.retry;

								if (
									retryCount < limit &&
									methods.some(method => method.toUpperCase() === request.method)
								)
									return ky.retry();

								throw error;
							}
						}
					]
				}
			}),
		[backendUrl, enqueueSnackbar, httpTelemetry]
	);

	const kyIntervalRef = useMemo(
		() =>
			kyRef.extend({
				retry: 0
			}),
		[kyRef]
	);

	useEffect(() => {
		if (demoMode) enqueueSnackbar('Demo mode enabled.', { variant: 'info' });
	}, [demoMode, enqueueSnackbar]);

	const reachServer = useCallback(() => {
		if (demoMode) return Promise.resolve(setIsServerReachable(false));

		return kyIntervalRef
			.get(``)
			.json<ResponseRoot>()
			.then(r => {
				setLocalLoginStatus(r.localUsersEnabled === false ? 'disabled' : 'enabled');

				return !!r.message;
			})
			.then(status =>
				setIsServerReachable(prev => {
					if (prev !== null && status !== prev)
						status
							? enqueueSnackbar('Server is reachable.', { variant: 'success' })
							: enqueueSnackbar('Server is unreachable.', { variant: 'error' });

					return status;
				})
			)
			.catch(() => setIsServerReachable(false));
	}, [demoMode, enqueueSnackbar, kyIntervalRef]);

	useIntervalAsync(reachServer, reachInterval);
	useEffect(() => {
		reachServer();
	}, [reachServer]);

	useEffect(() => {
		if (!demoMode && user?.source !== 'keycloak' && isServerReachable)
			setRefreshInterval(prev => (prev === undefined ? 3000 : prev));
		// 3 seconds in ms default interval for refresh when logged in with username and password
		else setRefreshInterval(undefined);
	}, [demoMode, isServerReachable, user]);

	const tokenVerification = useCallback(() => {
		const checkPlgridAccessServices: (
			token: KeycloakTokenParsed | undefined
		) => Promise<void> = token => {
			const yaptideServices = ['PLG_YAPTIDE_ACCESS'];

			const validUser = yaptideServices.every(service =>
				token?.plgridAccessServices?.includes(service)
			);

			if (validUser) return Promise.resolve();
			else
				return Promise.reject(
					`Your account does not have access to appropriate services. Services required: ${yaptideServices}`
				);
		};

		if (!initialized) {
			// keycloak authentication system not initilized (working in demo mode or keycloak not to handle authentication and authorization)
			// skipping futher checks (for example: to ask backend if the keycloak token is OK
			return;
		} else {
			// keycloak authentication is initilized, so it makes sense to check if user is authenticated in keycloak
			if (!keycloak?.authenticated) {
				// user not authenticated, forcing logout from yaptide app
				logout();

				// skipping futher checks (for example: to ask backend if the keycloak token is OK
				return;
			}
			// user authenticated, we proceed with further checks
		}

		const setNewUserFromKeycloak = (username: string, accessExp: number) => {
			setUser(prev => {
				const sameUser = prev?.username === username;

				return sameUser ? prev : { username, source: 'keycloak' };
			});
			setRefreshInterval(getRefreshDelay(accessExp));
		};

		const prepareKeycloakRefreshRejectionMessage = (err: HTTPError) => {
			if (err.response?.status === 403) {
				return 'You are not authorized to use this application.';
			}

			if (err.response?.status === undefined) {
				return "we couldn't connect to YAPTIDE backend.";
			}

			if (err.message == undefined) {
				return 'unknown error.';
			}

			return err.message;
		};

		checkPlgridAccessServices(keycloak.tokenParsed)
			.then(() => {
				const username = keycloak.tokenParsed?.preferred_username;
				kyRef
					.post(`auth/keycloak`, {
						headers: { Authorization: `Bearer ${keycloak.token}` },
						json: { username }
					})
					.json<ResponseAuthLogin>()
					.then(({ accessExp }) => setNewUserFromKeycloak(username, accessExp))
					.catch((err: HTTPError) => {
						setUser(null);
						setRefreshInterval(undefined);
						openRejectKeycloakRefreshUserDialog({
							reason: prepareKeycloakRefreshRejectionMessage(err),
							keycloakAuth: { keycloak, initialized }
						});
					});
			})
			.catch((reason: string) => {
				openRejectKeycloakUserDialog({
					reason,
					keycloakAuth: { keycloak, initialized }
				});
			});
	}, [
		initialized,
		keycloak,
		kyRef,
		openRejectKeycloakUserDialog,
		openRejectKeycloakRefreshUserDialog
	]);

	useEffect(() => {
		if (initialized && keycloak?.authenticated)
			setKeyCloakInterval(
				keycloak.tokenParsed?.exp !== undefined
					? getRefreshDelay(keycloak.tokenParsed.exp * 1000)
					: undefined
			);
		tokenVerification();
	}, [initialized, keycloak, tokenVerification]);

	const logout = useCallback(() => {
		setUser(null);
		setRefreshInterval(undefined);
		setKeyCloakInterval(undefined);

		if (initialized && keycloak?.authenticated) keycloak.logout();
		kyRef
			.delete(`auth/logout`)
			.json<YaptideResponse>()
			.catch((_: HTTPError) => {});
	}, [initialized, keycloak, kyRef]);

	const login = useCallback(
		(...[username, password]: RequestAuthLogin) => {
			kyRef
				.post(`auth/login`, {
					json: { username, password }
				})
				.json<ResponseAuthLogin>()
				.then(({ accessExp }) => {
					setUser({ username });
					setRefreshInterval(getRefreshDelay(accessExp));
					enqueueSnackbar('Logged in.', { variant: 'success' });
				})
				.catch((_: HTTPError) => {
					enqueueSnackbar('Login failed.', { variant: 'error' });
					setRefreshInterval(undefined);
					logout();
				});
		},
		[enqueueSnackbar, kyRef, logout]
	);

	const tokenRefresh = useCallback(() => {
		if (!initialized || user?.source !== 'keycloak') return Promise.resolve();

		return keycloak
			?.updateToken(300) // 5 minutes in seconds minimum remaining lifetime for token before refresh is allowed
			.then(refreshed => {
				if (refreshed) enqueueSnackbar('User token refreshed', { variant: 'success' });
			})
			.catch(reason => {});
	}, [initialized, user?.source, keycloak, enqueueSnackbar]);

	useIntervalAsync(
		tokenRefresh,
		initialized && keycloak?.authenticated ? keyCloakInterval : undefined
	);

	const refresh = useCallback(async () => {
		if (user?.source === 'keycloak' && isAuthorized) return tokenVerification();

		if (user === null) return;

		if (demoMode || !isServerReachable) {
			setRefreshInterval(undefined);
			setUser(null);

			return Promise.resolve();
		}

		try {
			const { accessExp } = await kyIntervalRef
				.get(`auth/refresh`)
				.json<ResponseAuthRefresh>();

			return setRefreshInterval(getRefreshDelay(accessExp));
		} catch (error) {
			const sessionRejected = error instanceof Response && [401, 403].includes(error.status);
			const sessionStillActive = userRef.current === user;

			if (sessionRejected && sessionStillActive) {
				setRefreshInterval(undefined);
				setUser(null);
			}
		}
	}, [demoMode, isAuthorized, isServerReachable, kyIntervalRef, tokenVerification, user]);

	const authKy = useMemo(() => kyRef, [kyRef]);

	useEffect(() => {
		userRef.current = user;
		save(StorageKey.USER, user);
	}, [user]);

	useIntervalAsync(refresh, isServerReachable && user !== null ? refreshInterval : undefined);

	return (
		<AuthContextProvider
			value={{
				user,
				isAuthorized,
				isServerReachable: Boolean(isServerReachable),
				localLoginStatus,
				login,
				logout,
				authKy,
				refresh
			}}>
			{children}
			<Backdrop
				open={initialized && !!keycloak?.authenticated && !isAuthorized}
				sx={{
					zIndex: ({ zIndex }: Theme) => zIndex.drawer + 1,
					color: '#fff'
				}}>
				<Typography variant='h1'>Waiting for verification...</Typography>
				<CircularProgress />
			</Backdrop>
		</AuthContextProvider>
	);
};

export { Auth, useAuth };
