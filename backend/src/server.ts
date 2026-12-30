import { app } from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.PORT, () => console.info(JSON.stringify({ level: 'info', message: `Afterscene API listening on ${env.PORT}` })));

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.info(JSON.stringify({ level: 'info', message: 'Afterscene API shutting down', signal }));
    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref();
    server.close((error) => {
      clearTimeout(forceExit);
      if (error) {
        console.error(JSON.stringify({ level: 'error', message: 'HTTP server shutdown failed' }));
        process.exit(1);
      }
      process.exit(0);
    });
  });
}
