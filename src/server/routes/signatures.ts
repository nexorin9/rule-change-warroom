import { Router, Request, Response } from 'express';
import {
  getSignatures,
  submitComment,
  sign as cosignSign,
  reject as cosignReject,
  allSigned,
} from '../services/cosignFlow/signatures.js';

const router = Router();

// GET /api/v1/signatures/:run_id — 获取会签状态与意见列表
router.get('/:run_id', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const records = await getSignatures(run_id);
    res.json({ run_id, signatures: records, all_signed: allSigned(run_id) });
  } catch (err) {
    console.error('[signatures] GET /:run_id error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// POST /api/v1/signatures/:run_id/submit — 提交会签意见
router.post('/:run_id/submit', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const { role, comment } = req.body as { role: string; comment: string };

    if (!role) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'role is required' });
      return;
    }
    if (!comment || comment.trim().length === 0) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'comment is required and must not be empty' });
      return;
    }

    const record = await submitComment(run_id, role, comment.trim());
    res.status(201).json({ success: true, ...record });
  } catch (err) {
    console.error('[signatures] POST /:run_id/submit error:', err);
    const msg = (err as Error).message;
    if (msg.includes('无效的角色')) {
      res.status(400).json({ code: 'INVALID_ROLE', message: msg });
    } else {
      res.status(500).json({ code: 'INTERNAL_ERROR', message: msg });
    }
  }
});

// POST /api/v1/signatures/:run_id/sign — 签署
router.post('/:run_id/sign', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const { role } = req.body as { role: string };

    if (!role) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'role is required' });
      return;
    }

    const record = await cosignSign(run_id, role);
    res.json({ success: true, ...record });
  } catch (err) {
    console.error('[signatures] POST /:run_id/sign error:', err);
    const msg = (err as Error).message;
    if (msg.includes('尚未提交意见') || msg.includes('无效的角色')) {
      res.status(400).json({ code: 'BAD_REQUEST', message: msg });
    } else {
      res.status(500).json({ code: 'INTERNAL_ERROR', message: msg });
    }
  }
});

// POST /api/v1/signatures/:run_id/reject — 驳回
router.post('/:run_id/reject', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const { role, reason } = req.body as { role: string; reason: string };

    if (!role) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'role is required' });
      return;
    }
    if (!reason || reason.trim().length === 0) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'reason is required and must not be empty' });
      return;
    }

    const record = await cosignReject(run_id, role, reason.trim());
    res.json({ success: true, ...record });
  } catch (err) {
    console.error('[signatures] POST /:run_id/reject error:', err);
    const msg = (err as Error).message;
    if (msg.includes('尚未提交意见') || msg.includes('无效的角色')) {
      res.status(400).json({ code: 'BAD_REQUEST', message: msg });
    } else {
      res.status(500).json({ code: 'INTERNAL_ERROR', message: msg });
    }
  }
});

// GET /api/v1/signatures/:run_id/history — 会签历史查询
router.get('/:run_id/history', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const db = await import('../models/db.js').then(m => m.getDatabase());
    const rows = db
      .prepare(
        `SELECT id, run_id, action, actor, timestamp, details
         FROM audit_log
         WHERE run_id = ? AND action IN ('comment_submitted', 'signed', 'rejected')
         ORDER BY timestamp ASC`
      )
      .all(run_id);
    res.json({ run_id, history: rows });
  } catch (err) {
    console.error('[signatures] GET /:run_id/history error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

export default router;