/**
 * 会签状态持久化测试
 */

import {
  getCurrentStatus,
  getStatusHistory,
  recordStatusChange,
  recordAuditLog,
  initCosignEntry,
} from '../../../src/server/services/cosignFlow/persistence';
import { getDatabase, closeDatabase, resetDatabase } from '../../../src/server/models/db';
import { CosignStatus, CosignRole } from '../../../src/server/services/cosignFlow/types';
import path = require('path');

const TEST_DB = path.join(__dirname, 'test-warroom-persistence.db');

function setupDb() {
  process.env.DB_PATH = TEST_DB;
  resetDatabase();
  const db = getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS simulations (
      run_id TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      rule_package_id TEXT,
      finished_at TEXT
    );
    CREATE TABLE IF NOT EXISTS signatures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      comment TEXT,
      signed_at TEXT,
      FOREIGN KEY (run_id) REFERENCES simulations(run_id)
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT,
      action TEXT NOT NULL,
      actor TEXT,
      timestamp TEXT NOT NULL DEFAULT (datetime('now')),
      details TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_simulations_status ON simulations(status);
    CREATE INDEX IF NOT EXISTS idx_signatures_run_id ON signatures(run_id);
    CREATE INDEX IF NOT EXISTS idx_audit_log_run_id ON audit_log(run_id);
  `);
  return db;
}

describe('cosignFlow/persistence', () => {
  let db: ReturnType<typeof getDatabase>;

  beforeEach(() => {
    db = setupDb();
  });

  afterEach(() => {
    closeDatabase();
  });

  afterAll(() => {
    try {
      require('fs').unlinkSync(TEST_DB);
    } catch {
      // ignore cleanup error
    }
  });

  describe('initCosignEntry', () => {
    it('应创建 simulations 记录并初始化四个角色的 signatures', () => {
      const runId = 'test-run-init';
      initCosignEntry(runId);

      const sim = db.prepare('SELECT * FROM simulations WHERE run_id = ?').get(runId) as any;
      expect(sim).toBeTruthy();
      expect(sim.status).toBe(CosignStatus.PENDING_SIMULATION);

      const sigs = db
        .prepare('SELECT role, status FROM signatures WHERE run_id = ? ORDER BY role')
        .all(runId) as any[];
      expect(sigs).toHaveLength(4);
      const roles = sigs.map((s: any) => s.role);
      expect(roles).toContain(CosignRole.MEDICAL_AFFAIRS);
      expect(roles).toContain(CosignRole.INSURANCE);
      expect(roles).toContain(CosignRole.PHARMACY);
      expect(roles).toContain(CosignRole.INFO_TECH);
      sigs.forEach((s: any) => expect(s.status).toBe('pending'));
    });

    it('幂等：重复调用不报错', () => {
      const runId = 'test-run-idempotent';
      initCosignEntry(runId);
      initCosignEntry(runId);
      const sigs = db
        .prepare('SELECT role FROM signatures WHERE run_id = ?')
        .all(runId) as any[];
      expect(sigs).toHaveLength(4);
    });
  });

  describe('getCurrentStatus', () => {
    it('run_id 不存在时返回 null', () => {
      expect(getCurrentStatus('non-existent')).toBeNull();
    });

    it('返回当前状态、意见列表与转换历史', () => {
      const runId = 'test-run-status';
      initCosignEntry(runId);

      db.prepare(
        `UPDATE signatures SET comment = '同意', signed_at = datetime('now') WHERE run_id = ? AND role = ?`
      ).run(runId, CosignRole.MEDICAL_AFFAIRS);

      recordStatusChange(
        runId,
        CosignStatus.PENDING_SIMULATION,
        CosignStatus.SIMULATION_RUNNING,
        'start_simulation',
        CosignRole.INFO_TECH
      );

      const result = getCurrentStatus(runId);
      expect(result).toBeTruthy();
      expect(result!.runId).toBe(runId);
      expect(result!.currentStatus).toBe(CosignStatus.PENDING_SIMULATION);
      expect(result!.comments).toHaveLength(1);
      expect(result!.comments[0].role).toBe(CosignRole.MEDICAL_AFFAIRS);
      expect(result!.transitions).toHaveLength(1);
    });
  });

  describe('getStatusHistory', () => {
    it('返回 audit_log 中的所有记录', () => {
      const runId = 'test-run-history';
      initCosignEntry(runId);

      recordAuditLog(runId, 'simulation_started', CosignRole.INFO_TECH);
      recordAuditLog(runId, 'rule_package_loaded', CosignRole.INFO_TECH, {
        versionId: 'v1',
      });

      const result = getStatusHistory(runId);
      expect(result.runId).toBe(runId);
      expect(result.transitions).toHaveLength(2);
      expect(result.transitions[0].action).toBe('simulation_started');
      expect(result.transitions[1].action).toBe('rule_package_loaded');
    });

    it('run_id 不存在时返回空列表', () => {
      const result = getStatusHistory('non-existent');
      expect(result.transitions).toHaveLength(0);
    });
  });

  describe('recordStatusChange', () => {
    it('向 audit_log 写入带 details 的状态转换记录', () => {
      const runId = 'test-run-transition';
      initCosignEntry(runId);

      recordStatusChange(
        runId,
        CosignStatus.PENDING_SIMULATION,
        CosignStatus.SIMULATION_RUNNING,
        'start_simulation',
        CosignRole.INFO_TECH,
        '演练开始'
      );

      const rows = db
        .prepare("SELECT action, actor, details FROM audit_log WHERE run_id = ? AND action LIKE 'cosign_%'")
        .all(runId) as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].action).toBe('cosign_start_simulation');
      expect(rows[0].actor).toBe(CosignRole.INFO_TECH);

      const details = JSON.parse(rows[0].details);
      expect(details.from).toBe(CosignStatus.PENDING_SIMULATION);
      expect(details.to).toBe(CosignStatus.SIMULATION_RUNNING);
      expect(details.comment).toBe('演练开始');
    });
  });

  describe('recordAuditLog', () => {
    it('写入普通操作记录', () => {
      const runId = 'test-run-audit';
      initCosignEntry(runId);

      recordAuditLog(runId, 'view_report', CosignRole.MEDICAL_AFFAIRS, { reportId: 'r1' });

      const rows = db
        .prepare('SELECT action, actor, details FROM audit_log WHERE run_id = ?')
        .all(runId) as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].action).toBe('view_report');
      expect(rows[0].actor).toBe(CosignRole.MEDICAL_AFFAIRS);
      expect(JSON.parse(rows[0].details)).toMatchObject({ reportId: 'r1' });
    });
  });
});