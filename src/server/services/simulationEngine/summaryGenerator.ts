export interface InterceptResult {
  rule_id: string;
  rule_name: string;
  action: 'intercept' | 'warn' | 'log' | 'refer';
  order_id: string;
  dept_code: string;
  dept_name: string;
  drug_name: string;
  self_pay: boolean;
  unit_price: number;
  quantity: number;
}

export interface DeptInterceptSummary {
  dept_code: string;
  dept_name: string;
  intercept_count: number;
  warn_count: number;
  pass_count: number;
  total_cost: number;
  self_pay_items: SelfPayItem[];
}

export interface SelfPayItem {
  order_id: string;
  drug_name: string;
  reason: string;
  unit_price: number;
  quantity: number;
  total_cost: number;
}

export interface FeeImpactSummary {
  total_self_pay_items: number;
  total_self_pay_cost: number;
  total_new_charges: number;
  total_cost: number;
  self_pay_items: SelfPayItem[];
}

export interface ChangeImpactSummary {
  generated_at: string;
  run_id: string;
  dept_summary: DeptInterceptSummary[];
  fee_impact: FeeImpactSummary;
  rule_stats: RuleStat[];
}

export interface RuleStat {
  rule_id: string;
  rule_name: string;
  intercepted_count: number;
  warn_count: number;
  intercept_rate: number;
}

export function generateDeptSummary(
  interceptResults: InterceptResult[],
  deptNames: Record<string, string>
): DeptInterceptSummary[] {
  const deptMap = new Map<string, DeptInterceptSummary>();

  for (const r of interceptResults) {
    if (!deptMap.has(r.dept_code)) {
      deptMap.set(r.dept_code, {
        dept_code: r.dept_code,
        dept_name: deptNames[r.dept_code] || r.dept_code,
        intercept_count: 0,
        warn_count: 0,
        pass_count: 0,
        total_cost: 0,
        self_pay_items: [],
      });
    }
    const s = deptMap.get(r.dept_code)!;
    const cost = r.unit_price * r.quantity;

    if (r.action === 'intercept') {
      s.intercept_count++;
    } else if (r.action === 'warn') {
      s.warn_count++;
    }

    s.total_cost += cost;

    if (r.self_pay) {
      s.self_pay_items.push({
        order_id: r.order_id,
        drug_name: r.drug_name,
        reason: `规则 ${r.rule_id} 拦截`,
        unit_price: r.unit_price,
        quantity: r.quantity,
        total_cost: cost,
      });
    }
  }

  return Array.from(deptMap.values());
}

export function generateFeeImpact(deptSummary: DeptInterceptSummary[]): FeeImpactSummary {
  const selfPayItems: SelfPayItem[] = [];
  let totalSelfPayCost = 0;
  let totalNewCharges = 0;
  let totalCost = 0;

  for (const d of deptSummary) {
    totalCost += d.total_cost;
    for (const item of d.self_pay_items) {
      selfPayItems.push(item);
      totalSelfPayCost += item.total_cost;
    }
    totalNewCharges += d.intercept_count * 50;
  }

  return {
    total_self_pay_items: selfPayItems.length,
    total_self_pay_cost: totalSelfPayCost,
    total_new_charges: totalNewCharges,
    total_cost: totalCost,
    self_pay_items: selfPayItems,
  };
}

export function generateRuleStats(interceptResults: InterceptResult[]): RuleStat[] {
  const ruleMap = new Map<string, RuleStat>();

  for (const r of interceptResults) {
    if (!ruleMap.has(r.rule_id)) {
      ruleMap.set(r.rule_id, {
        rule_id: r.rule_id,
        rule_name: r.rule_name,
        intercepted_count: 0,
        warn_count: 0,
        intercept_rate: 0,
      });
    }
    const s = ruleMap.get(r.rule_id)!;
    if (r.action === 'intercept') {
      s.intercepted_count++;
    } else if (r.action === 'warn') {
      s.warn_count++;
    }
  }

  const total = interceptResults.length || 1;
  for (const s of ruleMap.values()) {
    s.intercept_rate = s.intercepted_count / total;
  }

  return Array.from(ruleMap.values());
}

export function generateChangeImpactSummary(
  runId: string,
  interceptResults: InterceptResult[],
  deptNames: Record<string, string>
): ChangeImpactSummary {
  const deptSummary = generateDeptSummary(interceptResults, deptNames);
  const feeImpact = generateFeeImpact(deptSummary);
  const ruleStats = generateRuleStats(interceptResults);

  return {
    generated_at: new Date().toISOString(),
    run_id: runId,
    dept_summary: deptSummary,
    fee_impact: feeImpact,
    rule_stats: ruleStats,
  };
}