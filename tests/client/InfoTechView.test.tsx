import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import InfoTechView from '../../src/client/views/InfoTechView';
import api from '../../src/client/api/client';

vi.mock('../../src/client/api/client');

const mockApi = api as unknown as {
  listSimulations: ReturnType<typeof vi.fn>;
  getSimulationResult: ReturnType<typeof vi.fn>;
  listRules: ReturnType<typeof vi.fn>;
  createSimulation: ReturnType<typeof vi.fn>;
  uploadRulePackage: ReturnType<typeof vi.fn>;
  getSignatures: ReturnType<typeof vi.fn>;
};

const mockSimulations = {
  code: 0,
  message: 'ok',
  details: {
    simulations: [
      {
        run_id: 'RUN001',
        status: 'completed',
        created_at: new Date().toISOString(),
        rule_package_id: 'PKG001',
        rule_version: 'v1.0',
        intercepted_count: 10,
        warned_count: 5,
        passed_count: 25,
        progress: 100,
      },
      {
        run_id: 'RUN002',
        status: 'running',
        created_at: new Date().toISOString(),
        rule_package_id: 'PKG001',
        rule_version: 'v1.0',
        intercepted_count: 3,
        warned_count: 2,
        passed_count: 15,
        progress: 45,
      },
    ],
    total: 2,
  },
};

const mockSummary = {
  code: 0,
  message: 'ok',
  details: {
    run_id: 'RUN001',
    total_orders: 40,
    intercepted_count: 10,
    warned_count: 5,
    passed_count: 25,
    estimated_self_pay_cost: 1500,
    self_pay_items: [
      { drug_name: '头孢哌酮舒巴坦', count: 3, unit_cost: 120 },
      { drug_name: '美罗培南', count: 2, unit_cost: 350 },
    ],
    dept_summary: [
      { dept_code: 'D01', dept_name: '呼吸内科', intercept_count: 4, warn_count: 2 },
      { dept_code: 'D02', dept_name: '感染科', intercept_count: 3, warn_count: 1 },
    ],
  },
};

const mockRules = {
  code: 0,
  message: 'ok',
  details: {
    rules: [
      { version_id: 'v1.0', policy_ref: 'POL001', uploaded_at: new Date().toISOString(), rules_count: 5 },
      { version_id: 'v1.1', policy_ref: 'POL002', uploaded_at: new Date().toISOString(), rules_count: 7 },
    ],
    total: 2,
  },
};

describe('InfoTechView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.listSimulations = vi.fn().mockResolvedValue(mockSimulations);
    mockApi.getSimulationResult = vi.fn().mockResolvedValue(mockSummary);
    mockApi.listRules = vi.fn().mockResolvedValue(mockRules);
    mockApi.createSimulation = vi.fn().mockResolvedValue({ code: 0, message: 'ok', details: { run_id: 'RUN003' } });
    mockApi.uploadRulePackage = vi.fn().mockResolvedValue({
      code: 0,
      message: 'ok',
      details: { version_id: 'v2.0', policy_ref: 'POL003', uploaded_at: new Date().toISOString(), rules_count: 3 },
    });
    mockApi.getSignatures = vi.fn().mockResolvedValue({ code: 0, message: 'ok', details: { signatures: [], cosign_status: 'pending_sign' } });
  });

  it('renders the view title', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    expect(screen.getByText('信息科演练管理')).toBeTruthy();
    expect(screen.getByText('规则变更影响演练 — 信息科工程师视角')).toBeTruthy();
  });

  it('renders stats cards', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('进行中演练')).toBeTruthy();
      expect(screen.getByText('已完成演练')).toBeTruthy();
      expect(screen.getByText('规则包总数')).toBeTruthy();
      expect(screen.getByText('SSE 连接')).toBeTruthy();
    });
  });

  it('renders upload drop zone', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/拖拽 JSON\/YAML 规则包文件/)).toBeTruthy();
    });
  });

  it('renders simulation list', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('RUN001')).toBeTruthy();
      expect(screen.getByText('RUN002')).toBeTruthy();
    });
  });

  it('renders change impact summary', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('总医嘱')).toBeTruthy();
      expect(screen.getByText('40')).toBeTruthy();
      expect(screen.getByText('拦截数')).toBeTruthy();
      expect(screen.getByText('10')).toBeTruthy();
    });
  });

  it('launch button is disabled when no rule package selected', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /发起演练/ });
      expect(btn).toBeDisabled();
    });
  });

  it('enables launch button when rule package is selected', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      const select = screen.getByRole('combobox') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'v1.0' } });
      const btn = screen.getByRole('button', { name: /发起演练/ });
      expect(btn).not.toBeDisabled();
    });
  });

  it('calls createSimulation when launch is clicked', async () => {
    render(
      <BrowserRouter>
        <InfoTechView />
      </BrowserRouter>
    );
    await waitFor(() => {
      const select = screen.getByRole('combobox') as HTMLSelectElement;
      fireEvent.change(select, { target: { value: 'v1.0' } });
    });
    const btn = screen.getByRole('button', { name: /发起演练/ });
    fireEvent.click(btn);
    await waitFor(() => {
      expect(mockApi.createSimulation).toHaveBeenCalledWith({ rule_package_id: 'v1.0' });
    });
  });
});