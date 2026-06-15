/**
 * 会签状态持久化与历史追溯
 * 将状态变更写入 SQLite，通过 audit_log 实现历史追溯
 */

import { getDatabase } from '../../models/db';
import { CosignStatus, CosignRole } from './types';

// 当前状态查询
export interface CurrentStatusResult {
  runId: string;
  currentStatus: CosignStatus;
  createdAt: string;
  updatedAt: string;
  comments: CosignCommentRecord[];
  transitions: StatusTransitionRecord[];
}

export interface CosignCommentRecord {
  role: CosignRole;
  comment: string;
  createdAt: string;
}

export interface StatusTransitionRecord {
  from: CosignStatus;
  to: CosignStatus;
  action: string;
  actor: CosignRole;
  timestamp: string;
  comment?: string;
}

// 状态历史查询结果
export interface StatusHistoryResult {
  runId: string;
  transitions: StatusTransitionRecord[];
}

/**
 * 查询当前状态（含意见列表与转换历史）
 */
export function getCurrentStatus(runId: string): CurrentStatusResult | null {
  const db = getDatabase();

  // 从 simulations 表查状态
  const simRow = db
    .prepare('SELECT run_id, status, created_at FROM simulations WHERE run_id = ?')
    .get(runId) as
    | { run_id: string; status: string; created_at: string }
    | undefined;

  if (!simRow) {
    return null;
  }

  // 从 signatures 表查意见列表
  const commentRows = db
    .prepare(
      `SELECT role, comment, signed_at
       FROM signatures
       WHERE run_id = ? AND comment IS NOT NULL AND comment != ''
       ORDER BY signed_at ASC`
    )
    .all(runId) as Array<{ role: string; comment: string; signed_at: string }>;

  // 从 audit_log 查转换历史
  const transitionRows = db
    .prepare(
      `SELECT action, actor, timestamp, details
       FROM audit_log
       WHERE run_id = ? AND action LIKE 'cosign_%'
       ORDER BY timestamp ASC`
    )
    .all(runId) as Array<{
    action: string;
    actor: string;
    timestamp: string;
    details: string | null;
  }>;

  const comments: CosignCommentRecord[] = commentRows.map((r) => ({
    role: r.role as CosignRole,
    comment: r.comment,
    createdAt: r.signed_at,
  }));

  const transitions: StatusTransitionRecord[] = transitionRows.map((r) => {
    let details: { from?: string; to?: string; comment?: string } = {};
    if (r.details) {
      try {
        details = JSON.parse(r.details);
      } catch {
        // ignore parse error
      }
    }
    return {
      from: (details.from as CosignStatus) || ('unknown' as CosignStatus),
      to: (details.to as CosignStatus) || (r.action.replace('cosign_', '') as CosignStatus),
      action: r.action.replace('cosign_', ''),
      actor: r.actor as CosignRole,
      timestamp: r.timestamp,
      comment: details.comment,
    };
  });

  return {
    runId: simRow.run_id,
    currentStatus: simRow.status as CosignStatus,
    createdAt: simRow.created_at,
    updatedAt: simRow.created_at, // simulations 表没有 updated_at，以 created_at 替代
    comments,
    transitions,
  };
}

/**
 * 查询状态历史（仅 audit_log）
 */
export function getStatusHistory(runId: string): StatusHistoryResult {
  const db = getDatabase();

  const rows = db
    .prepare(
      `SELECT action, actor, timestamp, details
       FROM audit_log
       WHERE run_id = ?
       ORDER BY timestamp ASC`
    )
    .all(runId) as Array<{
    action: string;
    actor: string;
    timestamp: string;
    details: string | null;
  }>;

  const transitions: StatusTransitionRecord[] = rows.map((r) => {
    let details: { from?: string; to?: string; comment?: string } = {};
    if (r.details) {
      try {
        details = JSON.parse(r.details);
      } catch {
        // ignore parse error
      }
    }
    return {
      from: (details.from as CosignStatus) || ('unknown' as CosignStatus),
      to: (details.to as CosignStatus) || ('unknown' as CosignStatus),
      action: r.action,
      actor: r.actor as CosignRole,
      timestamp: r.timestamp,
      comment: details.comment,
    };
  });

  return { runId, transitions };
}

/**
 * 记录状态变更到 audit_log
 */
export function recordStatusChange(
  runId: string,
  from: CosignStatus,
  to: CosignStatus,
  action: string,
  actor: CosignRole,
  comment?: string
): void {
  const db = getDatabase();

  const details = JSON.stringify({ from, to, comment: comment || '' });

  db.prepare(
    `INSERT INTO audit_log (run_id, action, actor, timestamp, details)
     VALUES (?, ?, ?, datetime('now'), ?)`
  ).run(runId, `cosign_${action}`, actor, details);
}

/**
 * 记录普通操作到 audit_log（不带状态转换）
 */
export function recordAuditLog(
  runId: string,
  action: string,
  actor: CosignRole,
  details?: Record<string, unknown>
): void {
  const db = getDatabase();

  const detailsStr = details ? JSON.stringify(details) : null;

  db.prepare(
    `INSERT INTO audit_log (run_id, action, actor, timestamp, details)
     VALUES (?, ?, ?, datetime('now'), ?)`
  ).run(runId, action, actor, detailsStr);
}

/**
 * 初始化会签条目（在 simulations 和 signatures 表中）
 */
export function initCosignEntry(runId: string): void {
  const db = getDatabase();

  // 确保 simulations 记录存在
  const existing = db
    .prepare('SELECT run_id FROM simulations WHERE run_id = ?')
    .get(runId);

  if (!existing) {
    db.prepare(
      `INSERT INTO simulations (run_id, status, created_at) VALUES (?, ?, datetime('now'))`
    ).run(runId, CosignStatus.PENDING_SIMULATION);
  }

  // 确保四个角色在 signatures 表中均有待签署记录
  const roles = [
    CosignRole.MEDICAL_AFFAIRS,
    CosignRole.INSURANCE,
    CosignRole.PHARMACY,
    CosignRole.INFO_TECH,
  ];

  const insertStmt = db.prepare(
    `INSERT OR IGNORE INTO signatures (id, run_id, role, status, comment, signed_at)
     VALUES (NULL, ?, ?, 'pending', NULL, NULL)`
  );

  for (const role of roles) {
    const existingRole = db
      .prepare('SELECT id FROM signatures WHERE run_id = ? AND role = ?')
      .get(runId, role);
    if (!existingRole) {
      insertStmt.run(runId, role);
    }
  }
}