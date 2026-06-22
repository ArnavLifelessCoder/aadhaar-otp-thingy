# User Verification for Course-Content Protection — Aadhaar OTP vs. Alternatives

**Type:** Architecture / decision document
**Author context:** Platform with paid course content; goal is to stop content theft / unauthorised access
**Status:** Recommendation — *do not* build on Aadhaar; use the layered stack in §6
**Date:** June 2026

---

## 1. TL;DR

The proposed flow — *user enters Aadhaar number → OTP to the Aadhaar-registered mobile → user enters OTP → verified* — is technically well-understood and maps cleanly onto two API calls. But it is the **wrong tool for this problem**, for two independent reasons:

1. **Eligibility.** You cannot connect to UIDAI directly without an AUA/KUA licence (audits, HSM, ASA connectivity, legal agreements). The practical route is via a licensed **Sub-AUA/Sub-KUA aggregator** — and aggregators only onboard use cases that fall under UIDAI's *notified purposes* (KYC for regulated entities, government benefit delivery, etc.). "Verify users so course content isn't stolen" is an anti-piracy login gate, which is **not a notified purpose**. You will most likely be rejected at onboarding.
2. **It doesn't solve the problem.** Aadhaar verifies *who someone is, once*. It does nothing to stop a verified user from screen-recording videos, downloading PDFs, or sharing a login. Your real threats are **account sharing** and **content ripping**, which need session/device controls and DRM — not identity proofing.

On top of that, storing/handling Aadhaar numbers triggers heavy obligations (Aadhaar Vault, encryption, masking, DPDP Act 2023). You'd take on serious legal liability for a goal Aadhaar doesn't even address.

**Recommendation:** Use **mobile OTP + device binding + concurrent-session limits + DRM/forensic watermarking** (§6). Ships in days, zero UIDAI compliance burden, and actually targets the threat.

---

## 2. The proposed flow (as requested)

```mermaid
flowchart TD
    A[User enters 12-digit Aadhaar number] --> B[Platform backend calls Generate-OTP]
    B --> C[UIDAI sends OTP to Aadhaar-registered mobile]
    C --> D[User enters OTP]
    D --> E[Platform backend calls Verify-OTP with reference_id + OTP]
    E --> F{Valid?}
    F -- Yes --> G[Mark user as verified / unlock content]
    F -- No --> H[Reject / retry]
```

This is correct in shape. The complication is everything *around* it — who is allowed to make calls B and E, and what you're legally obliged to do with the data that comes back.

---

## 3. How integration would actually work (if you had a permitted use case)

### 3.1 The ecosystem you're plugging into

You never talk to UIDAI's database (CIDR) directly. The chain is:

```mermaid
flowchart LR
    P[Your platform] --> SA[Sub-AUA layer<br/>you, contractually]
    SA --> AGG[Aggregator / AUA-KUA<br/>Sandbox, Surepass, Setu, Cashfree]
    AGG --> ASA[ASA<br/>Authentication Service Agency]
    ASA --> CIDR[(UIDAI CIDR)]
```

| Role | Full form | What it does |
|------|-----------|--------------|
| **AUA** | Authentication User Agency | Licensed to perform Aadhaar authentication (yes/no answer only) |
| **KUA** | KYC User Agency | Licensed to fetch eKYC demographic data (name, DOB, address, photo) after auth |
| **ASA** | Authentication Service Agency | Holds the secure pipe to CIDR; AUAs route through it |
| **Sub-AUA / Sub-KUA** | — | Rides on an existing AUA/KUA's licence. **This is the only realistic path for a non-regulated platform.** |

**Direct AUA/KUA registration is impractical here:** infrastructure audits, HSM-based signing/encryption, Aadhaar Vault, ongoing compliance, and onboarding through UIDAI's pre-production → production gate. This is built for banks/NBFCs/telcos, not e-learning.

### 3.2 The aggregator API flow (realistic shape)

Via an aggregator like Sandbox, the two calls are:

**Call 1 — Generate OTP**
```http
POST https://api.<aggregator>/kyc/aadhaar/okyc/otp
Authorization: <JWT>
x-api-key: <key>
Content-Type: application/json

{
  "aadhaar_number": "XXXXXXXXXXXX",
  "consent": "y",
  "reason": "<stated purpose>"
}
```
Response → returns a `reference_id` and "OTP sent" message.

