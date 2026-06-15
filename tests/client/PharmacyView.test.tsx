import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import PharmacyView from '../../src/client/views/PharmacyView';
import api from '../../src/client/api/client';

vi.mock('../../src/client/api/client');

const mockApi = api as unknown as {
  listSimulations: ReturnType<typeof vi.fn>;
  getSimulationResult: ReturnType<typeof vi.fn>;
  getSignatures: ReturnType<typeof vi.fn>;
  sign: ReturnType<typeof vi.fn>;
  reject: ReturnType<typeof vi.fn>;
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
      },
    ],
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
    estimated_self_pay_cost: 0,
    self_pay_items: [] as { drug_name: string; count: number; unit_cost: number }[],
    dept_summary: [
      { dept_code: 'D01', dept_name: '呼吸内科', intercept_count: 4, warn_count: 2 },
      { dept_code: 'D02', dept_name: '感染科', intercept_count: 3, warn_count: 1 },
      { dept_code: 'D03', dept_name: 'ICU', intercept_count: 3, warn_count: 2 },
    ],
  },
};

const mockSignatures = {
  code: 0,
  message: 'ok',
  details: {
    signatures: [
      {
        id: 'SIG001',
        run_id: 'RUN001',
        role: 'pharmacy',
        status: 'pending',
        comment: '',
        signed_at: '',
      },
      {
        id: 'SIG002',
        run_id: 'RUN001',
        role: 'medical_affairs',
        status: 'signed',
        comment: '同意',
        signed_at: new Date().toISOString(),
      },
    ],
    cosign_status: 'pending_sign',
  },
};

function renderView() {
  return render(
    <BrowserRouter>
      <PharmacyView />
    </BrowserRouter>
  );
}

describe('PharmacyView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.listSimulations = vi.fn().mockResolvedValue(mockSimulations);
    mockApi.getSimulationResult = vi.fn().mockResolvedValue(mockSummary);
    mockApi.getSignatures = vi.fn().mockResolvedValue(mockSignatures);
    mockApi.sign = vi.fn().mockResolvedValue({ code: 0, message: 'ok' });
    mockApi.reject = vi.fn().mockResolvedValue({ code: 0, message: 'ok' });
  });

  it('renders title and subtitle after load', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('药剂科用药合理性分析')).toBeTruthy();
    });
    expect(screen.getByText('规则变更影响演练 — 药剂科临床药师视角')).toBeTruthy();
  });

  it('renders stats cards with correct labels', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('用药拦截量')).toBeTruthy();
      expect(screen.getByText('用药警告量')).toBeTruthy();
      expect(screen.getByText('通过量')).toBeTruthy();
    });
  });

  it('renders simulation list', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('演练列表')).toBeTruthy();
    });
  });

  it('renders drug intercept detail card', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('药品拦截明细')).toBeTruthy();
    });
  });

  it('renders cosign section', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('会签状态')).toBeTruthy();
      expect(screen.getByText('会签意见提交')).toBeTruthy();
    });
  });

  it('sign button is present and calls sign API', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('签署')).toBeTruthy();
    });
    const signBtn = screen.getByRole('button', { name: '签署' });
    expect(signBtn).not.toBeDisabled();
    fireEvent.click(signBtn);
    await waitFor(() => {
      expect(mockApi.sign).toHaveBeenCalledWith('RUN001', { role: 'pharmacy', comment: '' });
    });
  });

  it('reject button is present', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('驳回')).toBeTruthy();
    });
    const rejectBtn = screen.getByRole('button', { name: '驳回' });
    expect(rejectBtn).not.toBeDisabled();
  });

  it('shows error when reject without comment', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('驳回')).toBeTruthy();
    });
    const rejectBtn = screen.getByRole('button', { name: '驳回' });
    fireEvent.click(rejectBtn);
    await waitFor(() => {
      expect(screen.getByText('请填写驳回原因')).toBeTruthy();
    });
  });

  it('renders time range tabs', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('今日')).toBeTruthy();
      expect(screen.getByText('本周')).toBeTruthy();
      expect(screen.getByText('本月')).toBeTruthy();
    });
  });

  it('renders expandable drug detail rows', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('头孢哌酮舒巴坦')).toBeTruthy();
    });
    const expandBtn = screen.getByRole('button', { name: '查看明细' });
    fireEvent.click(expandBtn);
    await waitFor(() => {
      expect(screen.getByText('收起明细')).toBeTruthy();
    });
  });
});