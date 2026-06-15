/**
 * 演练引擎入口与状态管理
 * 演练引擎核心组件五：统一入口，加载医嘱数据与规则包，执行演练，管理演练状态
 */

import { getDatabase } from '../../models/db';
import { evaluateOrders, RulePackage, Order, BatchEvaluationResult } from '../ruleEngine';
import { computeDeptStats } from './dataLoader';
import type { OrderRecord } from './dataLoader';

// =============================================================================
// Types
// =============================================================================

export type SimulationStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface SimulationRun {
  run_id: string;
  status: SimulationStatus;
  created_at: string;
  rule_package_id: string | null;
  finished_at: string | null;
}

export interface SimulationResult {
  run_id: string;
  status: SimulationStatus;
  total_orders: number;
  intercepted: number;
  warned: number;
  passed: number;
  referred: number;
  deptSlices: import('./dataLoader').DeptSlice[];
  byDepartment: Record<string, number>;
  byDrug: Record<string, number>;
  errors: string[];
  cacheHit: boolean;
  finished_at: string | null;
}

export type ProgressCallback = (event: SimulationProgressEvent) => void;

export interface SimulationProgressEvent {
  run_id: string;
  status: SimulationStatus;
  progress: number; // 0-100
  message: string;
  timestamp: string;
}

// =============================================================================
// State Machine
// =============================================================================

const VALID_TRANSITIONS: Record<SimulationStatus, SimulationStatus[]> = {
  pending: ['running'],
  running: ['completed', 'failed'],
  completed: [],
  failed: [],
};

