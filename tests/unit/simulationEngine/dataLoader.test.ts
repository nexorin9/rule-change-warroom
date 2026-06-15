import {
  loadOrdersFromJsonArray,
  loadOrdersFromLines,
  sliceByDept,
  computeDeptStats,
  streamLoadOrders,
  loadOrders,
  OrderRecord,
  DeptSlice,
} from '../../../src/server/services/simulationEngine/dataLoader';
import * as path from 'path';
import * as fs from 'fs';

const SAMPLE_FILE = path.resolve(__dirname, '../../../data/order_history_sample.json');

describe('dataLoader', () => {
  let records: OrderRecord[];

  beforeAll(() => {
    records = loadOrdersFromJsonArray(SAMPLE_FILE);
  });

  describe('loadOrdersFromJsonArray', () => {
    it('should load 200+ records from sample file', () => {
      expect(records.length).toBeGreaterThanOrEqual(200);
    });

    it('should parse all required fields', () => {
      const first = records[0];
      expect(first.order_id).toBeTruthy();
      expect(first.dept_code).toBeTruthy();
      expect(first.dept_name).toBeTruthy();
      expect(first.drug_generic_name).toBeTruthy();
      expect(typeof first.cost).toBe('number');
    });

    it('should handle missing optional fields gracefully', () => {
      // All sample records have intercept_status; test that optional fields default to undefined
      const rec = records[0];
      expect(rec.intercept_rule_id === undefined || rec.intercept_rule_id === null).toBe(true);
      expect(rec.intercept_action === undefined || rec.intercept_action === null).toBe(true);
    });
  });

  describe('sliceByDept', () => {
    it('should group records by dept_code', () => {
      const slices = sliceByDept(records);
      expect(slices.length).toBeGreaterThan(0);
      expect(slices.every(s => s.dept_code)).toBe(true);
    });

    it('should compute intercept stats per department', () => {
      const slices = sliceByDept(records);
      const cardio = slices.find(s => s.dept_code === 'D01');
      expect(cardio).toBeDefined();
      expect(typeof cardio!.intercepted_count).toBe('number');
      expect(typeof cardio!.warn_count).toBe('number');
      expect(typeof cardio!.passed_count).toBe('number');
    });

    it('should compute intercept_rate correctly', () => {
      const slices = sliceByDept(records);
      for (const slice of slices) {
        const expected = slice.total_orders > 0
          ? Math.round((slice.intercepted_count / slice.total_orders) * 10000) / 100
          : 0;
        expect(slice.intercept_rate).toBeCloseTo(expected, 2);
      }
    });

    it('should compute total_cost and self_pay_cost', () => {
      const slices = sliceByDept(records);
      for (const slice of slices) {
        expect(slice.total_cost).toBeGreaterThanOrEqual(0);
        expect(slice.self_pay_cost).toBeGreaterThanOrEqual(0);
        expect(slice.self_pay_cost).toBeLessThanOrEqual(slice.total_cost);
      }
    });

    it('should sort by total_orders descending', () => {
      const slices = sliceByDept(records);
      for (let i = 1; i < slices.length; i++) {
        expect(slices[i - 1].total_orders).toBeGreaterThanOrEqual(slices[i].total_orders);
      }
    });
  });

  describe('computeDeptStats', () => {
    it('should compute dept stats from rule results', () => {
      const ruleResults = records.slice(0, 50).map((r, i) => ({
        order_id: r.order_id,
        action: i % 3 === 0 ? 'intercept' : i % 3 === 1 ? 'warn' : 'pass',
      }));
      const slices = computeDeptStats(records.slice(0, 50), ruleResults);
      expect(slices.length).toBeGreaterThan(0);
      for (const slice of slices) {
        expect(slice.total_orders).toBe(slice.intercepted_count + slice.warn_count + slice.passed_count);
      }
    });
  });

  describe('loadOrders', () => {
    it('should return DataLoadResult with metadata', () => {
      const result = loadOrders(SAMPLE_FILE);
      expect(result.records).toBeDefined();
      expect(result.deptSlices).toBeDefined();
      expect(result.metadata).toBeDefined();
      expect(result.metadata.total_records).toBeGreaterThanOrEqual(200);
      expect(result.metadata.loaded_at).toBeTruthy();
      expect(result.metadata.load_time_ms).toBeGreaterThanOrEqual(0);
    });
  });

  describe('streamLoadOrders', () => {
    it('should load records via stream', async () => {
      const streamed = await streamLoadOrders(SAMPLE_FILE);
      expect(streamed.length).toBeGreaterThanOrEqual(200);
    });
  });

  describe('dept intercept aggregation', () => {
    it('should aggregate intercept stats across all depts', () => {
      const slices = sliceByDept(records);
      const totalIntercepted = slices.reduce((sum, s) => sum + s.intercepted_count, 0);
      const totalWarned = slices.reduce((sum, s) => sum + s.warn_count, 0);
      const totalPassed = slices.reduce((sum, s) => sum + s.passed_count, 0);
      const totalOrders = slices.reduce((sum, s) => sum + s.total_orders, 0);

      expect(totalOrders).toBe(records.length);
      expect(totalIntercepted + totalWarned + totalPassed).toBe(totalOrders);
    });
  });
});