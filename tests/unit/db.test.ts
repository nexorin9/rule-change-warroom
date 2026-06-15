const { getDatabase, initializeDatabase, closeDatabase } = require('../../src/server/models/db');
const path = require('path');
const fs = require('fs');

describe('Database', () => {
  const testDbPath = path.join(__dirname, 'test-warroom.db');

  beforeEach(() => {
    // 使用测试数据库路径
    process.env.DB_PATH = testDbPath;
    closeDatabase();
  });

  afterEach(() => {
    closeDatabase();
    // 清理测试数据库
    if (fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
    }
    const walPath = testDbPath + '-wal';
    const shmPath = testDbPath + '-shm';
    if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
    if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
  });

  it('should initialize database and create tables', async () => {
    await initializeDatabase();
    const db = getDatabase();

    // 验证 simulations 表存在
    const simTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='simulations'").get() as any;
    expect(simTable).toBeDefined();
    expect(simTable.name).toBe('simulations');

    // 验证 signatures 表存在
    const sigTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='signatures'").get() as any;
    expect(sigTable).toBeDefined();

    // 验证 rule_packages 表存在
    const pkgTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='rule_packages'").get() as any;
    expect(pkgTable).toBeDefined();

    // 验证 audit_log 表存在
    const auditTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='audit_log'").get() as any;
    expect(auditTable).toBeDefined();
  });

  it('should create indexes', async () => {
    await initializeDatabase();
    const db = getDatabase();

    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as any[];
    const indexNames = indexes.map((i: any) => i.name);

    expect(indexNames).toContain('idx_simulations_status');
    expect(indexNames).toContain('idx_signatures_run_id');
    expect(indexNames).toContain('idx_audit_log_run_id');
  });

  it('should insert and query a simulation record', async () => {
    await initializeDatabase();
    const db = getDatabase();

    const runId = 'test-run-001';
    db.prepare("INSERT INTO simulations (run_id, status, rule_package_id) VALUES (?, ?, ?)").run(runId, 'pending', 'pkg-001');

    const row = db.prepare('SELECT * FROM simulations WHERE run_id = ?').get(runId) as any;
    expect(row).toBeDefined();
    expect(row.run_id).toBe(runId);
    expect(row.status).toBe('pending');
  });

  it('should insert and query signature records', async () => {
    await initializeDatabase();
    const db = getDatabase();

    const runId = 'test-run-002';
    db.prepare("INSERT INTO simulations (run_id, status) VALUES (?, ?)").run(runId, 'pending');

    db.prepare("INSERT INTO signatures (run_id, role, status) VALUES (?, ?, ?)").run(runId, 'medical_affairs', 'pending');
    db.prepare("INSERT INTO signatures (run_id, role, status) VALUES (?, ?, ?)").run(runId, 'insurance', 'pending');

    const rows = db.prepare('SELECT * FROM signatures WHERE run_id = ?').all(runId) as any[];
    expect(rows).toHaveLength(2);
    expect(rows.map((r: any) => r.role).sort()).toEqual(['insurance', 'medical_affairs']);
  });

  it('should insert and query rule package', async () => {
    await initializeDatabase();
    const db = getDatabase();

    const versionId = 'v2024-001';
    const policyRef = '医保发〔2024〕12号';
    db.prepare("INSERT INTO rule_packages (version_id, policy_ref) VALUES (?, ?)").run(versionId, policyRef);

    const row = db.prepare('SELECT * FROM rule_packages WHERE version_id = ?').get(versionId) as any;
    expect(row).toBeDefined();
    expect(row.version_id).toBe(versionId);
    expect(row.policy_ref).toBe(policyRef);
  });

  it('should insert and query audit log', async () => {
    await initializeDatabase();
    const db = getDatabase();

    db.prepare("INSERT INTO audit_log (run_id, action, actor) VALUES (?, ?, ?)").run('test-run-003', 'simulation_started', 'system');

    const rows = db.prepare('SELECT * FROM audit_log').all() as any[];
    expect(rows.length).toBeGreaterThan(0);
    const lastRow = rows[rows.length - 1] as any;
    expect(lastRow.action).toBe('simulation_started');
    expect(lastRow.actor).toBe('system');
  });

  it('should enforce foreign key constraints', async () => {
    await initializeDatabase();
    const db = getDatabase();

    // 尝试插入引用不存在 run_id 的 signature，应该失败
    const insertFn = () => {
      db.prepare("INSERT INTO signatures (run_id, role, status) VALUES (?, ?, ?)").run('non-existent-run', 'medical_affairs', 'pending');
    };
    expect(insertFn).toThrow();
  });
});