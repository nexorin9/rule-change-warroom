import { Application } from 'express';
import sseRouter from './sse.js';
import reportsRouter from './reports.js';
import rulesRouter from './rules.js';
import simulationsRouter from './simulations.js';
import signaturesRouter from './signatures.js';
import ruleServiceStubRouter from './ruleServiceStub.js';
import { medicalAffairsAuth, insuranceAuth, pharmacyAuth, infoTechAuth } from '../middleware/auth.js';

export function registerRoutes(app: Application): void {
  // SSE must be registered BEFORE simulations at the same base path so that
  // /api/v1/simulations/:run_id/stream is handled by SSE before the
  // simulations router's GET /:run_id can capture the request.
  app.use('/api/v1/simulations', sseRouter);
  app.use('/api/v1/simulations', simulationsRouter);
  // Insurance routes - protected by role-based guard
  app.use('/api/v1/simulations', insuranceAuth);
  app.use('/api/v1/signatures', signaturesRouter);
  // Insurance routes - protected by role-based guard
  app.use('/api/v1/signatures', insuranceAuth);
  // Reports routes - protected by role-based guard (medical affairs)
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/reports', medicalAffairsAuth);
  // Rules routes - protected by role-based guard (pharmacy + info tech)
  app.use('/api/v1/rules', rulesRouter);
  app.use('/api/v1/rules', pharmacyAuth);
  app.use('/api/v1/rule-service', ruleServiceStubRouter);
  // Info tech has access to rule-service
  app.use('/api/v1/rule-service', infoTechAuth);
  console.log('[Routes] SSE route registered at /api/v1/simulations');
  console.log('[Routes] Simulations route registered at /api/v1/simulations');
  console.log('[Routes] Reports route registered at /api/v1/reports');
  console.log('[Routes] Rules route registered at /api/v1/rules');
  console.log('[Routes] Signatures route registered at /api/v1/signatures');
  console.log('[Routes] Rule-service stub registered at /api/v1/rule-service');
}