// Thin API client. Uses the dev-server proxy (see package.json "proxy")
// so calls to /api/* hit the Node backend on :4000.

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  let data;
  try {
    data = await res.json();
  } catch (e) {
    data = { ok: false, message: 'Unexpected server response.' };
  }
  return { status: res.status, data };
}

export function generateOtp(aadhaarNumber, consent) {
  return postJson('/api/aadhaar/generate-otp', {
    aadhaar_number: aadhaarNumber,
    consent
  });
}

export function verifyOtp(referenceId, otp) {
  return postJson('/api/aadhaar/verify-otp', {
    reference_id: referenceId,
    otp
  });
}
