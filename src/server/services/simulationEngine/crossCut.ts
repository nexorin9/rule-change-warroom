import { OrderRecord } from './dataLoader';

export interface CrossCutCell {
  dept_code: string;
  time_period: string;
  rule_id: string;
  total: number;
  intercepted: number;
  warned: number;
  passed: number;
  intercept_cost: number;
}

export interface CrossCutResult {
  cells: CrossCutCell[];
  metadata: {
    total_orders: number;
    unique_depts: string[];
    unique_periods: string[];
    unique_rules: string[];
    dept_count: number;
    period_count: number;
    rule_count: number;
    sparse_nonzero_count: number;
    sparse_total_possible: number;
    sparsity_ratio: number;
    generated_at: string;
    computation_time_ms: number;
  };
}

type SparseKey = string;

function makeKey(dept: string, period: string, rule: string): SparseKey {
  return `${dept}\x00${period}\x00${rule}`;
}

function formatPeriod(orderDate: string, granularity: 'day' | 'week' | 'month'): string {
  const d = new Date(orderDate);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const firstDayOfYear = new Date(year, 0, 1);
  const pastDaysOfYear = (d.getTime() - firstDayOfYear.getTime()) / 86400000;
  const week = Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
  switch (granularity) {
    case 'day':
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    case 'week':
      return `${year}-W${String(week).padStart(2, '0')}`;
    case 'month':
      return `${year}-${String(month).padStart(2, '0')}`;
  }
}

function getStatusAndRule(record: OrderRecord): { status: string; ruleId: string; action: string } {
  return {
    status: record.intercept_status || 'passed',
    ruleId: record.intercept_rule_id || '',
    action: record.intercept_action || record.intercept_status || 'passed',
  };
}

export interface CrossCutOptions {
  granularity?: 'day' | 'week' | 'month';
}

export function computeCrossCut(
  orders: OrderRecord[],
  options: CrossCutOptions = {}
): CrossCutResult {
  const granularity = options.granularity || 'day';
  const start = Date.now();

  const sparse = new Map<SparseKey, CrossCutCell>();
  const depts = new Set<string>();
  const periods = new Set<string>();
  const rules = new Set<string>();

  for (const order of orders) {
    const { status, ruleId } = getStatusAndRule(order);
    const period = formatPeriod(order.order_date, granularity);

    if (ruleId) rules.add(ruleId);
    depts.add(order.dept_code);
    periods.add(period);

    const key = makeKey(order.dept_code, period, ruleId || '__none__');
    let cell = sparse.get(key);
    if (!cell) {
      cell = {
        dept_code: order.dept_code,
        time_period: period,
        rule_id: ruleId || '__none__',
        total: 0,
        intercepted: 0,
        warned: 0,
        passed: 0,
        intercept_cost: 0,
      };
      sparse.set(key, cell);
    }

    cell.total += 1;
    const act = status === 'intercepted' ? 'intercept' : status === 'warned' ? 'warn' : 'passed';
    if (act === 'intercept') {
      cell.intercepted += 1;
      cell.intercept_cost += order.cost;
    } else if (act === 'warn') {
      cell.warned += 1;
    } else {
      cell.passed += 1;
    }
  }

  const cells = Array.from(sparse.values()).sort((a, b) => {
    const dc = a.dept_code.localeCompare(b.dept_code);
    if (dc !== 0) return dc;
    return a.time_period.localeCompare(b.time_period);
  });

  const uniqueDepts = Array.from(depts).sort();
  const uniquePeriods = Array.from(periods).sort();
  const uniqueRules = Array.from(rules).sort();
  const sparseTotalPossible = uniqueDepts.length * uniquePeriods.length * (uniqueRules.length || 1);
  const sparsityRatio = sparseTotalPossible > 0
    ? Math.round((1 - sparse.size / sparseTotalPossible) * 10000) / 100
    : 0;

  return {
    cells,
    metadata: {
      total_orders: orders.length,
      unique_depts: uniqueDepts,
      unique_periods: uniquePeriods,
      unique_rules: uniqueRules,
      dept_count: uniqueDepts.length,
      period_count: uniquePeriods.length,
      rule_count: uniqueRules.length,
      sparse_nonzero_count: sparse.size,
      sparse_total_possible: sparseTotalPossible,
      sparsity_ratio: sparsityRatio,
      generated_at: new Date().toISOString(),
      computation_time_ms: Date.now() - start,
    },
  };
}

export function queryCrossCut(
  orders: OrderRecord[],
  deptCodes?: string[],
  periods?: string[],
  ruleIds?: string[],
  options: CrossCutOptions = {}
): CrossCutCell[] {
  const result = computeCrossCut(orders, options);
  return result.cells.filter(cell => {
    if (deptCodes && deptCodes.length > 0 && !deptCodes.includes(cell.dept_code)) return false;
    if (periods && periods.length > 0 && !periods.includes(cell.time_period)) return false;
    if (ruleIds && ruleIds.length > 0) {
      const effectiveRuleId = cell.rule_id === '__none__' ? '' : cell.rule_id;
      if (!ruleIds.includes(effectiveRuleId)) return false;
    }
    return true;
  });
}

export function getSparseMatrix(
  orders: OrderRecord[],
  options: CrossCutOptions = {}
): Map<SparseKey, CrossCutCell> {
  const result = computeCrossCut(orders, options);
  const map = new Map<SparseKey, CrossCutCell>();
  for (const cell of result.cells) {
    map.set(makeKey(cell.dept_code, cell.time_period, cell.rule_id), cell);
  }
  return map;
}

export function crossCutToJson(result: CrossCutResult): string {
  return JSON.stringify(result, null, 2);
}

export function benchmarkCrossCut(
  orders: OrderRecord[],
  options: CrossCutOptions = {}
): { result: CrossCutResult; passed: boolean } {
  const result = computeCrossCut(orders, options);
  const passed = result.metadata.computation_time_ms < 100;
  return { result, passed };
}