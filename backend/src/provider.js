'use strict';

/**
 * OTP "provider" abstraction.
 *
 * The decision doc is explicit: you cannot legally call UIDAI without an AUA/KUA
 * licence, and the realistic path is a licensed aggregator (Sandbox, Surepass,
 * Setu, Cashfree) under a notified use case. This file isolates that boundary so
 * the rest of the app doesn't care whether the OTP is real or simulated.
 *
 * MOCK provider: generates/keeps the OTP locally and "sends" it by logging.
 *
 * To go real, add a provider here that:
 *   1. POSTs the (consented) Aadhaar number to <aggregator>/kyc/aadhaar/okyc/otp
 *      and returns their reference_id.
 *   2. On verify, POSTs reference_id + otp to .../otp/verify.
 *   3. Never persists the Aadhaar number or OTP. (See doc §3.3.)
 */

const MOCK_EXPOSE_OTP = String(process.env.MOCK_EXPOSE_OTP || 'false') === 'true';

function sendOtpMock(session) {
  if (MOCK_EXPOSE_OTP) {
    // Dev convenience only — NEVER do this in production.
    // eslint-disable-next-line no-console
    console.log(
      `[mock-provider] OTP for ${session.maskedAadhaar} (ref ${session.reference_id}): ${session.otp}`
    );
  } else {
    // eslint-disable-next-line no-console
    console.log(`[mock-provider] OTP sent for ${session.maskedAadhaar} (ref ${session.reference_id})`);
  }
  return {
    delivered: true,
    // Only surfaced to the client when explicitly enabled for local testing.
    devOtp: MOCK_EXPOSE_OTP ? session.otp : undefined
  };
}

module.exports = { sendOtpMock, MOCK_EXPOSE_OTP };
