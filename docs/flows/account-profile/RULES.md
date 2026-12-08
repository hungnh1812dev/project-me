# Account profile: rules

Part of the [project spec](../../../SPEC.md). Flow `account-profile`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. An account changes only its own avatar: the account comes from the session, never from the request (AP-1).
2. The avatar is a reference to a live File Library image, checked on the server at every change; cms-api never stores a URL or file sent by the client for it (AP-1).
3. An image in use as an avatar is not deleted (AP-2).
4. The avatar image is decorative where the button around it already has an accessible name; a missing or broken image falls back to the initials (AP-4, AP-5).

## Must never

1. Link from the web account menu to cms-admin (WEB-12).
2. Add a Content Security Policy source for the avatar; it loads only from the media image origins of media MU-15, and the BFF sends `null` for any other (AP-6, Q-AP4).

## Also follows

- [global/RULES.md](../../global/RULES.md): boundaries, design tokens and themes (D23), form inputs.
- [apps/cms-api/RULES.md](../../apps/cms-api/RULES.md): field-level reads and writes (D3), sessions (D9).
- [apps/cms-admin/RULES.md](../../apps/cms-admin/RULES.md) and [apps/web/RULES.md](../../apps/web/RULES.md): text from the copy module or the CMS, the web BFF (D21).
- [media](../media/RULES.md): media in use.
