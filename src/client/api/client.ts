import axios, { AxiosInstance, AxiosError } from 'axios';
import type { APIResponse, Simulation, RulePackage, Signature, ChangeImpactSummary } from '../../shared/types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api/v1';

const client: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

client.interceptors.response.use(
  (response) => response,
  (error: AxiosError<APIResponse>) => {
    const message = error.response?.data?.message || error.message || 'Unknown error';
    console.error(`[API Error] ${error.config?.url}: ${message}`);
    return Promise.reject(error);
  }
);

export const api = {
  // Health check
  async getHealth() {
    const res = await client.get<APIResponse<{ status: string; timestamp: string }>>('/health');
    return res.data;
  },

  // Simulations
  async createSimulation(params: { rule_package_id: string; dept_codes?: string[] }) {
    const res = await client.post<APIResponse<{ run_id: string }>>('/simulations', params);
    return res.data;
  },

  async getSimulation(run_id: string) {
    const res = await client.get<APIResponse<Simulation>>(`/simulations/${run_id}`);
    return res.data;
  },

  async getSimulationResult(run_id: string) {
    const res = await client.get<APIResponse<ChangeImpactSummary>>(`/simulations/${run_id}/result`);
    return res.data;
  },

  async listSimulations(params?: { status?: string; dept_code?: string; page?: number; page_size?: number }) {
    const res = await client.get<APIResponse<{ simulations: Simulation[]; total: number }>>('/simulations', { params });
    return res.data;
  },

  // Rules
  async listRules(params?: { page?: number; page_size?: number }) {
    const res = await client.get<APIResponse<{ rules: RulePackage[]; total: number }>>('/rules', { params });
    return res.data;
  },

  async uploadRulePackage(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await client.post<APIResponse<RulePackage>>('/rules', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  async getRuleVersion(version_id: string) {
    const res = await client.get<APIResponse<RulePackage & { diff?: string }>>(`/rules/${version_id}`);
    return res.data;
  },

  async deleteRuleVersion(version_id: string) {
    const res = await client.delete<APIResponse<void>>(`/rules/${version_id}`);
    return res.data;
  },

  // Signatures
  async getSignatures(run_id: string) {
    const res = await client.get<APIResponse<{ signatures: Signature[]; cosign_status: string }>>(`/signatures/${run_id}`);
    return res.data;
  },

  async sign(run_id: string, params: { role: string; comment?: string }) {
    const res = await client.post<APIResponse<Signature>>(`/signatures/${run_id}/sign`, params);
    return res.data;
  },

  async reject(run_id: string, params: { role: string; reason: string }) {
    const res = await client.post<APIResponse<Signature>>(`/signatures/${run_id}/reject`, params);
    return res.data;
  },

  async getSignatureHistory(run_id: string) {
    const res = await client.get<APIResponse<{ history: Signature[] }>>(`/signatures/${run_id}/history`);
    return res.data;
  },

  // Reports
  async getReport(run_id: string) {
    const res = await client.get<string>(`/reports/${run_id}`, {
      responseType: 'text',
    });
    return res.data;
  },

  async exportReport(run_id: string) {
    const res = await client.get(`/reports/${run_id}/export`, {
      responseType: 'blob',
    });
    return res.data;
  },
};

export default api;