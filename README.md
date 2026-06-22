# Aadhaar OTP Verification — Basic Implementation (Mock)

A minimal, self-contained implementation of the Aadhaar OTP flow described in
[Aadhaar_Verification_Decision_Doc.md](Aadhaar_Verification_Decision_Doc.md) §2:

> enter Aadhaar number → OTP to registered mobile → enter OTP → verified

**Important:** Per that document, you **cannot** legally call UIDAI without an
AUA/KUA licence via a licensed aggregator (Sandbox, Surepass, Setu…) and a
UIDAI-*notified* use case. So this project ships a **mock provider** that
simulates the two API calls locally. The boundary lives in
[backend/src/provider.js](backend/src/provider.js) — swap it for a real
aggregator client when/if you are eligible. The rest of the app already follows
the doc's data rules:

- 12-digit + **Verhoeff checksum** validation before any "send"
- **Consent** is mandatory and logged (metadata only)
- The raw Aadhaar number is **never stored** (only a SHA-256 hash + masked form)
- OTP is short-lived, single-use, attempt-limited, never persisted
- Display is **masked** to the last 4 digits

---

## Where things run (URLs)

Both apps run **locally** — nothing is deployed to a public host yet (see
[Deploying to a real host](#deploying-to-a-real-host) for that). When you start
them with the commands below:

| Service  | Stack            | Local URL                                              | Notes                                              |
|----------|------------------|--------------------------------------------------------|----------------------------------------------------|
| Backend  | Node 14 + Express| **http://localhost:4000**                              | REST API; port set by `PORT` in `.env`             |
| Frontend | React (CRA)      | **http://localhost:3000**                              | Dev server; proxies `/api/*` → backend on `:4000`  |

The frontend reaches the backend through the CRA dev-server **proxy** configured
in [frontend/package.json](frontend/package.json) (`"proxy": "http://localhost:4000"`),
so you call `/api/...` from the browser and never hardcode the backend host in
local dev.

---

## Requirements
- Node.js **14.17.2** (project pinned to versions compatible with it)

## 1. Backend (Node + Express) — http://localhost:4000
```bash
cd backend
npm install
cp .env.example .env   # MOCK_EXPOSE_OTP=true shows the OTP for local testing
npm start
```

Source: [server.js](backend/server.js) ·
[routes/aadhaar.js](backend/src/routes/aadhaar.js) ·
[aadhaar.js](backend/src/aadhaar.js) ·
[otpStore.js](backend/src/otpStore.js) ·
[provider.js](backend/src/provider.js) ·
config: [.env.example](backend/.env.example)

| Method | Endpoint                       | Body                                          | URL                                              |
|--------|--------------------------------|-----------------------------------------------|--------------------------------------------------|
| GET    | `/api/health`                  | —                                             | http://localhost:4000/api/health                 |
| POST   | `/api/aadhaar/generate-otp`    | `{ "aadhaar_number": "...", "consent": true }`| http://localhost:4000/api/aadhaar/generate-otp   |
| POST   | `/api/aadhaar/verify-otp`      | `{ "reference_id": "...", "otp": "123456" }`  | http://localhost:4000/api/aadhaar/verify-otp     |

## 2. Frontend (React) — http://localhost:3000
```bash
cd frontend
npm install
npm start              # opens http://localhost:3000
```

Source: [App.js](frontend/src/App.js) ·
[api.js](frontend/src/api.js) ·
[AadhaarStep.js](frontend/src/components/AadhaarStep.js) ·
[OtpStep.js](frontend/src/components/OtpStep.js) ·
[SuccessStep.js](frontend/src/components/SuccessStep.js) ·
[styles.css](frontend/src/styles.css)

> Start the backend **first** — the frontend proxies API calls to it.

---

## What makes an Aadhaar number "valid"?

A number passes our check ([backend/src/aadhaar.js](backend/src/aadhaar.js)) only
if **all** of these hold. (The React form only checks the 12-digit length to
enable the button; the full validation below is enforced on the backend, which is
the source of truth.)

1. **Exactly 12 digits.** Spaces are stripped first (`1234 5678 9012` → `123456789012`);
   anything non-numeric or not 12 long is rejected.
2. **First digit is 2–9.** By UIDAI's scheme the leading digit cannot be `0` or
   `1` (the usable range starts at 2).
3. **Last digit is a valid Verhoeff checksum** of the first 11 digits.

This is a **format/checksum** check only — it proves the number is *well-formed*,
not that it's a *real, issued* Aadhaar. Real existence can only be confirmed by an
actual UIDAI authentication (the OTP step, via a licensed aggregator).

### The Verhoeff checksum (digit 12)
UIDAI uses the [Verhoeff algorithm](https://en.wikipedia.org/wiki/Verhoeff_algorithm)
for the 12th (check) digit. It's a checksum designed to catch the most common
human entry errors — single-digit typos and adjacent transpositions (e.g. typing
`...32...` instead of `...23...`) — which a simple sum-based check would miss.

How it works in the code:
- Three lookup tables — `d` (multiplication, based on the dihedral group D₅),
  `p` (permutation), and `inv` (inverse) — encode the algorithm.
- **To validate:** run all 12 digits (reversed) through `d`/`p`; the result must
  be `0`. That's the `verhoeffValid()` function.
- **To generate** a number's check digit: run the first 11 digits through the
  same tables and take `inv[c]` — this is how the test numbers below were made.

Because the checksum is enforced, a random 12-digit string will almost always be
rejected — only ~1 in 10 random numbers carry a correct check digit.

## Test Aadhaar numbers (Verhoeff-valid)
Valid examples for testing (these satisfy all three rules above):
- `2341 2341 2346`
- `4567 4567 4566`
- `9876 5432 1096`

(Or generate your own — any number whose last digit is a correct Verhoeff check
over the first 11 and that doesn't start with 0/1.)

With `MOCK_EXPOSE_OTP=true`, the OTP is shown in the UI's dev banner and printed
to the backend console, so no real SMS is needed.

---

## Deploying to a real host

The two apps deploy independently. Typical free/low-cost combo:

| Part     | Suggested host                          | What to set                                                                 |
|----------|-----------------------------------------|-----------------------------------------------------------------------------|
| Backend  | Render / Railway / Fly.io / a VM        | Start command `npm start`; env vars from `.env.example`; note the public URL |
| Frontend | Vercel / Netlify / GitHub Pages         | Build `npm run build`, publish `frontend/build`                              |

Two wiring changes are needed once they're on different domains (the dev proxy
only works locally):

1. **Point the frontend at the deployed API.** Replace the `/api` calls in
   [frontend/src/api.js](frontend/src/api.js) with a base URL, e.g.
   `const API = process.env.REACT_APP_API_URL || ''`, then call `${API}/api/...`.
   Set `REACT_APP_API_URL=https://your-backend.example.com` in the host's build
   env. (The `package.json` `proxy` field is ignored in production builds.)
2. **Restrict CORS on the backend.** [server.js](backend/server.js) currently
   uses `cors()` (open). Lock it to your frontend origin, e.g.
   `cors({ origin: 'https://your-frontend.example.com' })`.

After deploying, fill in the actual URLs here:

| Service  | Deployed URL            |
|----------|-------------------------|
| Backend  | _not deployed yet_      |
| Frontend | _not deployed yet_      |

> Reminder: this is a **mock** and never contacts UIDAI. Do not put it in front
> of users as real Aadhaar verification. Before any real deployment, implement a
> licensed-aggregator provider (below) and complete the legal/compliance steps in
> the decision doc (§3.3–§3.4, §7).

---

## Going real (later)
If/when you get clearance, the full step-by-step runbook is in
**[Next-steps.md](next-steps.md)** — what to add, where, and how to make the live
flow work. In short, implement a provider in
[backend/src/provider.js](backend/src/provider.js) that:
1. POSTs to `<aggregator>/kyc/aadhaar/okyc/otp` → returns their `reference_id`
2. POSTs `reference_id` + `otp` to `.../otp/verify`
3. Never persists the Aadhaar number or OTP; stores only a verified flag +
   vault reference token (doc §3.3–§3.4).
