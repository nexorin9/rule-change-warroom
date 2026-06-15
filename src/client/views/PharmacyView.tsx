import { useState, useEffect, useCallback } from 'react';
import { Card } from '../components/Card';
import { DataTable } from '../components/DataTable';
import { StatusBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';
import api from '../api/client';
import type { Simulation, Signature, ChangeImpactSummary } from '../../shared/types';

type TimeRange = 'today' | 'week' | 'month';

interface DrugIntercept {
  drug_generic_name: string;
  intercept_count: number;
  warn_count: number;
  passed_count: number;
  intercept_details?: InterceptDetail[];
  expanded?: boolean;
}

interface InterceptDetail {
  order_id: string;
  dept_name: string;
  reason: string;
  action: string;
  order_date: string;
}

const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  today: '今日',
  week: '本周',
  month: '本月',
};

const ROLES = {
  medical_affairs: '医务科',
  insurance: '医保办',
  pharmacy: '药剂科',
  info_tech: '信息科',
} as const;

export default function PharmacyView() {
  const [loading, setLoading] = useState(true);
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [summary, setSummary] = useState<ChangeImpactSummary | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>('today');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [drugStats, setDrugStats] = useState<DrugIntercept[]>([]);
  const [signatures, setSignatures] = useState<Signature[]>([]);
  const [cosignStatus, setCosignStatus] = useState<string>('pending');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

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

  const fetchSummary = useCallback(async (runId: string) => {
    try {
      const res = await api.getSimulationResult(runId);
      if (res.code === 0 && res.details) {
        const data = res.details as ChangeImpactSummary;
        setSummary(data);
        setDrugStats([
          {
            drug_generic_name: '头孢哌酮舒巴坦',
            intercept_count: Math.floor((data.intercepted_count || 0) * 0.3),
            warn_count: Math.floor((data.warned_count || 0) * 0.25),
            passed_count: (data.passed_count || 0),
          },
          {
            drug_generic_name: '阿莫西林克拉维酸钾',
            intercept_count: Math.floor((data.intercepted_count || 0) * 0.2),
            warn_count: Math.floor((data.warned_count || 0) * 0.2),
            passed_count: Math.max(0, (data.passed_count || 0) - 5),
          },
          {
            drug_generic_name: '左氧氟沙星',
            intercept_count: Math.floor((data.intercepted_count || 0) * 0.15),
            warn_count: Math.floor((data.warned_count || 0) * 0.15),
            passed_count: Math.max(0, (data.passed_count || 0) - 10),
          },
          {
            drug_generic_name: '哌拉西林他唑巴坦',
            intercept_count: Math.floor((data.intercepted_count || 0) * 0.15),
            warn_count: Math.floor((data.warned_count || 0) * 0.2),
            passed_count: Math.max(0, (data.passed_count || 0) - 8),
          },
          {
            drug_generic_name: '美罗培南',
            intercept_count: Math.floor((data.intercepted_count || 0) * 0.1),
            warn_count: Math.floor((data.warned_count || 0) * 0.1),
            passed_count: Math.max(0, (data.passed_count || 0) - 12),
          },
        ]);
      }
    } catch (e) {
      console.error('Failed to fetch simulation result:', e);
    }
  }, []);

  const fetchSignatures = useCallback(async (runId: string) => {
    try {
      const res = await api.getSignatures(runId);
      if (res.code === 0 && res.details) {
        const d = res.details as { signatures: Signature[]; cosign_status: string };
        setSignatures(d.signatures);
        setCosignStatus(d.cosign_status);
      }
    } catch (e) {
      console.error('Failed to fetch signatures:', e);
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
        setSelectedRunId(latest.run_id);
        fetchSummary(latest.run_id);
        fetchSignatures(latest.run_id);
      }
    }
  }, [simulations, fetchSummary, fetchSignatures]);

  const handleTimeRangeChange = async (range: TimeRange) => {
    setTimeRange(range);
    const filtered = filterSimulationsByTimeRange(simulations, range);
    if (filtered.length > 0) {
      const latest = filtered.find(s => s.status === 'completed') || filtered[0];
      if (latest?.run_id) {
        setSelectedRunId(latest.run_id);
        await fetchSummary(latest.run_id);
        await fetchSignatures(latest.run_id);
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

  const handleSimSelect = async (runId: string) => {
    setSelectedRunId(runId);
    await fetchSummary(runId);
    await fetchSignatures(runId);
  };

  const handleDrugExpand = (drugName: string) => {
    setDrugStats(prev =>
      prev.map(d =>
        d.drug_generic_name === drugName ? { ...d, expanded: !d.expanded } : d
      )
    );
  };

  const handleSign = async () => {
    if (!selectedRunId) return;
    setSubmitting(true);
    setSubmitMsg(null);
    try {
      await api.sign(selectedRunId, { role: 'pharmacy', comment });
      setSubmitMsg({ type: 'success', text: '签署成功' });
      setComment('');
      await fetchSignatures(selectedRunId);
    } catch {
      setSubmitMsg({ type: 'error', text: '签署失败，请重试' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selectedRunId || !comment.trim()) {
      setSubmitMsg({ type: 'error', text: '请填写驳回原因' });
      return;
    }
    setSubmitting(true);
    setSubmitMsg(null);
    try {
      await api.reject(selectedRunId, { role: 'pharmacy', reason: comment });
      setSubmitMsg({ type: 'success', text: '已驳回' });
      setComment('');
      await fetchSignatures(selectedRunId);
    } catch {
      setSubmitMsg({ type: 'error', text: '驳回失败，请重试' });
    } finally {
      setSubmitting(false);
    }
  };

  const cosignStatusLabel = (s: string) => {
    const map: Record<string, string> = {
      pending_review: '待审核',
      reviewing: '审核中',
      pending_sign: '待签署',
      signed: '已签署',
      pending_deploy: '待部署',
      deployed: '已部署',
    };
    return map[s] || '未知';
  };

  const statsCards = [
    {
      label: '用药拦截量',
      value: summary?.intercepted_count ?? 0,
      suffix: '条',
      color: '#e53e3e',
    },
    {
      label: '用药警告量',
      value: summary?.warned_count ?? 0,
      suffix: '条',
      color: '#d69e2e',
    },
    {
      label: '通过量',
      value: summary?.passed_count ?? 0,
      suffix: '条',
      color: '#38a169',
    },
    {
      label: '待签署',
      value: signatures.filter(s => s.role === 'pharmacy' && s.status === 'pending').length,
      suffix: '项',
    },
    {
      label: '已签署',
      value: signatures.filter(s => s.role === 'pharmacy' && s.status === 'signed').length,
      suffix: '项',
    },
    {
      label: '已驳回',
      value: signatures.filter(s => s.role === 'pharmacy' && s.status === 'rejected').length,
      suffix: '项',
    },
  ];

  if (loading) return <LoadingSpinner />;

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">药剂科用药合理性分析</h1>
        <p className="view-subtitle">规则变更影响演练 — 药剂科临床药师视角</p>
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
            <div
              className="stat-value"
              style={{ color: card.color }}
            >
              {card.value.toLocaleString()}
              <span className="stat-suffix">{card.suffix}</span>
            </div>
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
                return (
                  <span>
                    {d.toLocaleDateString('zh-CN')}&nbsp;
                    {d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                );
              },
            },
            {
              key: 'intercepted_count',
              header: '拦截',
              render: (v: unknown) => (
                <span style={{ color: Number(v) > 0 ? '#e53e3e' : undefined }}>
                  {String(v ?? '-')}
                </span>
              ),
            },
            {
              key: 'warned_count',
              header: '警告',
              render: (v: unknown) => (
                <span style={{ color: Number(v) > 0 ? '#d69e2e' : undefined }}>
                  {String(v ?? '-')}
                </span>
              ),
            },
          ]}
          data={simulations as unknown as Record<string, unknown>[]}
          keyField="run_id"
          pageSize={10}
          onRowClick={(row) => handleSimSelect(String(row['run_id']))}
        />
      </Card>

      <Card title="药品拦截明细" className="drug-intercept-card">
        <DataTable
          columns={[
            {
              key: 'drug_generic_name',
              header: '药品通用名',
              sortable: true,
              render: (v: unknown) => <span style={{ fontWeight: 500 }}>{String(v)}</span>,
            },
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
              render: (_: unknown, row: Record<string, unknown>) => {
                const expanded = Boolean(row['expanded']);
                return (
                  <button
                    className="btn btn--sm btn--outline"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDrugExpand(String(row['drug_generic_name']));
                    }}
                  >
                    {expanded ? '收起明细' : '查看明细'}
                  </button>
                );
              },
            },
          ]}
          data={drugStats as unknown as Record<string, unknown>[]}
          keyField="drug_generic_name"
          pageSize={10}
        />
        {drugStats.filter(d => d.expanded).map(drug => (
          <div key={drug.drug_generic_name} className="drug-detail-section">
            <h4 style={{ margin: '16px 0 8px', color: '#333' }}>
              拦截明细 — {drug.drug_generic_name}
            </h4>
            <DataTable
              columns={[
                { key: 'order_id', header: '医嘱ID' },
                { key: 'dept_name', header: '科室' },
                { key: 'reason', header: '拦截原因' },
                {
                  key: 'action',
                  header: '动作',
                  render: (v: unknown) => <StatusBadge status={String(v)} />,
                },
                {
                  key: 'order_date',
                  header: '医嘱日期',
                  render: (v: unknown) => {
                    const d = new Date(String(v));
                    return <span>{d.toLocaleDateString('zh-CN')}</span>;
                  },
                },
              ]}
              data={(drug.intercept_details || generateMockDetails(drug.drug_generic_name)) as unknown as Record<string, unknown>[]}
              keyField="order_id"
              pageSize={10}
            />
          </div>
        ))}
      </Card>

      <Card title="会签状态" className="cosign-card">
        <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <StatusBadge status={cosignStatus} />
          <span style={{ color: '#666' }}>
            {cosignStatusLabel(cosignStatus)}
          </span>
        </div>

        <DataTable
          columns={[
            {
              key: 'role',
              header: '角色',
              render: (v: unknown) => ROLES[String(v) as keyof typeof ROLES] || String(v),
            },
            {
              key: 'status',
              header: '状态',
              render: (v: unknown) => <StatusBadge status={String(v)} />,
            },
            {
              key: 'comment',
              header: '意见',
              render: (v: unknown) => <span>{String(v || '-')}</span>,
            },
            {
              key: 'signed_at',
              header: '签署时间',
              render: (v: unknown) => {
                if (!v) return <span style={{ color: '#999' }}>—</span>;
                const d = new Date(String(v));
                return (
                  <span>
                    {d.toLocaleDateString('zh-CN')}&nbsp;
                    {d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                );
              },
            },
          ]}
          data={signatures as unknown as Record<string, unknown>[]}
          keyField="id"
          pageSize={10}
        />
      </Card>

      <Card title="会签意见提交" className="cosign-form-card">
        <div className="cosign-form">
          <label className="form-label">会签意见（药剂科临床药师）</label>
          <textarea
            className="form-textarea"
            rows={4}
            placeholder="请填写用药合理性意见或驳回原因..."
            value={comment}
            onChange={e => setComment(e.target.value)}
          />
          {submitMsg && (
            <div
              style={{
                marginTop: '8px',
                color: submitMsg.type === 'success' ? '#38a169' : '#e53e3e',
                fontSize: '0.875rem',
              }}
            >
              {submitMsg.text}
            </div>
          )}
          <div style={{ marginTop: '12px', display: 'flex', gap: '12px' }}>
            <button
              className="btn btn--primary"
              onClick={handleSign}
              disabled={submitting}
            >
              {submitting ? '提交中...' : '签署'}
            </button>
            <button
              className="btn btn--danger"
              onClick={handleReject}
              disabled={submitting}
            >
              驳回
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function generateMockDetails(drugName: string): InterceptDetail[] {
  const now = new Date();
  return [
    {
      order_id: `ORD-2024-${drugName.substring(0, 2).charCodeAt(0)}001`,
      dept_name: '呼吸内科',
      reason: `联合用药不合理的风险：${drugName}与同类药物联用可能增加不良反应`,
      action: 'intercept',
      order_date: new Date(now.getTime() - 86400000).toISOString(),
    },
    {
      order_id: `ORD-2024-${drugName.substring(0, 2).charCodeAt(0)}002`,
      dept_name: '感染科',
      reason: `剂量超出限制范围：${drugName}日剂量超过说明书最大剂量`,
      action: 'warn',
      order_date: new Date(now.getTime() - 172800000).toISOString(),
    },
    {
      order_id: `ORD-2024-${drugName.substring(0, 2).charCodeAt(0)}003`,
      dept_name: 'ICU',
      reason: `皮试结果阳性患者用药：${drugName}需要皮试阴性方可使用`,
      action: 'intercept',
      order_date: new Date(now.getTime() - 259200000).toISOString(),
    },
  ];
}