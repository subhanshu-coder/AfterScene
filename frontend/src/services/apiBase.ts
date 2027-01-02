// Production hosts proxy /api to the backend (Render serves it directly).
// Local development can point to a separately running backend.
const configuredApiBase = import.meta.env.VITE_API_URL?.trim();

export const apiBase = import.meta.env.PROD
  ? ''
  : configuredApiBase
    ? configuredApiBase.replace(/\/+$/, '').replace(/\/api$/i, '')
    : 'http://localhost:4000';
