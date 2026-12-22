import { spawn, type ChildProcess } from 'child_process';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const PYTHON_HOST = '127.0.0.1';
const PYTHON_PORT = Number(process.env.PYTHON_PORT || 8000);
const isProduction = process.env.NODE_ENV === 'production';

let pythonProc: ChildProcess | null = null;
let shuttingDown = false;

function checkPythonHealth(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      { host: PYTHON_HOST, port: PYTHON_PORT, path: '/api/health', timeout: 1000 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensurePythonBackend(): Promise<void> {
  if (await checkPythonHealth()) {
    return;
  }

  const scriptPath = path.resolve(__dirname, 'backend', 'app.py');
  const pythonBin = process.env.PYTHON_BIN || 'python3';

  pythonProc = spawn(pythonBin, [scriptPath], {
    cwd: __dirname,
    env: {
      ...process.env,
      PYTHON_HOST,
      PYTHON_PORT: String(PYTHON_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  pythonProc.stdout?.on('data', (chunk) => {
    process.stdout.write(`[python] ${chunk}`);
  });
  pythonProc.stderr?.on('data', (chunk) => {
    process.stderr.write(`[python] ${chunk}`);
  });
  pythonProc.on('exit', (code) => {
    pythonProc = null;
    if (!shuttingDown && code !== 0) {
      console.error(`Python backend exited with code ${code}. Restarting on next check.`);
    }
  });

  for (let i = 0; i < 40; i += 1) {
    if (await checkPythonHealth()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  console.warn('Python backend did not report healthy within startup timeout; proxy will retry per request.');
}

function cleanup(): void {
  shuttingDown = true;
  if (pythonProc) {
    pythonProc.kill('SIGTERM');
    pythonProc = null;
  }
}

process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(0);
});

async function startServer(): Promise<void> {
  await ensurePythonBackend();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Reverse-proxy all /api/* traffic to the loopback Python 3.11 backend
  app.use('/api', async (req: Request, res: Response) => {
    if (!pythonProc && !(await checkPythonHealth())) {
      await ensurePythonBackend();
    }

    const forwardHeaders: http.OutgoingHttpHeaders = {
      'content-type': req.headers['content-type'] || 'application/json',
      accept: req.headers['accept'] || 'application/json',
    };
    if (req.headers.authorization) {
      forwardHeaders.authorization = req.headers.authorization;
    }
    if (req.headers['x-preview-role']) {
      forwardHeaders['x-preview-role'] = req.headers['x-preview-role'];
    }
    if (req.headers['content-length']) {
      forwardHeaders['content-length'] = req.headers['content-length'];
    }

    const targetPath = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;

    const proxyReq = http.request(
      {
        host: PYTHON_HOST,
        port: PYTHON_PORT,
        path: targetPath,
        method: req.method,
        headers: forwardHeaders,
        timeout: 30000,
      },
      (proxyRes) => {
        res.status(proxyRes.statusCode || 502);
        if (proxyRes.headers['content-type']) {
          res.setHeader('Content-Type', proxyRes.headers['content-type']);
        }
        res.setHeader('Cache-Control', 'no-store');
        proxyRes.pipe(res);
      },
    );

    proxyReq.on('error', (err) => {
      console.error('Python proxy error:', err.message);
      if (!res.headersSent) {
        res.status(502).json({ error: 'Python backend is temporarily unavailable.' });
      }
    });

    proxyReq.on('timeout', () => {
      proxyReq.destroy();
      if (!res.headersSent) {
        res.status(504).json({ error: 'Python backend request timed out.' });
      }
    });

    req.pipe(proxyReq);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`REACH gateway listening on http://localhost:${PORT} (proxying /api to Python ${PYTHON_HOST}:${PYTHON_PORT})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start REACH gateway:', err);
  cleanup();
  process.exit(1);
});
