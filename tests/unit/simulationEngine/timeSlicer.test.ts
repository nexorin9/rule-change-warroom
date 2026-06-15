import { describe, it, expect } from 'vitest';
import {
  sliceByDay,
  sliceByWeek,
  sliceByMonth,
  queryByTimeRange,
  buildTrendData,
} from '../../../src/server/services/simulationEngine/timeSlicer';
import { OrderRecord } from '../../../src/server/services/simulationEngine/dataLoader';

function makeOrder(date: string, action: 'intercept' | 'warn' | 'pass'): OrderRecord {
  return {
    order_id: `ORD-${Math.random().toString(36).slice(2, 8)}`,
    patient_id: 'P001',
    dept_code: 'D001',
    dept_name: '内科',
    drug_generic: '阿莫西林',
    diagnosis_code: 'J00',
    diagnosis_name: '上呼吸道感染',
    order_date: date,
    order_type: 'medication',
    self_pay: false,
    price: 25.0,
    action,
  };
}

const SAMPLE_ORDERS: OrderRecord[] = [
  makeOrder('2024-01-10', 'intercept'),
  makeOrder('2024-01-10', 'warn'),
  makeOrder('2024-01-10', 'pass'),
  makeOrder('2024-01-15', 'intercept'),
  makeOrder('2024-01-15', 'intercept'),
  makeOrder('2024-01-20', 'warn'),
  makeOrder('2024-02-05', 'intercept'),
  makeOrder('2024-02-10', 'pass'),
  makeOrder('2024-03-01', 'intercept'),
  makeOrder('2024-03-15', 'warn'),
];

describe('timeSlicer', () => {
  describe('sliceByDay', () => {
    it('groups orders by day', () => {
      const result = sliceByDay(SAMPLE_ORDERS);
      expect(result.length).toBeGreaterThan(0);
      const jan10 = result.find(r => r.period === '2024-01-10');
      expect(jan10).toBeDefined();
      expect(jan10!.total).toBe(3);
      expect(jan10!.intercepted).toBe(1);
      expect(jan10!.warned).toBe(1);
      expect(jan10!.passed).toBe(1);
    });

    it('filters by date range', () => {
      const result = sliceByDay(SAMPLE_ORDERS, '2024-01-15', '2024-01-31');
      const jan10 = result.find(r => r.period === '2024-01-10');
      expect(jan10).toBeUndefined();
      const jan15 = result.find(r => r.period === '2024-01-15');
      expect(jan15).toBeDefined();
      expect(jan15!.total).toBe(2);
    });

    it('returns empty array for no matching orders', () => {
      const result = sliceByDay([], '2024-01-01', '2024-01-31');
      expect(result).toEqual([]);
    });
  });

  describe('sliceByWeek', () => {
    it('groups orders by ISO week', () => {
      const result = sliceByWeek(SAMPLE_ORDERS);
      // 2024-01-15 and 2024-01-20 fall in ISO week 3 (Jan 15-21)
      const week3 = result.find(r => r.period === '2024-W03');
      expect(week3).toBeDefined();
      expect(week3!.total).toBe(2);
    });

    it('sorts periods chronologically', () => {
      const result = sliceByWeek(SAMPLE_ORDERS);
      for (let i = 1; i < result.length; i++) {
        expect(result[i - 1].period < result[i].period).toBe(true);
      }
    });
  });

  describe('sliceByMonth', () => {
    it('groups orders by month', () => {
      const result = sliceByMonth(SAMPLE_ORDERS);
      const jan = result.find(r => r.period === '2024-01');
      expect(jan).toBeDefined();
      expect(jan!.total).toBe(6);
      const feb = result.find(r => r.period === '2024-02');
      expect(feb).toBeDefined();
      expect(feb!.total).toBe(2);
    });
  });

  describe('queryByTimeRange', () => {
    it('dispatches to day slicer', () => {
      const result = queryByTimeRange(SAMPLE_ORDERS, 'day', '2024-01-01', '2024-01-31');
      expect(result.length).toBeGreaterThan(0);
      result.forEach(r => expect(r.period).toMatch(/^\d{4}-\d{2}-\d{2}$/));
    });

    it('dispatches to week slicer', () => {
      const result = queryByTimeRange(SAMPLE_ORDERS, 'week');
      expect(result.length).toBeGreaterThan(0);
      result.forEach(r => expect(r.period).toMatch(/^\d{4}-W\d{2}$/));
    });

    it('dispatches to month slicer', () => {
      const result = queryByTimeRange(SAMPLE_ORDERS, 'month');
      expect(result.length).toBeGreaterThan(0);
      result.forEach(r => expect(r.period).toMatch(/^\d{4}-\d{2}$/));
    });
  });

  describe('buildTrendData', () => {
    it('produces chart-ready dataset', () => {
      const result = buildTrendData(SAMPLE_ORDERS, 'day', '2024-01-01', '2024-03-31');
      expect(result.labels.length).toBeGreaterThan(0);
      expect(result.datasets.length).toBe(4);
      expect(result.datasets[0].label).toBe('拦截');
      expect(result.datasets[0].data.length).toBe(result.labels.length);
    });
  });
});
