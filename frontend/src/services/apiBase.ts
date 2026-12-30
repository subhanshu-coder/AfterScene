const configuredApiBase = import.meta.env.VITE_API_URL?.trim();

export const apiBase = configuredApiBase
  ? configuredApiBase.replace(/\\/+$/, '').replace(/\\/api$/i, '')
  : import.meta.env.PROD
    ? ''
    : 'http://localhost:4000';
