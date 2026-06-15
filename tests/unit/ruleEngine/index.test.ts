/**
 * 规则引擎入口与批量评估 — 单元测试
 */

import { evaluateOrders, loadRulePackage, parseRulePackage, clearCache, getCacheStats, RulePackage, Order, Rule } from '../../../src/server/services/ruleEngine/index';
import * as fs from 'fs';
import * as path from 'path';

describe('规则引擎入口', () => {
  beforeEach(() => {
    clearCache();
  });

  describe('evaluateOrders — 空规则集', () => {
    it('空规则集应返回空拦截列表，不抛异常', () => {
      const orders: Order[] = [
        { order_id: 'O001', drug_code: 'J01', dept_code: 'D01' },
        { order_id: 'O002', drug_code: 'J02', dept_code: 'D02' },
      ];
      const result = evaluateOrders(orders, []);
      expect(result.total).toBe(2);
      expect(result.intercepted).toBe(0);
      expect(result.passed).toBe(2);
      expect(result.errors).toHaveLength(0);
      expect(result.cacheHit).toBe(false);
    });
  });

  describe('evaluateOrders — 基本拦截', () => {
    const orders: Order[] = [
      { order_id: 'O001', drug_code: 'J01', dept_code: 'D01', patient_age: 75 },
      { order_id: 'O002', drug_code: 'J02', dept_code: 'D02', patient_age: 45 },
      { order_id: 'O003', drug_code: 'J01', dept_code: 'D01', patient_age: 30 },
    ];

    const rules: Rule[] = [
      {
        id: 'R001',
        name: '老年人抗菌药限制',
        condition: "patient_age > 65 AND drug_code == 'J01'",
        action: 'intercept',
        priority: 1,
        message: '年龄>65岁患者使用抗菌药物需审核',
      },
    ];

    it('应正确拦截符合条件的医嘱', () => {
      const result = evaluateOrders(orders, rules);
      expect(result.total).toBe(3);
      expect(result.intercepted).toBe(1);
      expect(result.interceptedOrders).toHaveLength(1);
      expect(result.interceptedOrders[0].order_id).toBe('O001');
    });

    it('缓存应生效，第二次调用 cacheHit 为 true', () => {
      const r1 = evaluateOrders(orders, rules);
      const r2 = evaluateOrders(orders, rules);
      expect(r1.cacheHit).toBe(false);
      expect(r2.cacheHit).toBe(true);
      expect(r2.intercepted).toBe(r1.intercepted);
    });

    it('skipCache=true 应跳过缓存', () => {
      evaluateOrders(orders, rules);
      const r2 = evaluateOrders(orders, rules, true);
      expect(r2.cacheHit).toBe(false);
    });

    it('按科室维度聚合拦截统计', () => {
      const result = evaluateOrders(orders, rules);
      expect(result.byDepartment['D01']).toBe(1);
      expect(result.byDepartment['D02']).toBeUndefined();
    });

    it('按药品维度聚合拦截统计', () => {
      const result = evaluateOrders(orders, rules);
      expect(result.byDrug['J01']).toBe(1);
      expect(result.byDrug['J02']).toBeUndefined();
    });
  });

  describe('evaluateOrders — 多规则优先级', () => {
    const orders: Order[] = [
      { order_id: 'O001', drug_code: 'J01', dept_code: 'D01', patient_age: 75, dosage: 150 },
    ];

    const rules: Rule[] = [
      {
        id: 'R002',
        name: '大剂量抗菌药',
        condition: "drug_code == 'J01' AND dosage > 100",
        action: 'warn',
        priority: 2,
      },
      {
        id: 'R001',
        name: '老年人抗菌药',
        condition: "patient_age > 65 AND drug_code == 'J01'",
        action: 'intercept',
        priority: 1,
      },
    ];

    it('高优先级规则拦截后低优先级规则仍可触发其他动作', () => {
      const result = evaluateOrders(orders, rules);
      // Both R001 (intercept) and R002 (warn) match O001
      expect(result.intercepted).toBe(1);
      expect(result.warned).toBe(1);
    });
  });

  describe('evaluateOrders — 条件解析错误', () => {
    it('解析错误的条件应记录到 errors 而不抛异常', () => {
      const orders: Order[] = [{ order_id: 'O001' }];
      const rules: Rule[] = [
        {
          id: 'R_BAD',
          name: '坏规则',
          condition: "drug_code == AND", // AND cannot be right operand
          action: 'intercept',
        },
      ];
      const result = evaluateOrders(orders, rules);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('解析失败');
    });
  });

  describe('evaluateOrders — warn 动作', () => {
    it('warn 动作应计入 warned 而非 intercepted', () => {
      const orders: Order[] = [{ order_id: 'O001', drug_code: 'J01' }];
      const rules: Rule[] = [
        {
          id: 'R003',
          name: '抗菌药警告',
          condition: "drug_code == 'J01'",
          action: 'warn',
        },
      ];
      const result = evaluateOrders(orders, rules);
      expect(result.warned).toBe(1);
      expect(result.intercepted).toBe(0);
    });
  });

  describe('evaluateOrders — refer 动作', () => {
    it('refer 动作应计入 referred', () => {
      const orders: Order[] = [{ order_id: 'O001', drug_code: 'J01' }];
      const rules: Rule[] = [
        {
          id: 'R004',
          name: '转介审核',
          condition: "drug_code == 'J01'",
          action: 'refer',
        },
      ];
      const result = evaluateOrders(orders, rules);
      expect(result.referred).toBe(1);
    });
  });

  describe('parseRulePackage — JSON', () => {
    it('应正确解析 JSON 格式规则包', () => {
      const json = JSON.stringify({
        version_id: 'V001',
        policy_ref: 'POL-2024-001',
        rules: [
          {
            id: 'R001',
            name: '测试规则',
            condition: "drug_code == 'J01'",
            action: 'intercept',
            priority: 1,
          },
        ],
      });
      const { pkg, errors } = parseRulePackage(json, 'json');
      expect(errors).toHaveLength(0);
      expect(pkg?.version_id).toBe('V001');
      expect(pkg?.rules).toHaveLength(1);
    });

    it('无效 JSON 应返回错误', () => {
      const { errors } = parseRulePackage('not json', 'json');
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].field).toBe('content');
    });

    it('缺少必填字段应返回验证错误', () => {
      const { errors } = parseRulePackage(JSON.stringify({ version_id: 123, rules: 'not-array' }), 'json');
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('parseRulePackage — YAML', () => {
    it('应正确解析 YAML 格式规则包', () => {
      const yamlContent = `
version_id: "V002"
policy_ref: "POL-2024-002"
rules:
  - id: "R001"
    name: "YAML规则"
    condition: "drug_code == 'J01'"
    action: "warn"
`;
      const { pkg, errors } = parseRulePackage(yamlContent, 'yaml');
      expect(errors).toHaveLength(0);
      expect(pkg?.version_id).toBe('V002');
    });
  });

  describe('clearCache', () => {
    it('清除缓存后 cacheHit 应为 false', () => {
      const orders: Order[] = [{ order_id: 'O001' }];
      const rules: Rule[] = [{ id: 'R001', condition: "order_id == 'O001'", action: 'intercept' }];
      evaluateOrders(orders, rules);
      clearCache();
      const r2 = evaluateOrders(orders, rules);
      expect(r2.cacheHit).toBe(false);
    });
  });

  describe('getCacheStats', () => {
    it('应返回缓存大小和 TTL', () => {
      const stats = getCacheStats();
      expect(stats.size).toBe(0);
      expect(stats.ttlMs).toBe(5 * 60 * 1000);
    });
  });
});
