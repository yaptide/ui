# yaptide web interface

## User Documentation
 - [User documentation](https://yaptide.github.io/docs/) - guide for users

## For users

The development demo version is unstable, without many features and with a lot of bugs.
It is released automatically after every commit to the main branch of this repository and is available for testing here:
<https://yaptide.github.io/web_dev/>

The stable demo version is available at <https://yaptide.github.io/>

## For developers

[Developer documentation](https://yaptide.github.io/for_developers/frontend/)

### Login methods

YAPTIDE supports **local login** (username and password checked by the backend) and **SSO login** (Keycloak / PLGrid). See the [authentication flows guide](https://yaptide.github.io/for_developers/frontend/auth-flows/) for details.

| Setup | Frontend (`ui/.env`) | Backend | Login screen |
| --- | --- | --- | --- |
| Local development | nothing | `ENABLE_LOCAL_USERS=true` | username/password form |
| Production (PLGrid) | `REACT_APP_KEYCLOAK_BASE_URL`, `_REALM`, `_CLIENT_ID` | `KEYCLOAK_BASE_URL`, `KEYCLOAK_REALM`, `CERT_AUTH_URL`; `ENABLE_LOCAL_USERS` unset | "Connect with PLGrid" only |
| Staging / debugging | same as production | same as production, plus `ENABLE_LOCAL_USERS=true` | PLGrid button plus "Log in with username and password" link |
| Local Slurm + Keycloak | `REACT_APP_KEYCLOAK_BASE_URL=http://127.0.0.1:8080`, `_REALM=yaptide`, `_CLIENT_ID=yaptide-app` | `KEYCLOAK_BASE_URL=http://127.0.0.1:8080`, … | "Connect with PLGrid" |
| Demo | `REACT_APP_TARGET=demo` | none | no login |

For the git blame configuration to work correctly, it is necessary to set the following configuration:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

## Observability

The app records errors, logs, metrics (Web Vitals, conversion and loading times, HTTP errors, simulation outcomes) and spans through `src/observability`. Code calls `captureError`, `log`, `recordMetric`, `measure` and `startTimer` from there, never a vendor SDK.

- **Always on, local only.** Everything is kept in an in-memory buffer of the current page load. It leaves the browser only when the user exports it.
- **Remote reporting is optional.** Set a DSN of a Sentry-compatible server, for example self-hosted [GlitchTip](https://glitchtip.com/) or Sentry, at build time. Without a DSN the app sends nothing and does not download the SDK. Backend request times are sent only for failed requests and those that took 1 s or more; the others stay in the browser.
- **Opt-in.** With a DSN, the app asks the user once and sends reports only after they agree. A choice made in one tab applies to all tabs. It does not ask when the browser sends Global Privacy Control or Do Not Track.
- **Scrubbed.** Reports carry no user data, cookies, headers other than the browser's user agent (to tell browser-specific errors apart) or project content, and no console output or clicked elements. Query strings are removed from the URLs the app knows about (page, requests, breadcrumbs) and from full URLs in messages; in relative paths quoted in messages only secret parameters, such as tokens, are removed. E-mails, tokens and the username are removed from messages, and messages are cut to 1000 characters. Converter and Geant4 errors are sent with only their exception type, such as `ValueError`, because their messages can name parts of the project; the full message stays in the browser.
- **IP addresses.** The browser's IP address reaches the server with every request. Turn off IP storage in the server: in GlitchTip and Sentry, enable *Prevent Storing of IP Addresses* (or *Data Scrubber* and *Use Default Scrubbers*) in the project settings.

| Variable | Default | Meaning |
| --- | --- | --- |
| `REACT_APP_SENTRY_DSN` | empty | DSN of the GlitchTip/Sentry project; empty turns remote reporting off |
| `REACT_APP_TELEMETRY_ENVIRONMENT` | `<demo\|full>-<deployment>` | environment shown in reports |
| `REACT_APP_TELEMETRY_TRACES_SAMPLE_RATE` | `0.1` | share of sessions that record performance traces |
| `REACT_APP_TELEMETRY_TRACE_PROPAGATION_TARGETS` | empty | comma-separated URL prefixes that get the `sentry-trace` and `baggage` headers |

Trace headers are not sent to the backend by default, because its CORS configuration allows only `Content-Type` and `Authorization`. Add the backend URL to `REACT_APP_TELEMETRY_TRACE_PROPAGATION_TARGETS` only after you allow `sentry-trace` and `baggage` there.

The Docker image takes these settings as build arguments without the `REACT_APP_` prefix: `SENTRY_DSN`, `TELEMETRY_ENVIRONMENT`, `TELEMETRY_TRACES_SAMPLE_RATE` and `TELEMETRY_TRACE_PROPAGATION_TARGETS` (for example `docker build --build-arg SENTRY_DSN=...`). The official deployments, GitHub Pages and the Docker images built by the GitHub workflows, are built without a DSN, so they send nothing; remote reporting is only prepared for later use. To try it, run the app with a DSN of a local GlitchTip, for example `REACT_APP_SENTRY_DSN=... npm start`.
