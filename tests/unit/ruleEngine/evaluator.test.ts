/**
 * 规则执行器求值器单元测试
 */

import { tokenize } from '../../../src/server/services/ruleEngine/tokenizer';
import { parse } from '../../../src/server/services/ruleEngine/parser';
import {
  Evaluator,
  RuleMatchingEngine,
  ActionExecutor,
  ActionType,
  Rule,
  Order,
} from '../../../src/server/services/ruleEngine/evaluator';

describe('Evaluator', () => {
  let evaluator: Evaluator;

  beforeEach(() => {
    evaluator = new Evaluator();
  });

  describe('基本比较运算', () => {
    it('should evaluate EQ comparison', () => {
      const tokens = tokenize("order.drug_code == 'J01'");
      const ast = parse(tokens);
      const context = { order: { drug_code: 'J01' } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { order: { drug_code: 'J02' } };
      expect(evaluator.evaluate(ast, context2)).toBe(false);
    });

    it('should evaluate NE comparison', () => {
      const tokens = tokenize("order.drug_code != 'J01'");
      const ast = parse(tokens);
      const context = { order: { drug_code: 'J02' } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });

    it('should evaluate GT comparison', () => {
      const tokens = tokenize('patient.age > 60');
      const ast = parse(tokens);
      const context = { patient: { age: 65 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { patient: { age: 55 } };
      expect(evaluator.evaluate(ast, context2)).toBe(false);
    });

    it('should evaluate LT comparison', () => {
      const tokens = tokenize('order.dosage < 100');
      const ast = parse(tokens);
      const context = { order: { dosage: 50 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });

    it('should evaluate GTE comparison', () => {
      const tokens = tokenize('patient.age >= 60');
      const ast = parse(tokens);
      const context = { patient: { age: 60 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });

    it('should evaluate LTE comparison', () => {
      const tokens = tokenize('order.total_fee <= 500');
      const ast = parse(tokens);
      const context = { order: { total_fee: 500 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });
  });

  describe('IN 和 BETWEEN', () => {
    it('should evaluate IN operator', () => {
      const tokens = tokenize("order.drug_code IN ('J01', 'J02', 'J03')");
      const ast = parse(tokens);
      const context = { order: { drug_code: 'J02' } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { order: { drug_code: 'J05' } };
      expect(evaluator.evaluate(ast, context2)).toBe(false);
    });

    it('should evaluate BETWEEN operator', () => {
      const tokens = tokenize('patient.age BETWEEN 18 AND 65');
      const ast = parse(tokens);
      const context = { patient: { age: 40 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { patient: { age: 70 } };
      expect(evaluator.evaluate(ast, context2)).toBe(false);
    });
  });

  describe('逻辑运算', () => {
    it('should evaluate AND', () => {
      const tokens = tokenize("order.drug_code == 'J01' AND patient.age > 60");
      const ast = parse(tokens);
      const context = { order: { drug_code: 'J01' }, patient: { age: 65 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { order: { drug_code: 'J01' }, patient: { age: 55 } };
      expect(evaluator.evaluate(ast, context2)).toBe(false);

      const context3 = { order: { drug_code: 'J02' }, patient: { age: 65 } };
      expect(evaluator.evaluate(ast, context3)).toBe(false);
    });

    it('should evaluate OR', () => {
      const tokens = tokenize("order.drug_code == 'J01' OR order.drug_code == 'J02'");
      const ast = parse(tokens);
      const context = { order: { drug_code: 'J01' } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { order: { drug_code: 'J02' } };
      expect(evaluator.evaluate(ast, context2)).toBe(true);

      const context3 = { order: { drug_code: 'J03' } };
      expect(evaluator.evaluate(ast, context3)).toBe(false);
    });

    it('should evaluate NOT', () => {
      const tokens = tokenize("NOT order.self_pay == true");
      const ast = parse(tokens);
      const context = { order: { self_pay: false } };
      expect(evaluator.evaluate(ast, context)).toBe(true);

      const context2 = { order: { self_pay: true } };
      expect(evaluator.evaluate(ast, context2)).toBe(false);
    });

    it('should handle parentheses and precedence', () => {
      const tokens = tokenize("(order.drug_code == 'J01' OR order.drug_code == 'J02') AND patient.age > 60");
      const ast = parse(tokens);
      const context = { order: { drug_code: 'J01' }, patient: { age: 65 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });
  });

  describe('变量路径解析', () => {
    it('should resolve nested path with array index', () => {
      const tokens = tokenize('order.items[0].code == "001"');
      const ast = parse(tokens);
      const context = {
        order: {
          items: [{ code: '001' }, { code: '002' }],
        },
      };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });

    it('should handle missing path gracefully', () => {
      const tokens = tokenize("order.nonexistent == 'test'");
      const ast = parse(tokens);
      const context = { order: {} };
      expect(evaluator.evaluate(ast, context)).toBe(false);
    });
  });

  describe('边界情况', () => {
    it('should handle numeric string comparison', () => {
      const tokens = tokenize('order.dosage == "100"');
      const ast = parse(tokens);
      const context = { order: { dosage: 100 } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });

    it('should handle boolean evaluation', () => {
      const tokens = tokenize('order.is_urgent');
      const ast = parse(tokens);
      const context = { order: { is_urgent: true } };
      expect(evaluator.evaluate(ast, context)).toBe(true);
    });
  });
});

describe('RuleMatchingEngine', () => {
  let engine: RuleMatchingEngine;
  let rules: Rule[];

  beforeEach(() => {
    engine = new RuleMatchingEngine();

    // 规则使用 order.xxx 路径，order 对象在上下文中通过 resolveVariable 解析
    rules = [
      {
        id: 'rule-001',
        name: '抗菌药物联用限制',
        // drug_type 和 combo_count 在 order 对象上
        condition: parse(tokenize("order.drug_type == 'antibiotic' AND order.combo_count > 2")),
        action: ActionType.INTERCEPT,
        priority: 1,
        message: '抗菌药物联用超过2种，拦截',
        enabled: true,
      },
      {
        id: 'rule-002',
        name: '剂量上限',
        condition: parse(tokenize('order.dosage > 500')),
        action: ActionType.WARN,
        priority: 2,
        message: '单次剂量超过500mg，提醒复核',
        enabled: true,
      },
      {
        id: 'rule-003',
        name: '自费项目提醒',
        condition: parse(tokenize('order.self_pay == true')),
        action: ActionType.LOG,
        priority: 3,
        message: '使用自费项目',
        enabled: true,
      },
      {
        id: 'rule-004',
        name: '已禁用规则',
        condition: parse(tokenize("order.drug_code == 'J01'")),
        action: ActionType.INTERCEPT,
        priority: 4,
        enabled: false,
      },
    ];
  });

  it('should match enabled rules against order', () => {
    // 构造 order 对象（外层包装 order 键，resolveVariable 会解析 order.xxx 路径）
    const orderContext: Record<string, unknown> = {
      order: {
        order_id: 'ORD-001',
        drug_type: 'antibiotic',
        combo_count: 3,
        drug_code: 'J01',
        dosage: 100,
        self_pay: false,
      },
    };

    const results = engine.matchOrder(orderContext as Order, rules);

    // disabled rule (rule-004) 被过滤，结果为 3 条
    expect(results).toHaveLength(3);

    // rule-001: drug_type='antibiotic' AND combo_count=3>2 → 应命中
    const rule001 = results.find((r) => r.ruleId === 'rule-001');
    expect(rule001?.hit).toBe(true);

    // rule-002: dosage=100 不 > 500 → 不命中
    const rule002 = results.find((r) => r.ruleId === 'rule-002');
    expect(rule002?.hit).toBe(false);

    // rule-003: self_pay=false → 不命中
    const rule003 = results.find((r) => r.ruleId === 'rule-003');
    expect(rule003?.hit).toBe(false);
  });

  it('should detect priority override conflicts', () => {
    const results = [
      {
        ruleId: 'rule-001',
        ruleName: '抗菌药物联用限制',
        action: ActionType.INTERCEPT,
        message: '拦截',
        hit: true,
        order: { order_id: 'ORD-001' } as Order,
      },
      {
        ruleId: 'rule-002',
        ruleName: '剂量上限',
        action: ActionType.WARN,
        message: '警告',
        hit: true,
        order: { order_id: 'ORD-001' } as Order,
      },
    ];

    const conflicts = engine.detectConflicts(results as any, rules);

    expect(conflicts.length).toBeGreaterThan(0);
    expect(conflicts[0].conflictType).toBe('priority_override');
  });

  it('should filter out disabled rules from results', () => {
    const orderContext: Record<string, unknown> = {
      order: {
        order_id: 'ORD-002',
        drug_code: 'J01',
      },
    };

    const results = engine.matchOrder(orderContext as Order, rules);

    // disabled rule 不出现在结果中
    const disabledRuleResult = results.find((r) => r.ruleId === 'rule-004');
    expect(disabledRuleResult).toBeUndefined();
  });
});

describe('ActionExecutor', () => {
  let executor: ActionExecutor;

  beforeEach(() => {
    executor = new ActionExecutor();
  });

  it('should categorize results by action type', () => {
    const mockResults = [
      {
        ruleId: 'rule-001',
        ruleName: '拦截规则',
        action: ActionType.INTERCEPT,
        message: '拦截',
        hit: true,
        order: { order_id: 'ORD-001' } as Order,
      },
      {
        ruleId: 'rule-002',
        ruleName: '警告规则',
        action: ActionType.WARN,
        message: '警告',
        hit: true,
        order: { order_id: 'ORD-002' } as Order,
      },
      {
        ruleId: 'rule-003',
        ruleName: '记录规则',
        action: ActionType.LOG,
        message: '记录',
        hit: true,
        order: { order_id: 'ORD-003' } as Order,
      },
      {
        ruleId: 'rule-004',
        ruleName: '转介规则',
        action: ActionType.REFER,
        message: '转介',
        hit: true,
        order: { order_id: 'ORD-004' } as Order,
      },
    ];

    executor.execute(mockResults as any);

    expect(executor.getIntercepted()).toHaveLength(1);
    expect(executor.getWarned()).toHaveLength(1);
    expect(executor.getLogged()).toHaveLength(1);
    expect(executor.getReferred()).toHaveLength(1);
  });

  it('should count results correctly', () => {
    const mockResults = [
      {
        ruleId: 'rule-001',
        ruleName: '规则1',
        action: ActionType.INTERCEPT,
        message: '拦截',
        hit: true,
        order: { order_id: 'ORD-001' } as Order,
      },
      {
        ruleId: 'rule-002',
        ruleName: '规则2',
        action: ActionType.INTERCEPT,
        message: '拦截',
        hit: true,
        order: { order_id: 'ORD-002' } as Order,
      },
      {
        ruleId: 'rule-003',
        ruleName: '规则3',
        action: ActionType.WARN,
        message: '警告',
        hit: true,
        order: { order_id: 'ORD-003' } as Order,
      },
    ];

    executor.execute(mockResults as any);

    expect(executor.getInterceptCount()).toBe(2);
    expect(executor.getWarnCount()).toBe(1);
    expect(executor.getSummary()).toEqual({
      intercepted: 2,
      warned: 1,
      logged: 0,
      referred: 0,
      total: 3,
    });
  });

  it('should ignore non-hit results', () => {
    const mockResults = [
      {
        ruleId: 'rule-001',
        ruleName: '规则1',
        action: ActionType.INTERCEPT,
        message: '拦截',
        hit: false,
        order: { order_id: 'ORD-001' } as Order,
      },
    ];

    executor.execute(mockResults as any);
    expect(executor.getInterceptCount()).toBe(0);
  });

  it('should reset state', () => {
    const mockResults = [
      {
        ruleId: 'rule-001',
        ruleName: '规则1',
        action: ActionType.INTERCEPT,
        message: '拦截',
        hit: true,
        order: { order_id: 'ORD-001' } as Order,
      },
    ];

    executor.execute(mockResults as any);
    expect(executor.getInterceptCount()).toBe(1);

    executor.reset();
    expect(executor.getInterceptCount()).toBe(0);
  });
});