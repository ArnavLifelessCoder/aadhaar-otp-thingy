'use strict';

const crypto = require('crypto');

/**
 * In-memory OTP session store.
 *
 * Design rules borrowed from the decision doc:
 *  - We NEVER store the raw Aadhaar number — only its masked form and a one-way
 *    hash (so a resend/verify can be tied to the same number without persisting it).
 *  - The OTP is short-lived and removed as soon as it is consumed or expires.
 *  - For a real deployment this would be Redis with TTLs, not a Map.
 */

const sessions = new Map(); // reference_id -> session

const TTL_SECONDS = parseInt(process.env.OTP_TTL_SECONDS || '300', 10);
const MAX_ATTEMPTS = parseInt(process.env.OTP_MAX_ATTEMPTS || '3', 10);

function hashAadhaar(digits) {
  return crypto.createHash('sha256').update(digits).digest('hex');
}

function newReferenceId() {
  return crypto.randomBytes(8).toString('hex');
}

function generateOtp() {
  // 6-digit numeric OTP
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function createSession(aadhaarDigits, maskedAadhaar) {
  const reference_id = newReferenceId();
  const otp = generateOtp();
  const session = {
    reference_id,
    aadhaarHash: hashAadhaar(aadhaarDigits),
    maskedAadhaar,
    otp,
    attempts: 0,
    verified: false,
    createdAt: Date.now(),
    expiresAt: Date.now() + TTL_SECONDS * 1000
  };
  sessions.set(reference_id, session);
  return session;
}

function getSession(reference_id) {
  const s = sessions.get(reference_id);
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    sessions.delete(reference_id);
    return null;
  }
  return s;
}

function consumeSession(reference_id) {
  sessions.delete(reference_id);
}

// Periodically sweep expired sessions so the Map doesn't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions.entries()) {
    if (now > s.expiresAt) sessions.delete(id);
  }
}, 60 * 1000).unref();

module.exports = {
  createSession,
  getSession,
  consumeSession,
  TTL_SECONDS,
  MAX_ATTEMPTS
};
