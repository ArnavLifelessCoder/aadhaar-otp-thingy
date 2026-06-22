'use strict';

const express = require('express');
const router = express.Router();

const { validateAadhaar, maskAadhaar } = require('../aadhaar');
const store = require('../otpStore');
const { sendOtpMock } = require('../provider');

/**
 * POST /api/aadhaar/generate-otp
 * Body: { aadhaar_number, consent }
 * Maps to "Call 1 — Generate OTP" in the doc.
 */
router.post('/generate-otp', (req, res) => {
  const { aadhaar_number, consent } = req.body || {};

  // Consent is mandatory and legally meaningful (doc §3.2).
  if (consent !== true && consent !== 'y' && consent !== 'yes') {
    return res.status(400).json({
      ok: false,
      error: 'consent_required',
      message: 'Explicit user consent is required to proceed.'
    });
  }

  const check = validateAadhaar(aadhaar_number);
  if (!check.valid) {
    return res.status(400).json({ ok: false, error: 'invalid_aadhaar', message: check.reason });
  }

  const digits = String(aadhaar_number).replace(/\s+/g, '');
  const masked = maskAadhaar(digits);
  const session = store.createSession(digits, masked);

  const result = sendOtpMock(session);

  // Audit log: metadata only — never the Aadhaar number or OTP (doc §3.3).
  // eslint-disable-next-line no-console
  console.log(`[audit] generate-otp ref=${session.reference_id} masked=${masked} consent=true`);

  return res.json({
    ok: true,
    reference_id: session.reference_id,
    masked_aadhaar: masked,
    expires_in: store.TTL_SECONDS,
    message: 'OTP sent to the Aadhaar-registered mobile number.',
    // present only in mock+expose mode for local testing
    dev_otp: result.devOtp
  });
});

/**
 * POST /api/aadhaar/verify-otp
 * Body: { reference_id, otp }
 * Maps to "Call 2 — Verify OTP" in the doc.
 */
router.post('/verify-otp', (req, res) => {
  const { reference_id, otp } = req.body || {};

  if (!reference_id || !otp) {
    return res.status(400).json({
      ok: false,
      error: 'missing_fields',
      message: 'reference_id and otp are required.'
    });
  }

  const session = store.getSession(reference_id);
  if (!session) {
    return res.status(400).json({
      ok: false,
      error: 'expired_or_unknown',
      message: 'This OTP session has expired or does not exist. Please start again.'
    });
  }

  if (session.attempts >= store.MAX_ATTEMPTS) {
    store.consumeSession(reference_id);
    return res.status(429).json({
      ok: false,
      error: 'too_many_attempts',
      message: 'Too many incorrect attempts. Please request a new OTP.'
    });
  }

  if (String(otp).trim() !== session.otp) {
    session.attempts += 1;
    const remaining = Math.max(0, store.MAX_ATTEMPTS - session.attempts);
    return res.status(400).json({
      ok: false,
      error: 'invalid_otp',
      message: 'Incorrect OTP.',
      attempts_remaining: remaining
    });
  }

  // Success: mark verified and destroy the session (OTP is single-use).
  const masked = session.maskedAadhaar;
  store.consumeSession(reference_id);

  // eslint-disable-next-line no-console
  console.log(`[audit] verify-otp ref=${reference_id} masked=${masked} result=verified`);

  // The app should persist only a boolean "verified" + masked value — never the
  // raw Aadhaar number (doc §3.4).
  return res.json({
    ok: true,
    verified: true,
    masked_aadhaar: masked,
    message: 'Aadhaar verified successfully.'
  });
});

module.exports = router;
