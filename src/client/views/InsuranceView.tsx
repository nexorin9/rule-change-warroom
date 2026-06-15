import { useState, useEffect, useCallback } from 'react';
import { Card } from '../components/Card';
import { DataTable } from '../components/DataTable';
import { StatusBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';
import api from '../api/client';
import type { Simulation, Signature, ChangeImpactSummary } from '../../shared/types';

type TimeRange = 'today' | 'week' | 'month';

interface SelfPayItem {
  drug_name: string;
  count: number;
  unit_cost: number;
  dept_name?: string;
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

export default function InsuranceView() {
  const [loading, setLoading] = useState(true);
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [summary, setSummary] = useState<ChangeImpactSummary | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>('today');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selfPayItems, setSelfPayItems] = useState<SelfPayItem[]>([]);
  const [selfPayFilter, setSelfPayFilter] = useState('');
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
        setSelfPayItems(data.self_pay_items || []);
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

  const handleSign = async () => {
    if (!selectedRunId) return;
    setSubmitting(true);
    setSubmitMsg(null);
    try {
      await api.sign(selectedRunId, { role: 'insurance', comment });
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
      await api.reject(selectedRunId, { role: 'insurance', reason: comment });
      setSubmitMsg({ type: 'success', text: '已驳回' });
      setComment('');
      await fetchSignatures(selectedRunId);
    } catch {
      setSubmitMsg({ type: 'error', text: '驳回失败，请重试' });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredSelfPayItems = selfPayItems.filter(item =>
    item.drug_name.toLowerCase().includes(selfPayFilter.toLowerCase())
  );

  const statsCards = [
    { label: '新增自费项目', value: selfPayItems.length, suffix: '项' },
    {
      label: '新增收费项目',
      value: summary?.intercepted_count ?? 0,
      suffix: '项',
    },
    {
      label: '预计超支金额',
      value: summary?.estimated_self_pay_cost ?? 0,
      suffix: '元',
    },
    {
      label: '待签署',
      value: signatures.filter(s => s.role === 'insurance' && s.status === 'pending').length,
      suffix: '项',
    },
    {
      label: '已签署',
      value: signatures.filter(s => s.role === 'insurance' && s.status === 'signed').length,
      suffix: '项',
    },
    {
      label: '已驳回',
      value: signatures.filter(s => s.role === 'insurance' && s.status === 'rejected').length,
      suffix: '项',
    },
  ];

  if (loading) return <LoadingSpinner />;

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">医保办费用影响分析</h1>
        <p className="view-subtitle">规则变更影响演练 — 医保办主任视角</p>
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
            <div className="stat-value">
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

      <div className="two-col-grid">
        <Card title="自费项目清单" className="self-pay-card">
          <div style={{ marginBottom: '12px', display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="form-input"
              placeholder="筛选药品名称..."
              value={selfPayFilter}
              onChange={e => setSelfPayFilter(e.target.value)}
              style={{ flex: 1 }}
            />
          </div>
          <DataTable
            columns={[
              { key: 'drug_name', header: '药品名称', sortable: true },
              {
                key: 'count',
                header: '数量',
                sortable: true,
                render: (v: unknown) => String(v),
              },
              {
                key: 'unit_cost',
                header: '单价(元)',
                sortable: true,
                render: (v: unknown) => `¥${Number(v).toFixed(2)}`,
              },
              {
                key: 'total',
                header: '合计(元)',
                sortable: true,
                render: (_: unknown, row: Record<string, unknown>) => {
                  const count = Number(row['count']) || 0;
                  const unit = Number(row['unit_cost']) || 0;
                  return `¥${(count * unit).toFixed(2)}`;
                },
              },
            ]}
            data={filteredSelfPayItems as unknown as Record<string, unknown>[]}
            keyField="drug_name"
            pageSize={10}
          />
          <div style={{ marginTop: '12px', fontWeight: 600, textAlign: 'right' }}>
            自费合计：¥
            {filteredSelfPayItems
              .reduce((sum, item) => sum + item.count * item.unit_cost, 0)
              .toFixed(2)}
          </div>
        </Card>

        <Card title="新增收费项目" className="new-charge-card">
          <DataTable
            columns={[
              { key: 'drug_name', header: '收费项目', sortable: true },
              {
                key: 'intercept_count',
                header: '拦截次数',
                sortable: true,
                render: (v: unknown) => (
                  <span style={{ color: Number(v) > 0 ? '#e53e3e' : undefined }}>
                    {String(v)}
                  </span>
                ),
              },
              {
                key: 'dept_name',
                header: '涉及科室',
                render: (v: unknown) => String(v || '-'),
              },
            ]}
            data={(summary?.dept_summary || []).map(d => ({
              drug_name: d.dept_name,
              intercept_count: d.intercept_count,
              dept_name: d.dept_name,
            })) as unknown as Record<string, unknown>[]}
            keyField="drug_name"
            pageSize={10}
          />
        </Card>
      </div>

      <Card title="会签状态" className="cosign-card">
        <div style={{ marginBottom: '16px' }}>
          <StatusBadge status={cosignStatus} />
          <span style={{ marginLeft: '8px', color: '#666' }}>
            {cosignStatus === 'pending_review' && '待审核'}
            {cosignStatus === 'reviewing' && '审核中'}
            {cosignStatus === 'pending_sign' && '待签署'}
            {cosignStatus === 'signed' && '已签署'}
            {cosignStatus === 'pending_deploy' && '待部署'}
            {cosignStatus === 'deployed' && '已部署'}
            {!['pending_review', 'reviewing', 'pending_sign', 'signed', 'pending_deploy', 'deployed'].includes(cosignStatus) && '未知'}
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
          <label className="form-label">会签意见（医保办）</label>
          <textarea
            className="form-textarea"
            rows={4}
            placeholder="请填写会签意见或驳回原因..."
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