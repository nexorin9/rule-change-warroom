import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { promises as fs } from 'fs';
import RulePackageManager from '../services/rulePackageManager/index.js';
import { diffRulePackages, diffToMarkdownTable } from '../services/rulePackageManager/diff.js';

const router = Router();
const upload = multer({ dest: 'uploads/' });

// GET /api/v1/rules — 规则包列表，分页+筛选
router.get('/', async (req: Request, res: Response) => {
  try {
    const manager = new RulePackageManager(path.join(process.cwd(), 'data'));
    const { page = '1', limit = '20', status } = req.query;
    const pageNum = parseInt(page as string, 10);
    const limitNum = Math.min(parseInt(limit as string, 10), 100);

    let versions = await manager.getVersionHistory();

    if (status && status !== 'all') {
      versions = versions.filter(v => v.status === status);
    }

    const total = versions.length;
    const start = (pageNum - 1) * limitNum;
    const paged = versions.slice(start, start + limitNum);

    res.json({
      data: paged,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        total_pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    console.error('[rules] GET / list error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// POST /api/v1/rules — 上传并解析规则包
router.post('/', upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'No file uploaded' });
      return;
    }

    const manager = new RulePackageManager(path.join(process.cwd(), 'data'));
    const result = await manager.uploadRulePackage(req.file.path);

    // Clean up temp file
    await fs.unlink(req.file.path).catch(() => {});

    if (!result.success) {
      res.status(400).json({ code: 'INVALID_SCHEMA', message: 'Invalid rule package schema', details: result.errors });
      return;
    }

    res.status(201).json({ version_id: result.version_id, success: true });
  } catch (err) {
    console.error('[rules] POST / upload error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// GET /api/v1/rules/:version_id — 版本详情含 Diff
router.get('/:version_id', async (req: Request, res: Response) => {
  try {
    const { version_id } = req.params;
    const { compare_with } = req.query;
    const manager = new RulePackageManager(path.join(process.cwd(), 'data'));

    const detail = await manager.getVersionDetail(version_id);
    if (!detail) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Rule package ${version_id} not found` });
      return;
    }

    let diffResult = null;
    let diffMarkdown = null;

    if (compare_with && typeof compare_with === 'string') {
      const prevDetail = await manager.getVersionDetail(compare_with);
      if (prevDetail) {
        diffResult = diffRulePackages(
          { ...prevDetail, rules: prevDetail.rules as any },
          { ...detail, rules: detail.rules as any }
        );
        diffMarkdown = diffToMarkdownTable(diffResult);
      }
    }

    res.json({
      ...detail,
      diff_previous: diffResult,
      diff_markdown: diffMarkdown,
    });
  } catch (err) {
    console.error('[rules] GET /:version_id error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// DELETE /api/v1/rules/:version_id — 删除规则包
router.delete('/:version_id', async (req: Request, res: Response) => {
  try {
    const { version_id } = req.params;
    const manager = new RulePackageManager(path.join(process.cwd(), 'data'));

    // Check if exists
    const detail = await manager.getVersionDetail(version_id);
    if (!detail) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Rule package ${version_id} not found` });
      return;
    }

    // Soft delete: mark as archived
    await manager.linkPolicyFile(version_id, `archived:${version_id}`);

    res.json({ success: true, version_id });
  } catch (err) {
    console.error('[rules] DELETE /:version_id error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

export default router;