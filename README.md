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
