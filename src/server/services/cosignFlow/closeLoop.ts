/**
 * 会签流程闭环与待部署状态
 * 会签流程状态机核心组件四：
 * 1. 演练完成自动触发待会签状态转换
 * 2. 全员签署后自动进入待部署
 * 3. 待部署状态下的规则包导出
 * 4. P2 规则服务调用接口预留（POST /api/v1/rule-service/call，仅日志 stub）
 */

import { getDatabase } from '../../models/db';
import { CosignStatus, CosignRole } from './types';
import { getCurrentStatus, recordStatusChange } from './persistence';
import { allSigned } from './signatures';

// =============================================================================
// Types
// =============================================================================

export interface CloseLoopResult {
  runId: string;
  previousStatus: CosignStatus;
  newStatus: CosignStatus;
  triggeredBy: 'simulation_complete' | 'all_signed' | 'export_deployment';
  rulePackageExported: boolean;
  exportPath: string | null;
  p2CallLogged: boolean;
}

/**
 * 当演练引擎演练完成时调用此函数，自动将状态从 SIMULATION_RUNNING
 * 转换为 PENDING_SIGNATURE（待会签）。
 *
 * @param runId 演练 run_id
 * @returns 状态转换结果
 */
export function triggerPendingSignatureAfterSimulation(runId: string): CloseLoopResult {
  const db = getDatabase();

  // 查询当前状态
  const statusResult = getCurrentStatus(runId);
  if (!statusResult) {
    throw new Error(`演练记录不存在: ${runId}`);
  }

  const previousStatus = statusResult.currentStatus;

  // 仅允许从 SIMULATION_RUNNING 转换
  if (previousStatus !== CosignStatus.SIMULATION_RUNNING) {
    throw new Error(
      `演练完成触发待会签仅允许从 [${CosignStatus.SIMULATION_RUNNING}] 状态发起，当前状态为 [${previousStatus}]`
    );
  }

  // 执行状态转换
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE simulations
    SET status = ?, finished_at = ?
    WHERE run_id = ?
  `).run(CosignStatus.PENDING_SIGNATURE, now, runId);

  // 写入 audit_log
  recordStatusChange(
    runId,
    CosignStatus.SIMULATION_RUNNING,
    CosignStatus.PENDING_SIGNATURE,
    'simulation_complete',
    CosignRole.INFO_TECH
  );

  return {
    runId,
    previousStatus,
    newStatus: CosignStatus.PENDING_SIGNATURE,
    triggeredBy: 'simulation_complete',
    rulePackageExported: false,
    exportPath: null,
    p2CallLogged: false,
  };
}

/**
 * 检查是否已全员签署，若是则将状态从 PENDING_SIGNATURE 推进到 SIGNED。
 * 供签署动作完成后调用。
 *
 * @param runId 演练 run_id
 * @returns 状态转换结果；若尚未全员签署则返回 null
 */
export function tryAdvanceToSigned(runId: string): CloseLoopResult | null {
  const db = getDatabase();

  const statusResult = getCurrentStatus(runId);
  if (!statusResult) {
    throw new Error(`演练记录不存在: ${runId}`);
  }

  const previousStatus = statusResult.currentStatus;

  if (previousStatus !== CosignStatus.PENDING_SIGNATURE) {
    throw new Error(
      `全员签署推进仅允许从 [${CosignStatus.PENDING_SIGNATURE}] 状态发起，当前状态为 [${previousStatus}]`
    );
  }

  const signed = allSigned(runId);
  if (!signed) {
    return null;
  }

  if (previousStatus !== CosignStatus.PENDING_SIGNATURE) {
    throw new Error(
      `全员签署推进仅允许从 [${CosignStatus.PENDING_SIGNATURE}] 状态发起，当前状态为 [${previousStatus}]`
    );
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE simulations
    SET status = ?, finished_at = ?
    WHERE run_id = ?
  `).run(CosignStatus.SIGNED, now, runId);

  recordStatusChange(
    runId,
    CosignStatus.PENDING_SIGNATURE,
    CosignStatus.SIGNED,
    'all_signed',
    CosignRole.INFO_TECH
  );

  return {
    runId,
    previousStatus,
    newStatus: CosignStatus.SIGNED,
    triggeredBy: 'all_signed',
    rulePackageExported: false,
    exportPath: null,
    p2CallLogged: false,
  };
}

/**
 * 演练完成自动触发待会签 + 全员签署后自动进入待部署的组合入口。
 * 由演练引擎在 emit('completed') 后调用。
 *
 * @param runId 演练 run_id
 * @returns 两次状态转换结果；若已直接进入待部署则返回 SIGNED->PENDING_DEPLOYMENT
 */
export function autoAdvanceAfterSimulation(runId: string): CloseLoopResult[] {
  const results: CloseLoopResult[] = [];

  // Step 1: 演练完成 -> 待会签
  results.push(triggerPendingSignatureAfterSimulation(runId));

  // Step 2: 立即检查是否已全员签署（演练前各角色可能已提前签署）
  const step2 = tryAdvanceToSigned(runId);
  if (step2) {
    results.push(step2);
  }

  return results;
}

/**
 * 信息科工程师发起部署时调用：将状态从 SIGNED 推进到 PENDING_DEPLOYMENT，
 * 并导出规则包到指定目录。
 *
 * @param runId 演练 run_id
 * @param outputDir 规则包导出目标目录（绝对路径）
 * @returns 状态转换结果（含导出路径）
 */
