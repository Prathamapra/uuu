import http from 'node:http';
import { createServer as createViteServer } from 'vite';
import app from './server';

async function startDevServer() {
  const port = Number(process.env.PORT) || 3000;
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: process.env.DISABLE_HMR !== 'true',
    },
    appType: 'spa',
  });

  const server = http.createServer(async (req, res) => {
    const urlPath = req.url || '/';

    if (urlPath.startsWith('/api/')) {
      try {
        const host = req.headers.host || `127.0.0.1:${port}`;
        const webUrl = new URL(urlPath, `http://${host}`);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string') headers.set(k, v);
          else if (Array.isArray(v)) headers.set(k, v.join(', '));
        }

        const method = (req.method || 'GET').toUpperCase();
        let body: Buffer | undefined;
        if (method !== 'GET' && method !== 'HEAD') {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          if (chunks.length > 0) {
            body = Buffer.concat(chunks);
          }
        }

        const webReq = new Request(webUrl, {
          method,
          headers,
          body: body ? new Uint8Array(body) : undefined,
        });

        const webRes = await app.fetch(webReq, {
          OMDB_API_KEY: process.env.OMDB_API_KEY,
          GEMINI_API_KEY: process.env.GEMINI_API_KEY,
          APP_URL: process.env.APP_URL,
          ANDROID_APK_URL: process.env.ANDROID_APK_URL,
        });

        res.statusCode = webRes.status;
        webRes.headers.forEach((value, key) => {
          res.setHeader(key, value);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.end(buf);
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: (err as Error).message || 'Internal error' }));
      }
      return;
    }

    vite.middlewares(req, res);
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`Open Movies dev server listening on http://0.0.0.0:${port}`);
  });
}

void startDevServer();
