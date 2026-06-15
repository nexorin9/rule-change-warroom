import type { RulePackage, Rule } from './types';

export interface RuleDiff {
  rule_id: string;
  change_type: 'added' | 'removed' | 'modified' | 'unchanged';
  old_rule?: Rule;
  new_rule?: Rule;
  changes?: RuleChange[];
}

export interface RuleChange {
  field: string;
  old_value: unknown;
  new_value: unknown;
}

export interface DiffResult {
  added: RuleDiff[];
  removed: RuleDiff[];
  modified: RuleDiff[];
  unchanged: number;
  summary: string;
}

function ruleToMap(rules: Rule[]): Map<string, Rule> {
  const map = new Map<string, Rule>();
  for (const r of rules) {
    map.set(r.rule_id, r);
  }
  return map;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    const aKeys = Object.keys(aObj);
    const bKeys = Object.keys(bObj);
    if (aKeys.length !== bKeys.length) return false;
    for (const key of aKeys) {
      if (!deepEqual(aObj[key], bObj[key])) return false;
    }
    return true;
  }
  return false;
}

function detectChanges(oldRule: Rule, newRule: Rule): RuleChange[] {
  const changes: RuleChange[] = [];
  const fields: (keyof Rule)[] = ['condition', 'action', 'priority', 'description', 'enabled'];

  for (const field of fields) {
    if (!deepEqual(oldRule[field], newRule[field])) {
      changes.push({ field, old_value: oldRule[field], new_value: newRule[field] });
    }
  }

  return changes;
}

export function diffRulePackages(oldPkg: RulePackage, newPkg: RulePackage): DiffResult {
  const oldMap = ruleToMap(oldPkg.rules);
  const newMap = ruleToMap(newPkg.rules);

  const allIds = new Set([...oldMap.keys(), ...newMap.keys()]);

  const added: RuleDiff[] = [];
  const removed: RuleDiff[] = [];
  const modified: RuleDiff[] = [];
  let unchanged = 0;

  for (const rule_id of allIds) {
    const oldRule = oldMap.get(rule_id);
    const newRule = newMap.get(rule_id);

    if (oldRule && !newRule) {
      removed.push({ rule_id, change_type: 'removed', old_rule: oldRule });
    } else if (!oldRule && newRule) {
      added.push({ rule_id, change_type: 'added', new_rule: newRule });
    } else if (oldRule && newRule) {
      const changes = detectChanges(oldRule, newRule);
      if (changes.length > 0) {
        modified.push({ rule_id, change_type: 'modified', old_rule: oldRule, new_rule: newRule, changes });
      } else {
        unchanged++;
      }
    }
  }

  const summary = `added: ${added.length}, removed: ${removed.length}, modified: ${modified.length}, unchanged: ${unchanged}`;

  return { added, removed, modified, unchanged, summary };
}

export function diffToMarkdownTable(diff: DiffResult): string {
  const lines: string[] = [];
  lines.push('## 规则包 Diff 对比报告\n');
  lines.push(`| 变更类型 | 规则ID | 说明 |`);
  lines.push(`| --- | --- | --- |`);

  for (const d of diff.added) {
    const desc = d.new_rule?.description ?? d.new_rule?.condition ?? '';
    lines.push(`| added | \`${d.rule_id}\` | ${desc} |`);
  }
  for (const d of diff.removed) {
    const desc = d.old_rule?.description ?? d.old_rule?.condition ?? '';
    lines.push(`| removed | \`${d.rule_id}\` | ${desc} |`);
  }
  for (const d of diff.modified) {
    const fields = d.changes?.map(c => c.field).join(', ') ?? '';
    lines.push(`| modified | \`${d.rule_id}\` | 变更字段: ${fields} |`);
  }

  lines.push(`\n**汇总**: ${diff.summary}\n`);

  if (diff.modified.length > 0) {
    lines.push('\n### 详细变更\n');
    for (const d of diff.modified) {
      lines.push(`\n#### \`${d.rule_id}\``);
      if (d.changes) {
        for (const c of d.changes) {
          lines.push(`- **${c.field}**: \`${JSON.stringify(c.old_value)}\` → \`${JSON.stringify(c.new_value)}\``);
        }
      }
    }
  }

  return lines.join('\n');
}