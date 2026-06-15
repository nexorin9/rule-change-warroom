import * as fs from 'fs';
import * as path from 'path';
import { parse as parseYaml } from 'yaml';
import { config as loadEnv } from 'dotenv';

// Load .env file if present
loadEnv();

export interface ServerConfig {
  port: number;
  host: string;
  corsOrigins: string[];
}

export interface DatabaseConfig {
  path: string;
  timeout: number;
  verbose: boolean;
}

export interface LoggingConfig {
  level: string;
  format: string;
}

export interface SimulationConfig {
  maxConcurrency: number;
  defaultTimeout: number;
  progressUpdateInterval: number;
  ruleEvalTimeout: number;
}

export interface SSEConfig {
  maxRetry: number;
  retryBaseDelay: number;
}

export interface RuleThresholds {
  dosageLimit: { warning: number; intercept: number };
  antibioticCombo: { intercept: number };
  duplicateDrug: { daysThreshold: number };
}

export interface ReportConfig {
  headerTitle: string;
  footerText: string;
  logoPlaceholder: string;
  pageSize: string;
}

export interface DepartmentMapping {
  medical_affairs: string;
  insurance: string;
  pharmacy: string;
  info_tech: string;
}

export interface CosignFlowConfig {
  roles: string[];
  requiredSignatures: number;
  autoRemindAfterHours: number;
}

export interface AppConfig {
  server: ServerConfig;
  database: DatabaseConfig;
  logging: LoggingConfig;
  simulation: SimulationConfig;
  sse: SSEConfig;
  ruleThresholds: RuleThresholds;
  report: ReportConfig;
  departmentMapping: DepartmentMapping;
  cosignFlow: CosignFlowConfig;
}

function loadYamlConfig<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      return parseYaml(content) as T;
    }
  } catch (err) {
    console.warn(`[Config] Failed to load ${filePath}:`, err instanceof Error ? err.message : err);
  }
  return fallback;
}

function validateRequiredFields(cfg: AppConfig): void {
  const required: Array<[unknown, string]> = [
    [cfg.server?.port, 'server.port'],
    [cfg.database?.path, 'database.path'],
    [cfg.logging?.level, 'logging.level'],
    [cfg.simulation?.maxConcurrency, 'simulation.maxConcurrency'],
    [cfg.cosignFlow?.roles, 'cosignFlow.roles'],
    [cfg.cosignFlow?.requiredSignatures, 'cosignFlow.requiredSignatures'],
  ];

  const missing = required.filter(([val]) => {
    if (val === undefined || val === null || val === '') return true;
    if (Array.isArray(val) && val.length === 0) return true;
    if (typeof val === 'number' && Number.isNaN(val)) return true;
    return false;
  });
  if (missing.length > 0) {
    const fields = missing.map(([, name]) => name).join(', ');
    throw new Error(`[Config] Missing required fields: ${fields}`);
  }
}

function mergeEnvOverrides(cfg: AppConfig): AppConfig {
  const result = { ...cfg };

  if (process.env.PORT) {
    const port = parseInt(process.env.PORT, 10);
    if (!isNaN(port) && port > 0) {
      result.server = { ...result.server, port };
    }
  }

  if (process.env.DB_PATH) {
    result.database = { ...result.database, path: process.env.DB_PATH };
  }

  if (process.env.LOG_LEVEL) {
    result.logging = { ...result.logging, level: process.env.LOG_LEVEL };
  }

  if (process.env.NODE_ENV) {
    result.logging = { ...result.logging, format: process.env.NODE_ENV === 'production' ? 'json' : 'simple' };
  }

  if (process.env.CORS_ORIGIN) {
    result.server = { ...result.server, corsOrigins: process.env.CORS_ORIGIN.split(',').map(s => s.trim()) };
  }

  return result;
}

export function loadConfig(): AppConfig {
  const configPath = path.resolve(process.cwd(), 'config.yaml');

  const defaults: AppConfig = {
    server: { port: 3000, host: '0.0.0.0', corsOrigins: ['http://localhost:5173', 'http://localhost:3000'] },
    database: { path: './data/warroom.db', timeout: 5000, verbose: false },
    logging: { level: 'info', format: 'simple' },
    simulation: { maxConcurrency: 5, defaultTimeout: 300000, progressUpdateInterval: 1000, ruleEvalTimeout: 5000 },
    sse: { maxRetry: 3, retryBaseDelay: 1000 },
    ruleThresholds: {
      dosageLimit: { warning: 0.8, intercept: 1.0 },
      antibioticCombo: { intercept: 1 },
      duplicateDrug: { daysThreshold: 7 },
    },
    report: {
      headerTitle: '规则变更影响演练报告',
      footerText: '本报告仅供内部使用',
      logoPlaceholder: '[医院徽标]',
      pageSize: 'A4',
    },
    departmentMapping: {
      medical_affairs: '医务科',
      insurance: '医保办',
      pharmacy: '药剂科',
      info_tech: '信息科',
    },
    cosignFlow: {
      roles: ['medical_affairs', 'insurance', 'pharmacy'],
      requiredSignatures: 3,
      autoRemindAfterHours: 24,
    },
  };

  const yamlConfig = loadYamlConfig<AppConfig>(configPath, defaults);
  const merged = deepMerge(defaults, yamlConfig);
  const withEnv = mergeEnvOverrides(merged);

  validateRequiredFields(withEnv);

  return withEnv;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function deepMerge(target: any, source: any): any {
  const result: Record<string, unknown> = { ...target };
  for (const key of Object.keys(source)) {
    const sVal = source[key];
    const tVal = target[key];
    if (sVal !== undefined && sVal !== null) {
      if (typeof sVal === 'object' && !Array.isArray(sVal) && typeof tVal === 'object' && tVal !== null) {
        result[key] = deepMerge(tVal, sVal);
      } else {
        result[key] = sVal;
      }
    }
  }
  return result;
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

export function resetConfig(): void {
  cachedConfig = null;
}