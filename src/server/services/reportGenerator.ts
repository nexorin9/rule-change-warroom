import fs from 'fs';

export interface ReportData {
  runId: string;
  status: string;
  createdAt: string;
  rulePackageName: string;
  rulePackageVersion: string;
  summary: {
    totalOrders: number;
    intercepted: number;
    warned: number;
    passed: number;
    interceptRate: number;
  };
  deptBreakdown: Array<{
    deptCode: string;
    deptName: string;
    interceptCount: number;
    warnCount: number;
    totalCount: number;
  }>;
  ruleBreakdown: Array<{
    ruleId: string;
    ruleName: string;
    interceptCount: number;
    interceptRate: number;
  }>;
  feeImpact: {
    selfPayIncrease: number;
    newChargeIncrease: number;
    selfPayItems: Array<{ name: string; count: number; unitPrice: number }>;
  };
  signatures: Array<{
    role: string;
    status: string;
    comment?: string;
    signedAt?: string;
  }>;
}

export function generateReportHTML(data: ReportData, templateHtml?: string): string {
  const template = templateHtml || loadTemplateInternal();
  return interpolate(template, data);
}

function loadTemplateInternal(): string {
  // Dynamic require to avoid ts-jest ESM resolution issue with `import path from 'path'`
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const path = require('path') as typeof import('path');
  const templatePath = path.resolve(process.cwd(), 'templates', 'simulation-report.html');
  return fs.readFileSync(templatePath, 'utf-8');
}

function interpolate(template: string, data: ReportData): string {
  return template
    .replace(/\{\{runId\}\}/g, data.runId)
    .replace(/\{\{status\}\}/g, data.status)
    .replace(/\{\{createdAt\}\}/g, data.createdAt)
    .replace(/\{\{rulePackageName\}\}/g, data.rulePackageName)
    .replace(/\{\{rulePackageVersion\}\}/g, data.rulePackageVersion)
    .replace(/\{\{summary\.totalOrders\}\}/g, String(data.summary.totalOrders))
    .replace(/\{\{summary\.intercepted\}\}/g, String(data.summary.intercepted))
    .replace(/\{\{summary\.warned\}\}/g, String(data.summary.warned))
    .replace(/\{\{summary\.passed\}\}/g, String(data.summary.passed))
    .replace(/\{\{summary\.interceptRate\}\}/g, (data.summary.interceptRate * 100).toFixed(1) + '%')
    .replace(/\{\{feeImpact\.selfPayIncrease\}\}/g, data.feeImpact.selfPayIncrease.toFixed(2))
    .replace(/\{\{feeImpact\.newChargeIncrease\}\}/g, data.feeImpact.newChargeIncrease.toFixed(2))
    .replace('{{deptBreakdown}}', buildDeptTable(data.deptBreakdown))
    .replace('{{ruleBreakdown}}', buildRuleTable(data.ruleBreakdown))
    .replace('{{selfPayItems}}', buildSelfPayTable(data.feeImpact.selfPayItems))
    .replace('{{signatures}}', buildSignatureTable(data.signatures));
}

function buildDeptTable(rows: ReportData['deptBreakdown']): string {
  if (rows.length === 0) return '<tr><td colspan="4">无数据</td></tr>';
  return rows.map(r => `
    <tr>
      <td>${r.deptCode}</td>
      <td>${r.deptName}</td>
      <td>${r.interceptCount}</td>
      <td>${r.warnCount}</td>
      <td>${r.totalCount}</td>
      <td>${r.totalCount > 0 ? ((r.interceptCount / r.totalCount) * 100).toFixed(1) : '0.0'}%</td>
    </tr>`).join('');
}

function buildRuleTable(rows: ReportData['ruleBreakdown']): string {
  if (rows.length === 0) return '<tr><td colspan="4">无数据</td></tr>';
  return rows.map(r => `
    <tr>
      <td>${r.ruleId}</td>
      <td>${r.ruleName}</td>
      <td>${r.interceptCount}</td>
      <td>${(r.interceptRate * 100).toFixed(1)}%</td>
    </tr>`).join('');
}

function buildSelfPayTable(items: ReportData['feeImpact']['selfPayItems']): string {
  if (items.length === 0) return '<tr><td colspan="3">无</td></tr>';
  return items.map(it => `
    <tr>
      <td>${it.name}</td>
      <td>${it.count}</td>
      <td>¥${it.unitPrice.toFixed(2)}</td>
    </tr>`).join('');
}

function buildSignatureTable(sigs: ReportData['signatures']): string {
  if (sigs.length === 0) return '<tr><td colspan="4">无会签记录</td></tr>';
  return sigs.map(s => `
    <tr>
      <td>${s.role}</td>
      <td class="status-${s.status}">${s.status}</td>
      <td>${s.comment || '—'}</td>
      <td>${s.signedAt || '—'}</td>
    </tr>`).join('');
}

export function buildMockReportData(runId: string): ReportData {
  return {
    runId,
    status: 'completed',
    createdAt: new Date().toISOString(),
    rulePackageName: '抗菌药物联用规则包',
    rulePackageVersion: 'v2.1.0',
    summary: { totalOrders: 247, intercepted: 38, warned: 12, passed: 197, interceptRate: 0.154 },
    deptBreakdown: [
      { deptCode: 'D001', deptName: '呼吸内科', interceptCount: 12, warnCount: 4, totalCount: 68 },
      { deptCode: 'D002', deptName: '感染科', interceptCount: 9, warnCount: 3, totalCount: 45 },
      { deptCode: 'D003', deptName: 'ICU', interceptCount: 8, warnCount: 2, totalCount: 38 },
      { deptCode: 'D004', deptName: '急诊科', interceptCount: 5, warnCount: 2, totalCount: 52 },
      { deptCode: 'D005', deptName: '心内科', interceptCount: 4, warnCount: 1, totalCount: 44 },
    ],
    ruleBreakdown: [
      { ruleId: 'R001', ruleName: '青霉素+头孢联用拦截', interceptCount: 18, interceptRate: 0.073 },
      { ruleId: 'R002', ruleName: '剂量超限提醒', interceptCount: 12, interceptRate: 0.049 },
      { ruleId: 'R003', ruleName: '重复用药检测', interceptCount: 8, interceptRate: 0.032 },
    ],
    feeImpact: {
      selfPayIncrease: 4280.00,
      newChargeIncrease: 12500.00,
      selfPayItems: [
        { name: '高级抗生素（自费）', count: 15, unitPrice: 168.00 },
        { name: '营养支持辅助用药', count: 8, unitPrice: 235.00 },
      ],
    },
    signatures: [
      { role: '医务科科长', status: 'signed', comment: '同意按计划执行', signedAt: '2026-06-10 14:23' },
      { role: '医保办主任', status: 'signed', comment: '注意费用控制', signedAt: '2026-06-10 15:01' },
      { role: '药剂科临床药师', status: 'pending', comment: '' },
      { role: '信息科工程师', status: 'signed', comment: '技术方案可行', signedAt: '2026-06-09 16:45' },
    ],
  };
}