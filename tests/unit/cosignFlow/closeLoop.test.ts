/**
 * 会签流程闭环与待部署状态单元测试
 */

import {
  triggerPendingSignatureAfterSimulation,
  tryAdvanceToSigned,
  autoAdvanceAfterSimulation,
  advanceToPendingDeployment,
  exportRulePackageToDirectory,
  callP2RuleService,
  executeDeployment,
  getCloseLoopStatus,
} from '../../../src/server/services/cosignFlow/closeLoop';
import { getDatabase, resetDatabase } from '../../../src/server/models/db';
import { CosignStatus } from '../../../src/server/services/cosignFlow/types';

describe('cosignFlow/closeLoop', () => {
  beforeEach(() => {
    resetDatabase();
    const db = getDatabase();
    // Disable FK checks, drop tables, then recreate them fresh
    db.exec(`
      PRAGMA foreign_keys = OFF;
      DROP TABLE IF EXISTS audit_log;
      DROP TABLE IF EXISTS signatures;
      DROP TABLE IF EXISTS rule_packages;
      DROP TABLE IF EXISTS simulations;
      PRAGMA foreign_keys = ON;
    `);
    // Recreate tables with correct schema
    db.exec(`
      CREATE TABLE simulations (
        run_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        rule_package_id TEXT,
        finished_at TEXT
      );
      CREATE TABLE signatures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        comment TEXT,
        signed_at TEXT,
        FOREIGN KEY (run_id) REFERENCES simulations(run_id)
      );
      CREATE TABLE audit_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT,
        action TEXT NOT NULL,
        actor TEXT,
        timestamp TEXT NOT NULL DEFAULT (datetime('now')),
        details TEXT
      );
      CREATE TABLE rule_packages (
        version_id TEXT PRIMARY KEY,
        policy_ref TEXT,
        uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
        content TEXT
      );
    `);
  });

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  function insertSimulation(
    runId: string,
    status: string,
    rulePackageId?: string
  ): void {
    const db = getDatabase();
    db.prepare(`
      INSERT INTO simulations (run_id, status, rule_package_id)
      VALUES (?, ?, ?)
    `).run(runId, status, rulePackageId ?? null);
  }

  function insertSignatures(
    runId: string,
    roles: string[],
    statuses: string[]
  ): void {
    const db = getDatabase();
    for (let i = 0; i < roles.length; i++) {
      db.prepare(`
        INSERT INTO signatures (run_id, role, status, comment, signed_at)
        VALUES (?, ?, ?, NULL, NULL)
      `).run(runId, roles[i], statuses[i]);
    }
  }

  // -------------------------------------------------------------------------
  // triggerPendingSignatureAfterSimulation
  // -------------------------------------------------------------------------

  describe('triggerPendingSignatureAfterSimulation', () => {
    it('transitions from SIMULATION_RUNNING to PENDING_SIGNATURE', () => {
      insertSimulation('run-001', CosignStatus.SIMULATION_RUNNING);
      insertSignatures('run-001', ['医务科', '医保办', '药剂科', '信息科'], ['待签署', '待签署', '待签署', '待签署']);

      const result = triggerPendingSignatureAfterSimulation('run-001');

      expect(result.runId).toBe('run-001');
      expect(result.previousStatus).toBe(CosignStatus.SIMULATION_RUNNING);
      expect(result.newStatus).toBe(CosignStatus.PENDING_SIGNATURE);
      expect(result.triggeredBy).toBe('simulation_complete');

      const db = getDatabase();
      const row = db.prepare('SELECT status FROM simulations WHERE run_id = ?').get('run-001') as { status: string };
      expect(row.status).toBe(CosignStatus.PENDING_SIGNATURE);
    });

    it('throws if simulation record not found', () => {
      expect(() => triggerPendingSignatureAfterSimulation('nonexistent')).toThrow(
        '演练记录不存在'
      );
    });

    it('throws if current status is not SIMULATION_RUNNING', () => {
      insertSimulation('run-002', CosignStatus.PENDING_SIGNATURE);
      expect(() => triggerPendingSignatureAfterSimulation('run-002')).toThrow(
        /演练完成触发待会签仅允许从.*simulation_running.*发起/
      );
    });
  });

  // -------------------------------------------------------------------------
  // tryAdvanceToSigned
  // -------------------------------------------------------------------------

  describe('tryAdvanceToSigned', () => {
    it('returns null when not all roles signed', () => {
      insertSimulation('run-003', CosignStatus.PENDING_SIGNATURE);
      insertSignatures('run-003', ['医务科', '医保办', '药剂科'], ['已签署', '待签署', '待签署']);

      const result = tryAdvanceToSigned('run-003');
      expect(result).toBeNull();
    });

    it('transitions to SIGNED when all required roles signed', () => {
      insertSimulation('run-004', CosignStatus.PENDING_SIGNATURE);
      insertSignatures('run-004', ['医务科', '医保办', '药剂科'], ['已签署', '已签署', '已签署']);

      const result = tryAdvanceToSigned('run-004');

      expect(result).not.toBeNull();
      expect(result!.previousStatus).toBe(CosignStatus.PENDING_SIGNATURE);
      expect(result!.newStatus).toBe(CosignStatus.SIGNED);
      expect(result!.triggeredBy).toBe('all_signed');

      const db = getDatabase();
      const row = db.prepare('SELECT status FROM simulations WHERE run_id = ?').get('run-004') as { status: string };
      expect(row.status).toBe(CosignStatus.SIGNED);
    });

    it('throws if status is not PENDING_SIGNATURE', () => {
      insertSimulation('run-005', CosignStatus.SIGNED);
      expect(() => tryAdvanceToSigned('run-005')).toThrow(
        /全员签署推进仅允许从.*pending_signature.*发起/
      );
    });
  });

  // -------------------------------------------------------------------------
  // autoAdvanceAfterSimulation
  // -------------------------------------------------------------------------

  describe('autoAdvanceAfterSimulation', () => {
    it('returns one result when simulation completes and not all signed', () => {
      insertSimulation('run-006', CosignStatus.SIMULATION_RUNNING);
      insertSignatures('run-006', ['医务科', '医保办', '药剂科'], ['待签署', '待签署', '待签署']);

      const results = autoAdvanceAfterSimulation('run-006');

      expect(results.length).toBe(1);
      expect(results[0].newStatus).toBe(CosignStatus.PENDING_SIGNATURE);
    });

    it('returns two results when simulation completes and all already signed', () => {
      insertSimulation('run-007', CosignStatus.SIMULATION_RUNNING);
      insertSignatures('run-007', ['医务科', '医保办', '药剂科'], ['已签署', '已签署', '已签署']);

      const results = autoAdvanceAfterSimulation('run-007');

      expect(results.length).toBe(2);
      expect(results[0].newStatus).toBe(CosignStatus.PENDING_SIGNATURE);
      expect(results[1].newStatus).toBe(CosignStatus.SIGNED);
    });
  });

  // -------------------------------------------------------------------------
  // advanceToPendingDeployment
  // -------------------------------------------------------------------------

  describe('advanceToPendingDeployment', () => {
    it('transitions from SIGNED to PENDING_DEPLOYMENT', () => {
      insertSimulation('run-008', CosignStatus.SIGNED, 'pkg-001');
      insertSignatures('run-008', ['医务科', '医保办', '药剂科'], ['已签署', '已签署', '已签署']);

      const result = advanceToPendingDeployment('run-008', '/tmp/deploy-output');

      expect(result.runId).toBe('run-008');
      expect(result.previousStatus).toBe(CosignStatus.SIGNED);
      expect(result.newStatus).toBe(CosignStatus.PENDING_DEPLOYMENT);
      expect(result.triggeredBy).toBe('export_deployment');

      const db = getDatabase();
      const row = db.prepare('SELECT status FROM simulations WHERE run_id = ?').get('run-008') as { status: string };
      expect(row.status).toBe(CosignStatus.PENDING_DEPLOYMENT);
    });

    it('throws if status is not SIGNED', () => {
      insertSimulation('run-009', CosignStatus.PENDING_SIGNATURE);
      expect(() => advanceToPendingDeployment('run-009', '/tmp/deploy')).toThrow(
        /部署仅允许从.*signed.*发起/
      );
    });
  });

  // -------------------------------------------------------------------------
  // exportRulePackageToDirectory
  // -------------------------------------------------------------------------

  describe('exportRulePackageToDirectory', () => {
    it('writes JSON file to output directory', () => {
      const os = require('os');
      const tmpDir = os.tmpdir();

      const pkg = {
        version_id: 'test-pkg-001',
        content: { version_id: 'test-pkg-001', rules: [{ id: 'rule-1', action: 'intercept' }] },
      };

      const filePath = exportRulePackageToDirectory(pkg, tmpDir);

      expect(filePath).toContain('test-pkg-001');
      expect(require('fs').existsSync(filePath)).toBe(true);

      const written = JSON.parse(require('fs').readFileSync(filePath, 'utf-8'));
      expect(written.version_id).toBe('test-pkg-001');

      // cleanup
      require('fs').unlinkSync(filePath);
    });
  });

  // -------------------------------------------------------------------------
  // callP2RuleService (stub)
  // -------------------------------------------------------------------------

  describe('callP2RuleService', () => {
    it('returns stub result with logged timestamp', () => {
      const result = callP2RuleService('run-010', 'pkg-002');

      expect(result.stub).toBe(true);
      expect(result.loggedAt).toBeTruthy();
      expect(result.note).toContain('stub');
    });
  });

  // -------------------------------------------------------------------------
  // executeDeployment
  // -------------------------------------------------------------------------

  describe('executeDeployment', () => {
    it('transitions to PENDING_DEPLOYMENT and logs P2 call', () => {
      const os = require('os');
      const tmpDir = os.tmpdir();

      insertSimulation('run-011', CosignStatus.SIGNED, 'pkg-003');
      insertSignatures('run-011', ['医务科', '医保办', '药剂科'], ['已签署', '已签署', '已签署']);

      const result = executeDeployment('run-011', tmpDir);

      expect(result.newStatus).toBe(CosignStatus.PENDING_DEPLOYMENT);
      expect(result.p2CallLogged).toBe(true);

      const db = getDatabase();
      const row = db.prepare('SELECT status FROM simulations WHERE run_id = ?').get('run-011') as { status: string };
      expect(row.status).toBe(CosignStatus.PENDING_DEPLOYMENT);
    });
  });

  // -------------------------------------------------------------------------
  // getCloseLoopStatus
  // -------------------------------------------------------------------------

  describe('getCloseLoopStatus', () => {
    it('returns null for nonexistent run', () => {
      const result = getCloseLoopStatus('nonexistent');
      expect(result).toBeNull();
    });

    it('returns correct status fields', () => {
      insertSimulation('run-012', CosignStatus.PENDING_SIGNATURE, 'pkg-004');
      insertSignatures('run-012', ['医务科', '医保办', '药剂科'], ['已签署', '已签署', '待签署']);

      const result = getCloseLoopStatus('run-012');

      expect(result).not.toBeNull();
      expect(result!.runId).toBe('run-012');
      expect(result!.cosignStatus).toBe(CosignStatus.PENDING_SIGNATURE);
      expect(result!.allSigned).toBe(false);
      expect(result!.deploymentReady).toBe(false);
      expect(result!.rulePackageId).toBe('pkg-004');
    });

    it('reports deploymentReady true when SIGNED and allSigned', () => {
      insertSimulation('run-013', CosignStatus.SIGNED, 'pkg-005');
      insertSignatures('run-013', ['医务科', '医保办', '药剂科'], ['已签署', '已签署', '已签署']);

      const result = getCloseLoopStatus('run-013');

      expect(result!.allSigned).toBe(true);
      expect(result!.deploymentReady).toBe(true);
    });
  });
});