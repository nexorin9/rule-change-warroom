import { describe, it, expect } from 'vitest';
import { diffRulePackages, diffToMarkdownTable } from '../../../src/server/services/rulePackageManager/diff';
import type { RulePackage } from '../../../src/server/services/rulePackageManager/types';

const makePkg = (rules: any[], versionId = 'v1'): RulePackage => ({
  version_id: versionId,
  policy_ref: 'POL-2024-001',
  uploaded_at: '2024-01-01T00:00:00Z',
  rules,
});

describe('diffRulePackages', () => {
  it('detects added rules', () => {
    const oldPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1 },
    ]);
    const newPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1 },
      { rule_id: 'R002', condition: 'order.drug_code == "B"', action: { type: 'intercept' }, priority: 2 },
    ], 'v2');
    const result = diffRulePackages(oldPkg, newPkg);
    expect(result.added).toHaveLength(1);
    expect(result.added[0].rule_id).toBe('R002');
    expect(result.removed).toHaveLength(0);
    expect(result.modified).toHaveLength(0);
  });

  it('detects removed rules', () => {
    const oldPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1 },
      { rule_id: 'R002', condition: 'order.drug_code == "B"', action: { type: 'intercept' }, priority: 2 },
    ]);
    const newPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1 },
    ], 'v2');
    const result = diffRulePackages(oldPkg, newPkg);
    expect(result.removed).toHaveLength(1);
    expect(result.removed[0].rule_id).toBe('R002');
  });

  it('detects modified rules', () => {
    const oldPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1, description: 'old desc' },
    ]);
    const newPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'intercept' }, priority: 2, description: 'new desc' },
    ], 'v2');
    const result = diffRulePackages(oldPkg, newPkg);
    expect(result.modified).toHaveLength(1);
    expect(result.modified[0].rule_id).toBe('R001');
    expect(result.modified[0].changes).toBeDefined();
    const fields = result.modified[0].changes!.map(c => c.field);
    expect(fields).toContain('action');
    expect(fields).toContain('priority');
    expect(fields).toContain('description');
  });

  it('counts unchanged rules', () => {
    const oldPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1 },
      { rule_id: 'R002', condition: 'order.drug_code == "B"', action: { type: 'intercept' }, priority: 2 },
    ]);
    const newPkg = makePkg([
      { rule_id: 'R001', condition: 'order.drug_code == "A"', action: { type: 'warn' }, priority: 1 },
      { rule_id: 'R002', condition: 'order.drug_code == "B"', action: { type: 'intercept' }, priority: 2 },
    ], 'v2');
    const result = diffRulePackages(oldPkg, newPkg);
    expect(result.unchanged).toBe(2);
    expect(result.added).toHaveLength(0);
    expect(result.removed).toHaveLength(0);
    expect(result.modified).toHaveLength(0);
  });

  it('handles empty rule sets', () => {
    const oldPkg = makePkg([]);
    const newPkg = makePkg([], 'v2');
    const result = diffRulePackages(oldPkg, newPkg);
    expect(result.added).toHaveLength(0);
    expect(result.removed).toHaveLength(0);
    expect(result.unchanged).toBe(0);
  });
});

describe('diffToMarkdownTable', () => {
  it('generates markdown table', () => {
    const oldPkg = makePkg([{ rule_id: 'R001', condition: 'a', action: { type: 'warn' }, priority: 1 }]);
    const newPkg = makePkg([{ rule_id: 'R002', condition: 'b', action: { type: 'intercept' } }], 'v2');
    const result = diffRulePackages(oldPkg, newPkg);
    const md = diffToMarkdownTable(result);
    expect(md).toContain('removed');
    expect(md).toContain('added');
    expect(md).toContain('R001');
    expect(md).toContain('R002');
    expect(md).toContain('汇总');
  });
});