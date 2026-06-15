import { OrderRecord } from './dataLoader';

export interface TimeSliceResult {
  period: string; // e.g. "2024-01-15" for day, "2024-W03" for week, "2024-01" for month
  total: number;
  intercepted: number;
  warned: number;
  passed: number;
}

export interface TimeSlicerOptions {
  startDate?: string; // ISO date string
  endDate?: string;
}

function getDateParts(orderDate: string): { year: number; month: number; day: number; week: number } {
  const d = new Date(orderDate);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  // ISO week number
  const firstDayOfYear = new Date(year, 0, 1);
  const pastDaysOfYear = (d.getTime() - firstDayOfYear.getTime()) / 86400000;
  const week = Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
  return { year, month, day, week };
}

function formatPeriod(orderDate: string, granularity: 'day' | 'week' | 'month'): string {
  const { year, month, day, week } = getDateParts(orderDate);
  switch (granularity) {
    case 'day':
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    case 'week':
      return `${year}-W${String(week).padStart(2, '0')}`;
    case 'month':
      return `${year}-${String(month).padStart(2, '0')}`;
  }
}

function isInRange(orderDate: string, startDate?: string, endDate?: string): boolean {
  if (!startDate && !endDate) return true;
  const d = new Date(orderDate);
  if (startDate && d < new Date(startDate)) return false;
  if (endDate && d > new Date(endDate)) return false;
  return true;
}

export function sliceByDay(
  orders: OrderRecord[],
  startDate?: string,
  endDate?: string
): TimeSliceResult[] {
  const map = new Map<string, TimeSliceResult>();

  for (const order of orders) {
    if (!isInRange(order.order_date, startDate, endDate)) continue;
    const period = formatPeriod(order.order_date, 'day');
    const entry = map.get(period) ?? { period, total: 0, intercepted: 0, warned: 0, passed: 0 };
    entry.total++;
    const action = (order as { intercept_status?: string }).intercept_status || 'passed';
    if (action === 'intercepted') entry.intercepted++;
    else if (action === 'warned') entry.warned++;
    else entry.passed++;
    map.set(period, entry);
  }

  return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
}

export function sliceByWeek(
  orders: OrderRecord[],
  startDate?: string,
  endDate?: string
): TimeSliceResult[] {
  const map = new Map<string, TimeSliceResult>();

  for (const order of orders) {
    if (!isInRange(order.order_date, startDate, endDate)) continue;
    const period = formatPeriod(order.order_date, 'week');
    const entry = map.get(period) ?? { period, total: 0, intercepted: 0, warned: 0, passed: 0 };
    entry.total++;
    const action = (order as { intercept_status?: string }).intercept_status || 'passed';
    if (action === 'intercepted') entry.intercepted++;
    else if (action === 'warned') entry.warned++;
    else entry.passed++;
    map.set(period, entry);
  }

  return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
}

export function sliceByMonth(
  orders: OrderRecord[],
  startDate?: string,
  endDate?: string
): TimeSliceResult[] {
  const map = new Map<string, TimeSliceResult>();

  for (const order of orders) {
    if (!isInRange(order.order_date, startDate, endDate)) continue;
    const period = formatPeriod(order.order_date, 'month');
    const entry = map.get(period) ?? { period, total: 0, intercepted: 0, warned: 0, passed: 0 };
    entry.total++;
    const action = (order as { intercept_status?: string }).intercept_status || 'passed';
    if (action === 'intercepted') entry.intercepted++;
    else if (action === 'warned') entry.warned++;
    else entry.passed++;
    map.set(period, entry);
  }

  return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
}

export function queryByTimeRange(
  orders: OrderRecord[],
  granularity: 'day' | 'week' | 'month',
  startDate?: string,
  endDate?: string
): TimeSliceResult[] {
  switch (granularity) {
    case 'day':
      return sliceByDay(orders, startDate, endDate);
    case 'week':
      return sliceByWeek(orders, startDate, endDate);
    case 'month':
      return sliceByMonth(orders, startDate, endDate);
  }
}

export function buildTrendData(
  orders: OrderRecord[],
  granularity: 'day' | 'week' | 'month',
  startDate?: string,
  endDate?: string
): { labels: string[]; datasets: { label: string; data: number[] }[] } {
  const slices = queryByTimeRange(orders, granularity, startDate, endDate);
  const labels = slices.map(s => s.period);

  return {
    labels,
    datasets: [
      { label: '拦截', data: slices.map(s => s.intercepted) },
      { label: '警告', data: slices.map(s => s.warned) },
      { label: '通过', data: slices.map(s => s.passed) },
      { label: '总计', data: slices.map(s => s.total) },
    ],
  };
}
