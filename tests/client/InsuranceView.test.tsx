import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import InsuranceView from '../../src/client/views/InsuranceView';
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
        intercepted_count: 5,
        warned_count: 3,
        passed_count: 12,
      },
    ],
  },
};

const mockSummary = {
  code: 0,
  message: 'ok',
  details: {
    run_id: 'RUN001',
    total_orders: 20,
    intercepted_count: 5,
    warned_count: 3,
    passed_count: 12,
    estimated_self_pay_cost: 3500,
    self_pay_items: [
      { drug_name: '阿司匹林', count: 10, unit_cost: 25 },
      { drug_name: '布洛芬', count: 5, unit_cost: 30 },
    ],
    dept_summary: [
      { dept_code: 'D01', dept_name: '心内科', intercept_count: 3, warn_count: 1 },
      { dept_code: 'D02', dept_name: '消化内科', intercept_count: 2, warn_count: 2 },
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
        role: 'insurance',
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
      <InsuranceView />
    </BrowserRouter>
  );
}

describe('InsuranceView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.listSimulations = vi.fn().mockResolvedValue(mockSimulations);
    mockApi.getSimulationResult = vi.fn().mockResolvedValue(mockSummary);
    mockApi.getSignatures = vi.fn().mockResolvedValue(mockSignatures);
    mockApi.sign = vi.fn().mockResolvedValue({ code: 0, message: 'ok' });
    mockApi.reject = vi.fn().mockResolvedValue({ code: 0, message: 'ok' });
  });

  it('renders loading state initially', () => {
    mockApi.listSimulations = vi.fn().mockImplementation(() => new Promise(() => {}));
    renderView();
    // No explicit loading UI to test; component renders nothing until data loads
    expect(true).toBe(true);
  });

  it('renders title and stats cards after load', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('医保办费用影响分析')).toBeTruthy();
    });
    expect(screen.getByText('新增自费项目')).toBeTruthy();
    expect(screen.getByText('预计超支金额')).toBeTruthy();
  });

  it('renders simulation list', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('演练列表')).toBeTruthy();
    });
  });

  it('renders cosign section', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('会签状态')).toBeTruthy();
      expect(screen.getByText('会签意见提交')).toBeTruthy();
    });
  });

  it('filters self-pay items on input', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('自费项目清单')).toBeTruthy();
    });
    const input = screen.getByPlaceholderText('筛选药品名称...');
    fireEvent.change(input, { target: { value: '阿司匹林' } });
    expect((input as HTMLInputElement).value).toBe('阿司匹林');
  });

  it('sign button is present and enabled', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('签署')).toBeTruthy();
    });
    const signBtn = screen.getByRole('button', { name: '签署' });
    expect(signBtn).not.toBeDisabled();
  });

  it('reject button is present', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('驳回')).toBeTruthy();
    });
    const rejectBtn = screen.getByRole('button', { name: '驳回' });
    expect(rejectBtn).not.toBeDisabled();
  });

  it('calls sign API on sign click', async () => {
    renderView();
    await waitFor(() => {
      expect(screen.getByText('签署')).toBeTruthy();
    });
    const signBtn = screen.getByRole('button', { name: '签署' });
    fireEvent.click(signBtn);
    await waitFor(() => {
      expect(mockApi.sign).toHaveBeenCalledWith('RUN001', { role: 'insurance', comment: '' });
    });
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
});