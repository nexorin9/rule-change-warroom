import { describe, it, expect, beforeEach } from 'vitest';
import { submitComment, sign, reject, allSigned, getSignatures } from '../../../src/server/services/cosignFlow/signatures';
import { db } from '../../../src/server/models/db';

describe('cosignFlow/signatures', () => {
  beforeEach(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS signatures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT '待签署',
        comment TEXT,
        signed_at TEXT
      );
      DELETE FROM signatures WHERE run_id = 'test-run-001';
    `);
  });

  it('submitComment creates a comment record', async () => {
    const result = await submitComment('test-run-001', '医务科', '同意本次演练');
    expect(result.run_id).toBe('test-run-001');
    expect(result.role).toBe('医务科');
    expect(result.comment).toBe('同意本次演练');
  });

  it('submitComment throws for invalid role', async () => {
    await expect(submitComment('test-run-001', '无效角色', '意见')).rejects.toThrow('无效的角色');
  });

  it('submitComment throws for empty comment', async () => {
    await expect(submitComment('test-run-001', '医务科', '   ')).rejects.toThrow('意见内容不能为空');
  });

  it('sign updates status to 已签署', async () => {
    await submitComment('test-run-001', '医务科', '同意');
    const result = await sign('test-run-001', '医务科');
    expect(result.status).toBe('已签署');
    expect(result.signed_at).toBeTruthy();
  });

  it('sign throws if no comment submitted', async () => {
    await expect(sign('test-run-001', '医务科')).rejects.toThrow('该角色尚未提交意见');
  });

  it('reject updates status to 已驳回 with reason', async () => {
    await submitComment('test-run-001', '医务科', '待审');
    const result = await reject('test-run-001', '医务科', '需要补充材料');
    expect(result.status).toBe('已驳回');
    expect(result.comment).toBe('需要补充材料');
  });

  it('reject throws for empty reason', async () => {
    await submitComment('test-run-001', '医务科', '待审');
    await expect(reject('test-run-001', '医务科', '  ')).rejects.toThrow('驳回原因不能为空');
  });

  it('allSigned returns false when not all roles signed', async () => {
    await submitComment('test-run-001', '医务科', '同意');
    await sign('test-run-001', '医务科');
    const result = await allSigned('test-run-001');
    expect(result).toBe(false);
  });

  it('allSigned returns true when all required roles signed', async () => {
    for (const role of ['医务科', '医保办', '药剂科']) {
      await submitComment('test-run-001', role, '同意');
      await sign('test-run-001', role);
    }
    const result = await allSigned('test-run-001');
    expect(result).toBe(true);
  });

  it('getSignatures returns all records for a run', async () => {
    await submitComment('test-run-001', '医务科', '同意');
    await submitComment('test-run-001', '医保办', '同意');
    const sigs = await getSignatures('test-run-001');
    expect(sigs.length).toBe(2);
  });
});