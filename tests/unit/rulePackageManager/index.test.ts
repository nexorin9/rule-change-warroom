import { RulePackageManager } from '../../../src/server/services/rulePackageManager/index';

describe('RulePackageManager', () => {
  let manager: RulePackageManager;

  beforeEach(() => {
    manager = new RulePackageManager();
  });

  it('should create manager instance', () => {
    expect(manager).toBeDefined();
  });

  it('should have listVersions method', () => {
    expect(typeof manager.listVersions).toBe('function');
  });

  it('should have uploadRulePackage method', () => {
    expect(typeof manager.uploadRulePackage).toBe('function');
  });

  it('should have getVersionDetail method', () => {
    expect(typeof manager.getVersionDetail).toBe('function');
  });

  it('should have getVersionHistory method', () => {
    expect(typeof manager.getVersionHistory).toBe('function');
  });

  it('should have linkPolicyFile method', () => {
    expect(typeof manager.linkPolicyFile).toBe('function');
  });
});