export function canTransition(from: SimulationStatus, to: SimulationStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

// =============================================================================
// Simulation Record CRUD
// =============================================================================

export function createSimulation(runId: string, rulePackageId?: string): SimulationRun {
  const db = getDatabase();
  db.prepare(`
    INSERT INTO simulations (run_id, status, rule_package_id)
    VALUES (?, 'pending', ?)
  `).run(runId, rulePackageId ?? null);
  return getSimulation(runId)!;
}

export function getSimulation(runId: string): SimulationRun | null {
  const db = getDatabase();
  const row = db.prepare('SELECT * FROM simulations WHERE run_id = ?').get(runId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    run_id: String(row.run_id),
    status: row.status as SimulationStatus,
    created_at: String(row.created_at),
    rule_package_id: row.rule_package_id ? String(row.rule_package_id) : null,
    finished_at: row.finished_at ? String(row.finished_at) : null,
  };
}

export function listSimulations(status?: SimulationStatus): SimulationRun[] {
  const db = getDatabase();
  const rows = status
    ? db.prepare('SELECT * FROM simulations WHERE status = ? ORDER BY created_at DESC').all(status)
    : db.prepare('SELECT * FROM simulations ORDER BY created_at DESC').all();
  return (rows as Record<string, unknown>[]).map(row => ({
    run_id: String(row.run_id),
    status: row.status as SimulationStatus,
    created_at: String(row.created_at),
    rule_package_id: row.rule_package_id ? String(row.rule_package_id) : null,
    finished_at: row.finished_at ? String(row.finished_at) : null,
  }));
}

export function updateSimulationStatus(runId: string, status: SimulationStatus): void {
  const db = getDatabase();
  db.prepare(`
    UPDATE simulations
    SET status = ?, finished_at = ?
    WHERE run_id = ?
  `).run(status, status === 'completed' || status === 'failed' ? new Date().toISOString() : null, runId);
}

// =============================================================================
// Core: runSimulation
// =============================================================================

export interface RunSimulationOptions {
  orders: OrderRecord[];
  rulePackage: RulePackage;
  progressCallback?: ProgressCallback;
}

/**
 * 执行一次演练：加载医嘱数据 + 规则包，评估，返回结果
 */
export async function runSimulation(
  runId: string,
  options: RunSimulationOptions
): Promise<SimulationResult> {
  const orders = options.orders;
  const rulePackage = options.rulePackage;
  const progressCallback = options.progressCallback;

  const db = getDatabase();

  // 1. Create simulation record
  createSimulation(runId, rulePackage.version_id);

  const emit = (status: SimulationStatus, progress: number, message: string) => {
    updateSimulationStatus(runId, status);
    if (progressCallback) {
      progressCallback({
        run_id: runId,
        status,
        progress,
        message,
        timestamp: new Date().toISOString(),
      });
    }
  };

  try {
    // 2. pending -> running
    emit('running', 5, '演练已启动，开始加载数据');

    if (orders.length === 0) {
      emit('failed', 100, '医嘱数据为空，演练终止');
      return buildEmptyResult(runId);
    }

    // 3. Evaluate
    emit('running', 20, '正在评估 ' + orders.length + ' 条医嘱');

    // Convert OrderRecord -> Order for ruleEngine
    const orderForEngine: Order[] = orders.map(r => ({
      order_id: r.order_id,
      drug_code: r.drug_code,
      drug_name: r.drug_generic_name,
      dept_code: r.dept_code,
      dept_name: r.dept_name,
      patient_id: r.patient_id,
      order_time: r.order_date + ' ' + r.order_time,
      diagnosis_code: r.diagnosis_code,
      self_pay: r.self_pay,
      total_fee: r.cost,
    }));

    const result: BatchEvaluationResult = evaluateOrders(orderForEngine, rulePackage.rules);

    emit('running', 70, '规则评估完成，正在切片');

    // 4. Slice by dept
    const ruleResults = [
      ...result.interceptedOrders.map(o => ({ order_id: String(o.order_id), action: 'intercept' })),
      ...result.warnedOrders.map(o => ({ order_id: String(o.order_id), action: 'warn' })),
    ];

    const deptSlices = computeDeptStats(orders, ruleResults);

    emit('running', 90, '正在写入数据库');

    // 5. Persist result to SQLite (audit_log)
    db.prepare(`
      INSERT INTO audit_log (run_id, action, actor, details)
      VALUES (?, 'simulation_completed', 'system', ?)
    `).run(runId, JSON.stringify({
      total: result.total,
      intercepted: result.intercepted,
      warned: result.warned,
      passed: result.passed,
    }));

    // 6. Mark completed
    emit('completed', 100, '演练完成');

    return {
      run_id: runId,
      status: 'completed',
      total_orders: result.total,
      intercepted: result.intercepted,
      warned: result.warned,
      passed: result.passed,
      referred: result.referred,
      deptSlices,
      byDepartment: result.byDepartment,
      byDrug: result.byDrug,
      errors: result.errors,
      cacheHit: result.cacheHit,
      finished_at: new Date().toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(`
      INSERT INTO audit_log (run_id, action, actor, details)
      VALUES (?, 'simulation_failed', 'system', ?)
    `).run(runId, JSON.stringify({ error: msg }));
    emit('failed', 100, `演练失败: ${msg}`);
    throw err;
  }
}

// =============================================================================
// Helpers
// =============================================================================

function buildEmptyResult(runId: string): SimulationResult {
  return {
    run_id: runId,
    status: 'failed',
    total_orders: 0,
    intercepted: 0,
    warned: 0,
    passed: 0,
    referred: 0,
    deptSlices: [],
    byDepartment: {},
    byDrug: {},
    errors: ['医嘱数据为空'],
    cacheHit: false,
    finished_at: new Date().toISOString(),
  };
}

export function getSimulationResult(runId: string): SimulationResult | null {
  const db = getDatabase();
  const sim = getSimulation(runId);
  if (!sim) return null;

  if (sim.status !== 'completed' && sim.status !== 'failed') {
    return {
      run_id: runId,
      status: sim.status,
      total_orders: 0,
      intercepted: 0,
      warned: 0,
      passed: 0,
      referred: 0,
      deptSlices: [],
      byDepartment: {},
      byDrug: {},
      errors: [],
      cacheHit: false,
      finished_at: null,
    };
  }

  const logRow = db.prepare(
    "SELECT details FROM audit_log WHERE run_id = ? AND action = 'simulation_completed' ORDER BY id DESC LIMIT 1"
  ).get(runId) as Record<string, unknown> | undefined;

  const deptSlices: import('./dataLoader').DeptSlice[] = [];

  if (logRow?.details) {
    try {
      const details = JSON.parse(logRow.details as string);
      // Rebuild from audit (dept slices require re-run; return empty for now)
      void details;
    } catch {
      // ignore parse errors
    }
  }

  return {
    run_id: runId,
    status: sim.status,
    total_orders: 0,
    intercepted: 0,
    warned: 0,
    passed: 0,
    referred: 0,
    deptSlices,
    byDepartment: {},
    byDrug: {},
    errors: [],
    cacheHit: false,
    finished_at: sim.finished_at,
  };
}
