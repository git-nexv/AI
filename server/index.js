import express from 'express';
import cors from 'cors';

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

/**
 * Local CORS proxy for AI providers.
 * API keys are received per-request in the body/headers and are NEVER logged or stored.
 */
app.post('/api/proxy', async (req, res) => {
  const { url, method = 'POST', headers = {}, body, stream = false } = req.body || {};

  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Missing target URL' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return res.status(400).json({ error: 'Invalid URL protocol' });
    }
  } catch {
    return res.status(400).json({ error: 'Invalid target URL' });
  }

  const controller = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const upstream = await fetch(parsedUrl.toString(), {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: method !== 'GET' && body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (!upstream.ok) {
      const errorText = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      return res.send(errorText);
    }

    if (stream && upstream.body) {
      res.status(upstream.status);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(value);
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error('Stream read error:', err.message);
        }
      } finally {
        res.end();
      }
      return;
    }

    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    return res.send(text);
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.end();
    }
    return res.status(502).json({
      error: { message: err.message || 'Failed to reach upstream provider' },
    });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

export function startProxyServer(port = PORT) {
  return app.listen(port, () => {
    console.log(`AI Chat proxy listening on http://localhost:${port}`);
  });
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith('index.js');
if (isDirectRun) {
  startProxyServer(PORT);
}
