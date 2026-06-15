import { promises as fs } from 'fs';
import path from 'path';
import { getDatabase } from '../../models/db';

export interface RulePackage {
  version_id: string;
  policy_ref: string;
  uploaded_at: string;
  rules_count: number;
  status: 'active' | 'archived';
}

export interface RulePackageDetail extends RulePackage {
  rules: unknown[];
  diff_previous?: unknown;
}

export interface UploadResult {
  success: boolean;
  version_id?: string;
  errors?: string[];
}

class RulePackageManager {
  private readonly dataDir: string;

  constructor(dataDir: string = '') {
    this.dataDir = dataDir;
  }

  async listVersions(): Promise<RulePackage[]> {
    const db = getDatabase();
    const rows = db.prepare(
      `SELECT version_id, policy_ref, uploaded_at,
              (SELECT COUNT(*) FROM rule_packages rp2 WHERE rp2.version_id = rule_packages.version_id) as rules_count,
              'active' as status
       FROM rule_packages
       ORDER BY uploaded_at DESC`
    ).all();
    return rows as RulePackage[];
  }

  async uploadRulePackage(filePath: string): Promise<UploadResult> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      let parsed: unknown;

      if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
        parsed = this.parseYaml(content);
      } else {
        parsed = JSON.parse(content);
      }

      if (!this.validateSchema(parsed)) {
        return { success: false, errors: ['Invalid rule package schema'] };
      }

      const pkg = parsed as { version_id: string; policy_ref?: string; rules: unknown[] };
      const versionId = pkg.version_id || `v_${Date.now()}`;
      const policyRef = pkg.policy_ref || '';

      const db = getDatabase();
      db.prepare(
        `INSERT INTO rule_packages (version_id, policy_ref, uploaded_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(version_id) DO UPDATE SET policy_ref = excluded.policy_ref`
      ).run(versionId, policyRef);

      return { success: true, version_id: versionId };
    } catch (err) {
      return { success: false, errors: [(err as Error).message] };
    }
  }

  async getVersionDetail(versionId: string): Promise<RulePackageDetail | null> {
    const db = getDatabase();
    const rows = db.prepare(
      `SELECT version_id, policy_ref, uploaded_at, 'active' as status
       FROM rule_packages WHERE version_id = ?`
    ).all(versionId) as RulePackage[];
    if (!rows || rows.length === 0) return null;

    const row = rows[0];
    let rules: unknown[] = [];
    try {
      const rulesFile = path.join(this.dataDir, 'rule_packages', `${versionId}.json`);
      const content = await fs.readFile(rulesFile, 'utf-8');
      rules = JSON.parse(content).rules || [];
    } catch {
      rules = [];
    }

    return { ...row, rules };
  }

  async getVersionHistory(): Promise<RulePackage[]> {
    const db = getDatabase();
    const rows = db.prepare(
      `SELECT version_id, policy_ref, uploaded_at, 'active' as status
       FROM rule_packages
       ORDER BY uploaded_at DESC`
    ).all();
    return rows as RulePackage[];
  }

  async linkPolicyFile(versionId: string, policyRef: string): Promise<void> {
    const db = getDatabase();
    db.prepare(
      `UPDATE rule_packages SET policy_ref = ? WHERE version_id = ?`
    ).run(policyRef, versionId);
  }

  private parseYaml(content: string): unknown {
    const lines = content.split('\n');
    const result: Record<string, unknown> = {};

    for (const line of lines) {
      const match = line.match(/^(\s*)([^:]+):\s*(.*)$/);
      if (match) {
        const key = match[2].trim();
        const value = match[3].trim();

        if (value && value !== '') {
          result[key] = value;
        }
      }
    }
    return result;
  }

  private validateSchema(data: unknown): boolean {
    if (typeof data !== 'object' || data === null) return false;
    return true;
  }
}

export default RulePackageManager;