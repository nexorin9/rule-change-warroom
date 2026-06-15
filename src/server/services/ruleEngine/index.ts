/**
 * 规则引擎入口与批量评估
 * 规则执行器核心组件六：统一入口，加载规则包文件，暴露 evaluate(orders, rules) 接口，返回拦截统计
 */

import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'yaml';
import { tokenize } from './tokenizer';
import { Parser } from './parser';
import { Evaluator, ActionExecutor, ActionType } from './evaluator';
import { detectConflicts, RulePackage as ConflictRulePackage, ConflictReport } from './conflictDetector';

// =============================================================================
// Types
// =============================================================================

/** 规则定义（入口统一格式） */
export interface Rule {
  id: string;
  name: string;
  /** 条件表达式字符串，如 "order.drug_code == 'J01' AND patient.age > 60" */
  condition: string;
  action: 'intercept' | 'warn' | 'log' | 'refer';
  priority?: number;        // 越小越优先，默认 999
  message?: string;         // 命中时显示的消息
  enabled?: boolean;
  description?: string;
}

/** 医嘱记录 */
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

/** 规则包 */
export interface RulePackage {
  version_id: string;
  policy_ref?: string;
  uploaded_at?: string;
  rules: Rule[];
}

/** 单条规则命中结果 */
export interface RuleHit {
  ruleId: string;
  ruleName: string;
  action: string;
  message: string;
  order: Order;
}

/** 批量评估结果 */
export interface BatchEvaluationResult {
  total: number;
  intercepted: number;
  warned: number;
  passed: number;
  referred: number;
  /** 被拦截的医嘱列表 */
  interceptedOrders: Order[];
  /** 被警告的医嘱列表 */
  warnedOrders: Order[];
  /** 冲突报告 */
  conflicts: ConflictReport[];
  /** 错误信息 */
  errors: string[];
  /** 科室维度拦截统计 { dept_code -> count } */
  byDepartment: Record<string, number>;
  /** 药品维度拦截统计 { drug_code -> count } */
  byDrug: Record<string, number>;
  /** 缓存是否命中 */
  cacheHit: boolean;
}

/** 规则包校验错误 */
export interface ValidationError {
  field: string;
  message: string;
  rule_id?: string;
}

// =============================================================================
// Schema Validation
// =============================================================================

function validateRulePackage(pkg: unknown): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!pkg || typeof pkg !== 'object') {
    errors.push({ field: 'root', message: '规则包必须是对象' });
    return errors;
  }

  const p = pkg as Record<string, unknown>;

  if (!p.version_id || typeof p.version_id !== 'string') {
    errors.push({ field: 'version_id', message: 'version_id 必须是字符串' });
  }

  if (!Array.isArray(p.rules)) {
    errors.push({ field: 'rules', message: 'rules 必须是数组' });
  } else {
    p.rules.forEach((rule: unknown, idx: number) => {
      if (!rule || typeof rule !== 'object') {
        errors.push({ field: `rules[${idx}]`, message: '规则必须是对象', rule_id: String(idx) });
        return;
      }
      const r = rule as Record<string, unknown>;
      if (!r.id || typeof r.id !== 'string') {
        errors.push({ field: `rules[${idx}].id`, message: '规则 id 必须是字符串', rule_id: String(idx) });
      }
      if (!r.condition || typeof r.condition !== 'string') {
        errors.push({ field: `rules[${idx}].condition`, message: '规则 condition 必须是字符串', rule_id: String(r.id) });
      }
      if (r.action && !['intercept', 'warn', 'log', 'refer'].includes(r.action as string)) {
        errors.push({ field: `rules[${idx}].action`, message: 'action 必须是 intercept/warn/log/refer 之一', rule_id: String(r.id) });
      }
    });
  }

  return errors;
}

// =============================================================================
// Rule Engine Cache
// =============================================================================

interface CacheEntry {
  result: BatchEvaluationResult;
  timestamp: number;
}

const evaluationCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 分钟

function getCacheKey(orders: Order[], rules: Rule[]): string {
  const orderIds = orders.map(o => o.order_id).join(',');
  const ruleIds = rules.map(r => r.id).join(',');
  return `${orderIds}||${ruleIds}`;
}

function getCachedResult(key: string): BatchEvaluationResult | null {
  const entry = evaluationCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    evaluationCache.delete(key);
    return null;
  }
  return entry.result;
}

function setCachedResult(key: string, result: BatchEvaluationResult): void {
  evaluationCache.set(key, { result, timestamp: Date.now() });
}

// =============================================================================
// Rule Package Loading
// =============================================================================

/**
 * 从文件加载规则包（支持 JSON 和 YAML）
 */
export function loadRulePackage(filePath: string): { pkg?: RulePackage; errors: ValidationError[] } {
  const errors: ValidationError[] = [];

  if (!fs.existsSync(filePath)) {
    errors.push({ field: 'file', message: `文件不存在: ${filePath}` });
    return { errors };
  }

  const ext = path.extname(filePath).toLowerCase();
  let raw: unknown;

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    if (ext === '.yaml' || ext === '.yml') {
      raw = yaml.parse(content);
    } else {
      raw = JSON.parse(content);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errors.push({ field: 'file', message: `文件解析失败: ${msg}` });
    return { errors };
  }

  const validationErrors = validateRulePackage(raw);
  if (validationErrors.length > 0) {
    return { errors: validationErrors };
  }

  const pkg = raw as RulePackage;
  return { pkg, errors: [] };
}