export function advanceToPendingDeployment(
  runId: string,
  outputDir: string
): CloseLoopResult {
  const db = getDatabase();

  const statusResult = getCurrentStatus(runId);
  if (!statusResult) {
    throw new Error(`演练记录不存在: ${runId}`);
  }

  const previousStatus = statusResult.currentStatus;

  if (previousStatus !== CosignStatus.SIGNED) {
    throw new Error(
      `部署仅允许从 [${CosignStatus.SIGNED}] 状态发起，当前状态为 [${previousStatus}]`
    );
  }

  // 查询关联的规则包内容（从 rule_packages 表的 content 字段读取）
  const simRow = db.prepare(
    'SELECT rule_package_id FROM simulations WHERE run_id = ?'
  ).get(runId) as { rule_package_id: string | null } | undefined;

  let rulePackageExported = false;
  let exportPath: string | null = null;

  if (simRow?.rule_package_id) {
    const pkgRow = db.prepare(
      'SELECT version_id, content FROM rule_packages WHERE version_id = ?'
    ).get(simRow.rule_package_id) as { version_id: string; content: string | null } | undefined;

    if (pkgRow?.content) {
      try {
        const content = JSON.parse(pkgRow.content);
        exportPath = exportRulePackageToDirectory({ version_id: pkgRow.version_id, content }, outputDir);
        rulePackageExported = true;
      } catch {
        // content 解析失败，仅记录状态变更，不阻断部署流程
      }
    }
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE simulations
    SET status = ?, finished_at = ?
    WHERE run_id = ?
  `).run(CosignStatus.PENDING_DEPLOYMENT, now, runId);

  recordStatusChange(
    runId,
    CosignStatus.SIGNED,
    CosignStatus.PENDING_DEPLOYMENT,
    'deploy',
    CosignRole.INFO_TECH
  );

  return {
    runId,
    previousStatus,
    newStatus: CosignStatus.PENDING_DEPLOYMENT,
    triggeredBy: 'export_deployment',
    rulePackageExported,
    exportPath,
    p2CallLogged: false,
  };
}

/**
 * 将规则包内容导出到目标目录（JSON 格式）。
 * 导出文件名格式：{version_id}_{timestamp}.json
 */
export function exportRulePackageToDirectory(
  pkg: { version_id: string; content: unknown },
  outputDir: string
): string {
  // Dynamic import for fs/path to avoid top-level deps issues
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const path = require('path');

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${pkg.version_id}_${timestamp}.json`;
  const filePath = path.join(outputDir, filename);

  fs.writeFileSync(filePath, JSON.stringify(pkg.content ?? {}, null, 2), 'utf-8');

  return filePath;
}

/**
 * P2 规则服务调用接口预留（stub）。
 * 仅记录日志，提示扩展方式；实际调用需在 P2 规则服务部署后实现。
 *
 * @param runId 演练 run_id
 * @param rulePackageId 规则包 version_id
 * @returns 调用结果（目前恒为 stub）
 */
export function callP2RuleService(
  runId: string,
  rulePackageId: string
): { stub: true; loggedAt: string; note: string } {
  const loggedAt = new Date().toISOString();

  console.log(
    `[P2_RULE_SERVICE_STUB] POST /api/v1/rule-service/call | run_id=${runId} | ` +
    `rule_package_id=${rulePackageId} | timestamp=${loggedAt} | ` +
    `NOTE: 此为预留接口 stub，实际调用需在 P2 规则服务部署后实现。`
  );

  return {
    stub: true,
    loggedAt,
    note: 'P2 规则服务调用接口预留 stub，实际调用需在 P2 规则服务部署后实现。',
  };
}

/**
 * 从 SIGNED 状态执行完整部署流程：
 * 1. 进入待部署状态 + 导出规则包
 * 2. 调用 P2 规则服务（stub）
 *
 * @param runId 演练 run_id
 * @param outputDir 规则包导出目录
 * @returns 部署结果
 */
export function executeDeployment(
  runId: string,
  outputDir: string
): CloseLoopResult & { p2CallLogged: boolean } {
  const deployResult = advanceToPendingDeployment(runId, outputDir);

  const db = getDatabase();
  const simRow = db.prepare(
    'SELECT rule_package_id FROM simulations WHERE run_id = ?'
  ).get(runId) as { rule_package_id: string | null } | undefined;

  let p2CallLogged = false;
  if (simRow?.rule_package_id) {
    callP2RuleService(runId, simRow.rule_package_id);
    p2CallLogged = true;
  }

  return {
    ...deployResult,
    p2CallLogged,
  };
}

/**
 * 获取当前演练的完整闭环状态（含所有角色的签署状态）
 */
export function getCloseLoopStatus(runId: string): {
  runId: string;
  cosignStatus: CosignStatus;
  allSigned: boolean;
  deploymentReady: boolean;
  rulePackageId: string | null;
} | null {
  const db = getDatabase();
  const simRow = db.prepare(
    'SELECT run_id, status, rule_package_id FROM simulations WHERE run_id = ?'
  ).get(runId) as { run_id: string; status: string; rule_package_id: string | null } | undefined;

  if (!simRow) return null;

  const signed = allSigned(runId);

  return {
    runId,
    cosignStatus: simRow.status as CosignStatus,
    allSigned: signed,
    deploymentReady: simRow.status === CosignStatus.SIGNED && signed,
    rulePackageId: simRow.rule_package_id,
  };
}