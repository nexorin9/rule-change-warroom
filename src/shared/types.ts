// Shared type definitions for rule-change-warroom

export interface Simulation {
  run_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  created_at: string;
  rule_package_id: string;
  rule_version?: string;
  total_orders?: number;
  intercepted_count?: number;
  warned_count?: number;
  passed_count?: number;
  progress?: number;
}

export interface Signature {
  id: string;
  run_id: string;
  role: 'medical_affairs' | 'insurance' | 'pharmacy' | 'info_tech';
  status: 'pending' | 'signed' | 'rejected';
  comment?: string;
  signed_at?: string;
  signed_by?: string;
}

export interface RulePackage {
  version_id: string;
  policy_ref: string;
  uploaded_at: string;
  rules_count: number;
  description?: string;
  file_name?: string;
}

export interface Rule {
  rule_id: string;
  name: string;
  condition: string;
  action: 'intercept' | 'warn' | 'log' | 'refer';
  priority: number;
  enabled: boolean;
}

export interface OrderRecord {
  order_id: string;
  patient_id: string;
  dept_code: string;
  dept_name: string;
  drug_generic_name: string;
  diagnosis_code: string;
  diagnosis_name: string;
  order_date: string;
  cost: number;
  self_pay: boolean;
  order_type: string;
}

export interface InterceptResult {
  order_id: string;
  rule_id: string;
  rule_name: string;
  action: string;
  dept_code: string;
  dept_name: string;
  drug_name: string;
  reason: string;
}

export interface CrossCutResult {
  dept_code: string;
  time_key: string;
  rule_id: string;
  intercept_count: number;
  warn_count: number;
}

export interface ChangeImpactSummary {
  run_id: string;
  total_orders: number;
  intercepted_count: number;
  warned_count: number;
  passed_count: number;
  estimated_self_pay_cost: number;
  self_pay_items: Array<{
    drug_name: string;
    count: number;
    unit_cost: number;
  }>;
  dept_summary: Array<{
    dept_code: string;
    dept_name: string;
    intercept_count: number;
    warn_count: number;
  }>;
}

export interface CosignStatus {
  pending_review: 'pending_review' | 'reviewing' | 'pending_sign' | 'signed' | 'pending_deploy' | 'deployed';
  current_signatures: Signature[];
  all_signed: boolean;
  deploy_ready: boolean;
}

export interface APIResponse<T = unknown> {
  code: number;
  message: string;
  details?: T;
}

export interface PaginatedResponse<T = unknown> extends APIResponse<T> {
  data: T[];
  pagination: {
    page: number;
    page_size: number;
    total: number;
  };
}