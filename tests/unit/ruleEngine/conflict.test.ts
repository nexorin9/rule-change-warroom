import { detectConflicts, RulePackage, Rule } from '../../../src/server/services/ruleEngine/conflictDetector';

const makeRule = (overrides: Partial<Rule>): Rule => ({
  id: 'rule-1',
  condition: 'order.drug_code == "J01"',
  action: { type: 'intercept' },
  enabled: true,
  ...overrides,
});

const makePackage = (rules: Rule[]): RulePackage => ({
  version_id: 'v1.0.0',
  rules,
});

describe('conflictDetector', () => {
  it('detects no conflicts when rules are distinct', () => {
    const pkg = makePackage([
      makeRule({ id: 'r1', condition: 'order.drug_code == "J01"', action: { type: 'intercept' } }),
      makeRule({ id: 'r2', condition: 'order.drug_code == "J02"', action: { type: 'warn' } }),
    ]);
    const reports = detectConflicts(pkg);
    expect(reports).toHaveLength(0);
  });

  it('detects duplicate rules', () => {
    const cond = 'order.drug_code == "J01"';
    const action = { type: 'intercept' };
    const pkg = makePackage([
      makeRule({ id: 'r1', condition: cond, action }),
      makeRule({ id: 'r2', condition: cond, action }),
    ]);
    const reports = detectConflicts(pkg);
    expect(reports.filter((r) => r.conflict_type === 'duplicate')).toHaveLength(1);
  });

  it('detects mutex rules', () => {
    const cond = 'order.drug_code == "J01"';
    const pkg = makePackage([
      makeRule({ id: 'r1', condition: cond, action: { type: 'intercept' } }),
      makeRule({ id: 'r2', condition: cond, action: { type: 'warn' } }),
    ]);
    const reports = detectConflicts(pkg);
    expect(reports.filter((r) => r.conflict_type === 'mutex')).toHaveLength(1);
  });

  it('detects priority inversion', () => {
    const cond = 'order.drug_code == "J01"';
    const pkg = makePackage([
      makeRule({ id: 'r1', condition: cond, action: { type: 'intercept' }, priority: 10 }),
      makeRule({ id: 'r2', condition: cond, action: { type: 'log' }, priority: 1 }),
    ]);
    const reports = detectConflicts(pkg);
    expect(reports.filter((r) => r.conflict_type === 'priority_inversion')).toHaveLength(1);
  });

  it('ignores disabled rules', () => {
    const cond = 'order.drug_code == "J01"';
    const pkg = makePackage([
      makeRule({ id: 'r1', condition: cond, action: { type: 'intercept' }, enabled: false }),
      makeRule({ id: 'r2', condition: cond, action: { type: 'intercept' } }),
    ]);
    const reports = detectConflicts(pkg);
    expect(reports).toHaveLength(0);
  });

  it('reports include version_id and rule_id', () => {
    const cond = 'order.drug_code == "J01"';
    const pkg = makePackage([
      makeRule({ id: 'r1', condition: cond, action: { type: 'intercept' } }),
      makeRule({ id: 'r2', condition: cond, action: { type: 'intercept' } }),
    ]);
    const report = detectConflicts(pkg)[0];
    expect(report.version_id).toBe('v1.0.0');
    expect(['r1', 'r2'].some((id) => report.rule_id === id)).toBe(true);
  });
});
