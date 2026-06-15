import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import path from 'path';
import {
  createSimulation,
  getSimulation,
  listSimulations,
  getSimulationResult,
  runSimulation,
  SimulationStatus,
} from '../services/simulationEngine/index.js';
import { loadOrdersFromJsonArray, OrderRecord } from '../services/simulationEngine/dataLoader.js';
import { loadRulePackage } from '../services/ruleEngine/index.js';
import { getDatabase } from '../models/db.js';

const router = Router();

// GET /api/v1/simulations — 演练列表，支持 status/dept_code 筛选
router.get('/', async (req: Request, res: Response) => {
  try {
    const { status, dept_code, page = '1', limit = '20' } = req.query;
    const pageNum = parseInt(page as string, 10);
    const limitNum = Math.min(parseInt(limit as string, 10), 100);

    let simulations = listSimulations(status as SimulationStatus | undefined);

    // Filter by dept_code if provided (cross-reference via audit_log)
    if (dept_code && typeof dept_code === 'string') {
      const db = getDatabase();
      const rows = db
        .prepare(
          `SELECT DISTINCT run_id FROM audit_log
           WHERE action = 'simulation_completed'
           AND details LIKE ?`
        )
        .all(`%"${dept_code}"%`) as Array<{ run_id: string }>;
      const runIds = rows.map((r) => String(r.run_id));

      simulations = simulations.filter(s => runIds.includes(s.run_id));
    }

    const total = simulations.length;
    const start = (pageNum - 1) * limitNum;
    const paged = simulations.slice(start, start + limitNum);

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
    console.error('[simulations] GET / error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// POST /api/v1/simulations — 发起演练，返回 run_id
router.post('/', async (req: Request, res: Response) => {
  try {
    const { rule_package_id, order_data_path } = req.body as {
      rule_package_id?: string;
      order_data_path?: string;
    };

    if (!rule_package_id) {
      res.status(400).json({ code: 'BAD_REQUEST', message: 'rule_package_id is required' });
      return;
    }

    const runId = randomUUID();
    const dataDir = path.join(process.cwd(), 'data');

    // Load rule package
    const rulePackagePath = path.join(dataDir, 'rule_packages', `${rule_package_id}.json`);
    const { pkg: rulePackage, errors: pkgErrors } = loadRulePackage(rulePackagePath);
    if (!rulePackage || pkgErrors.length > 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Rule package ${rule_package_id} not found`, errors: pkgErrors });
      return;
    }

    // Load order data — use provided path or default sample
    const orderPath = order_data_path
      ? path.isAbsolute(order_data_path)
        ? order_data_path
        : path.join(dataDir, order_data_path)
      : path.join(dataDir, 'order_history_sample.json');

    let orders: OrderRecord[] = [];
    try {
      orders = loadOrdersFromJsonArray(orderPath);
    } catch (e) {
      console.warn('[simulations] Failed to load orders from', orderPath, e);
    }

    // Create record immediately so run_id is available
    createSimulation(runId, rule_package_id);

    // Kick off async (do not await)
    runSimulation(runId, { orders, rulePackage }).catch(err => {
      console.error('[simulations] Background runSimulation error:', err);
    });

    res.status(201).json({ run_id: runId, status: 'pending' });
  } catch (err) {
    console.error('[simulations] POST / error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// GET /api/v1/simulations/:run_id — 演练状态
router.get('/:run_id', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const sim = getSimulation(run_id);

    if (!sim) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Simulation ${run_id} not found` });
      return;
    }

    res.json(sim);
  } catch (err) {
    console.error('[simulations] GET /:run_id error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

// GET /api/v1/simulations/:run_id/result — 演练结果含三维切片数据
router.get('/:run_id/result', async (req: Request, res: Response) => {
  try {
    const { run_id } = req.params;
    const result = getSimulationResult(run_id);

    if (!result) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Simulation ${run_id} not found` });
      return;
    }

    res.json(result);
  } catch (err) {
    console.error('[simulations] GET /:run_id/result error:', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: (err as Error).message });
  }
});

export default router;