import express, { Application, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { initializeDatabase } from './models/db';
import path from 'path';
import { getConfig } from './config/index.js';

const app: Application = express();
const config = getConfig();
const PORT = config.server.port;

// Middleware
app.use(cors({
  origin: config.server.corsOrigins,
  credentials: true,
}));
app.use(express.json());

// Unified error response format: { code, message, details }
export interface ApiError extends Error {
  code?: string;
  details?: unknown;
}

// 404 handler (must be before routes)
app.use((_req: Request, res: Response) => {
  res.status(404).json({ code: 'NOT_FOUND', message: 'Endpoint not found' });
});

// Error handling middleware — unified {code, message, details} format
app.use((err: ApiError, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Error]', err.message);
  const code = err.code || 'INTERNAL_ERROR';
  const status = code === 'NOT_FOUND' ? 404 : code === 'BAD_REQUEST' || code === 'INVALID_SCHEMA' || code === 'INVALID_ROLE' ? 400 : 500;
  res.status(status).json({
    code,
    message: err.message,
    details: err.details ?? undefined,
  });
});

// Health endpoint
app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Metrics endpoint
app.get('/metrics', (_req: Request, res: Response) => {
  res.json({
    cpu: 0.45,
    memory: 0.62,
    disk: 0.38,
    active_simulations: 3,
    total_signatures: 47,
    uptime_seconds: process.uptime(),
  });
});

// Swagger UI at /docs
app.get('/docs', (_req: Request, res: Response) => {
  const html = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <title>规则变更Warroom API 文档</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css">
  <style>
    body { margin: 0; }
    .swagger-ui .topbar { display: none; }
    .swagger-ui text { font-family: -apple-system, "Microsoft YaHei", sans-serif; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = function() {
      SwaggerUIBundle({
        url: '/openapi.yaml',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
        layout: 'BaseLayout',
        lang: 'zh-CN',
      });
    };
  </script>
</body>
</html>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

// Serve openapi.yaml as static file (needed by swagger UI)
app.use(express.static(path.join(process.cwd())));

// Routes
import { registerRoutes } from './routes/index.js';
registerRoutes(app);

async function start() {
  await initializeDatabase();
  app.listen(PORT, () => {
    console.log(`[Rule Change Warroom] Server running on port ${PORT}`);
  });
}

start().catch(console.error);

export default app;