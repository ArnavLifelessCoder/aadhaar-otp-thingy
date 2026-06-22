import React from 'react';

export default function SuccessStep({ result, onReset }) {
  return (
    <div className="card success">
      <div className="check">✓</div>
      <h2>Verified</h2>
      <p className="hint">
        Aadhaar <strong>{result.masked_aadhaar}</strong> was verified successfully.
      </p>
      <p className="note">
        Only a “verified” flag and the masked number are kept — the full Aadhaar
        number is never stored.
      </p>
      <button type="button" onClick={onReset}>
        Verify another
      </button>
    </div>
  );
}
