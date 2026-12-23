# What connect-llm-provider is based on

This page lists the specifications, RFCs and provider documents the package follows, and
for each provider what it supports and what it doesn't. Provider documents were read in
December 2026. Providers change their APIs, so check the linked page before you rely on a
detail that isn't covered by the tests.

## Finding the code for a spec

Every piece of code written for a spec has a comment above it that starts with `Spec:` and
names the spec as in the list below, with a section number where one applies. Search for
the name to find all of it, for example `git grep "Spec: RFC 7636"`.

| Search for | Spec |
|---|---|
| `Spec: RFC 6749` | OAuth 2.0 |
| `Spec: RFC 7636` | PKCE |
| `Spec: RFC 9700` | OAuth 2.0 Security Best Current Practice |
| `Spec: RFC 9207` | Issuer identification |
| `Spec: RFC 7009` | Token revocation |
| `Spec: CIMD draft` | OAuth Client ID Metadata Document |
| `Spec: Open Agentic Web MVP 0.3` | Open Agentic Web MVP spec |
| `Spec: OpenAI chat completions API` | `GET /models`, `POST /chat/completions` |
| `Spec: Custom Elements`, `Spec: Shadow DOM` | The element itself |
| `Spec: CSS Shadow Parts` | `::part()` names |
| `Spec: Constructable stylesheets` | The shared stylesheet |
| `Spec: CSS light-dark()` | Light and dark colors, the `theme` attribute |
| `Spec: Secure contexts` | https or localhost only |
| `Spec: HTML messaging` | `postMessage` and `BroadcastChannel` |
| `Spec: RFC 9110` | `Retry-After` and status codes |
| `Spec: Web Crypto`, `Spec: RFC 8018`, `Spec: NIST SP 800-38D`, `Spec: OWASP Password Storage` | Encrypted saved keys |
| `Spec: Fetch CORS` | Requests straight from the browser |
| `Spec: Otari provider guide`, `Spec: OpenRouter OAuth PKCE`, `Spec: OpenRouter key API`, `Spec: OpenRouter models API`, `Spec: NanoGPT OAuth PKCE`, `Spec: NanoGPT models API`, `Spec: Sign in with Poe`, `Spec: Hugging Face OAuth`, `Spec: Pollinations BYOP`, `Spec: Anthropic browser access` | Each provider's own docs, linked in the tables below |
| `Spec: npm trusted publishing` | The publish workflow |

## Standards and specifications

