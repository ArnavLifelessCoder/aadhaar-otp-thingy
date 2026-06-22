'use strict';

/**
 * Aadhaar number helpers: format check, Verhoeff checksum validation, masking.
 *
 * A valid Aadhaar number is 12 digits, does not start with 0 or 1, and its last
 * digit is a Verhoeff checksum over the first 11 digits. UIDAI uses the Verhoeff
 * algorithm, so we can reject most typos client-side / server-side before ever
 * calling a provider.
 */

// Verhoeff algorithm tables
const d = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];

const p = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

function verhoeffValid(numStr) {
  let c = 0;
  const reversed = numStr.split('').reverse();
  for (let i = 0; i < reversed.length; i++) {
    c = d[c][p[i % 8][parseInt(reversed[i], 10)]];
  }
  return c === 0;
}

/**
 * Returns { valid: boolean, reason?: string } for a raw Aadhaar string.
 */
function validateAadhaar(raw) {
  if (typeof raw !== 'string') {
    return { valid: false, reason: 'Aadhaar number is required.' };
  }
  const digits = raw.replace(/\s+/g, '');
  if (!/^\d{12}$/.test(digits)) {
    return { valid: false, reason: 'Aadhaar number must be exactly 12 digits.' };
  }
  if (digits[0] === '0' || digits[0] === '1') {
    return { valid: false, reason: 'Aadhaar number cannot start with 0 or 1.' };
  }
  if (!verhoeffValid(digits)) {
    return { valid: false, reason: 'Invalid Aadhaar number (checksum failed).' };
  }
  return { valid: true };
}

/**
 * Masks all but the last 4 digits — per the doc's display rule.
 * e.g. "234567890123" -> "XXXX XXXX 0123"
 */
function maskAadhaar(raw) {
  const digits = String(raw).replace(/\s+/g, '');
  const last4 = digits.slice(-4);
  return 'XXXX XXXX ' + last4;
}

module.exports = { validateAadhaar, maskAadhaar, verhoeffValid };
