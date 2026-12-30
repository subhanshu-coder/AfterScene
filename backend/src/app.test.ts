import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { app } from './app.js';

let server: ReturnType<typeof app.listen>;
let apiUrl = '';

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('health and readiness return status without leaking configuration', async () => {
  const [healthResponse, readyResponse] = await Promise.all([fetch(`${apiUrl}/health`), fetch(`${apiUrl}/ready`)]);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), { status: 'ok' });
  assert.match(healthResponse.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/i);
  assert.equal(healthResponse.headers.get('cache-control'), 'no-store');
  const tmdb = Boolean(process.env.TMDB_API_KEY);
  const supabaseAuth = Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY));
  const supabaseWrites = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  const configured = tmdb && supabaseAuth && supabaseWrites;
  assert.equal(readyResponse.status, configured ? 200 : 503);
  assert.deepEqual(await readyResponse.json(), {
    status: configured ? 'ready' : 'degraded',
    dependencies: { tmdb, supabaseAuth, supabaseWrites },
  });
});

test('GitHub Pages frontend is allowed by CORS', async () => {
  const response = await fetch(`${apiUrl}/health`, { headers: { origin: 'https://subhanshu-coder.github.io' } });
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://subhanshu-coder.github.io');
});

test('health aliases return the same liveness response without caching', async () => {
  const response = await fetch(`${apiUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('unknown browser origins receive a forbidden response', async () => {
  const response = await fetch(`${apiUrl}/health`, { headers: { origin: 'https://untrusted.example' } });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('movie discovery explains when the server TMDB key is missing', async () => {
  if (process.env.TMDB_API_KEY) return;
  const response = await fetch(`${apiUrl}/api/movies/trending`);
  assert.equal(response.status, 503);
  assert.match((await response.json()).error.message, /TMDB_API_KEY/);
});

test('movie search validates query length before contacting TMDB', async () => {
  const response = await fetch(`${apiUrl}/api/movies/search?q=x`);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'INVALID_QUERY');
});

test('rating writes require a verified signed-in user', async () => {
  const response = await fetch(`${apiUrl}/api/movies/12/rating`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rating: 5 }) });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, 'AUTH_REQUIRED');
});

test('invalid movie identifiers are rejected', async () => {
  const response = await fetch(`${apiUrl}/api/movies/not-a-number`);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'INVALID_MOVIE_ID');
});

test('unknown API routes return a consistent not-found response', async () => {
  const response = await fetch(`${apiUrl}/api/unknown`);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error.code, 'NOT_FOUND');
});
