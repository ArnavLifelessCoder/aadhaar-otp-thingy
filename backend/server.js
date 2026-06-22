'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');

const aadhaarRoutes = require('./src/routes/aadhaar');

const app = express();
const PORT = parseInt(process.env.PORT || '4000', 10);

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ ok: true, provider: process.env.OTP_PROVIDER || 'mock' });
});

app.use('/api/aadhaar', aadhaarRoutes);

// 404 fallback
app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'not_found' });
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Aadhaar verification backend (mock) listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log('NOTE: This is a MOCK of the UIDAI OTP flow for development only.');
});
