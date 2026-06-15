import { describe, it, expect, beforeAll } from '@jest/globals';
import { generateReportHTML, buildMockReportData } from '../../src/server/services/reportGenerator';

const INLINE_TEMPLATE = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>演练报告 {{runId}}</title>
<style>
@media print { @page { size: A4; margin: 20mm; } }
.signature-block { position: fixed; bottom: 0; left: 0; right: 0; }
</style>
</head>
<body>
<h1>规则变更演练报告 {{runId}}</h1>
<p>状态：{{status}}</p>
<p>生成时间：{{createdAt}}</p>
<p>规则包：{{rulePackageName}} {{rulePackageVersion}}</p>
<table><thead><tr><th>科室代码</th><th>科室名称</th><th>拦截数</th><th>警告数</th><th>总医嘱数</th><th>拦截率</th></tr></thead>
<tbody>{{deptBreakdown}}</tbody></table>
<table><thead><tr><th>规则ID</th><th>规则名称</th><th>拦截数</th><th>拦截率</th></tr></thead>
<tbody>{{ruleBreakdown}}</tbody></table>
<table><thead><tr><th>项目名称</th><th>次数</th><th>单价</th></tr></thead>
<tbody>{{selfPayItems}}</tbody></table>
<div class="signature-block">{{signatures}}</div>
</body></html>`;

describe('reportGenerator', () => {
  describe('buildMockReportData', () => {
    it('should return a valid ReportData object', () => {
      const data = buildMockReportData('RUN-001');
      expect(data.runId).toBe('RUN-001');
      expect(data.status).toBe('completed');
      expect(data.summary.totalOrders).toBeGreaterThan(0);
      expect(data.deptBreakdown.length).toBeGreaterThan(0);
      expect(data.ruleBreakdown.length).toBeGreaterThan(0);
      expect(data.signatures.length).toBeGreaterThan(0);
    });

    it('should compute interceptRate from intercepted and totalOrders', () => {
      const data = buildMockReportData('RUN-002');
      const expected = data.summary.intercepted / data.summary.totalOrders;
      expect(data.summary.interceptRate).toBeCloseTo(expected, 2);
    });
  });

  describe('generateReportHTML', () => {
    it('should replace runId placeholder', () => {
      const data = buildMockReportData('RUN-003');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('RUN-003');
    });

    it('should contain department table rows', () => {
      const data = buildMockReportData('RUN-004');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('<td>D001</td>');
      expect(html).toContain('呼吸内科');
    });

    it('should contain rule table rows', () => {
      const data = buildMockReportData('RUN-005');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('<td>R001</td>');
    });

    it('should contain signature status badges', () => {
      const data = buildMockReportData('RUN-006');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('status-signed');
      expect(html).toContain('status-pending');
    });

    it('should return valid HTML with doctype', () => {
      const data = buildMockReportData('RUN-007');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('<html');
      expect(html).toContain('</html>');
    });

    it('should include @media print styles', () => {
      const data = buildMockReportData('RUN-008');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('@media print');
      expect(html).toContain('@page');
    });

    it('should include signature block with fixed bottom positioning', () => {
      const data = buildMockReportData('RUN-009');
      const html = generateReportHTML(data, INLINE_TEMPLATE);
      expect(html).toContain('signature-block');
      expect(html).toContain('position: fixed');
    });
  });
});