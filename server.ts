import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import { handleApiRequest } from './functions/_shared/router.ts';
import type { BackendEnv } from './functions/_shared/types.ts';
import { getLiveCatalog } from './functions/_shared/catalog.ts';

const PORT = 3000;
const isProduction = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();

const localSseClients = new Set<ExpressResponse>();

function broadcastLocalSse(payload: unknown): void {
  if (localSseClients.size === 0) return;
  const frame = `event: catalog_update\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of localSseClients) {
    try {
      client.write(frame);
    } catch {
      localSseClients.delete(client);
    }
  }
}

function getProcessBackendEnv(): BackendEnv {
  return {
    NODE_ENV: process.env.NODE_ENV,
    ENVIRONMENT: process.env.ENVIRONMENT,
    CF_PAGES: process.env.CF_PAGES,
    FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
    FIREBASE_DATABASE_ID: process.env.FIREBASE_DATABASE_ID,
    DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY,
    SESSION_SECRET: process.env.SESSION_SECRET,
    ADMIN_PASSCODE: process.env.ADMIN_PASSCODE,
    DELIVERY_PASSCODE: process.env.DELIVERY_PASSCODE,
    ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS,
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
    VITE_GOOGLE_MAPS_API_KEY: process.env.VITE_GOOGLE_MAPS_API_KEY,
  };
}

function expressToWebRequest(req: ExpressRequest, rawBody?: Buffer): Request {
  const protocol = req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  const fullUrl = `${protocol}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) {
      headers.set(k, v.join(', '));
    } else if (typeof v === 'string') {
      headers.set(k, v);
    }
  }

  // Normalize Express req.ip for rate limiting
  if (!headers.has('x-forwarded-for') && req.ip) {
    headers.set('x-forwarded-for', req.ip);
  }

  const method = req.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  return new Request(fullUrl, {
    method,
    headers,
    body: hasBody && rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
  });
}

async function sendWebResponseToExpress(webRes: Response, res: ExpressResponse): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.send(buf);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Preserve long-lived multi-tab SSE stream on Node dev server while delegating everything else to shared router
  app.get('/api/catalog/stream', async (req, res) => {
    const env = getProcessBackendEnv();
    const catalog = await getLiveCatalog(env, false);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write('retry: 3000\n');
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        version: catalog.version,
        timestamp: new Date().toISOString(),
      })}\n\n`
    );

    localSseClients.add(res);
    const keepalive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepalive);
        localSseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepalive);
      localSseClients.delete(res);
    });
  });

  // Read raw body for /api/* up to 4.2MB and forward to unified Web-Standard router
  app.all('/api/*', express.raw({ type: '*/*', limit: '4.2mb' }), async (req, res) => {
    const rawBuf = Buffer.isBuffer(req.body) ? req.body : undefined;
    const env = getProcessBackendEnv();
    const webReq = expressToWebRequest(req, rawBuf);
    const webRes = await handleApiRequest(webReq, env);

    // Trigger local SSE push when pricing-sync updates catalog cleanly
    if (req.path === '/api/admin/pricing-sync' && req.method === 'POST' && webRes.ok) {
      const latestCatalog = await getLiveCatalog(env, false);
      broadcastLocalSse({
        version: latestCatalog.version,
        reason: 'admin_sync',
        menuItems: latestCatalog.menuItems,
        categories: latestCatalog.categories,
        offers: latestCatalog.offers,
        settings: latestCatalog.settings,
        timestamp: new Date().toISOString(),
      });
    }

    await sendWebResponseToExpress(webRes, res);
  });

  // Global payload-too-large handler for express.raw
  app.use((err: any, _req: ExpressRequest, res: ExpressResponse, next: express.NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        error: 'حجم البيانات يتجاوز الحد المسموح.',
      });
      return;
    }
    next(err);
  });

  if (!isProduction) {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const code = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket connection disabled */'
          );
          res.type('application/javascript').send(code);
          return;
        }
      } catch {}
      next();
    });

    app.use((req, res, next) => {
      if (req.path.startsWith('/assets/') || req.path.startsWith('/dishes/')) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir, { maxAge: '7d' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sultan Mahmud Secure Backend + Frontend listening on port ${PORT}`);
  });
  httpServer.on('error', (err) => {
    console.error('HTTP server listen error:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