/**
 * 从字符串加载规则包（用于 API 传入 JSON/YAML 内容）
 */
export function parseRulePackage(content: string, format: 'json' | 'yaml' = 'json'): { pkg?: RulePackage; errors: ValidationError[] } {
  const errors: ValidationError[] = [];

  let raw: unknown;
  try {
    if (format === 'yaml') {
      raw = yaml.parse(content);
    } else {
      raw = JSON.parse(content);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    errors.push({ field: 'content', message: `内容解析失败: ${msg}` });
    return { errors };
  }

  const validationErrors = validateRulePackage(raw);
  if (validationErrors.length > 0) {
    return { errors: validationErrors };
  }

  return { pkg: raw as RulePackage, errors: [] };
}

// =============================================================================
// Batch Evaluation
// =============================================================================

/**
 * 批量医嘱评估核心接口
 * @param orders 医嘱列表
 * @param rules 规则列表
 * @param skipCache 是否跳过缓存（默认 false）
 */
export function evaluateOrders(
  orders: Order[],
  rules: Rule[],
  skipCache = false
): BatchEvaluationResult {
  // 空规则集处理
  if (!rules || rules.length === 0) {
    return {
      total: orders.length,
      intercepted: 0,
      warned: 0,
      passed: orders.length,
      referred: 0,
      interceptedOrders: [],
      warnedOrders: [],
      conflicts: [],
      errors: [],
      byDepartment: {},
      byDrug: {},
      cacheHit: false,
    };
  }

  // 检查缓存
  if (!skipCache) {
    const cacheKey = getCacheKey(orders, rules);
    const cached = getCachedResult(cacheKey);
    if (cached) {
      return { ...cached, cacheHit: true };
    }
  }

  const evaluator = new Evaluator();
  const actionExecutor = new ActionExecutor();

  // 按 priority 排序
  const sortedRules = [...rules].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));

  // 构建 conflictDetector 需要的格式
  const rulePkgForConflict: ConflictRulePackage = {
    version_id: 'batch',
    rules: sortedRules.map(r => ({
      id: r.id,
      condition: r.condition,
      action: { type: r.action },
      priority: r.priority,
      enabled: r.enabled,
    })),
  };

  const conflicts = detectConflicts(rulePkgForConflict);

  // 逐条医嘱评估
  const parseErrors: string[] = [];
  const actionMap: Record<string, import('./evaluator').ActionType> = {
    intercept: ActionType.INTERCEPT,
    warn: ActionType.WARN,
    log: ActionType.LOG,
    refer: ActionType.REFER,
  };

  for (const order of orders) {
    for (const rule of sortedRules) {
      if (rule.enabled === false) continue;

      let ast: import('./parser').AstNode | null = null;

      // 解析条件表达式
      try {
        const tokens = tokenize(rule.condition);
        const parser = new Parser();
        ast = parser.parse(tokens);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        parseErrors.push(`规则 ${rule.id} 条件 "${rule.condition}" 解析失败: ${msg}`);
        continue;
      }

      try {
        const hit = evaluator.evaluate(ast, order as Record<string, unknown>);
        if (hit) {
          actionExecutor.execute([{
            ruleId: rule.id,
            ruleName: rule.name || rule.id,
            action: actionMap[rule.action] || ActionType.LOG,
            message: rule.message || `规则 ${rule.name} 命中`,
            hit: true,
            order,
          }]);
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        parseErrors.push(`规则 ${rule.id} 求值失败: ${msg}`);
      }
    }
  }

  const interceptedOrders = actionExecutor.getIntercepted().map(r => r.order);
  const warnedOrders = actionExecutor.getWarned().map(r => r.order);

  // 统计
  const byDepartment: Record<string, number> = {};
  const byDrug: Record<string, number> = {};

  for (const order of interceptedOrders) {
    const dept = String(order.dept_code ?? 'unknown');
    byDepartment[dept] = (byDepartment[dept] ?? 0) + 1;

    const drug = String(order.drug_code ?? 'unknown');
    byDrug[drug] = (byDrug[drug] ?? 0) + 1;
  }

  const summary = actionExecutor.getSummary();

  const result: BatchEvaluationResult = {
    total: orders.length,
    intercepted: summary.intercepted,
    warned: summary.warned,
    passed: orders.length - summary.intercepted - summary.warned - summary.referred,
    referred: summary.referred,
    interceptedOrders,
    warnedOrders,
    conflicts,
    errors: parseErrors,
    byDepartment,
    byDrug,
    cacheHit: false,
  };

  // 写入缓存
  if (!skipCache) {
    const cacheKey = getCacheKey(orders, rules);
    setCachedResult(cacheKey, result);
  }

  return result;
}

/**
 * 清除规则引擎缓存
 */
export function clearCache(): void {
  evaluationCache.clear();
}

/**
 * 获取缓存统计
 */
export function getCacheStats(): { size: number; ttlMs: number } {
  return { size: evaluationCache.size, ttlMs: CACHE_TTL_MS };
}
