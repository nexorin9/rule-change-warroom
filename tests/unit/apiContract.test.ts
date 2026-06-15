const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = process.cwd();

describe('API Contract', () => {
  const projectRoot = PROJECT_ROOT;

  describe('openapi.yaml', () => {
    it('exists at project root', () => {
      const openapiPath = path.join(projectRoot, 'openapi.yaml');
      expect(fs.existsSync(openapiPath)).toBe(true);
    });

    it('is valid YAML and parseable', () => {
      const openapiPath = path.join(projectRoot, 'openapi.yaml');
      const content = fs.readFileSync(openapiPath, 'utf-8');
      expect(() => {
        require('yaml').parse(content);
      }).not.toThrow();
    });

    it('has required OpenAPI 3.0 fields', () => {
      const openapiPath = path.join(projectRoot, 'openapi.yaml');
      const content = fs.readFileSync(openapiPath, 'utf-8');
      const spec = require('yaml').parse(content);
      expect(spec.openapi).toMatch(/^3\.\d+\.\d+$/);
      expect(spec.info).toBeDefined();
      expect(spec.paths).toBeDefined();
      expect(typeof spec.paths === 'object' && Object.keys(spec.paths).length).toBeGreaterThan(0);
    });

    it('documents all required endpoints', () => {
      const openapiPath = path.join(projectRoot, 'openapi.yaml');
      const content = fs.readFileSync(openapiPath, 'utf-8');
      const spec = require('yaml').parse(content);
      const paths = Object.keys(spec.paths);

      expect(paths.some(p => p.includes('/rules'))).toBe(true);
      expect(paths.some(p => p.includes('/simulations'))).toBe(true);
      expect(paths.some(p => p.includes('/signatures'))).toBe(true);
      expect(paths.some(p => p.includes('/stream'))).toBe(true);
      expect(paths.some(p => p.includes('/reports'))).toBe(true);
      expect(paths.some(p => p.includes('/rule-service'))).toBe(true);
    });

    it('defines ErrorResponse schema with code and message fields', () => {
      const openapiPath = path.join(projectRoot, 'openapi.yaml');
      const content = fs.readFileSync(openapiPath, 'utf-8');
      const spec = require('yaml').parse(content);
      const schemas = spec.components && spec.components.schemas;
      expect(schemas).toBeDefined();
      const errorResponse = schemas && schemas.ErrorResponse;
      expect(errorResponse).toBeDefined();
      const props = errorResponse && errorResponse.properties;
      expect(props && props.code).toBeDefined();
      expect(props && props.message).toBeDefined();
    });

    it('rule-service/call endpoint is POST stub', () => {
      const openapiPath = path.join(projectRoot, 'openapi.yaml');
      const content = fs.readFileSync(openapiPath, 'utf-8');
      const spec = require('yaml').parse(content);
      const ruleServicePath = spec.paths && spec.paths['/api/v1/rule-service/call'];
      expect(ruleServicePath && ruleServicePath.post).toBeDefined();
    });
  });

  describe('routes/index.ts', () => {
    it('registers rule-service stub route', () => {
      const routesIndexPath = path.join(projectRoot, 'src/server/routes/index.ts');
      const content = fs.readFileSync(routesIndexPath, 'utf-8');
      expect(content).toContain('ruleServiceStub');
      expect(content).toContain('/api/v1/rule-service');
    });
  });

  describe('ruleServiceStub route', () => {
    it('file exists and exports POST handler with stub response', () => {
      const stubPath = path.join(projectRoot, 'src/server/routes/ruleServiceStub.ts');
      expect(fs.existsSync(stubPath)).toBe(true);
      const content = fs.readFileSync(stubPath, 'utf-8');
      expect(content).toContain("router.post('/'");
      expect(content).toContain('stub');
      expect(content).toContain('P2 rule-service call stub');
    });
  });

  describe('server/index.ts', () => {
    it('serves swagger-ui at /docs', () => {
      const serverPath = path.join(projectRoot, 'src/server/index.ts');
      const content = fs.readFileSync(serverPath, 'utf-8');
      expect(content).toContain("'/docs'");
      expect(content).toContain('swagger-ui');
      expect(content).toContain('openapi.yaml');
    });

    it('has unified error format middleware returning {code, message, details}', () => {
      const serverPath = path.join(projectRoot, 'src/server/index.ts');
      const content = fs.readFileSync(serverPath, 'utf-8');
      expect(content).toContain('code');
      expect(content).toContain('message');
      expect(content).toContain('details');
      expect(content).toContain("'NOT_FOUND'");
      expect(content).toContain('status(404)');
    });

    it('serves openapi.yaml as static file', () => {
      const serverPath = path.join(projectRoot, 'src/server/index.ts');
      const content = fs.readFileSync(serverPath, 'utf-8');
      expect(content).toContain('express.static');
      expect(content).toContain('openapi.yaml');
    });
  });

  describe('unified error response codes', () => {
    it('routes use error codes documented in API contract', () => {
      const routesDir = path.join(projectRoot, 'src/server/routes');
      const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.ts') && f !== 'index.ts');

      const definedCodes = ['NOT_FOUND', 'BAD_REQUEST', 'INTERNAL_ERROR', 'INVALID_SCHEMA', 'INVALID_ROLE'];
      definedCodes.forEach(code => {
        let found = false;
        for (const file of files) {
          const content = fs.readFileSync(path.join(routesDir, file), 'utf-8');
          if (content.includes(`'${code}'`) || content.includes(`"${code}"`)) {
            found = true;
            break;
          }
        }
        // Each code should appear in at least one route or the central error handler
        expect(found || code === 'INTERNAL_ERROR').toBe(true);
      });
    });
  });
});
