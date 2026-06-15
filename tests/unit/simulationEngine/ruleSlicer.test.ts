import { describe, it, expect } from '@jest/globals';
import {
  sliceByRule,
  getInterceptDetails,
  sliceByRuleWithDrilldown,
  buildRuleStats,
} from '../../../src/server/services/simulationEngine/ruleSlicer';
import { OrderRecord } from '../../../src/server/services/simulationEngine/dataLoader';

function makeOrder(
  orderId: string,
  ruleId: string,
  status: 'intercepted' | 'warned' | 'passed',
  deptCode = 'D01',
  drugName = '阿莫西林'
): OrderRecord {
  return {
    order_id: orderId,
    patient_id: 'PAT001',
    dept_code: deptCode,
    dept_name: '内科',
    drug_generic_name: drugName,
    drug_code: 'DRG001',
    diagnosis_code: 'J00',
    diagnosis_name: '上呼吸道感染',
    order_date: '2025-06-01',
    order_time: '08:00',
    cost: 25.0,
    self_pay: false,
    order_type: '口服',
    doctor: '张医生',
    intercept_status: status,
    intercept_rule_id: ruleId || undefined,
    intercept_action: status === 'intercepted' ? 'intercept' : status === 'warned' ? 'warn' : undefined,
  };
}

const SAMPLE_ORDERS: OrderRecord[] = [
  makeOrder('ORD001', 'R001', 'intercepted'),
  makeOrder('ORD002', 'R001', 'intercepted'),
  makeOrder('ORD003', 'R001', 'warned'),
  makeOrder('ORD004', 'R002', 'intercepted'),
  makeOrder('ORD005', 'R002', 'intercepted'),
  makeOrder('ORD006', 'R002', 'intercepted'),
  makeOrder('ORD007', 'R003', 'warned'),
  makeOrder('ORD008', 'R003', 'warned'),
  makeOrder('ORD009', '', 'passed'),
  makeOrder('ORD010', '', 'passed'),
  makeOrder('ORD011', 'R001', 'intercepted', 'D02', '头孢'),
];

describe('ruleSlicer', () => {
  describe('sliceByRule', () => {
    it('groups orders by rule_id', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      expect(result.length).toBe(3);
    });

    it('counts intercepted and warned correctly', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      const r001 = result.find(r => r.rule_id === 'R001');
      expect(r001).toBeDefined();
      expect(r001!.total).toBe(4);
      expect(r001!.intercepted).toBe(3);
      expect(r001!.warned).toBe(1);
    });

    it('calculates intercept rate correctly', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      const r002 = result.find(r => r.rule_id === 'R002');
      expect(r002).toBeDefined();
      expect(r002!.intercept_rate).toBe(100);
    });

    it('sorts by total descending', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      expect(result[0].rule_id).toBe('R001'); // 4 orders
      expect(result[1].rule_id).toBe('R002'); // 3 orders
      expect(result[2].rule_id).toBe('R003'); // 2 orders
    });

    it('accumulates affected departments', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      const r001 = result.find(r => r.rule_id === 'R001')!;
      expect(r001.affected_depts).toContain('D01');
      expect(r001.affected_depts).toContain('D02');
      expect(r001.dept_count).toBe(2);
    });

    it('accumulates affected drugs', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      const r001 = result.find(r => r.rule_id === 'R001')!;
      expect(r001.affected_drugs).toContain('阿莫西林');
      expect(r001.affected_drugs).toContain('头孢');
      expect(r001.drug_count).toBe(2);
    });

    it('excludes passed orders without rule_id', () => {
      const result = sliceByRule(SAMPLE_ORDERS);
      const allIds = result.map(r => r.rule_id);
      expect(allIds).not.toContain('');
    });

    it('returns empty array when no rule orders', () => {
      const passedOnly = SAMPLE_ORDERS.filter(o => o.intercept_status === 'passed');
      const result = sliceByRule(passedOnly);
      expect(result).toEqual([]);
    });
  });

  describe('getInterceptDetails', () => {
    it('returns all intercepted orders for a rule', () => {
      const result = getInterceptDetails(SAMPLE_ORDERS, 'R001');
      expect(result.length).toBe(4);
      result.forEach(r => {
        expect(r.order_id).toMatch(/^ORD00[1-4]|ORD011$/);
        expect(r.action).not.toBe('passed');
      });
    });

    it('filters by rule_id', () => {
      const r001Details = getInterceptDetails(SAMPLE_ORDERS, 'R001');
      const r002Details = getInterceptDetails(SAMPLE_ORDERS, 'R002');
      expect(r001Details.length).toBe(4);
      expect(r002Details.length).toBe(3);
    });

    it('sorts by order_date ascending', () => {
      const result = getInterceptDetails(SAMPLE_ORDERS, 'R001');
      for (let i = 1; i < result.length; i++) {
        expect(result[i - 1].order_date <= result[i].order_date).toBe(true);
      }
    });

    it('returns empty array for non-existent rule', () => {
      const result = getInterceptDetails(SAMPLE_ORDERS, 'R999');
      expect(result).toEqual([]);
    });
  });

  describe('sliceByRuleWithDrilldown', () => {
    it('returns RuleSliceResult with metadata', () => {
      const result = sliceByRuleWithDrilldown(SAMPLE_ORDERS);
      expect(result.total_rules).toBe(3);
      expect(result.metadata.total_orders).toBe(11);
      expect(result.metadata.orders_with_rule).toBe(9);
      expect(result.metadata.generated_at).toBeDefined();
    });

    it('contains rules array', () => {
      const result = sliceByRuleWithDrilldown(SAMPLE_ORDERS);
      expect(result.rules).toBeDefined();
      expect(result.rules.length).toBe(3);
    });
  });

  describe('buildRuleStats', () => {
    it('produces chart-ready dataset', () => {
      const result = buildRuleStats(SAMPLE_ORDERS);
      expect(result.labels.length).toBe(3);
      expect(result.datasets.length).toBe(4);
      expect(result.datasets[0].label).toBe('拦截');
      expect(result.datasets[1].label).toBe('警告');
      expect(result.datasets[2].label).toBe('总计');
      expect(result.datasets[3].label).toBe('拦截率%');
    });

    it('labels match rule_ids', () => {
      const result = buildRuleStats(SAMPLE_ORDERS);
      expect(result.labels).toContain('R001');
      expect(result.labels).toContain('R002');
      expect(result.labels).toContain('R003');
    });

    it('data arrays have same length as labels', () => {
      const result = buildRuleStats(SAMPLE_ORDERS);
      result.datasets.forEach(ds => {
        expect(ds.data.length).toBe(result.labels.length);
      });
    });
  });
});