import { Router, Request, Response } from 'express';

const router = Router();

// POST /api/v1/rule-service/call — 预留P2规则服务调用接口（仅日志stub）
router.post('/', (req: Request, res: Response) => {
  const { action, payload } = req.body as { action?: string; payload?: object };

  console.log('[rule-service-stub] Received call (not sent to real service):');
  console.log('  action:', action);
  console.log('  payload:', JSON.stringify(payload, null, 2));

  res.json({
    stub: true,
    message: 'P2 rule-service call stub — implement with real endpoint',
    received_action: action ?? null,
    received_payload: payload ?? null,
  });
});

export default router;
