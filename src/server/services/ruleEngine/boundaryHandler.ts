// Types defined locally - no external import needed

export interface Order {
  [key: string]: unknown;
  order_id?: string | number;
  drug_code?: string;
  drug_name?: string;
  dept_code?: string;
  dept_name?: string;
  patient_id?: string | number;
  patient_age?: number;
  patient_dept?: string;
  order_time?: string;
  dosage?: number;
  unit?: string;
  diagnosis_code?: string;
  self_pay?: boolean;
  total_fee?: number;
}

export interface Rule {
  id: string;
  condition: string;
  action: 'intercept' | 'warn' | 'log' | 'refer';
  priority?: number;
}

export interface EvaluationResult {
  ruleId: string;
  orderId: string;
  action: string;
  hit: boolean;
}

export interface BoundaryResult {
  intercepted: EvaluationResult[];
  warnings: string[];
  partialResult?: EvaluationResult[];
  errors: string[];
}

interface Context {
  visitedRules?: Set<string>;
  startTime?: number;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;

/**
 * 处理空规则集：返回空拦截列表，不抛异常
 */
export function handleEmptyRuleSet(): BoundaryResult {
  return {
    intercepted: [],
    warnings: [],
    partialResult: [],
    errors: [],
  };
}

/**
 * 检测规则循环引用（防死循环）
 */
export function detectCycle(rules: Rule[], context: Context = {}): string[] {
  const visited = context.visitedRules || new Set<string>();
  const cycles: string[] = [];

  function dfs(ruleId: string, path: Set<string>): boolean {
    if (visited.has(ruleId)) return false;
    if (path.has(ruleId)) {
      cycles.push(ruleId);
      return true;
    }

    path.add(ruleId);
    const rule = rules.find((r) => r.id === ruleId);
    if (!rule) {
      path.delete(ruleId);
      return false;
    }

    // Check for self-reference
    if (rule.condition.includes(ruleId)) {
      cycles.push(ruleId);
    }

    path.delete(ruleId);
    visited.add(ruleId);
    return false;
  }

  for (const rule of rules) {
    dfs(rule.id, new Set<string>());
  }

  return cycles;
}

/**
 * 检测规则条件表达式求值超时
 */
export function checkTimeout(context: Context): boolean {
  if (!context.startTime || !context.timeoutMs) return false;
  return Date.now() - context.startTime > context.timeoutMs;
}

/**
 * 一条规则匹配多条医嘱（遍历批量处理）
 */
export function matchRuleToOrders(
  rule: Rule,
  orders: Order[],
  evaluateFn: (rule: Rule, order: Order, context?: Context) => EvaluationResult | null
): EvaluationResult[] {
  const results: EvaluationResult[] = [];

  for (const order of orders) {
    try {
      const result = evaluateFn(rule, order);
      if (result && result.hit) {
        results.push(result);
      }
    } catch {
      // skip individual order errors, continue processing
    }
  }

  return results;
}

/**
 * 字段缺失时的友好错误（返回 partial_result + warning）
 */
export function handleMissingFields(
  order: Order,
  requiredFields: string[]
): { missingFields: string[]; partialOrder: Partial<Order> } {
  const missingFields: string[] = [];
  const partialOrder: Partial<Order> = {};

  for (const field of requiredFields) {
    const value = (order as Record<string, unknown>)[field];
    if (value === undefined || value === null || value === '') {
      missingFields.push(field);
    } else {
      (partialOrder as Record<string, unknown>)[field] = value;
    }
  }

  return { missingFields, partialOrder };
}

/**
 * 批量医嘱边界处理主入口
 */
export function processBatchWithBoundary(
  rules: Rule[],
  orders: Order[],
  evaluateFn: (rule: Rule, order: Order, context?: Context) => EvaluationResult | null,
  context: Context = {}
): BoundaryResult {
  const intercepted: EvaluationResult[] = [];
  const warnings: string[] = [];
  const partialResult: EvaluationResult[] = [];
  const errors: string[] = [];

  // 空规则集处理
  if (!rules || rules.length === 0) {
    return handleEmptyRuleSet();
  }

  // 循环引用检测
  const cycles = detectCycle(rules, context);
  if (cycles.length > 0) {
    warnings.push(`检测到规则循环引用: ${cycles.join(', ')}`);
  }

  // 超时检测初始化
  const ctx: Context = {
    visitedRules: new Set<string>(),
    startTime: context.startTime || Date.now(),
    timeoutMs: context.timeoutMs || DEFAULT_TIMEOUT_MS,
  };

  // 批量处理
  for (const rule of rules) {
    if (checkTimeout(ctx)) {
      errors.push('规则求值超时');
      break;
    }

    try {
      const results = matchRuleToOrders(rule, orders, evaluateFn);
      intercepted.push(...results);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      warnings.push(`规则 ${rule.id} 处理异常: ${msg}`);
    }
  }

  return {
    intercepted,
    warnings,
    partialResult,
    errors,
  };
}