-- Rule Change Warroom Database Schema
-- 规则变更多部门演练沙盘数据库模型

-- 演练记录表
CREATE TABLE IF NOT EXISTS simulations (
  run_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  rule_package_id TEXT,
  finished_at TEXT
);

-- 会签记录表
CREATE TABLE IF NOT EXISTS signatures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  comment TEXT,
  signed_at TEXT,
  FOREIGN KEY (run_id) REFERENCES simulations(run_id)
);

-- 规则包版本表
CREATE TABLE IF NOT EXISTS rule_packages (
  version_id TEXT PRIMARY KEY,
  policy_ref TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  content TEXT
);

-- 审计日志表
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT,
  action TEXT NOT NULL,
  actor TEXT,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  details TEXT
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_simulations_status ON simulations(status);
CREATE INDEX IF NOT EXISTS idx_signatures_run_id ON signatures(run_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_run_id ON audit_log(run_id);