**Call 2 — Verify OTP**
```http
POST https://api.<aggregator>/kyc/aadhaar/okyc/otp/verify
{
  "reference_id": "1234567",
  "otp": "######"
}
```
Response → success/failure, plus (for KUA/eKYC) signed demographic data: name, DOB, gender, masked address, photo.

> Note the explicit **`consent`** field. It is mandatory and legally meaningful — you must capture, display, and log user consent for every transaction.

### 3.3 Tech stack / obligations you take on

| Concern | Requirement |
|---------|-------------|
| Transport | TLS everywhere; signed requests |
| Key handling (direct AUA) | HSM for signing & encryption, PID block encryption with UIDAI public key |
| Storage | **Aadhaar number must never sit in plaintext** — Aadhaar Vault (separate, encrypted, reference-token-keyed store); OTP/biometric data must **not** be persisted at all |
| Display | Aadhaar number masking (show only last 4) |
| Consent & audit | Per-transaction consent capture + immutable audit logs of metadata/responses (not the auth data itself) |
| Data law | DPDP Act 2023 compliance — purpose limitation, data minimisation, breach reporting |
| Endpoint stability | UIDAI API versions/endpoints change frequently; expect maintenance burden |

### 3.4 Reference architecture (if forced down this road)

```mermaid
flowchart TD
    U[User browser/app] -->|Aadhaar no. + consent| API[Your API gateway]
    API --> SVC[Verification service]
    SVC -->|generate OTP| AGG[Aggregator API]
    AGG --> UIDAI[(UIDAI via ASA)]
    U -->|OTP| API
    API --> SVC
    SVC -->|verify OTP| AGG
    SVC -->|verified flag only| DB[(App DB - NO raw Aadhaar)]
    SVC -.->|reference token| VAULT[(Aadhaar Vault - if storage truly needed)]
    SVC --> LOG[(Audit log - metadata only)]
```

Key design rule: **the app DB stores a boolean "verified" + a vault reference token, never the Aadhaar number.**

---

## 4. Why it's a *mid* idea

Ranked by severity:

### 4.1 Eligibility — likely a hard blocker
Aadhaar authentication for private entities is restricted to UIDAI-*notified purposes*, dominated by regulated KYC (banking, telecom, insurance) and government benefit delivery. Content-protection / anti-piracy is **not** a notified purpose. A reputable aggregator will reject this at the use-case review stage. Trying to route around that (e.g. mislabelling the purpose) is a compliance and legal risk, not a workaround.

### 4.2 It doesn't actually stop theft
This is the quiet killer. Aadhaar proves identity **once, at signup**. After that:
- A verified user can still screen-record every video.
- A verified user can still download and reshare PDFs.
- One verified account can still be shared with 50 people.

Identity proofing and content protection are **different problem classes**. Solving the first does nothing for the second.

### 4.3 Data liability is heavy and asymmetric
You'd be custodian of one of the most sensitive identifiers in India. Vault requirements, masking, DPDP obligations, breach-notification exposure, and reputational risk — all for a feature that doesn't deliver the outcome. High downside, low upside.

### 4.4 UX friction and drop-off
OTP only works if the user's **mobile is currently linked to their Aadhaar**. A meaningful fraction of users have stale/unlinked numbers and will silently fail the flow → onboarding drop-off, support load, and the need for fallback paths anyway.

### 4.5 Cost and time
Sub-AUA onboarding is weeks of paperwork plus per-transaction fees, versus mobile OTP you can ship this week for fractions of a paisa per SMS.

### 4.6 Maintenance
UIDAI endpoints/versions change often; reference client libraries on GitHub routinely break (expired keys, dead endpoints). You inherit ongoing upkeep.

---

## 5. Reality check on existing code (GitHub)

If you go looking, set expectations:

| Repo | What it is | Usable? |
|------|-----------|---------|
| `pingali/pyAadhaarAuth` | Python reference for auth XML/signing | Educational only — old API version, WIP |
| `kbhokray/aadhaar` (Node) | Auth XML v2.5 + crypto explainer | **Doesn't run** — endpoints changed, AUA key expired |
| `ash2shukla/NirAadhaar` | Local **mock** of Aadhaar auth/eKYC | Stub for UI dev only |
| `singhgovind770/Express-Aadhaar-...` | **Fake** Express API | Returns success for OTP `1111`; never hits UIDAI |

