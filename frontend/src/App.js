import React, { useState } from 'react';
import AadhaarStep from './components/AadhaarStep';
import OtpStep from './components/OtpStep';
import SuccessStep from './components/SuccessStep';

export default function App() {
  const [step, setStep] = useState('aadhaar'); // aadhaar | otp | done
  const [session, setSession] = useState(null);
  const [result, setResult] = useState(null);

  function reset() {
    setSession(null);
    setResult(null);
    setStep('aadhaar');
  }

  return (
    <div className="app">
      <header className="header">
        <h1>Aadhaar OTP Verification</h1>
        <span className="badge">DEMO / MOCK</span>
      </header>

      {step === 'aadhaar' && (
        <AadhaarStep
          onOtpSent={(s) => {
            setSession(s);
            setStep('otp');
          }}
        />
      )}

      {step === 'otp' && session && (
        <OtpStep
          session={session}
          onBack={reset}
          onVerified={(r) => {
            setResult(r);
            setStep('done');
          }}
        />
      )}

      {step === 'done' && result && <SuccessStep result={result} onReset={reset} />}

      <footer className="footer">
        This is a mock of the UIDAI OTP flow for development only. It does not
        contact UIDAI. Real Aadhaar authentication requires an AUA/KUA licence
        via a licensed aggregator and a UIDAI-notified use case.
      </footer>
    </div>
  );
}
