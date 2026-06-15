const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = process.cwd();

describe('Auth Middleware', () => {
  const projectRoot = PROJECT_ROOT;

  describe('auth.ts middleware file', () => {
    it('exists at src/server/middleware/auth.ts', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      expect(fs.existsSync(authPath)).toBe(true);
    });

    it('exports Role constants', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('MEDICAL_AFFAIRS');
      expect(content).toContain('INSURANCE');
      expect(content).toContain('PHARMACY');
      expect(content).toContain('INFO_TECH');
      expect(content).toContain('ADMIN');
    });

    it('exports role-based guard function', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('roleBasedGuard');
      expect(content).toContain('export');
    });

    it('exports pre-configured role middleware', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('medicalAffairsAuth');
      expect(content).toContain('insuranceAuth');
      expect(content).toContain('pharmacyAuth');
      expect(content).toContain('infoTechAuth');
    });

    it('has API Key validation stub with TODO comment', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('validateApiKey');
      expect(content).toContain('TODO');
      expect(content).toContain('API Key validation stub');
    });

    it('has JWT validation stub with TODO comment', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('validateJwt');
      expect(content).toContain('TODO');
      expect(content).toContain('JWT validation stub');
    });

    it('extends Express Request with role and userId', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('declare global');
      expect(content).toContain('namespace Express');
      expect(content).toContain("role?: Role");
      expect(content).toContain("userId?: string");
    });

    it('defines AuthError class', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('class AuthError');
      expect(content).toContain("code = 'UNAUTHORIZED'");
    });

    it('has role to URL prefix mapping', () => {
      const authPath = path.join(projectRoot, 'src/server/middleware/auth.ts');
      const content = fs.readFileSync(authPath, 'utf-8');
      expect(content).toContain('ROLE_URL_MAP');
      expect(content).toContain('/api/v1/reports');
      expect(content).toContain('/api/v1/simulations');
      expect(content).toContain('/api/v1/rules');
    });
  });

  describe('routes/index.ts integration', () => {
    it('imports auth middleware', () => {
      const routesIndexPath = path.join(projectRoot, 'src/server/routes/index.ts');
      const content = fs.readFileSync(routesIndexPath, 'utf-8');
      expect(content).toContain('medicalAffairsAuth');
      expect(content).toContain('insuranceAuth');
      expect(content).toContain('pharmacyAuth');
      expect(content).toContain('infoTechAuth');
    });

    it('applies medical affairs auth to reports routes', () => {
      const routesIndexPath = path.join(projectRoot, 'src/server/routes/index.ts');
      const content = fs.readFileSync(routesIndexPath, 'utf-8');
      expect(content).toContain("app.use('/api/v1/reports', medicalAffairsAuth)");
    });

    it('applies insurance auth to simulations and signatures routes', () => {
      const routesIndexPath = path.join(projectRoot, 'src/server/routes/index.ts');
      const content = fs.readFileSync(routesIndexPath, 'utf-8');
      expect(content).toContain("app.use('/api/v1/simulations', insuranceAuth)");
      expect(content).toContain("app.use('/api/v1/signatures', insuranceAuth)");
    });

    it('applies pharmacy auth to rules routes', () => {
      const routesIndexPath = path.join(projectRoot, 'src/server/routes/index.ts');
      const content = fs.readFileSync(routesIndexPath, 'utf-8');
      expect(content).toContain("app.use('/api/v1/rules', pharmacyAuth)");
    });

    it('applies info tech auth to rule-service routes', () => {
      const routesIndexPath = path.join(projectRoot, 'src/server/routes/index.ts');
      const content = fs.readFileSync(routesIndexPath, 'utf-8');
      expect(content).toContain("app.use('/api/v1/rule-service', infoTechAuth)");
    });
  });

  describe('README.md auth section', () => {
    it('contains auth extension documentation', () => {
      const readmePath = path.join(projectRoot, 'README.md');
      const content = fs.readFileSync(readmePath, 'utf-8');
      expect(content).toContain('鉴权扩展说明');
      expect(content).toContain('API Key');
      expect(content).toContain('JWT');
      expect(content).toContain('X-API-Key');
      expect(content).toContain('Authorization');
    });

    it('documents role permissions table', () => {
      const readmePath = path.join(projectRoot, 'README.md');
      const content = fs.readFileSync(readmePath, 'utf-8');
      expect(content).toContain('medical_affairs');
      expect(content).toContain('insurance');
      expect(content).toContain('pharmacy');
      expect(content).toContain('info_tech');
      expect(content).toContain('/api/v1/reports');
      expect(content).toContain('/api/v1/simulations');
    });
  });
});