None of these are production paths. The only "real and current" surface is an **aggregator sandbox** (e.g. Sandbox's `okyc/otp` endpoints) — and that still requires a permitted use case.

---

## 6. Better alternatives (what to actually build)

Map controls to the **real threat**, not to "identity."

### 6.1 Threat → control mapping

| Real threat | Aadhaar OTP | Right control |
|-------------|:-----------:|---------------|
| Casual account sharing | ✗ | Mobile OTP (1 number = 1 account) |
| Password sharing at scale | ✗ | Device binding + concurrent-session limit |
| Video ripping / re-upload | ✗ | DRM + forensic watermarking |
| PDF leakage | ✗ | Per-user watermark + expiring signed URLs |
| Need verified legal identity | ✓ (restricted) | DigiLocker (consent-based) |

### 6.2 The recommended layered stack

```mermaid
flowchart TD
    L1[Layer 1: Mobile OTP auth<br/>MSG91 / Twilio / Firebase Auth] --> L2[Layer 2: Device binding<br/>+ concurrent-session limit]
    L2 --> L3[Layer 3: DRM video<br/>Widevine / FairPlay via VdoCipher]
    L3 --> L4[Layer 4: Forensic watermarking<br/>burn user ID into stream/PDF]
    L4 --> L5[Optional Layer 5: DigiLocker<br/>only if real identity is genuinely needed]
```

| Layer | Tech options | Stops | Effort |
|-------|-------------|-------|--------|
| **Mobile OTP** | MSG91, Twilio Verify, Firebase Auth | Casual sharing; bot signups | ~days |
| **Device binding + session caps** | Device fingerprint + JWT/session registry; cap to N devices, block simultaneous streams | Password sharing at scale | ~1–2 weeks |
| **DRM** | Widevine/FairPlay via VdoCipher / Bitmovin | Video download & re-upload | provider-managed |
| **Forensic watermark** | User ID/email burned visibly + invisibly into video and PDFs | Deters leaks; lets you trace the leaker | provider or in-house |
| **Expiring signed URLs** | Short-TTL signed CDN URLs per asset | Hotlinking, URL sharing | ~days |
| **DigiLocker (optional)** | OAuth-style consent flow for govt-verified identity | Only if you truly need legal ID | moderate |

### 6.3 Why this wins
- **Targets the actual threat** (sharing + ripping), which Aadhaar doesn't touch.
- **No UIDAI compliance**, no Aadhaar Vault, far lighter DPDP surface.
- **Ships fast and cheap.**
- **Forensic watermarking** is the single highest-leverage anti-piracy move: it doesn't prevent the first leak, but it makes every leaked copy traceable to an account, which changes behaviour.

---

## 7. Recommendation

1. **Drop Aadhaar OTP** for content protection — wrong tool, likely ineligible, heavy liability.
2. **Ship Layer 1–2 now** (mobile OTP + device binding + session caps) — kills the bulk of account sharing immediately.
3. **Add Layer 3–4** (DRM + watermarking) for the video/PDF ripping threat.
4. **Only consider DigiLocker** if a separate, genuine need for government-verified identity appears (e.g. certificates tied to legal name). Even then it's consent-based and far less restricted than raw Aadhaar auth.

---

## 8. Limitations of this document

- Regulatory specifics (notified purposes, fees, aggregator onboarding criteria) change; confirm current UIDAI circulars and the chosen aggregator's policy before any decision.
- Aggregator API request/response shapes shown are representative, not a contract — follow the specific provider's live docs.
- This is engineering/decision guidance, not legal advice. Anything touching Aadhaar or DPDP obligations should be reviewed by counsel before launch.

---

## 9. References (verify current versions)

- UIDAI — Authentication ecosystem & AUA/KUA roles, Aadhaar Act 2016 obligations
- UIDAI — Authentication documents / circulars (endpoint, signing, onboarding updates)
- Aggregator sandbox docs (e.g. Sandbox `kyc/aadhaar/okyc/otp`) for live request/response formats
- DPDP Act 2023 — data-handling obligations
- DigiLocker / VdoCipher / MSG91 / Twilio — alternative-stack provider docs
