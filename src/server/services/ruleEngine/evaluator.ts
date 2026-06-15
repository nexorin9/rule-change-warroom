/**
 * 规则命中逻辑与动作执行
 * 规则执行器核心组件三：将解析后的 AST 应用于单条医嘱记录，实现规则匹配与动作执行
 */

import {
  AstNode,
  AstNodeType,
  ComparisonNode,
  LogicalNode,
  NotNode,
  VariableNode,
  NumberNode,
  StringNode,
} from './parser';

export enum ActionType {
  INTERCEPT = 'intercept', // 拦截：阻止执行
  WARN = 'warn',           // 警告：提醒但不阻止
  LOG = 'log',             // 记录：仅记录事件
  REFER = 'refer',         // 转介：需要人工复核
}

export interface Rule {
  id: string;
  name: string;
  condition: AstNode;       // 已解析的 AST
  action: ActionType;
  priority: number;         // 越小越优先
  message?: string;        // 动作执行时显示的消息
  enabled?: boolean;
}

export interface Order {
  [key: string]: unknown;
  // 常见字段示例：
  // order_id: string;
  // drug_code: string;
  // drug_name: string;
  // dept_code: string;
  // patient_id: string;
  // patient_age?: number;
  // patient_dept?: string;
  // order_time?: string;
  // dosage?: number;
  // unit?: string;
  // diagnosis_code?: string;
  // self_pay?: boolean;
  // total_fee?: number;
}

export interface EvaluationResult {
  ruleId: string;
  ruleName: string;
  action: ActionType;
  message: string;
  hit: boolean;
  order: Order;
}

export interface ConflictInfo {
  ruleId1: string;
  ruleId2: string;
  orderId: string;
  conflictType: 'mutual_exclusion' | 'priority_override';
  description: string;
}

/**
 * 解析变量路径，从 order 中提取值
 * 支持: order.drug_code, order.items[0].code, patient.age
 */
function resolveVariable(path: string, context: Record<string, unknown>): unknown {
  const parts = path.split(/\./);
  let current: unknown = context;

  for (const part of parts) {
    if (current === null || current === undefined) return undefined;

    // 处理数组索引，如 items[0]
    const bracketMatch = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\[([0-9]+)\]$/);
    if (bracketMatch) {
      const [, arrName, indexStr] = bracketMatch;
      const arr = (current as Record<string, unknown>)[arrName];
      if (Array.isArray(arr)) {
        current = arr[parseInt(indexStr, 10)];
      } else {
        return undefined;
      }
    } else {
      current = (current as Record<string, unknown>)[part];
    }
  }

  return current;
}

/**
 * 将字面量节点求值为实际值（若是变量则从上下文解析）
 */
function evaluateLiteral(
  node: VariableNode | NumberNode | StringNode,
  context: Record<string, unknown>
): unknown {
  if (node.type === AstNodeType.NUMBER) {
    return (node as NumberNode).value;
  }
  if (node.type === AstNodeType.STRING) {
    return (node as StringNode).value;
  }
  if (node.type === AstNodeType.VARIABLE) {
    return resolveVariable((node as VariableNode).path, context);
  }
  return undefined;
}

/**
 * AST 求值器
 * 将 AST 节点在给定上下文（order 记录）中求值
 */
export class Evaluator {
  /**
   * 对单个 AST 节点求值
   * @param node AST 节点
   * @param context 上下文（通常是单条 order 记录）
   */
  evaluate(node: AstNode, context: Record<string, unknown>): boolean {
    switch (node.type) {
      case AstNodeType.EQ: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const right = this.evaluateLiteral(n.right as VariableNode | NumberNode | StringNode, context);
        return String(left) === String(right);
      }
      case AstNodeType.NE: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const right = this.evaluateLiteral(n.right as VariableNode | NumberNode | StringNode, context);
        return String(left) !== String(right);
      }
      case AstNodeType.LT: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const right = this.evaluateLiteral(n.right as VariableNode | NumberNode | StringNode, context);
        return Number(left) < Number(right);
      }
      case AstNodeType.GT: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const right = this.evaluateLiteral(n.right as VariableNode | NumberNode | StringNode, context);
        return Number(left) > Number(right);
      }
      case AstNodeType.LTE: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const right = this.evaluateLiteral(n.right as VariableNode | NumberNode | StringNode, context);
        return Number(left) <= Number(right);
      }
      case AstNodeType.GTE: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const right = this.evaluateLiteral(n.right as VariableNode | NumberNode | StringNode, context);
        return Number(left) >= Number(right);
      }
      case AstNodeType.IN: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const rightArr = (n.right as (VariableNode | NumberNode | StringNode)[]).map(
          (item) => this.evaluateLiteral(item, context)
        );
        return rightArr.some((v) => String(v) === String(left));
      }
      case AstNodeType.BETWEEN: {
        const n = node as ComparisonNode;
        const left = this.evaluateLiteral(n.left, context);
        const bounds = n.right as (VariableNode | NumberNode | StringNode)[];
        const lower = Number(this.evaluateLiteral(bounds[0], context));
        const upper = Number(this.evaluateLiteral(bounds[1], context));
        const val = Number(left);
        return val >= lower && val <= upper;
      }
      case AstNodeType.AND: {
        const n = node as LogicalNode;
        return this.evaluate(n.left, context) && this.evaluate(n.right, context);
      }
      case AstNodeType.OR: {
        const n = node as LogicalNode;
        return this.evaluate(n.left, context) || this.evaluate(n.right, context);
      }
      case AstNodeType.NOT: {
        const n = node as NotNode;
        return !this.evaluate(n.operand, context);
      }
      case AstNodeType.VARIABLE: {
        const n = node as VariableNode;
        const val = resolveVariable(n.path, context);
        return Boolean(val);
      }
      case AstNodeType.NUMBER: {
        const n = node as NumberNode;
        return Boolean(n.value);
      }
      case AstNodeType.STRING: {
        const n = node as StringNode;
        return Boolean(n.value);
      }
      default:
        return false;
    }
  }

  private evaluateLiteral(
    node: VariableNode | NumberNode | StringNode,
    context: Record<string, unknown>
  ): unknown {
    return evaluateLiteral(node, context);
  }
}

