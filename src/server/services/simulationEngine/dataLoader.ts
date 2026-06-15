import * as fs from 'fs';

export interface OrderRecord {
  order_id: string;
  patient_id: string;
  dept_code: string;
  dept_name: string;
  drug_generic_name: string;
  drug_code: string;
  diagnosis_code: string;
  diagnosis_name: string;
  order_date: string;
  order_time: string;
  cost: number;
  self_pay: boolean;
  order_type: string;
  doctor: string;
  intercept_status?: 'passed' | 'intercepted' | 'warned';
  intercept_rule_id?: string;
  intercept_action?: string;
}

export interface DeptSlice {
  dept_code: string;
  dept_name: string;
  total_orders: number;
  intercepted_count: number;
  warn_count: number;
  passed_count: number;
  total_cost: number;
  self_pay_cost: number;
  intercept_rate: number;
  intercept_cost: number;
}

export interface DataLoadResult {
  records: OrderRecord[];
  deptSlices: DeptSlice[];
  metadata: {
    total_records: number;
    loaded_at: string;
    source_file: string;
    load_time_ms: number;
  };
}

function parseOrderRecord(item: Record<string, unknown>): OrderRecord {
  return {
    order_id: String(item.order_id || ''),
    patient_id: String(item.patient_id || ''),
    dept_code: String(item.dept_code || ''),
    dept_name: String(item.dept_name || ''),
    drug_generic_name: String(item.drug_generic_name || item.drug_name || ''),
    drug_code: String(item.drug_code || ''),
    diagnosis_code: String(item.diagnosis_code || ''),
    diagnosis_name: String(item.diagnosis_name || ''),
    order_date: String(item.order_date || ''),
    order_time: String(item.order_time || ''),
    cost: Number(item.cost || 0),
    self_pay: Boolean(item.self_pay || false),
    order_type: String(item.order_type || ''),
    doctor: String(item.doctor || ''),
    intercept_status: item.intercept_status as 'passed' | 'intercepted' | 'warned' | undefined,
    intercept_rule_id: item.intercept_rule_id as string | undefined,
    intercept_action: item.intercept_action as string | undefined,
  };
}

export function loadOrdersFromJsonArray(filePath: string): OrderRecord[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Order data file not found: ${filePath}`);
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(content);
  if (Array.isArray(data)) {
    return data.map((item: unknown) => parseOrderRecord(item as Record<string, unknown>));
  }
  return [];
}

export function loadOrdersFromLines(filePath: string): OrderRecord[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Order data file not found: ${filePath}`);
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  const records: OrderRecord[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    try {
      const obj = JSON.parse(trimmed);
      records.push(parseOrderRecord(obj));
    } catch {
      // skip malformed lines
    }
  }
  return records;
}

export function sliceByDept(records: OrderRecord[]): DeptSlice[] {
  const deptMap = new Map<string, DeptSlice>();
  for (const record of records) {
    if (!deptMap.has(record.dept_code)) {
      deptMap.set(record.dept_code, {
        dept_code: record.dept_code,
        dept_name: record.dept_name,
        total_orders: 0,
        intercepted_count: 0,
        warn_count: 0,
        passed_count: 0,
        total_cost: 0,
        self_pay_cost: 0,
        intercept_rate: 0,
        intercept_cost: 0,
      });
    }
    const slice = deptMap.get(record.dept_code)!;
    slice.total_orders += 1;
    slice.total_cost += record.cost;
    if (record.self_pay) slice.self_pay_cost += record.cost;

    const status = record.intercept_status || 'passed';
    if (status === 'intercepted') {
      slice.intercepted_count += 1;
      slice.intercept_cost += record.cost;
    } else if (status === 'warned') {
      slice.warn_count += 1;
    } else {
      slice.passed_count += 1;
    }
  }

  for (const slice of deptMap.values()) {
    slice.intercept_rate = slice.total_orders > 0
      ? Math.round((slice.intercepted_count / slice.total_orders) * 10000) / 100
      : 0;
  }

  return Array.from(deptMap.values()).sort((a, b) => b.total_orders - a.total_orders);
}

export function computeDeptStats(
  records: OrderRecord[],
  ruleResults: Array<{ order_id: string; action: string }>
): DeptSlice[] {
  const resultMap = new Map<string, string>();
  for (const r of ruleResults) {
    resultMap.set(r.order_id, r.action);
  }

  const deptMap = new Map<string, DeptSlice>();
  for (const record of records) {
    if (!deptMap.has(record.dept_code)) {
      deptMap.set(record.dept_code, {
        dept_code: record.dept_code,
        dept_name: record.dept_name,
        total_orders: 0,
        intercepted_count: 0,
        warn_count: 0,
        passed_count: 0,
        total_cost: 0,
        self_pay_cost: 0,
        intercept_rate: 0,
        intercept_cost: 0,
      });
    }
    const slice = deptMap.get(record.dept_code)!;
    slice.total_orders += 1;
    slice.total_cost += record.cost;
    if (record.self_pay) slice.self_pay_cost += record.cost;

    const action = resultMap.get(record.order_id);
    if (action === 'intercept') {
      slice.intercepted_count += 1;
      slice.intercept_cost += record.cost;
    } else if (action === 'warn') {
      slice.warn_count += 1;
    } else {
      slice.passed_count += 1;
    }
  }

  for (const slice of deptMap.values()) {
    slice.intercept_rate = slice.total_orders > 0
      ? Math.round((slice.intercepted_count / slice.total_orders) * 10000) / 100
      : 0;
  }

  return Array.from(deptMap.values()).sort((a, b) => b.total_orders - a.total_orders);
}

export async function streamLoadOrders(
  filePath: string,
  _onBatch?: (records: OrderRecord[]) => void,
  _batchSize = 1000
): Promise<OrderRecord[]> {
  return new Promise((resolve, reject) => {
    let buffer = '';

    const stream = fs.createReadStream(filePath, { encoding: 'utf-8' });

    stream.on('data', (chunk: string | Buffer) => {
      buffer += chunk;
      // Try to parse as complete JSON array first
      try {
        const parsed = JSON.parse(buffer);
        if (Array.isArray(parsed)) {
          stream.destroy();
          resolve(parsed.map((item: unknown) => parseOrderRecord(item as Record<string, unknown>)));
          return;
        }
      } catch {
        // Not complete JSON, continue
      }
    });

    stream.on('end', () => {
      try {
        const data = JSON.parse(buffer);
        if (Array.isArray(data)) {
          resolve(data.map((item: unknown) => parseOrderRecord(item as Record<string, unknown>)));
        } else {
          resolve([]);
        }
      } catch {
        reject(new Error('Failed to parse JSON stream'));
      }
    });

    stream.on('error', reject);
  });
}

export function loadOrders(filePath: string): DataLoadResult {
  const start = Date.now();
  const records = loadOrdersFromJsonArray(filePath);
  const deptSlices = sliceByDept(records);
  return {
    records,
    deptSlices,
    metadata: {
      total_records: records.length,
      loaded_at: new Date().toISOString(),
      source_file: filePath,
      load_time_ms: Date.now() - start,
    },
  };
}