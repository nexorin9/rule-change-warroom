import {
  generateDeptSummary,
  generateFeeImpact,
  generateRuleStats,
  generateChangeImpactSummary,
  InterceptResult,
} from '../../../src/server/services/simulationEngine/summaryGenerator';

describe('summaryGenerator', () => {
  const mockDeptNames: Record<string, string> = {
    D001: '呼吸内科',
    D002: '心内科',
    D003: '药剂科',
  };

  const mockInterceptResults: InterceptResult[] = [
    {
      rule_id: 'R001',
      rule_name: '抗菌药物联用限制',
      action: 'intercept',
      order_id: 'ORD001',
      dept_code: 'D001',
      dept_name: '呼吸内科',
      drug_name: '阿莫西林',
      self_pay: true,
      unit_price: 25.5,
      quantity: 2,
    },
    {
      rule_id: 'R001',
      rule_name: '抗菌药物联用限制',
      action: 'intercept',
      order_id: 'ORD002',
      dept_code: 'D001',
      dept_name: '呼吸内科',
      drug_name: '头孢克洛',
      self_pay: true,
      unit_price: 30.0,
      quantity: 1,
    },
    {
      rule_id: 'R002',
      rule_name: '剂量限制',
      action: 'warn',
      order_id: 'ORD003',
      dept_code: 'D002',
      dept_name: '心内科',
      drug_name: '地高辛',
      self_pay: false,
      unit_price: 15.0,
      quantity: 1,
    },
    {
      rule_id: 'R003',
      rule_name: '重复用药',
      action: 'intercept',
      order_id: 'ORD004',
      dept_code: 'D002',
      dept_name: '心内科',
      drug_name: '硝酸甘油',
      self_pay: false,
      unit_price: 20.0,
      quantity: 1,
    },
  ];

  describe('generateDeptSummary', () => {
    it('should aggregate intercepts by department', () => {
      const result = generateDeptSummary(mockInterceptResults, mockDeptNames);

      expect(result).toHaveLength(2);

      const d001 = result.find((d) => d.dept_code === 'D001');
      expect(d001).toBeDefined();
      expect(d001!.intercept_count).toBe(2);
      expect(d001!.warn_count).toBe(0);

      const d002 = result.find((d) => d.dept_code === 'D002');
      expect(d002).toBeDefined();
      expect(d002!.intercept_count).toBe(1);
      expect(d002!.warn_count).toBe(1);
    });

    it('should calculate total_cost and self_pay_items', () => {
      const result = generateDeptSummary(mockInterceptResults, mockDeptNames);

      const d001 = result.find((d) => d.dept_code === 'D001')!;
      expect(d001.total_cost).toBe(25.5 * 2 + 30.0 * 1);
      expect(d001.self_pay_items).toHaveLength(2);
    });

    it('should handle empty results', () => {
      const result = generateDeptSummary([], mockDeptNames);
      expect(result).toHaveLength(0);
    });
  });

  describe('generateFeeImpact', () => {
    it('should calculate fee impact from dept summary', () => {
      const deptSummary = generateDeptSummary(mockInterceptResults, mockDeptNames);
      const result = generateFeeImpact(deptSummary);

      expect(result.total_self_pay_items).toBe(2);
      expect(result.total_self_pay_cost).toBe(25.5 * 2 + 30.0 * 1);
      expect(result.total_new_charges).toBeGreaterThan(0);
    });
  });

  describe('generateRuleStats', () => {
    it('should calculate rule interception statistics', () => {
      const result = generateRuleStats(mockInterceptResults);

      expect(result).toHaveLength(3);

      const r001 = result.find((r) => r.rule_id === 'R001');
      expect(r001!.intercepted_count).toBe(2);
      expect(r001!.warn_count).toBe(0);

      const r002 = result.find((r) => r.rule_id === 'R002');
      expect(r002!.intercepted_count).toBe(0);
      expect(r002!.warn_count).toBe(1);
    });
  });

  describe('generateChangeImpactSummary', () => {
    it('should generate complete change impact summary', () => {
      const result = generateChangeImpactSummary('RUN001', mockInterceptResults, mockDeptNames);

      expect(result.run_id).toBe('RUN001');
      expect(result.generated_at).toBeDefined();
      expect(result.dept_summary).toHaveLength(2);
      expect(result.fee_impact).toBeDefined();
      expect(result.rule_stats).toHaveLength(3);
      expect(result.fee_impact.total_self_pay_items).toBe(2);
    });
  });
});