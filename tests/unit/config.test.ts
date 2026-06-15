const { loadConfig, getConfig, resetConfig } = require('../../src/server/config/index');
const path = require('path');
const fs = require('fs');
const os = require('os');

describe('Config', () => {
  const originalCwd = process.cwd();
  const testDir = path.join(os.tmpdir(), 'tmp-config-test');
  const configFile = path.join(testDir, 'config.yaml');

  beforeAll(() => {
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }
  });

  afterEach(() => {
    resetConfig();
    // Clean up config file between tests
    try {
      fs.unlinkSync(configFile);
    } catch (e) {
      // ignore if doesn't exist
    }
    process.chdir(originalCwd);
  });

  afterAll(() => {
    try {
      fs.rmSync(testDir, { recursive: true });
    } catch (e) {
      // ignore
    }
    process.chdir(originalCwd);
  });

  it('should load defaults when no config.yaml exists', () => {
    resetConfig();
    const cfg = loadConfig();
    expect(cfg.server.port).toBe(3000);
    expect(cfg.database.path).toBe('./data/warroom.db');
    expect(cfg.logging.level).toBe('info');
  });

  it('should load config.yaml when present', () => {
    process.chdir(testDir);
    const configYaml = `server:
  port: 4000
  host: "127.0.0.1"
database:
  path: "./test.db"
logging:
  level: "debug"
simulation:
  maxConcurrency: 2
cosignFlow:
  roles:
    - medical_affairs
    - insurance
  requiredSignatures: 2
`;
    fs.writeFileSync(configFile, configYaml, 'utf-8');
    expect(fs.existsSync(configFile)).toBe(true);
    resetConfig();
    const cfg = loadConfig();
    expect(cfg.server.port).toBe(4000);
    expect(cfg.server.host).toBe('127.0.0.1');
    expect(cfg.database.path).toBe('./test.db');
    expect(cfg.simulation.maxConcurrency).toBe(2);
    expect(cfg.cosignFlow.requiredSignatures).toBe(2);
  });

  it('should override with environment variables', () => {
    process.chdir(testDir);
    const configYaml = `server:
  port: 3000
database:
  path: "./db.db"
logging:
  level: "info"
simulation:
  maxConcurrency: 5
cosignFlow:
  roles:
    - medical_affairs
  requiredSignatures: 1
`;
    fs.writeFileSync(configFile, configYaml, 'utf-8');
    process.env.PORT = '5000';
    process.env.DB_PATH = './env.db';
    process.env.LOG_LEVEL = 'error';
    process.env.CORS_ORIGIN = 'http://override.com';
    resetConfig();
    const cfg = loadConfig();
    expect(cfg.server.port).toBe(5000);
    expect(cfg.database.path).toBe('./env.db');
    expect(cfg.logging.level).toBe('error');
    expect(cfg.server.corsOrigins).toContain('http://override.com');
    delete process.env.PORT;
    delete process.env.DB_PATH;
    delete process.env.LOG_LEVEL;
    delete process.env.CORS_ORIGIN;
  });

  it('should throw if required fields are missing', () => {
    process.chdir(testDir);
    // Empty roles array should trigger validation error
    const badConfig = `server:
  port: 3000
database:
  path: "./db.db"
logging:
  level: "info"
simulation:
  maxConcurrency: 5
cosignFlow:
  roles: []
  requiredSignatures: 2
`;
    fs.writeFileSync(configFile, badConfig, 'utf-8');
    resetConfig();
    expect(() => loadConfig()).toThrow(/Missing required fields/);
  });

  it('should cache config on repeated calls', () => {
    resetConfig();
    const cfg1 = getConfig();
    const cfg2 = getConfig();
    expect(cfg1).toBe(cfg2);
  });

  it('should reset cache when resetConfig called', () => {
    resetConfig();
    const cfg1 = getConfig();
    resetConfig();
    const cfg2 = getConfig();
    expect(cfg1).not.toBe(cfg2);
  });
});