/**
 * 规则匹配引擎
 * 将规则逐一应用于医嘱记录，返回命中的规则列表
 */
export class RuleMatchingEngine {
  private evaluator: Evaluator;

  constructor() {
    this.evaluator = new Evaluator();
  }

  /**
   * 对单条医嘱评估所有规则，返回命中的规则结果
   * @param order 单条医嘱记录
   * @param rules 规则列表（已按 priority 排序）
   */
  matchOrder(order: Order, rules: Rule[]): EvaluationResult[] {
    const results: EvaluationResult[] = [];

    for (const rule of rules) {
      if (rule.enabled === false) continue;

      const hit = this.evaluator.evaluate(rule.condition, order as Record<string, unknown>);
      results.push({
        ruleId: rule.id,
        ruleName: rule.name,
        action: rule.action,
        message: rule.message || `规则 ${rule.name} 命中`,
        hit,
        order,
      });
    }

    return results;
  }

  /**
   * 检测多条规则命中同一医嘱时的冲突
   * @param results 评估结果列表
   * @param allRules 所有规则定义
   */
  detectConflicts(results: EvaluationResult[], allRules: Rule[]): ConflictInfo[] {
    const conflicts: ConflictInfo[] = [];
    const hitResults = results.filter((r) => r.hit);

    // 按优先级排序命中的规则
    const sortedHits = hitResults.sort((a, b) => {
      const ruleA = allRules.find((r) => r.id === a.ruleId);
      const ruleB = allRules.find((r) => r.id === b.ruleId);
      return (ruleA?.priority ?? 999) - (ruleB?.priority ?? 999);
    });

    for (let i = 0; i < sortedHits.length; i++) {
      for (let j = i + 1; j < sortedHits.length; j++) {
        const ruleA = allRules.find((r) => r.id === sortedHits[i].ruleId);
        const ruleB = allRules.find((r) => r.id === sortedHits[j].ruleId);

        if (!ruleA || !ruleB) continue;

        // 互斥规则检测：相同优先级但动作不同
        if (ruleA.priority === ruleB.priority && ruleA.action !== ruleB.action) {
          conflicts.push({
            ruleId1: ruleA.id,
            ruleId2: ruleB.id,
            orderId: String(sortedHits[i].order.order_id || `order_${i}`),
            conflictType: 'mutual_exclusion',
            description: `规则 "${ruleA.name}" (${ruleA.action}) 与规则 "${ruleB.name}" (${ruleB.action}) 优先级相同但动作冲突`,
          });
        }

        // 优先级遮蔽检测：低优先级规则在高优先级之后命中
        if (ruleA.priority < ruleB.priority) {
          conflicts.push({
            ruleId1: ruleA.id,
            ruleId2: ruleB.id,
            orderId: String(sortedHits[i].order.order_id || `order_${i}`),
            conflictType: 'priority_override',
            description: `低优先级规则 "${ruleB.name}" 被高优先级规则 "${ruleA.name}" 遮蔽`,
          });
        }
      }
    }

    return conflicts;
  }
}

/**
 * 动作执行器
 * 根据规则命中的动作执行相应操作
 */
export class ActionExecutor {
  private intercepted: EvaluationResult[] = [];
  private warned: EvaluationResult[] = [];
  private logged: EvaluationResult[] = [];
  private referred: EvaluationResult[] = [];

  execute(results: EvaluationResult[]): void {
    for (const result of results) {
      if (!result.hit) continue;

      switch (result.action) {
        case ActionType.INTERCEPT:
          this.intercepted.push(result);
          break;
        case ActionType.WARN:
          this.warned.push(result);
          break;
        case ActionType.LOG:
          this.logged.push(result);
          break;
        case ActionType.REFER:
          this.referred.push(result);
          break;
      }
    }
  }

  getIntercepted(): EvaluationResult[] {
    return this.intercepted;
  }

  getWarned(): EvaluationResult[] {
    return this.warned;
  }

  getLogged(): EvaluationResult[] {
    return this.logged;
  }

  getReferred(): EvaluationResult[] {
    return this.referred;
  }

  getInterceptCount(): number {
    return this.intercepted.length;
  }

  getWarnCount(): number {
    return this.warned.length;
  }

  getSummary(): {
    intercepted: number;
    warned: number;
    logged: number;
    referred: number;
    total: number;
  } {
    return {
      intercepted: this.intercepted.length,
      warned: this.warned.length,
      logged: this.logged.length,
      referred: this.referred.length,
      total: this.intercepted.length + this.warned.length + this.logged.length + this.referred.length,
    };
  }

  reset(): void {
    this.intercepted = [];
    this.warned = [];
    this.logged = [];
    this.referred = [];
  }
}

export { resolveVariable, evaluateLiteral };