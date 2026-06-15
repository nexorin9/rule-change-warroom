import { getDatabase } from '../../models/db';
import { CosignStatus, CosignRole } from './types';

export interface CommentRecord {
  run_id: string;
  role: string;
  comment: string;
  created_at: string;
}

export interface SignRecord {
  id: number;
  run_id: string;
  role: string;
  status: CosignStatus;
  comment: string | null;
  signed_at: string | null;
}

const REQUIRED_ROLES: CosignRole[] = [CosignRole.MEDICAL_AFFAIRS, CosignRole.INSURANCE, CosignRole.PHARMACY];

export async function submitComment(
  runId: string,
  role: string,
  comment: string
): Promise<CommentRecord> {
  if (!REQUIRED_ROLES.includes(role as CosignRole)) {
    throw new Error(`无效的角色: ${role}`);
  }
  if (!comment || comment.trim().length === 0) {
    throw new Error('意见内容不能为空');
  }

  const now = new Date().toISOString();
  const stmt = getDatabase().prepare(`
    INSERT INTO signatures (run_id, role, status, comment, signed_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(runId, role, CosignStatus.PENDING_SIGNATURE, comment.trim(), null);

  return {
    run_id: runId,
    role,
    comment: comment.trim(),
    created_at: now,
  };
}

export async function sign(
  runId: string,
  role: string
): Promise<SignRecord> {
  if (!REQUIRED_ROLES.includes(role as CosignRole)) {
    throw new Error(`无效的角色: ${role}`);
  }

  const existing = getDatabase().prepare(
    'SELECT * FROM signatures WHERE run_id = ? AND role = ?'
  ).get(runId, role) as SignRecord | undefined;

  if (!existing) {
    throw new Error(`该角色尚未提交意见: ${role}`);
  }

  const now = new Date().toISOString();
  getDatabase().prepare(`
    UPDATE signatures
    SET status = ?, signed_at = ?
    WHERE run_id = ? AND role = ?
  `).run(CosignStatus.SIGNED, now, runId, role);

  return {
    ...existing,
    status: CosignStatus.SIGNED,
    signed_at: now,
  };
}

export async function reject(
  runId: string,
  role: string,
  reason: string
): Promise<SignRecord> {
  if (!REQUIRED_ROLES.includes(role as CosignRole)) {
    throw new Error(`无效的角色: ${role}`);
  }
  if (!reason || reason.trim().length === 0) {
    throw new Error('驳回原因不能为空');
  }

  const existing = getDatabase().prepare(
    'SELECT * FROM signatures WHERE run_id = ? AND role = ?'
  ).get(runId, role) as SignRecord | undefined;

  if (!existing) {
    throw new Error(`该角色尚未提交意见: ${role}`);
  }

  const now = new Date().toISOString();
  getDatabase().prepare(`
    UPDATE signatures
    SET status = ?, comment = ?, signed_at = ?
    WHERE run_id = ? AND role = ?
  `).run(CosignStatus.PENDING_SIMULATION, reason.trim(), now, runId, role);

  return {
    ...existing,
    status: CosignStatus.PENDING_SIMULATION,
    comment: reason.trim(),
    signed_at: now,
  };
}

export function allSigned(runId: string): boolean {
  const rows = getDatabase().prepare(
    'SELECT status FROM signatures WHERE run_id = ?'
  ).all(runId) as { status: CosignStatus }[];

  if (rows.length < REQUIRED_ROLES.length) return false;

  return rows.every(row => row.status === CosignStatus.SIGNED);
}

export async function getSignatures(runId: string): Promise<SignRecord[]> {
  return getDatabase().prepare(
    'SELECT * FROM signatures WHERE run_id = ? ORDER BY created_at ASC'
  ).all(runId) as SignRecord[];
}