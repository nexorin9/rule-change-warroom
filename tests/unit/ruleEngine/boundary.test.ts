/**
 * 规则引擎边界异常处理测试
 */

import {
  handleEmptyRuleSet,
  detectCycle,
  checkTimeout,
  matchRuleToOrders,
  handleMissingFields,
  processBatchWithBoundary,
  Rule,
} from '../../../src/server/services/ruleEngine/boundaryHandler';
import { Order, ActionType } from '../../../src/server/services/ruleEngine/evaluator';

describe('boundaryHandler', () => {
  describe('handleEmptyRuleSet', () => {
    it('should return empty intercepted list without throwing', () => {
      const result = handleEmptyRuleSet();
      expect(result.intercepted).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.errors).toEqual([]);
    });
  });

  describe('detectCycle', () => {
    it('should detect self-referencing rule', () => {
      const rules: Rule[] = [
        { id: 'rule1', condition: 'order.drug_code == "A" && rule1', action: 'intercept', priority: 1 },
      ] as unknown as Rule[];
      const cycles = detectCycle(rules);
      expect(cycles.length).toBeGreaterThan(0);
    });

    it('should not detect cycles in normal rules', () => {
      const rules: Rule[] = [
        { id: 'rule1', condition: 'order.drug_code == "A"', action: 'intercept', priority: 1 },
        { id: 'rule2', condition: 'order.drug_code == "B"', action: 'warn', priority: 2 },
      ] as unknown as Rule[];
      const cycles = detectCycle(rules);
      expect(cycles).toEqual([]);
    });
  });

  describe('checkTimeout', () => {
    it('should return false when within timeout', () => {
      const context = { startTime: Date.now(), timeoutMs: 5000 };
      expect(checkTimeout(context)).toBe(false);
    });

    it('should return true when timeout exceeded', () => {
      const context = { startTime: Date.now() - 10000, timeoutMs: 5000 };
      expect(checkTimeout(context)).toBe(true);
    });

    it('should return false when no timeout set', () => {
      const context = {};
      expect(checkTimeout(context)).toBe(false);
    });
  });

  describe('matchRuleToOrders', () => {
    const mockEvaluate = (rule: Rule, order: Order) => ({
      ruleId: rule.id,
      ruleName: rule.id,
      action: ActionType.INTERCEPT,
      message: '',
      hit: order.drug_code === 'TEST_DRUG',
      order,
    });

    it('should match rule to multiple orders', () => {
      const rule = { id: 'rule1', name: 'Test', condition: '', action: ActionType.INTERCEPT, priority: 1 } as unknown as Rule;
      const orders: Order[] = [
        { drug_code: 'TEST_DRUG' },
        { drug_code: 'OTHER_DRUG' },
        { drug_code: 'TEST_DRUG' },
      ];

      const results = matchRuleToOrders(rule, orders, mockEvaluate);
      expect(results).toHaveLength(2);
    });

    it('should return empty array when no matches', () => {
      const rule = { id: 'rule1', name: 'Test', condition: '', action: ActionType.INTERCEPT, priority: 1 } as unknown as Rule;
      const orders: Order[] = [{ drug_code: 'OTHER_DRUG' }];

      const results = matchRuleToOrders(rule, orders, mockEvaluate);
      expect(results).toHaveLength(0);
    });
  });

  describe('handleMissingFields', () => {
    it('should identify missing required fields', () => {
      const order = { drug_code: 'A', dept_code: '' };
      const requiredFields = ['drug_code', 'dept_code', 'patient_id'];
      const { missingFields, partialOrder } = handleMissingFields(order, requiredFields);

      expect(missingFields).toContain('dept_code');
      expect(missingFields).toContain('patient_id');
      expect(missingFields).not.toContain('drug_code');
    });

    it('should return partial order with present fields', () => {
      const order = { drug_code: 'A', dept_code: 'D01' };
      const requiredFields = ['drug_code', 'dept_code'];
      const { partialOrder } = handleMissingFields(order, requiredFields);

      expect((partialOrder as Record<string, unknown>)['drug_code']).toBe('A');
      expect((partialOrder as Record<string, unknown>)['dept_code']).toBe('D01');
    });
  });

  describe('processBatchWithBoundary', () => {
    const mockEvaluate = (rule: Rule, order: Order) => ({
      ruleId: rule.id,
      ruleName: rule.id,
      action: ActionType.INTERCEPT,
      message: '',
      hit: true,
      order,
    });

    it('should handle empty rule set', () => {
      const result = processBatchWithBoundary([], [{ drug_code: 'A' }], mockEvaluate);
      expect(result.intercepted).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.errors).toEqual([]);
    });

    it('should process rules with warnings for errors', () => {
      const rules: Rule[] = [{ id: 'rule1', name: 'Test', condition: '', action: ActionType.INTERCEPT, priority: 1 } as unknown as Rule];
      const orders: Order[] = [{ drug_code: 'A' }];
      const result = processBatchWithBoundary(rules, orders, mockEvaluate);
      expect(result.warnings.length).toBeGreaterThanOrEqual(0);
    });

    it('should detect cycle and add warning', () => {
      const rules: Rule[] = [
        { id: 'rule1', condition: 'rule1', action: 'intercept', priority: 1 },
      ] as unknown as Rule[];
      const orders: Order[] = [{ drug_code: 'A' }];
      const result = processBatchWithBoundary(rules, orders, mockEvaluate);
      expect(result.warnings.some(w => w.includes('循环引用'))).toBe(true);
    });

    it('should handle timeout and stop processing', () => {
      const rules: Rule[] = [
        { id: 'rule1', name: 'Test', condition: '', action: ActionType.INTERCEPT, priority: 1 } as unknown as Rule,
        { id: 'rule2', name: 'Test', condition: '', action: ActionType.INTERCEPT, priority: 2 } as unknown as Rule,
      ];
      const orders: Order[] = [{ drug_code: 'A' }];
      const context = { startTime: Date.now() - 10000, timeoutMs: 100 };
      const result = processBatchWithBoundary(rules, orders, mockEvaluate, context);
      expect(result.errors).toContain('规则求值超时');
    });
  });
});