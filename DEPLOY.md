# Deploy checklist

Stub from P2-12. P2-11 writes the rest (secrets, D1, Stripe live switch, Web Store).

## Manual checks (not automated)

- [ ] **Google sign-in** works end to end on the deployed API: click "Continue with Google" in the
      extension, finish Google's consent, land signed in. `pnpm e2e` can't cover this (Google
      blocks automated sign-in); it signs in through `/auth/dev` instead.

## After every deploy

```
pnpm e2e:smoke                                          # https://api.tlda.app; override with E2E_SMOKE_BASE_URL
```

## Stripe e2e

`pnpm e2e` includes a real Stripe test-mode purchase (`purchase.spec.ts`). It needs `wrangler dev` on
:8787 with Stripe test keys and `stripe listen --forward-to localhost:8787/v1/webhooks/stripe`.
Without them it skips with the reason. Set `E2E_REQUIRE_STRIPE=1` to make those skips fail instead
(use it before a release so a skipped purchase test can't pass unnoticed).
