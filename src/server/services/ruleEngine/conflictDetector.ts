export type ConflictType = 'mutex' | 'duplicate' | 'priority_inversion';

export interface ConflictReport {
  version_id: string;
  rule_id: string;
  conflict_type: ConflictType;
  position: { line?: number; column?: number };
  detail: string;
  related_rule_id?: string;
}

export interface RulePackage {
  version_id: string;
  rules: Rule[];
  policy_ref?: string;
}

export interface Rule {
  id: string;
  condition: string;
  action: {
    type: 'intercept' | 'warn' | 'log' | 'refer';
    params?: Record<string, unknown>;
  };
  priority?: number;
  enabled?: boolean;
  description?: string;
}

function normalizeCondition(condition: string): string {
  if (typeof condition === 'string') {
    return condition.trim().replace(/\s+/g, ' ');
  }
  return JSON.stringify(condition);
}

function actionsEquivalent(a: Rule['action'], b: Rule['action']): boolean {
  return a.type === b.type && JSON.stringify(a.params) === JSON.stringify(b.params);
}

export function detectConflicts(rulePackage: RulePackage): ConflictReport[] {
  const reports: ConflictReport[] = [];
  const rules = rulePackage.rules.filter((r) => r.enabled !== false);

  // duplicate detection
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const ri = rules[i];
      const rj = rules[j];
      if (
        normalizeCondition(ri.condition) === normalizeCondition(rj.condition) &&
        actionsEquivalent(ri.action, rj.action)
      ) {
        reports.push({
          version_id: rulePackage.version_id,
          rule_id: ri.id,
          conflict_type: 'duplicate',
          position: {},
          detail: `规则 ${ri.id} 与规则 ${rj.id} 条件和动作完全相同，构成重复规则`,
          related_rule_id: rj.id,
        });
      }
    }
  }

  // mutex detection (same condition, different actions)
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const ri = rules[i];
      const rj = rules[j];
      if (
        normalizeCondition(ri.condition) === normalizeCondition(rj.condition) &&
        ri.action.type !== rj.action.type
      ) {
        reports.push({
          version_id: rulePackage.version_id,
          rule_id: ri.id,
          conflict_type: 'mutex',
          position: {},
          detail: `规则 ${ri.id}(${ri.action.type}) 与规则 ${rj.id}(${rj.action.type}) 条件相同但动作互斥`,
          related_rule_id: rj.id,
        });
      }
    }
  }

  // priority inversion detection
  const rulesWithPriority = rules.filter((r) => r.priority !== undefined);
  for (let i = 0; i < rulesWithPriority.length; i++) {
    for (let j = i + 1; j < rulesWithPriority.length; j++) {
      const ri = rulesWithPriority[i];
      const rj = rulesWithPriority[j];
      const pi = ri.priority!;
      const pj = rj.priority!;
      if (pi > pj && normalizeCondition(ri.condition) === normalizeCondition(rj.condition)) {
        reports.push({
          version_id: rulePackage.version_id,
          rule_id: ri.id,
          conflict_type: 'priority_inversion',
          position: {},
          detail: `低优先级规则 ${ri.id}(priority=${pi}) 被高优先级规则 ${rj.id}(priority=${pj}) 遮蔽，条件完全相同`,
          related_rule_id: rj.id,
        });
      }
    }
  }

  return reports;
}
