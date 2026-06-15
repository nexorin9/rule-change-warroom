import { OrderRecord } from './dataLoader';

export interface RuleSlice {
  rule_id: string;
  total: number;
  intercepted: number;
  warned: number;
  passed: number;
  intercept_rate: number;
  intercept_cost: number;
  affected_depts: string[];
  affected_drugs: string[];
  dept_count: number;
  drug_count: number;
}

export interface InterceptDetail {
  order_id: string;
  patient_id: string;
  dept_code: string;
  dept_name: string;
  drug_generic_name: string;
  drug_code: string;
  diagnosis_name: string;
  order_date: string;
  cost: number;
  action: string;
}

export interface RuleSliceResult {
  rules: RuleSlice[];
  total_rules: number;
  metadata: {
    total_orders: number;
    orders_with_rule: number;
    generated_at: string;
  };
}

function getStatusAndRule(record: OrderRecord): { status: string; ruleId: string } {
  return {
    status: record.intercept_status || 'passed',
    ruleId: record.intercept_rule_id || '',
  };
}

export function sliceByRule(orders: OrderRecord[]): RuleSlice[] {
  const ruleMap = new Map<string, RuleSlice>();

  for (const order of orders) {
    const { status, ruleId } = getStatusAndRule(order);

    if (status === 'passed' || !ruleId) {
      continue;
    }

    if (!ruleMap.has(ruleId)) {
      ruleMap.set(ruleId, {
        rule_id: ruleId,
        total: 0,
        intercepted: 0,
        warned: 0,
        passed: 0,
        intercept_rate: 0,
        intercept_cost: 0,
        affected_depts: [],
        affected_drugs: [],
        dept_count: 0,
        drug_count: 0,
      });
    }

    const slice = ruleMap.get(ruleId)!;
    slice.total += 1;

    if (status === 'intercepted') {
      slice.intercepted += 1;
      slice.intercept_cost += order.cost;
    } else if (status === 'warned') {
      slice.warned += 1;
    }

    if (!slice.affected_depts.includes(order.dept_code)) {
      slice.affected_depts.push(order.dept_code);
    }
    if (!slice.affected_drugs.includes(order.drug_generic_name)) {
      slice.affected_drugs.push(order.drug_generic_name);
    }

    ruleMap.set(ruleId, slice);
  }

  for (const slice of ruleMap.values()) {
    slice.dept_count = slice.affected_depts.length;
    slice.drug_count = slice.affected_drugs.length;
    slice.intercept_rate =
      slice.total > 0
        ? Math.round((slice.intercepted / slice.total) * 10000) / 100
        : 0;
  }

  return Array.from(ruleMap.values()).sort((a, b) => b.total - a.total);
}

export function getInterceptDetails(
  orders: OrderRecord[],
  ruleId: string
): InterceptDetail[] {
  const details: InterceptDetail[] = [];

  for (const order of orders) {
    if (order.intercept_rule_id === ruleId && order.intercept_status !== 'passed') {
      details.push({
        order_id: order.order_id,
        patient_id: order.patient_id,
        dept_code: order.dept_code,
        dept_name: order.dept_name,
        drug_generic_name: order.drug_generic_name,
        drug_code: order.drug_code,
        diagnosis_name: order.diagnosis_name,
        order_date: order.order_date,
        cost: order.cost,
        action: order.intercept_action || order.intercept_status || 'unknown',
      });
    }
  }

  return details.sort((a, b) => a.order_date.localeCompare(b.order_date));
}

export function sliceByRuleWithDrilldown(
  orders: OrderRecord[]
): RuleSliceResult {
  const slices = sliceByRule(orders);
  const ordersWithRule = orders.filter(
    o => o.intercept_status !== 'passed' && o.intercept_rule_id
  );

  return {
    rules: slices,
    total_rules: slices.length,
    metadata: {
      total_orders: orders.length,
      orders_with_rule: ordersWithRule.length,
      generated_at: new Date().toISOString(),
    },
  };
}

export function buildRuleStats(
  orders: OrderRecord[]
): {
  labels: string[];
  datasets: { label: string; data: number[] }[];
} {
  const slices = sliceByRule(orders);
  const labels = slices.map(s => s.rule_id);

  return {
    labels,
    datasets: [
      { label: '拦截', data: slices.map(s => s.intercepted) },
      { label: '警告', data: slices.map(s => s.warned) },
      { label: '总计', data: slices.map(s => s.total) },
      { label: '拦截率%', data: slices.map(s => s.intercept_rate) },
    ],
  };
}