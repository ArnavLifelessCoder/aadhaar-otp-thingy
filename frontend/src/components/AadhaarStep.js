import React, { useState } from 'react';
import { generateOtp } from '../api';

// Formats raw digits as "1234 5678 9012" for display.
function formatAadhaar(value) {
  const digits = value.replace(/\D/g, '').slice(0, 12);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export default function AadhaarStep({ onOtpSent }) {
  const [aadhaar, setAadhaar] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const digits = aadhaar.replace(/\D/g, '');
  const canSubmit = digits.length === 12 && consent && !loading;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!consent) {
      setError('Please give consent to continue.');
      return;
    }
    setLoading(true);
    const { data } = await generateOtp(digits, true);
    setLoading(false);

    if (!data.ok) {
      setError(data.message || 'Could not send OTP.');
      return;
    }
    onOtpSent({
      referenceId: data.reference_id,
      maskedAadhaar: data.masked_aadhaar,
      expiresIn: data.expires_in,
      devOtp: data.dev_otp
    });
  }

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2>Verify your Aadhaar</h2>
      <p className="hint">
        Enter your 12-digit Aadhaar number. An OTP will be sent to the mobile
        number registered with Aadhaar.
      </p>

      <label htmlFor="aadhaar">Aadhaar number</label>
      <input
        id="aadhaar"
        inputMode="numeric"
        autoComplete="off"
        placeholder="1234 5678 9012"
        value={aadhaar}
        onChange={(e) => setAadhaar(formatAadhaar(e.target.value))}
      />

      <label className="checkbox">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
        />
        <span>
          I consent to the use of my Aadhaar number to verify my identity via OTP.
        </span>
      </label>

      {error ? <div className="error">{error}</div> : null}

      <button type="submit" disabled={!canSubmit}>
        {loading ? 'Sending OTP…' : 'Send OTP'}
      </button>
    </form>
  );
}
