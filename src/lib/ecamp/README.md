# eCamp API integration

A small, dependency-free TypeScript client for the [eCamp v3](https://ecamp3.ch)
API: OAuth 2.0 sign-in with PKCE, reading one camp period, and normalising it
into a plain data structure.

Written for [Lagerküchen-Planer](https://lagerkuechen-planer.vercel.app), but
deliberately kept free of anything app-specific so it can serve as a reference
for other tools in the eCamp ecosystem — see
[ecamp/ecamp3#9753](https://github.com/ecamp/ecamp3/issues/9753).

**This directory is MIT-licensed** (see `LICENSE`). The rest of the repository
is not.

## Status

The OAuth client follows eCamp's
[Keycloak proof of concept](https://github.com/ecamp/ecamp3/compare/devel...simfeld:ecamp3:keycloak-third-party-poc):
third-party apps are **public clients** (no client secret) with `S256` PKCE
required and the password grant disabled.

Third-party API access is not live yet, so **this code has not been run
against production eCamp**. Everything below is implemented against the PoC's
realm configuration and demo app, and covered by unit tests with an injected
`fetch`. Treat it as a starting point to verify, not as proven code.

## Modules

| File        | What it does                                             | Depends on |
| ----------- | -------------------------------------------------------- | ---------- |
| `errors.ts` | `EcampError` with machine-readable codes                 | —          |
| `oauth.ts`  | Authorization Code + PKCE, OIDC discovery, token refresh | `errors`   |
| `client.ts` | REST client: sign-in, camps, one period                  | `errors`   |
| `map.ts`    | eCamp period → this app's programme shape                | the app    |

`errors.ts`, `oauth.ts` and `client.ts` have **no dependencies beyond the
platform** — Web Crypto and `fetch`. They run in a browser, in Node and on an
edge runtime. `map.ts` is app-specific and is the one file you would replace.

## Using it

```ts
import {
	createPkcePair,
	discoverEndpoints,
	authorizationUrl,
	randomToken,
	readCallback,
	exchangeCode
} from './oauth';
import { fetchCamps, fetchPeriodData } from './client';

const config = {
	issuer: 'https://app.ecamp3.ch/keycloak/realms/ecamp',
	clientId: 'your-registered-client-id',
	redirectUri: 'https://your.app/callback'
};

// 1 — send the user to eCamp
const endpoints = await discoverEndpoints(config.issuer);
const { verifier, challenge } = await createPkcePair();
const state = randomToken();
// store `verifier` and `state` somewhere only this request can read
redirect(authorizationUrl(config, endpoints, { state, challenge }));

// 2 — they come back
const { code } = readCallback(new URL(request.url), state);
const tokens = await exchangeCode(config, endpoints, { code, verifier });

// 3 — read data
const auth = { kind: 'bearer', accessToken: tokens.accessToken } as const;
const camps = await fetchCamps('https://app.ecamp3.ch/api', auth);
const period = await fetchPeriodData('https://app.ecamp3.ch/api', auth, periodIri);
```

### Keycloak extras worth knowing

- `kc_idp_hint=pbsmidata` skips Keycloak's own login page and goes straight to
  the identity provider.
- `ui_locales=fr` sets the login page language. Keycloak's own `kc_locale` is
  **not** honoured on the first request — only `ui_locales` works from a cold
  start.

## Design decisions

**The flow runs on the server.** eCamp's demo app is a SPA that keeps the
access token in `sessionStorage`. This implementation does the code exchange
server-side and puts the result in an encrypted, `httpOnly` cookie, so the
token for somebody's camp data is never reachable from page scripts. The client
is still registered as _public_ — with PKCE, not a secret, proving that the
token request belongs to the authorisation request that started it.

**Discovery with a fallback.** Endpoints come from
`/.well-known/openid-configuration`, falling back to Keycloak's fixed paths if
that document cannot be read. The REST client resolves its resource URLs the
same way, from the API entrypoint's `_links`. A renamed collection should not
break an integration.

**Errors carry codes, not sentences.** A library that throws German prose is
useless to a French tool, and a caller cannot branch on a sentence.
`EcampError.code` is a small closed set; turning it into something a user reads
is the application's job.

**Nothing personal is read.** This client asks for schedule entries, activity
titles and category short names. It does not fetch camp collaborators or
responsible persons. The app it was written for holds no participant data at
all, so none of it is fetched in the first place.

## Testing

```
npm run test:unit -- --run src/lib/ecamp
```

Network calls take an injected `fetch`, so the tests cover the token exchange,
state validation, discovery fallbacks and token refresh without touching
eCamp. The PKCE tests assert the properties that matter: the verifier never
appears in a URL, the challenge really is `S256(verifier)`, and a mismatched
or missing state is rejected.

## Contributing back

If eCamp would find any of this useful as a sample integration, take it —
that is what it is for. Questions and corrections are welcome via
[ecamp/ecamp3#9753](https://github.com/ecamp/ecamp3/issues/9753).
