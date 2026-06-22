# Going Live — From Mock to Real Aadhaar OTP

This is the runbook for taking the demo from its **mock provider** to a **real,
UIDAI-backed OTP flow** *once you have clearance*. It maps each step onto the
files in this repo so you know exactly what to add and where.

> Read alongside [Aadhaar_Verification_Decision_Doc.md](Aadhaar_Verification_Decision_Doc.md).
> Nothing here removes the doc's core caveat: Aadhaar auth is restricted to
> UIDAI-*notified* purposes. "Clearance" below means an aggregator has accepted
> your use case and onboarded you as a **Sub-AUA/Sub-KUA**.

---

## Phase 0 — What "clearance" actually means (do this first, off-code)

You cannot write a single real API call until these exist. None are code tasks:

1. **Pick a licensed aggregator** (Sandbox, Surepass, Setu, Cashfree). They hold
   the AUA/KUA licence; you ride on it as a Sub-AUA/Sub-KUA.
2. **Pass their use-case review.** Submit your purpose; get written approval. If
   rejected, stop — there is no compliant code path around this.
3. **Sign the agreements** (Sub-AUA/Sub-KUA contract + DPDP data-processing terms).
4. **Get sandbox credentials**: API key, client/secret or JWT, and the sandbox
   base URL + exact endpoint paths. These differ per provider — the paths in the
   decision doc (`/kyc/aadhaar/okyc/otp`) are *representative*, not a contract.
5. **Confirm your obligations** with them in writing: consent text, audit-log
   retention, whether you're allowed to store anything, masking rules.

Deliverable of Phase 0: a credentials sheet + the provider's live API docs. The
rest of this file assumes you have both.

---

## Phase 1 — Wire the real provider (the only required code change)

Everything in the app already routes through one seam:
[backend/src/provider.js](backend/src/provider.js). That's deliberate — the
routes, validation, masking, and store don't care if the OTP is real or fake.

### 1a. Add an HTTP client and config

```bash
cd backend
npm install axios
```

Add to `.env` (and document in [.env.example](backend/.env.example)):

```ini
OTP_PROVIDER=aggregator          # switch off "mock"
AGG_BASE_URL=https://api.<aggregator>.com
AGG_API_KEY=...
AGG_CLIENT_ID=...
AGG_CLIENT_SECRET=...
# whatever auth scheme the provider uses (JWT, x-api-key, OAuth client-creds…)
```

> Secrets live in `.env` only — never commit them. `.env` is already gitignored.

### 1b. Create the real provider

Add `backend/src/providers/aggregator.js`. It must expose the **same two
functions** the mock conceptually does — "send an OTP for this Aadhaar" and
"verify an OTP for this reference" — but talk to the aggregator instead:

```js
'use strict';
const axios = require('axios');

const BASE = process.env.AGG_BASE_URL;
const headers = () => ({
  'x-api-key': process.env.AGG_API_KEY,
  // + Authorization: `Bearer <jwt>` etc., per provider docs
  'Content-Type': 'application/json'
});

// Call 1 — Generate OTP. Returns the AGGREGATOR's reference_id.
async function sendOtp(aadhaarDigits) {
  const { data } = await axios.post(
    `${BASE}/kyc/aadhaar/okyc/otp`,
    { aadhaar_number: aadhaarDigits, consent: 'y', reason: 'user identity verification' },
    { headers: headers() }
  );
  // shape varies by provider — adapt these field names to their live docs
  return { referenceId: data.reference_id, message: data.message };
}

// Call 2 — Verify OTP. Returns success + (for eKYC) signed demographic data.
async function verifyOtp(referenceId, otp) {
  const { data } = await axios.post(
    `${BASE}/kyc/aadhaar/okyc/otp/verify`,
    { reference_id: referenceId, otp },
    { headers: headers() }
  );
  return { verified: data.status === 'success', kyc: data.data || null };
}

module.exports = { sendOtp, verifyOtp };
```

> ⚠️ **Do not persist** `aadhaarDigits`, `otp`, or any eKYC payload here. Pass
> them in, use them, let them go out of scope. (Doc §3.3.)

### 1c. Select the provider at startup

Turn `provider.js` into a small selector so the rest of the app imports one
thing:

```js
// backend/src/provider.js
const which = process.env.OTP_PROVIDER || 'mock';
module.exports = which === 'aggregator'
  ? require('./providers/aggregator')   // real
  : require('./providers/mock');        // existing simulator (move current code here)
```

(Keep the current mock body — just relocate it to `providers/mock.js` exposing
`sendOtp`/`verifyOtp` with the same signatures.)

---

## Phase 2 — Adjust the route logic for a real reference_id

