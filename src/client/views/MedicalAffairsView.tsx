import { useState, useEffect, useCallback } from 'react';
import { Card } from '../components/Card';
import { DataTable } from '../components/DataTable';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { PrintButton } from '../components/PrintButton';
import api from '../api/client';
import type { Simulation, ChangeImpactSummary } from '../../shared/types';

type TimeRange = 'today' | 'week' | 'month';

interface DeptIntercept {
  dept_code: string;
  dept_name: string;
  intercept_count: number;
  warn_count: number;
  passed_count: number;
}

interface DeptDetail {
  run_id: string;
  dept_code: string;
  dept_name: string;
  drug_name: string;
  order_id: string;
  reason: string;
  action: string;
  order_date: string;
}

const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  today: '今日',
  week: '本周',
  month: '本月',
};

export default function MedicalAffairsView() {
  const [loading, setLoading] = useState(true);
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [summary, setSummary] = useState<ChangeImpactSummary | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>('today');
  const [deptStats, setDeptStats] = useState<DeptIntercept[]>([]);
  const [expandedDept, setExpandedDept] = useState<string | null>(null);
  const [deptDetails, setDeptDetails] = useState<DeptDetail[]>([]);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportHtml, setReportHtml] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const fetchSimulations = useCallback(async () => {
    try {
      const res = await api.listSimulations({ page: 1, page_size: 100 });
      if (res.code === 0 && res.details) {
        setSimulations((res.details as { simulations: Simulation[] }).simulations);
      }
    } catch (e) {
      console.error('Failed to fetch simulations:', e);
    }
  }, []);

  const fetchDeptStats = useCallback(async (runId: string) => {
    try {
      const res = await api.getSimulationResult(runId);
      if (res.code === 0 && res.details) {
        const data = res.details as ChangeImpactSummary;
        setSummary(data);
        setDeptStats((data.dept_summary || []).map(d => ({
          dept_code: d.dept_code,
          dept_name: d.dept_name,
          intercept_count: d.intercept_count,
          warn_count: d.warn_count,
          passed_count: 0,
        })));
      }
    } catch (e) {
      console.error('Failed to fetch simulation result:', e);
    }
  }, []);

  const fetchDeptDetails = useCallback(async (runId: string) => {
    try {
      const res = await api.getSimulationResult(runId);
      if (res.code === 0 && res.details) {
        setDeptDetails([]);
      }
    } catch (e) {
      console.error('Failed to fetch dept details:', e);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await fetchSimulations();
      setLoading(false);
    };
    init();
  }, [fetchSimulations]);

  useEffect(() => {
    if (simulations.length > 0) {
      const latest = simulations.find(s => s.status === 'completed') || simulations[0];
      if (latest?.run_id) {
        fetchDeptStats(latest.run_id);
        setSelectedRunId(latest.run_id);
      }
    }
  }, [simulations, fetchDeptStats]);

  const handleTimeRangeChange = async (range: TimeRange) => {
    setTimeRange(range);
    const filtered = filterSimulationsByTimeRange(simulations, range);
    if (filtered.length > 0) {
      const latest = filtered.find(s => s.status === 'completed') || filtered[0];
      if (latest?.run_id) {
        setSelectedRunId(latest.run_id);
        await fetchDeptStats(latest.run_id);
      }
    }
  };

  const filterSimulationsByTimeRange = (sims: Simulation[], range: TimeRange): Simulation[] => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return sims.filter(s => {
      const created = new Date(s.created_at);
      if (range === 'today') return created >= startOfDay;
      if (range === 'week') {
        const startOfWeek = new Date(startOfDay);
        startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
        return created >= startOfWeek;
      }
      if (range === 'month') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        return created >= startOfMonth;
      }
      return true;
    });
  };

  const handleDeptRowClick = async (deptCode: string) => {
    if (expandedDept === deptCode) {
      setExpandedDept(null);
      setDeptDetails([]);
      return;
    }
    setExpandedDept(deptCode);
    if (selectedRunId) {
      await fetchDeptDetails(selectedRunId);
    }
  };

  const handleViewReport = async (runId: string) => {
    setReportModalOpen(true);
    setReportLoading(true);
    try {
      const html = await api.getReport(runId);
      setReportHtml(html);
    } catch {
      setReportHtml('<p style="color:red">报告加载失败</p>');
    } finally {
      setReportLoading(false);
    }
  };

  const timeFilteredCount = (sims: Simulation[]): number => {
    const now = new Date();
    if (timeRange === 'today') {
      return sims.filter(s => new Date(s.created_at).toDateString() === now.toDateString()).length;
    }
    if (timeRange === 'week') {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay());
      return sims.filter(s => new Date(s.created_at) >= start).length;
    }
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return sims.filter(s => new Date(s.created_at) >= start).length;
  };

  const statsCards = [
    { label: '演练总数', value: timeFilteredCount(simulations), suffix: '次' },
    { label: '进行中', value: simulations.filter(s => s.status === 'running').length, suffix: '次' },
    { label: '已完成', value: simulations.filter(s => s.status === 'completed').length, suffix: '次' },
    { label: '全院拦截', value: summary?.intercepted_count ?? 0, suffix: '条' },
    { label: '全院警告', value: summary?.warned_count ?? 0, suffix: '条' },
    { label: '预计自费', value: summary?.estimated_self_pay_cost ?? 0, suffix: '元' },
  ];

  const simData = simulations.map(s => ({
    ...s,
    intercepted_count: s.intercepted_count ?? 0,
    warned_count: s.warned_count ?? 0,
  }));

  if (loading) return <LoadingSpinner />;

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">医务科演练概览</h1>
        <p className="view-subtitle">规则变更影响演练 — 医务科视角</p>
      </div>

      <div className="stats-cards-row">
        <div className="time-range-tabs">
          {(Object.keys(TIME_RANGE_LABELS) as TimeRange[]).map(r => (
            <button
              key={r}
              className={`tab ${timeRange === r ? 'tab--active' : ''}`}
              onClick={() => handleTimeRangeChange(r)}
            >
              {TIME_RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      <div className="stats-cards-grid">
        {statsCards.map(card => (
          <Card key={card.label} className="stat-card">
            <div className="stat-label">{card.label}</div>
            <div className="stat-value">{card.value}<span className="stat-suffix">{card.suffix}</span></div>
          </Card>
        ))}
      </div>

      <Card title="演练列表" className="sim-list-card">
        <DataTable
          columns={[
            {
              key: 'run_id',
              header: '演练ID',
              render: (v: unknown) => <code style={{ fontSize: '0.85em' }}>{String(v)}</code>,
            },
            {
              key: 'rule_version',
              header: '规则版本',
              render: (v: unknown) => <span>{String(v || '-')}</span>,
            },
            {
              key: 'status',
              header: '状态',
              render: (v: unknown) => <StatusBadge status={String(v)} />,
            },
            {
              key: 'created_at',
              header: '创建时间',
              sortable: true,
              render: (v: unknown) => {
                const d = new Date(String(v));
                return <span>{d.toLocaleDateString('zh-CN')}&nbsp;{d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>;
              },
            },
            {
              key: 'intercepted_count',
              header: '拦截',
              render: (v: unknown) => <span style={{ color: Number(v) > 0 ? '#e53e3e' : undefined }}>{String(v ?? '-')}</span>,
            },
            {
              key: 'warned_count',
              header: '警告',
              render: (v: unknown) => <span style={{ color: Number(v) > 0 ? '#d69e2e' : undefined }}>{String(v ?? '-')}</span>,
            },
            {
              key: 'actions',
              header: '操作',
              render: (_: unknown, row: Record<string, unknown>) => (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    className="btn btn--sm btn--outline"
                    onClick={(e) => { e.stopPropagation(); handleViewReport(String(row['run_id'])); }}
                  >
                    查看报告
                  </button>
                </div>
              ),
            },
          ]}
          data={simData as unknown as Record<string, unknown>[]}
          keyField="run_id"
          pageSize={10}
          onRowClick={(row) => setSelectedRunId(String(row['run_id']))}
        />
      </Card>

      <Card title="科室拦截明细" className="dept-list-card">
        <DataTable
          columns={[
            { key: 'dept_name', header: '科室名称', sortable: true },
            { key: 'dept_code', header: '科室代码', sortable: true },
            {
              key: 'intercept_count',
              header: '拦截数',
              sortable: true,
              render: (v: unknown) => (
                <span style={{ color: Number(v) > 0 ? '#e53e3e' : undefined, fontWeight: Number(v) > 0 ? 600 : 400 }}>
                  {String(v)}
                </span>
              ),
            },
            {
              key: 'warn_count',
              header: '警告数',
              sortable: true,
              render: (v: unknown) => (
                <span style={{ color: Number(v) > 0 ? '#d69e2e' : undefined }}>
                  {String(v)}
                </span>
              ),
            },
            { key: 'passed_count', header: '通过数', sortable: true },
            {
              key: 'actions',
              header: '操作',
              render: (_: unknown, row: Record<string, unknown>) => (
                <button
                  className="btn btn--sm btn--outline"
                  onClick={(e) => { e.stopPropagation(); handleDeptRowClick(String(row['dept_code'])); }}
                >
                  {expandedDept === String(row['dept_code']) ? '收起' : '查看明细'}
                </button>
              ),
            },
          ]}
          data={deptStats as unknown as Record<string, unknown>[]}
          keyField="dept_code"
          pageSize={20}
        />
        {expandedDept && deptDetails.length > 0 && (
          <div className="dept-detail-section">
            <h4>拦截明细 — {expandedDept}</h4>
            <DataTable
              columns={[
                { key: 'order_id', header: '医嘱ID' },
                { key: 'drug_name', header: '药品名称' },
                { key: 'reason', header: '拦截原因' },
                { key: 'action', header: '动作' },
                {
                  key: 'order_date',
                  header: '医嘱日期',
                  render: (v: unknown) => {
                    const d = new Date(String(v));
                    return <span>{d.toLocaleDateString('zh-CN')}</span>;
                  },
                },
              ]}
              data={deptDetails as unknown as Record<string, unknown>[]}
              keyField="order_id"
              pageSize={10}
            />
          </div>
        )}
      </Card>

      <Modal
        open={reportModalOpen}
        title="演练报告预览"
        onClose={() => setReportModalOpen(false)}
        size="lg"
        footer={
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
            <PrintButton label="打印报告" />
            <button className="btn btn--outline" onClick={() => setReportModalOpen(false)}>关闭</button>
          </div>
        }
      >
        {reportLoading ? (
          <LoadingSpinner />
        ) : (
          <div
            className="report-preview-content"
            dangerouslySetInnerHTML={{ __html: reportHtml }}
          />
        )}
      </Modal>
    </div>
  );
}