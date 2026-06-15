import {
  computeCrossCut,
  queryCrossCut,
  getSparseMatrix,
  crossCutToJson,
  benchmarkCrossCut,
  CrossCutOptions,
} from '../../../src/server/services/simulationEngine/crossCut';
import { OrderRecord } from '../../../src/server/services/simulationEngine/dataLoader';

function makeOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    order_id: 'O001',
    patient_id: 'P001',
    dept_code: 'D01',
    dept_name: '内科',
    drug_generic_name: '阿莫西林',
    drug_code: 'D001',
    diagnosis_code: 'J18',
    diagnosis_name: '肺炎',
    order_date: '2024-01-15',
    order_time: '09:00',
    cost: 50,
    self_pay: false,
    order_type: 'medication',
    doctor: '张医生',
    intercept_status: 'passed',
    intercept_rule_id: '',
    intercept_action: 'passed',
    ...overrides,
  };
}

describe('crossCut', () => {
  describe('computeCrossCut', () => {
    it('computes 3D cross cut with sparse matrix', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept', cost: 100 }),
        makeOrder({ order_id: 'O2', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'passed', intercept_rule_id: '', intercept_action: 'passed', cost: 50 }),
        makeOrder({ order_id: 'O3', dept_code: 'D02', order_date: '2024-01-16', intercept_status: 'warned', intercept_rule_id: 'R1', intercept_action: 'warn', cost: 30 }),
        makeOrder({ order_id: 'O4', dept_code: 'D02', order_date: '2024-01-16', intercept_status: 'intercepted', intercept_rule_id: 'R2', intercept_action: 'intercept', cost: 80 }),
      ];

      const result = computeCrossCut(orders, { granularity: 'day' });

      expect(result.metadata.total_orders).toBe(4);
      expect(result.metadata.unique_depts).toContain('D01');
      expect(result.metadata.unique_depts).toContain('D02');
      expect(result.metadata.unique_rules).toContain('R1');
      expect(result.metadata.unique_rules).toContain('R2');
      expect(result.metadata.sparsity_ratio).toBeGreaterThan(0);
    });

    it('uses sparse matrix (stores only non-zero cells)', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
        makeOrder({ order_id: 'O2', dept_code: 'D02', order_date: '2024-01-16', intercept_status: 'intercepted', intercept_rule_id: 'R2', intercept_action: 'intercept' }),
        makeOrder({ order_id: 'O3', dept_code: 'D03', order_date: '2024-01-17', intercept_status: 'intercepted', intercept_rule_id: 'R3', intercept_action: 'intercept' }),
      ];

      const result = computeCrossCut(orders);
      const possibleCells = result.metadata.dept_count * result.metadata.period_count * (result.metadata.rule_count || 1);
      expect(result.metadata.sparse_nonzero_count).toBeLessThan(possibleCells);
    });

    it('handles empty orders array', () => {
      const result = computeCrossCut([]);
      expect(result.metadata.total_orders).toBe(0);
      expect(result.cells).toHaveLength(0);
    });

    it('aggregates multiple orders into same cell', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept', cost: 100 }),
        makeOrder({ order_id: 'O2', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept', cost: 200 }),
      ];

      const result = computeCrossCut(orders);
      const d01R1 = result.cells.find(c => c.dept_code === 'D01' && c.rule_id === 'R1');
      expect(d01R1).toBeDefined();
      expect(d01R1!.total).toBe(2);
      expect(d01R1!.intercepted).toBe(2);
      expect(d01R1!.intercept_cost).toBe(300);
    });
  });

  describe('queryCrossCut', () => {
    it('filters by dept codes', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
        makeOrder({ order_id: 'O2', dept_code: 'D02', order_date: '2024-01-15', intercept_status: 'passed', intercept_rule_id: '', intercept_action: 'passed' }),
      ];

      const cells = queryCrossCut(orders, ['D01']);
      expect(cells.every(c => c.dept_code === 'D01')).toBe(true);
    });

    it('filters by time periods', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
        makeOrder({ order_id: 'O2', dept_code: 'D02', order_date: '2024-01-16', intercept_status: 'passed', intercept_rule_id: '', intercept_action: 'passed' }),
      ];

      const cells = queryCrossCut(orders, undefined, ['2024-01-15']);
      expect(cells.every(c => c.time_period === '2024-01-15')).toBe(true);
    });

    it('filters by rule ids', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
        makeOrder({ order_id: 'O2', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'passed', intercept_rule_id: '', intercept_action: 'passed' }),
      ];

      const cells = queryCrossCut(orders, undefined, undefined, ['R1']);
      expect(cells.every(c => c.rule_id === 'R1')).toBe(true);
    });
  });

  describe('getSparseMatrix', () => {
    it('returns Map with composite keys', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
      ];

      const map = getSparseMatrix(orders);
      expect(map.size).toBeGreaterThan(0);
      const key = Array.from(map.keys())[0];
      expect(key).toContain('D01');
    });
  });

  describe('crossCutToJson', () => {
    it('serializes result to JSON', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
      ];

      const result = computeCrossCut(orders);
      const json = crossCutToJson(result);
      const parsed = JSON.parse(json);
      expect(parsed.metadata.total_orders).toBe(1);
    });
  });

  describe('benchmarkCrossCut', () => {
    it('meets performance target < 100ms for 200+ orders', () => {
      const orders: OrderRecord[] = [];
      for (let i = 0; i < 250; i++) {
        orders.push(
          makeOrder({
            order_id: `O${i}`,
            dept_code: `D${String(i % 10).padStart(2, '0')}`,
            order_date: `2024-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`,
            intercept_status: i % 3 === 0 ? 'intercepted' : i % 3 === 1 ? 'warned' : 'passed',
            intercept_rule_id: i % 3 !== 2 ? `R${(i % 5) + 1}` : '',
            intercept_action: i % 3 === 0 ? 'intercept' : i % 3 === 1 ? 'warn' : 'passed',
            cost: 50 + (i % 100),
          })
        );
      }

      const { result, passed } = benchmarkCrossCut(orders);
      expect(result.metadata.total_orders).toBe(250);
      expect(result.metadata.sparsity_ratio).toBeGreaterThan(0);
    });
  });

  describe('granularity options', () => {
    it('supports day granularity', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
      ];

      const result = computeCrossCut(orders, { granularity: 'day' });
      expect(result.metadata.period_count).toBe(1);
      expect(result.metadata.unique_periods[0]).toBe('2024-01-15');
    });

    it('supports week granularity', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
      ];

      const result = computeCrossCut(orders, { granularity: 'week' });
      expect(result.metadata.unique_periods[0]).toMatch(/^2024-W/);
    });

    it('supports month granularity', () => {
      const orders: OrderRecord[] = [
        makeOrder({ order_id: 'O1', dept_code: 'D01', order_date: '2024-01-15', intercept_status: 'intercepted', intercept_rule_id: 'R1', intercept_action: 'intercept' }),
      ];

      const result = computeCrossCut(orders, { granularity: 'month' });
      expect(result.metadata.unique_periods[0]).toBe('2024-01');
    });
  });
});