In the mock, **we** generate the OTP and `reference_id`
([otpStore.js](backend/src/otpStore.js)). With a real provider, **the aggregator
owns both**: it generates the OTP, sends the SMS, and returns *its own*
`reference_id`. So [routes/aadhaar.js](backend/src/routes/aadhaar.js) changes:

**generate-otp:**
- Keep: consent check, `validateAadhaar()`, masking.
- Replace: instead of `store.createSession()` minting an OTP, call
  `provider.sendOtp(digits)` and store **only** `{ aggregatorReferenceId, maskedAadhaar, attempts, expiresAt }` keyed by *your own* opaque id you hand to the client. Never store the Aadhaar number; the hash-only rule still applies.
- Remove `dev_otp` from the response entirely (it doesn't exist for real).

**verify-otp:**
- Look up your session → get the `aggregatorReferenceId`.
- Call `provider.verifyOtp(aggregatorReferenceId, otp)`.
- On success, persist **only** a `verified=true` flag + masked value (+ vault
  reference token if you must keep the number — see Phase 3). Destroy the session.

Keep the attempt limit and TTL guards you already have — they protect the
aggregator endpoint from abuse too.

---

## Phase 3 — Compliance plumbing (required before real traffic)

These are non-optional with real Aadhaar data (Doc §3.3–§3.4):

| Concern            | What to add                                                                                  | Where                                  |
|--------------------|----------------------------------------------------------------------------------------------|----------------------------------------|
| **No raw storage** | Confirm the Aadhaar number never lands in any DB/log. App DB stores `verified` + masked only. | `routes/aadhaar.js`, your DB layer     |
| **Aadhaar Vault**  | *Only if* you truly must retain the number: store it in a separate encrypted vault, keep a reference token in the app DB. | new `vault.js` + KMS/HSM-backed store  |
| **Consent log**    | Persist an immutable record: timestamp, masked Aadhaar, consent=true, purpose text, user id — **not** the number or OTP. | new audit table; emit from the route   |
| **TLS + secrets**  | HTTPS only; secrets from env/secret-manager, not code.                                        | host config                            |
| **CORS lockdown**  | Restrict to your frontend origin.                                                             | [backend/server.js](backend/server.js) |
| **Rate limiting**  | Add IP/user throttling on `generate-otp` to prevent OTP-bombing.                              | `server.js` (e.g. `express-rate-limit`)|
| **DPDP basics**    | Purpose limitation, data minimisation, breach-notification process.                           | policy + code review                   |

---

## Phase 4 — Test in the sandbox

1. Set `OTP_PROVIDER=aggregator` and the **sandbox** base URL.
2. Use the aggregator's **test Aadhaar numbers** (they provide ones that return a
   fixed sandbox OTP — your own Verhoeff-valid numbers won't authenticate against
   real CIDR).
3. Walk the full flow from the React UI; confirm:
   - real `reference_id` comes back,
   - wrong OTP / expiry / attempt-limit behave,
   - no Aadhaar number or OTP appears in logs or DB,
   - consent + audit records are written.
4. Test failure modes the mock never had: aggregator timeout, 4xx/5xx, malformed
   response, "mobile not linked to Aadhaar" → show a clean fallback message.

---

## Phase 5 — Production cutover

1. Aggregator promotes you **sandbox → production** (their gate, sometimes a
   second review).
2. Swap to production credentials + base URL (env only; no code change).
3. Deploy backend + frontend (see [README.md](README.md) → *Deploying to a real
   host*), point the frontend at the live API, lock CORS.
4. Monitor: error rates, OTP delivery failures, drop-off at the OTP step (the doc
   warns stale/unlinked mobiles cause silent failures — have a support path).

---

## Quick checklist

- [ ] Aggregator selected and **use case approved in writing**
- [ ] Sub-AUA/Sub-KUA + DPDP agreements signed
- [ ] Sandbox credentials + live API docs in hand
- [ ] `providers/aggregator.js` added; `provider.js` selects by `OTP_PROVIDER`
- [ ] `routes/aadhaar.js` updated to use the aggregator's `reference_id`
- [ ] `dev_otp` / mock OTP minting fully removed from the real path
- [ ] No raw Aadhaar/OTP in any log or DB (grep your logs)
- [ ] Consent + audit logging persisted (metadata only)
- [ ] Vault + reference token (only if retention is truly required)
- [ ] CORS locked, rate limiting on, TLS enforced, secrets in a manager
- [ ] Full sandbox test incl. failure modes
- [ ] Production credentials live; monitoring + support fallback in place

> This is engineering guidance, not legal advice. Have counsel review anything
> touching Aadhaar/DPDP before launch (Doc §8).
