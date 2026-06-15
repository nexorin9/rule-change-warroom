import { Router, Request, Response } from 'express';

const router = Router();

// Store active SSE connections per run_id
const connections = new Map<string, Set<(event: string, data: object) => void>>();

export function broadcastSimulationEvent(
  runId: string,
  event: string,
  data: object
): void {
  const clients = connections.get(runId);
  if (clients) {
    clients.forEach((client) => client(event, data));
  }
}

export function registerSSEConnection(
  runId: string,
  client: (event: string, data: object) => void
): () => void {
  if (!connections.has(runId)) {
    connections.set(runId, new Set());
  }
  connections.get(runId)!.add(client);

  // Return cleanup function
  return () => {
    const clients = connections.get(runId);
    if (clients) {
      clients.delete(client);
      if (clients.size === 0) {
        connections.delete(runId);
      }
    }
  };
}

// GET /api/v1/simulations/:run_id/stream - SSE endpoint
router.get('/:run_id/stream', (req: Request, res: Response) => {
  const { run_id } = req.params;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Send initial connection event
  res.write(`event: connected\ndata: ${JSON.stringify({ run_id, timestamp: new Date().toISOString() })}\n\n`);

  const cleanup = registerSSEConnection(run_id, (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  });

  // Heartbeat every 30s to keep connection alive
  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 30000);

  // Cleanup on close
  req.on('close', () => {
    clearInterval(heartbeat);
    cleanup();
  });
});

export default router;