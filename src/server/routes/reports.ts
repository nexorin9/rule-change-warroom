import { Router, Request, Response } from 'express';
import { generateReportHTML, buildMockReportData } from '../services/reportGenerator.js';

const router = Router();

// GET /api/v1/reports/:run_id — 返回渲染后 HTML
router.get('/:run_id', (req: Request, res: Response) => {
  const { run_id } = req.params;
  // TODO: 真实场景从 SQLite 查 simulation + rule_package + signatures 组装 ReportData
  const data = buildMockReportData(run_id);
  const html = generateReportHTML(data);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(html);
});

// GET /api/v1/reports/:run_id/export — 触发浏览器下载
router.get('/:run_id/export', (req: Request, res: Response) => {
  const { run_id } = req.params;
  const data = buildMockReportData(run_id);
  const html = generateReportHTML(data);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="simulation-report-${run_id}.html"`);
  res.send(html);
});

export default router;