| Source | What the package uses from it | What it doesn't use |
|---|---|---|
| [RFC 6749, OAuth 2.0](https://www.rfc-editor.org/rfc/rfc6749) | The authorization code grant (section 4.1): `response_type=code`, `client_id`, `redirect_uri`, `state`, and the code swapped at the token endpoint. Error replies (`error`, `error_description`) shown to the visitor. | Client secrets, refresh tokens, the implicit grant. Everything runs in the browser, so there is no secret to keep. |
| [RFC 7636, PKCE](https://www.rfc-editor.org/rfc/rfc7636) | `code_challenge` with `S256` only, and a fresh `code_verifier` for every sign-in, kept in `sessionStorage` (`src/pkce.js`). | The `plain` method. |
| [RFC 9700, OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9700) | PKCE for public clients, a one-time `state` checked on return, exact redirect URIs, and the code removed from the address bar right after the swap. | |
| [RFC 9207, issuer identification](https://www.rfc-editor.org/rfc/rfc9207) | Otari's reply is accepted only when its `iss` matches the region the visitor picked. | Other providers don't send `iss`. |
| [RFC 7009, token revocation](https://www.rfc-editor.org/rfc/rfc7009) | When the visitor removes a saved key, it is revoked where the provider offers this (Otari, NanoGPT). | Providers without a revocation endpoint: the visitor deletes the key in their account. |
| [OAuth Client ID Metadata Document (IETF draft)](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/) | Hugging Face accepts a URL to such a document as `client_id`; the package passes it through unchanged. | Serving the document is up to the site. |
| [Open Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) (Profile 0.3) | Section 4, pluggable inference: a visitor's key stays in the browser, is never put in a URL and goes only to the chosen router. `specChecks()` (`src/spec.js`) tests these rules on a page. Otari's region rules come from its [provider guide](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/providers/otari.md). | Server-side runners. |
| [OpenAI chat completions API](https://platform.openai.com/docs/api-reference/chat) | Every router is used as an OpenAI-compatible base URL: `GET /models` to test a key and list models, `POST /chat/completions` for the site's own calls and for the few-token check that finds which models answer. | Other endpoints (responses, embeddings, images). |
| [Custom Elements](https://html.spec.whatwg.org/multipage/custom-elements.html) and [Shadow DOM](https://dom.spec.whatwg.org/#shadow-trees) | `<connect-llm-provider>` is a custom element with an open shadow root, so its markup and styles don't mix with the page's CSS framework. | Form-associated custom elements. |
| [CSS Shadow Parts](https://www.w3.org/TR/css-shadow-parts-1/) | `part` names (`panel`, `provider-tile`, `connect-button`, …) for `::part()` styling from the page. | `exportparts`. |
| [Constructable stylesheets](https://wicg.github.io/construct-stylesheets/) | One shared stylesheet through `adoptedStyleSheets`, so a strict Content Security Policy needs no `'unsafe-inline'`. | |
| [CSS `light-dark()`](https://www.w3.org/TR/css-color-5/#light-dark) | Light and dark colors that follow `color-scheme`, set by the `theme` attribute. | |
| [Secure contexts](https://w3c.github.io/webappsec-secure-contexts/) | OAuth sign-ins are offered only on https or localhost, because PKCE needs `crypto.subtle`. | |
| [HTML messaging](https://html.spec.whatwg.org/multipage/web-messaging.html) (`postMessage`, `BroadcastChannel`) | The sign-in window hands its code back to the tab that opened it, checked against the page's own origin. Packetwraith Pay's wallet window posts the key the same way. | Cross-origin messages from any other origin. |
| [RFC 9110, HTTP semantics](https://www.rfc-editor.org/rfc/rfc9110#name-retry-after) | A 429, 500, 502, 503 or 504 marks a model busy for its `Retry-After`, given in seconds or as a date. 402 (no credit) and other errors leave a model out for an hour. | |
| [Web Cryptography API](https://www.w3.org/TR/webcrypto-2/) | Encrypted saved keys use `crypto.subtle` only: PBKDF2 to derive the key, AES-GCM to seal, a non-extractable key held in memory. | Any other cipher or key store. |
| [RFC 8018, PBKDF2](https://www.rfc-editor.org/rfc/rfc8018) and [NIST SP 800-38D, GCM](https://csrc.nist.gov/pubs/sp/800/38/d/final) | PBKDF2 with HMAC-SHA-256 and a 16-byte random salt; AES-256-GCM with a 12-byte random IV per sealed key. | |
| [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) | 600,000 PBKDF2-HMAC-SHA256 iterations by default. | |
| [Fetch standard, CORS](https://fetch.spec.whatwg.org/#http-cors-protocol) | Every request goes from the visitor's browser straight to the provider, with `credentials: "omit"`. A provider has to allow cross-origin requests for that to work. | Proxies. A site that runs its own relay passes it as `relay`, and that relay sees the key. |

## Provider icons

Each card shows the provider's own website icon, loaded from the provider's site when the
panel draws it (the package ships no logo files). The request sends no referrer, but it does
tell that site the visitor's address, and a strict Content Security Policy needs the icon
hosts in `img-src`. The `no-icons` attribute shows initials instead, and so does any icon
that can't load. Checked in December 2026:

| Provider | Icon by default | Why |
|---|---|---|
| OpenRouter | Yes | Its [brand page](https://openrouter.ai/brand) offers its logos for download, asking only that they aren't stretched, recolored or remixed. |
| Hugging Face | Yes | Its [brand page](https://huggingface.co/brand) offers its logos "to use in your projects". |
| xAI | Yes | Its [brand guidelines](https://x.ai/legal/brand-guidelines) allow its marks "only to accurately refer to us or our services", unaltered. |
| Otari, NanoGPT, Pollinations, Poe, DeepSeek, Fireworks AI, Cerebras, Packetwraith Pay | Yes | No public rules on logo use were found. The card uses the icon only to name the provider whose sign-in or key it is, the same use that OpenRouter, Hugging Face and xAI allow. Pass `icon: null` to show the initials. |
| OpenAI | No | Its [brand guidelines](https://openai.com/brand/) say "Don't use the logo without permission or outside OpenAI's terms." |
| Anthropic | No | Its logo terms cover the Sign in with Claude and linked billing buttons ([branding samples](https://platform.claude.com/docs/en/manage-claude/oauth-apps/branding-samples)), not an API key pasted into another site. |
| Google Gemini | No | Google's [guidance for API developers](https://partnermarketinghub.withgoogle.com/brands/google/use-cases/product-co-branding/) asks for plain text, and its logos need a partnership. |

A site with permission can pass its own, for example `openai({ icon: "/logos/openai.svg" })`.

## Providers that sign in with OAuth

These make a key just for the site. "Suggests" means the site can propose a value that the
visitor can still change on the provider's screen.

| Provider | Sign-in docs | Registration | Suggests a limit | Suggests an expiry | Reset period | Revokes a key | Key check |
|---|---|---|---|---|---|---|---|
| Otari (Mozilla.ai) | [Using Otari](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/providers/otari.md) | None: the client ID is the site's origin | Yes, USD | Yes | No | Yes (RFC 7009) | Model list |
| OpenRouter | [OAuth PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth); default model [`openrouter/free`](https://openrouter.ai/docs/guides/routing/routers/free-router) | None | Sent, but not listed in the docs (see below) | Sent, but not listed in the docs | Read only, from `GET /api/v1/key` | No: delete it at openrouter.ai | `GET /api/v1/key` (limit, remaining, expiry) |
| NanoGPT | [OAuth PKCE](https://docs.nano-gpt.com/api-reference/miscellaneous/oauth-pkce) | None | No: the visitor sets a daily, weekly or monthly cap on NanoGPT's screen | No | Set by the visitor there | Yes | Model list |
| Pollinations | [Bring Your Own Pollen](https://github.com/pollinations/pollinations/blob/main/BRING_YOUR_OWN_POLLEN.md) | Optional App Key | Yes, in pollen, at most 10 | Yes, in days | No | No: in the visitor's dashboard | `userinfo` |
| Poe | [Sign in with Poe](https://creator.poe.com/docs/external-applications/sign-in-with-poe) | Client ID and exact redirect URIs | No | No: the visitor picks it on Poe's screen; Poe says when it ends | No | No: at poe.com/api/keys | Model list |
| Hugging Face | [OAuth](https://huggingface.co/docs/hub/oauth), scope `inference-api` | Public OAuth app, or a Client ID Metadata Document | No | No: set by Hugging Face | No | No: in the visitor's settings | `oauth/userinfo` |
| Packetwraith Pay | No public spec; the wallet's integration contract is in `src/providers.js` | App ID registered with the wallet | No: the wallet's window sets it | No | No | No | Model list |

OpenRouter's PKCE page lists `callback_url`, `code_challenge`, `code_challenge_method`,
`key_label`, `workspace_id`, `required_workspace_id` and `state`. In practice OpenRouter
sends the visitor back to `callback_url` with `code` added to that URL's own query and no
top-level `state`, so the package puts the state inside `callback_url` and sends no
top-level `state`. A reply that still comes back with no state is matched to the sign-in
this tab or window holds (`replyMayLackState`); PKCE still ties the code to that sign-in. The package also sends
`limit` and `expiration`, which OpenRouter's screen has shown, but which that page doesn't
list. Check them on a real sign-in. Key tags and the limit reset period can only be set
through OpenRouter's management API, which needs a server key, so the package only reads
the reset period.

Model lists: the panel reads each provider's `GET /models`. OpenRouter's
[model list](https://openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties)
gives `architecture.output_modalities` and prices, so picture models are left out and free
ones are tried first. NanoGPT's [model list](https://docs.nano-gpt.com/api-reference/endpoint/models)
marks paused models `available: false`, and those are left out. Neither list says whether
the visitor's key may use a model, so the panel asks each model it lists for a few tokens.

## Providers that take a pasted key

These have no sign-in for websites, so the visitor makes an API key on the provider's
site and pastes it. The panel checks it with `GET /models` before it saves it
(`connectWithKey()` in `src/connect.js`). The key is an account key with whatever limits the
visitor set on it there; the site can't suggest any.

The last column says whether the provider's API answers a web page (CORS).

| Provider | API docs | Base URL | From a web page |
|---|---|---|---|
| OpenAI | [API reference](https://platform.openai.com/docs/api-reference/chat) | `https://api.openai.com/v1` | Yes. Users reported short outages of the CORS headers in [October 2025](https://community.openai.com/t/chat-completions-api-endpoint-down-blocked-any-web-browser-request/1362527) and [January 2026](https://community.openai.com/t/has-the-cors-policy-changed-responses-api/1372791), both fixed the same day. |
| Anthropic | [OpenAI SDK compatibility](https://platform.claude.com/docs/en/api/openai-sdk) | `https://api.anthropic.com/v1` | Yes, with the `anthropic-dangerous-direct-browser-access: true` header ([announcement, August 2024](https://simonwillison.net/2024/Aug/23/anthropic-dangerous-direct-browser-access/)). The package sends it. Not checked on the compatibility endpoint itself. |
| Google Gemini | [OpenAI compatibility](https://ai.google.dev/gemini-api/docs/openai) | `https://generativelanguage.googleapis.com/v1beta/openai` | Not documented. A [forum thread](https://discuss.ai.google.dev/t/gemini-api-cors-error-with-openai-compatability/58619) reports CORS errors with the OpenAI SDK's extra headers, and success without them, as this package sends. |
| xAI | [API docs](https://docs.grok.com/developers/rest-api-reference/management/auth.md) | `https://api.x.ai/v1` | Yes, per a [July 2025 report](https://blog.kowalczyk.info/til-calling-grok-openai-anthropic-google-openrouter-api-from-the-browser.html). Not documented by xAI. |
| DeepSeek | [API docs](https://api-docs.deepseek.com/) | `https://api.deepseek.com/v1` | Not documented. |
| Fireworks AI | [Quickstart](https://docs.fireworks.ai/getting-started/quickstart) | `https://api.fireworks.ai/inference/v1` | Not documented. |
| Cerebras | [Inference docs](https://inference-docs.cerebras.ai/quickstart) | `https://api.cerebras.ai/v1` | Not documented. |

"Not documented" means the provider says nothing either way, and nobody has checked it from
this repository. If the provider refuses the page, the panel says it couldn't reach the
provider and saves nothing.

## Left out because they refuse web pages

Mistral, Groq and Together AI take API keys only, and their APIs don't answer requests from
another site's page (no CORS), so a key for them can't be used by this browser-only
component. Sources: [Mistral](https://apistatuscheck.com/blog/mistral-api-cors-error),
[Groq](https://apistatuscheck.com/blog/groq-api-cors-error) and
[Together AI](https://apistatuscheck.com/blog/together-ai-api-cors-error), third-party
write-ups; none of the three documents it either way. A site with its own server can still
offer one through `keyProvider({ ..., browser: false, relay })`, where the relay sees the key.

## Checked and not added as a sign-in

The guide's ["Checked and not added"](guide.md#checked-and-not-added) table lists the providers whose OAuth doesn't fit a
browser-only component (OpenAI, Anthropic, Google, Mistral, Groq, DeepSeek, xAI, Vercel AI
Gateway, Chutes, Kilo), with a link to each one's docs.

## npm publishing

The workflows follow npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers) docs.
