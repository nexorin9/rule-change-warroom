export interface RuleAction {
  type: 'intercept' | 'warn' | 'log' | 'refer';
  message?: string;
}

export interface Rule {
  rule_id: string;
  condition: string;
  action: RuleAction;
  priority?: number;
  description?: string;
  enabled?: boolean;
}

export interface RulePackage {
  version_id: string;
  policy_ref?: string;
  uploaded_at?: string;
  rules: Rule[];
}