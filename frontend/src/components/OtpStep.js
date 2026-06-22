import React, { useEffect, useState } from 'react';
import { verifyOtp } from '../api';

export default function OtpStep({ session, onVerified, onBack }) {
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(session.expiresIn || 300);

  // Countdown timer.
  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const t = setInterval(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [secondsLeft]);

  const expired = secondsLeft <= 0;
  const canSubmit = otp.replace(/\D/g, '').length === 6 && !loading && !expired;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { data } = await verifyOtp(session.referenceId, otp.replace(/\D/g, ''));
    setLoading(false);

    if (!data.ok) {
      let msg = data.message || 'Verification failed.';
      if (typeof data.attempts_remaining === 'number') {
        msg += ` (${data.attempts_remaining} attempt(s) left)`;
      }
      setError(msg);
      return;
    }
    onVerified(data);
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <form className="card" onSubmit={handleSubmit}>
      <h2>Enter OTP</h2>
      <p className="hint">
        We sent a 6-digit OTP for Aadhaar <strong>{session.maskedAadhaar}</strong>.
      </p>

      {session.devOtp ? (
        <div className="dev-banner">
          Dev mode — OTP is <strong>{session.devOtp}</strong>
        </div>
      ) : null}

      <label htmlFor="otp">One-time password</label>
      <input
        id="otp"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="••••••"
        maxLength={6}
        value={otp}
        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />

      <div className="timer">
        {expired ? 'OTP expired' : `Expires in ${mm}:${ss}`}
      </div>

      {error ? <div className="error">{error}</div> : null}

      <button type="submit" disabled={!canSubmit}>
        {loading ? 'Verifying…' : 'Verify'}
      </button>
      <button type="button" className="link" onClick={onBack}>
        ← Use a different number
      </button>
    </form>
  );
}
