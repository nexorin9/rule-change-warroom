import { useState, useEffect, useCallback, useRef } from 'react';
import { Card } from '../components/Card';
import { DataTable } from '../components/DataTable';
import { StatusBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';
import api from '../api/client';
import { useSimulationSSE } from '../hooks/useSimulationSSE';
import type { Simulation, RulePackage, ChangeImpactSummary } from '../../shared/types';

interface UploadQueueItem {
  id: string;
  file: File;
  status: 'pending' | 'uploading' | 'success' | 'error';
  rulePackage?: RulePackage;
  error?: string;
}

interface SSEProgressData {
  run_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  intercepted_count?: number;
  warned_count?: number;
  passed_count?: number;
}

export default function InfoTechView() {
  const [loading, setLoading] = useState(true);
  const [simulations, setSimulations] = useState<Simulation[]>([]);
  const [rulePackages, setRulePackages] = useState<RulePackage[]>([]);
  const [summary, setSummary] = useState<ChangeImpactSummary | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [sseProgress, setSseProgress] = useState<SSEProgressData | null>(null);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchMsg, setLaunchMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveMsg, setArchiveMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedRulePackageId, setSelectedRulePackageId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const archiveDirRef = useRef<HTMLInputElement>(null);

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

  const fetchRulePackages = useCallback(async () => {
    try {
      const res = await api.listRules({ page: 1, page_size: 100 });
      if (res.code === 0 && res.details) {
        setRulePackages((res.details as { rules: RulePackage[] }).rules);
      }
    } catch (e) {
      console.error('Failed to fetch rule packages:', e);
    }
  }, []);

  const fetchSummary = useCallback(async (runId: string) => {
    try {
      const res = await api.getSimulationResult(runId);
      if (res.code === 0 && res.details) {
        setSummary(res.details as ChangeImpactSummary);
      }
    } catch {
      setSummary(null);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([fetchSimulations(), fetchRulePackages()]);
      setLoading(false);
    };
    init();
  }, [fetchSimulations, fetchRulePackages]);

  useEffect(() => {
    if (simulations.length > 0) {
      const latest = simulations.find(s => s.status === 'completed') || simulations[0];
      if (latest?.run_id) {
        setSelectedRunId(latest.run_id);
        fetchSummary(latest.run_id);
      }
    }
  }, [simulations, fetchSummary]);

  const handleSSEStatusChanged = useCallback((data: SSEProgressData) => {
    setSseProgress(prev => prev?.run_id === data.run_id || !prev ? data : prev);
    if (data.status === 'completed' || data.status === 'failed') {
      fetchSimulations();
      if (data.status === 'completed') {
        fetchSummary(data.run_id);
      }
    }
  }, [fetchSimulations, fetchSummary]);

  const handleSSEProgress = useCallback((data: SSEProgressData) => {
    setSseProgress(prev => (prev?.run_id === data.run_id || !prev) ? data : prev);
  }, []);

  const { connected, error: sseError } = useSimulationSSE({
    runId: selectedRunId,
    onStatusChanged: handleSSEStatusChanged,
    onProgress: handleSSEProgress,
  });

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const processFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const newItems: UploadQueueItem[] = Array.from(files).map(file => ({
      id: `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file,
      status: 'pending',
    }));

    setUploadQueue(prev => [...prev, ...newItems]);

    for (const item of newItems) {
      setUploadQueue(prev =>
        prev.map(q => q.id === item.id ? { ...q, status: 'uploading' as const } : q)
      );
      try {
        const result = await api.uploadRulePackage(item.file);
        if (result.code === 0 && result.details) {
          setUploadQueue(prev =>
            prev.map(q => q.id === item.id ? { ...q, status: 'success' as const, rulePackage: result.details as RulePackage } : q)
          );
          setRulePackages(prev => [...prev, result.details as RulePackage]);
          if (!selectedRulePackageId) {
            setSelectedRulePackageId((result.details as RulePackage).version_id);
          }
        } else {
          setUploadQueue(prev =>
            prev.map(q => q.id === item.id ? { ...q, status: 'error' as const, error: result.message } : q)
          );
        }
      } catch (err) {
        setUploadQueue(prev =>
          prev.map(q => q.id === item.id ? { ...q, status: 'error' as const, error: String(err) } : q)
        );
      }
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = e.dataTransfer.files;
    processFiles(files);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    processFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleLaunch = async () => {
    if (!selectedRulePackageId) {
      setLaunchMsg({ type: 'error', text: '请先上传并选择规则包' });
      return;
    }
    setLaunching(true);
    setLaunchMsg(null);
    try {
      const res = await api.createSimulation({ rule_package_id: selectedRulePackageId });
      if (res.code === 0 && res.details) {
        const runId = (res.details as { run_id: string }).run_id;
        setSelectedRunId(runId);
        setSseProgress({ run_id: runId, status: 'pending', progress: 0 });
        setLaunchMsg({ type: 'success', text: `演练已发起，ID: ${runId}` });
        await fetchSimulations();
      } else {
        setLaunchMsg({ type: 'error', text: res.message || '发起演练失败' });
      }
    } catch {
      setLaunchMsg({ type: 'error', text: '发起演练失败，请重试' });
    } finally {
      setLaunching(false);
    }
  };

  const handleArchive = async () => {
    const dir = archiveDirRef.current?.value.trim();
    if (!dir) {
      setArchiveMsg({ type: 'error', text: '请填写归档目标目录' });
      return;
    }
    setArchiving(true);
    setArchiveMsg(null);
    try {
      // Stub: in real deployment this would call a backend API to archive to the specified directory
      console.info(`[InfoTechView] Archive request to directory: ${dir}, run_id: ${selectedRunId}`);
      setArchiveMsg({ type: 'success', text: `归档指令已发送至目录：${dir}（实际归档由后端服务执行）` });
    } catch {
      setArchiveMsg({ type: 'error', text: '归档操作失败' });
    } finally {
      setArchiving(false);
    }
  };

  const removeUploadItem = (id: string) => {
    setUploadQueue(prev => prev.filter(q => q.id !== id));
  };

  const activeSimulations = simulations.filter(s => s.status === 'running' || s.status === 'pending');
  const completedSimulations = simulations.filter(s => s.status === 'completed');
  const latestProgress = sseProgress && sseProgress.run_id === selectedRunId ? sseProgress : null;
  const sseConnectedRunId = latestProgress?.run_id || selectedRunId;

  const statusProgress = (sim: Simulation): number => {
    if (sim.run_id === sseConnectedRunId && latestProgress) {
      return latestProgress.progress ?? sim.progress ?? 0;
    }
    return sim.progress ?? 0;
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="view-container">
      <div className="view-header">
        <h1 className="view-title">信息科演练管理</h1>
        <p className="view-subtitle">规则变更影响演练 — 信息科工程师视角</p>
      </div>

      <div className="stats-cards-grid">
        <Card className="stat-card">
          <div className="stat-label">进行中演练</div>
          <div className="stat-value" style={{ color: '#3182ce' }}>
            {activeSimulations.length}<span className="stat-suffix">次</span>
          </div>
        </Card>
        <Card className="stat-card">
          <div className="stat-label">已完成演练</div>
          <div className="stat-value" style={{ color: '#38a169' }}>
            {completedSimulations.length}<span className="stat-suffix">次</span>
          </div>
        </Card>
        <Card className="stat-card">
          <div className="stat-label">规则包总数</div>
          <div className="stat-value">
            {rulePackages.length}<span className="stat-suffix">个</span>
          </div>
        </Card>
        <Card className="stat-card">
          <div className="stat-label">SSE 连接</div>
          <div className="stat-value" style={{ color: connected ? '#38a169' : '#e53e3e' }}>
            {connected ? '已连接' : '未连接'}
          </div>
        </Card>
      </div>

      <div className="two-col-grid">
        {/* Left: Upload + Launch */}
        <div className="left-col">
          <Card title="规则包上传" className="upload-card">
            <div
              className={`drop-zone ${dragging ? 'drop-zone--dragging' : ''}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.yaml,.yml"
                multiple
                style={{ display: 'none' }}
                onChange={handleFileInputChange}
              />
              <div className="drop-zone-icon">📁</div>
              <div className="drop-zone-text">
                拖拽 JSON/YAML 规则包文件到此处<br />
                <span style={{ fontSize: '0.8em', color: '#888' }}>或点击选择文件</span>
              </div>
            </div>

            {uploadQueue.length > 0 && (
              <div className="upload-queue">
                {uploadQueue.map(item => (
                  <div key={item.id} className={`upload-item upload-item--${item.status}`}>
                    <div className="upload-item-info">
                      <span className="upload-item-name">{item.file.name}</span>
                      {item.status === 'uploading' && <LoadingSpinner size="sm" />}
                      {item.status === 'success' && item.rulePackage && (
                        <span className="upload-item-success">✓ {item.rulePackage.version_id}</span>
                      )}
                      {item.status === 'error' && (
                        <span className="upload-item-error">✗ {item.error}</span>
                      )}
                    </div>
                    {item.status !== 'uploading' && (
                      <button
                        className="btn btn--sm btn--ghost"
                        onClick={(e) => { e.stopPropagation(); removeUploadItem(item.id); }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="演练发起" className="launch-card">
            <div style={{ marginBottom: '12px' }}>
              <label className="form-label">选择规则包</label>
              <select
                className="form-select"
                value={selectedRulePackageId || ''}
                onChange={e => setSelectedRulePackageId(e.target.value || null)}
              >
                <option value="">— 请选择规则包 —</option>
                {rulePackages.map(rp => (
                  <option key={rp.version_id} value={rp.version_id}>
                    {rp.version_id} ({rp.rules_count} 条规则)
                  </option>
                ))}
              </select>
            </div>

            <button
              className="btn btn--primary"
              onClick={handleLaunch}
              disabled={launching || !selectedRulePackageId}
            >
              {launching ? '发起中...' : '发起演练'}
            </button>

            {launchMsg && (
              <div style={{
                marginTop: '8px',
                color: launchMsg.type === 'success' ? '#38a169' : '#e53e3e',
                fontSize: '0.875rem',
              }}>
                {launchMsg.text}
              </div>
            )}
          </Card>
        </div>

        {/* Right: Archive */}
        <div className="right-col">
          <Card title="变更影响摘要" className="summary-card">
            {summary ? (
              <div className="summary-grid">
                <div className="summary-item">
                  <span className="summary-label">演练ID</span>
                  <span className="summary-value"><code>{summary.run_id}</code></span>
                </div>
                <div className="summary-item">
                  <span className="summary-label">总医嘱</span>
                  <span className="summary-value">{summary.total_orders}</span>
                </div>
                <div className="summary-item">
                  <span className="summary-label">拦截数</span>
                  <span className="summary-value" style={{ color: '#e53e3e' }}>{summary.intercepted_count}</span>
                </div>
                <div className="summary-item">
                  <span className="summary-label">警告数</span>
                  <span className="summary-value" style={{ color: '#d69e2e' }}>{summary.warned_count}</span>
                </div>
                <div className="summary-item">
                  <span className="summary-label">通过数</span>
                  <span className="summary-value" style={{ color: '#38a169' }}>{summary.passed_count}</span>
                </div>
                <div className="summary-item">
                  <span className="summary-label">预计自费</span>
                  <span className="summary-value">¥{summary.estimated_self_pay_cost.toLocaleString()}</span>
                </div>
                {summary.self_pay_items.length > 0 && (
                  <div className="summary-item" style={{ gridColumn: '1 / -1' }}>
                    <span className="summary-label">自费项目</span>
                    <div className="self-pay-tags">
                      {summary.self_pay_items.slice(0, 5).map((item, i) => (
                        <span key={i} className="self-pay-tag">{item.drug_name} ×{item.count}</span>
                      ))}
                      {summary.self_pay_items.length > 5 && (
                        <span className="self-pay-tag">+{summary.self_pay_items.length - 5} 项</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ color: '#999', textAlign: 'center', padding: '24px' }}>
                暂无变更影响摘要
              </div>
            )}
          </Card>

          <Card title="会签归档操作" className="archive-card">
            <div style={{ marginBottom: '12px' }}>
              <label className="form-label">归档目标目录</label>
              <input
                ref={archiveDirRef}
                type="text"
                className="form-input"
                placeholder="例如：C:\hospital-data\archive\ 或 /mnt/nas/archive/"
              />
            </div>
            <button
              className="btn btn--outline"
              onClick={handleArchive}
              disabled={archiving || !selectedRunId}
            >
              {archiving ? '归档中...' : '归档到本地目录'}
            </button>
            {archiveMsg && (
              <div style={{
                marginTop: '8px',
                color: archiveMsg.type === 'success' ? '#38a169' : '#e53e3e',
                fontSize: '0.875rem',
              }}>
                {archiveMsg.text}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Real-time SSE Progress */}
      {latestProgress && (latestProgress.status === 'pending' || latestProgress.status === 'running') && (
        <Card title="演练实时状态" className="sse-progress-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px' }}>
            <StatusBadge status={latestProgress.status} />
            <span style={{ color: '#666' }}>
              {latestProgress.status === 'pending' ? '等待开始' : '演练进行中'}
            </span>
            <span style={{ marginLeft: 'auto', fontWeight: 600, color: '#3182ce' }}>
              {Math.round(latestProgress.progress ?? 0)}%
            </span>
          </div>
          <div className="progress-bar-container">
            <div
              className="progress-bar progress-bar--animated"
              style={{ width: `${Math.round(latestProgress.progress ?? 0)}%` }}
            />
          </div>
          <div style={{ display: 'flex', gap: '24px', marginTop: '12px', fontSize: '0.875rem', color: '#666' }}>
            <span>拦截: <strong style={{ color: '#e53e3e' }}>{latestProgress.intercepted_count ?? 0}</strong></span>
            <span>警告: <strong style={{ color: '#d69e2e' }}>{latestProgress.warned_count ?? 0}</strong></span>
            <span>通过: <strong style={{ color: '#38a169' }}>{latestProgress.passed_count ?? 0}</strong></span>
          </div>
        </Card>
      )}

      {sseError && (
        <Card className="sse-error-card">
          <div style={{ color: '#e53e3e', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>⚠</span>
            <span>{sseError}</span>
          </div>
        </Card>
      )}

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
              key: 'progress',
              header: '进度',
              render: (_v: unknown, row: Record<string, unknown>) => {
                const sim = row as unknown as Simulation;
                const pct = statusProgress(sim);
                return (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div className="progress-bar-container" style={{ width: '80px', height: '6px' }}>
                      <div
                        className={`progress-bar ${pct < 100 ? '' : 'progress-bar--completed'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span style={{ fontSize: '0.8em', color: '#666' }}>{pct}%</span>
                  </div>
                );
              },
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
            {
              key: 'actions',
              header: '操作',
              render: (_: unknown, row: Record<string, unknown>) => (
                <button
                  className="btn btn--sm btn--outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    const runId = String(row['run_id']);
                    setSelectedRunId(runId);
                    fetchSummary(runId);
                  }}
                >
                  查看摘要
                </button>
              ),
            },
          ]}
          data={simulations as unknown as Record<string, unknown>[]}
          keyField="run_id"
          pageSize={10}
          onRowClick={(row) => {
            const runId = String(row['run_id']);
            setSelectedRunId(runId);
            fetchSummary(runId);
          }}
        />
      </Card>
    </div>
  );
}