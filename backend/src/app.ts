import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import movieRoutes from './routes/movies.js';
import { errorHandler } from './middleware/errors.js';

export const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      imgSrc: ["'self'", 'data:', 'https://image.tmdb.org'],
      fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      connectSrc: ["'self'", 'https://*.supabase.co', 'wss://*.supabase.co', 'https://api.themoviedb.org'],
      frameSrc: ["'self'", 'https://www.youtube.com'],
    },
  },
}));
const localOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173']);
const deploymentOrigins = ['https://afterscene.onrender.com', 'https://subhanshu-coder.github.io', 'https://after-scene-git-main-subhanshupal7-gmailcoms-projects.vercel.app', process.env.RENDER_EXTERNAL_URL, process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .filter((origin): origin is string => Boolean(origin))
  .map((origin) => origin.startsWith('http') ? origin : `https://${origin}`);
app.use((request, response, next) => {
  const forwardedHost = request.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProtocol = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const requestOrigin = forwardedHost
    ? `${forwardedProtocol ?? request.protocol}://${forwardedHost}`
    : `${request.protocol}://${request.get('host')}`;
  return cors({
    origin(origin, callback) {
      if (!origin || origin === requestOrigin || origin === env.CLIENT_URL || deploymentOrigins.includes(origin) || (process.env.NODE_ENV !== 'production' && localOrigins.has(origin))) return callback(null, true);
      return callback(Object.assign(new Error('Origin is not allowed by CORS.'), { statusCode: 403 }));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    maxAge: 600,
  })(request, response, next);
});
app.use(express.json({ limit: '32kb' }));
app.use((request, response, next) => {
  const requestId = randomUUID();
  const startedAt = performance.now();
  response.setHeader('x-request-id', requestId);
  response.on('finish', () => console.info(JSON.stringify({ level: 'info', requestId, method: request.method, path: request.path, status: response.statusCode, durationMs: Math.round(performance.now() - startedAt), time: new Date().toISOString() })));
  next();
});
app.get(['/health', '/api/health'], (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.json({ status: 'ok' });
});
app.get(['/ready', '/api/ready'], (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  const tmdbConfigured = Boolean(process.env.TMDB_API_KEY);
  const supabaseAuthConfigured = Boolean(env.SUPABASE_URL && (env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY));
  const supabaseWritesConfigured = Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
  const ready = tmdbConfigured && supabaseAuthConfigured && supabaseWritesConfigured;
  response.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'degraded',
    dependencies: { tmdb: tmdbConfigured, supabaseAuth: supabaseAuthConfigured, supabaseWrites: supabaseWritesConfigured },
  });
});
app.use('/api/movies', movieRoutes);
app.use('/api', (_request, response) => response.status(404).json({ error: { code: 'NOT_FOUND', message: 'That page could not be found.' } }));

const frontendDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
app.use(express.static(frontendDist, { index: false }));
app.get('*', (_request, response, next) => {
  const indexFile = resolve(frontendDist, 'index.html');
  if (!existsSync(indexFile)) return next();
  response.sendFile(indexFile, (error) => { if (error) next(error); });
});
app.use((_request, response) => response.status(404).json({ error: { code: 'NOT_FOUND', message: 'That page could not be found.' } }));
app.use(errorHandler);

export default app;
