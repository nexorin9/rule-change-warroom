const {
  createSimulation,
  getSimulation,
  listSimulations,
  updateSimulationStatus,
  runSimulation,
  getSimulationResult,
  canTransition,
} = require('../../../src/server/services/simulationEngine');
const { getDatabase, initializeDatabase, closeDatabase, resetDatabase } = require('../../../src/server/models/db');
const path = require('path');
const fs = require('fs');

describe('SimulationEngine', () => {
  let testDbCounter = 0;
  let currentDbPath = '';

  beforeEach(async () => {
    testDbCounter++;
    // Use unique in-memory database per test: ':memory:' with unique name
    currentDbPath = ':memory:';
    process.env.DB_PATH = currentDbPath;
    // Reset module-level db cache
    closeDatabase();
    resetDatabase();
    await initializeDatabase();
  });

  afterEach(() => {
    closeDatabase();
  });

  describe('createSimulation / getSimulation', () => {
    it('should create a simulation record with pending status', () => {
      const sim = createSimulation('RUN-001', 'PKG-001');
      expect(sim.run_id).toBe('RUN-001');
      expect(sim.status).toBe('pending');
      expect(sim.rule_package_id).toBe('PKG-001');
    });

    it('should retrieve an existing simulation', () => {
      createSimulation('RUN-002');
      const sim = getSimulation('RUN-002');
      expect(sim).not.toBeNull();
      expect(sim!.run_id).toBe('RUN-002');
    });

    it('should return null for non-existent simulation', () => {
      const sim = getSimulation('NON-EXISTENT');
      expect(sim).toBeNull();
    });
  });

  describe('listSimulations', () => {
    it('should list all simulations', () => {
      createSimulation('RUN-A');
      createSimulation('RUN-B');
      const list = listSimulations();
      expect(list.length).toBeGreaterThanOrEqual(2);
    });

    it('should filter by status', () => {
      createSimulation('RUN-C');
      const pending = listSimulations('pending');
      expect(pending.every(s => s.status === 'pending')).toBe(true);
    });
  });

  describe('updateSimulationStatus', () => {
    it('should update status to running', () => {
      createSimulation('RUN-D');
      updateSimulationStatus('RUN-D', 'running');
      const sim = getSimulation('RUN-D');
      expect(sim!.status).toBe('running');
    });

    it('should set finished_at when completed', () => {
      createSimulation('RUN-E');
      updateSimulationStatus('RUN-E', 'completed');
      const sim = getSimulation('RUN-E');
      expect(sim!.status).toBe('completed');
      expect(sim!.finished_at).not.toBeNull();
    });
  });

  describe('runSimulation', () => {
    it('should run a simulation and return result', async () => {
      const orders = [
        {
          order_id: 'ORD-001',
          patient_id: 'P001',
          dept_code: 'D01',
          dept_name: '内科',
          drug_generic_name: '阿莫西林',
          drug_code: 'J01CA',
          diagnosis_code: 'J06',
          diagnosis_name: '急性上呼吸道感染',
          order_date: '2024-01-15',
          order_time: '09:00:00',
          cost: 25.5,
          self_pay: false,
          order_type: '口服',
          doctor: '张医生',
        },
        {
          order_id: 'ORD-002',
          patient_id: 'P002',
          dept_code: 'D01',
          dept_name: '内科',
          drug_generic_name: '头孢克洛',
          drug_code: 'J01DA',
          diagnosis_code: 'J06',
          diagnosis_name: '急性上呼吸道感染',
          order_date: '2024-01-15',
          order_time: '10:00:00',
          cost: 35.0,
          self_pay: true,
          order_type: '口服',
          doctor: '李医生',
        },
      ];

      const rulePackage = {
        version_id: 'PKG-001',
        policy_ref: '抗菌药物使用管理办法',
        rules: [
          {
            id: 'RULE-001',
            name: '抗生素联用拦截',
            condition: "order.drug_code == 'J01CA' AND order.drug_code == 'J01DA'",
            action: 'intercept',
            priority: 1,
            enabled: true,
          },
        ],
      };

      const result = await runSimulation('RUN-SIM-001', { orders, rulePackage });

      expect(result.run_id).toBe('RUN-SIM-001');
      expect(['completed', 'failed']).toContain(result.status);
      expect(result.total_orders).toBe(2);
      expect(typeof result.intercepted).toBe('number');
      expect(typeof result.warned).toBe('number');
      expect(result.errors).toBeDefined();
    });

    it('should mark failed when orders array is empty', async () => {
      const rulePackage = {
        version_id: 'PKG-EMPTY',
        rules: [],
      };

      const result = await runSimulation('RUN-EMPTY', { orders: [], rulePackage });
      expect(result.status).toBe('failed');
      expect(result.errors).toContain('医嘱数据为空');
    });
  });

  describe('state machine', () => {
    it('should allow pending → running', () => {
      expect(canTransition('pending', 'running')).toBe(true);
    });

    it('should allow running → completed', () => {
      expect(canTransition('running', 'completed')).toBe(true);
    });

    it('should allow running → failed', () => {
      expect(canTransition('running', 'failed')).toBe(true);
    });

    it('should NOT allow pending → completed', () => {
      expect(canTransition('pending', 'completed')).toBe(false);
    });

    it('should NOT allow completed → any', () => {
      expect(canTransition('completed', 'pending')).toBe(false);
      expect(canTransition('completed', 'running')).toBe(false);
    });
  });

  describe('getSimulationResult', () => {
    it('should return result for completed simulation', async () => {
      const orders = [
        {
          order_id: 'ORD-R-001',
          patient_id: 'P101',
          dept_code: 'D02',
          dept_name: '外科',
          drug_generic_name: '布洛芬',
          drug_code: 'N02AJ',
          diagnosis_code: 'M54',
          diagnosis_name: '腰痛',
          order_date: '2024-02-01',
          order_time: '14:00:00',
          cost: 18.0,
          self_pay: false,
          order_type: '口服',
          doctor: '王医生',
        },
      ];

      const rulePackage = {
        version_id: 'PKG-RES',
        rules: [],
      };

      await runSimulation('RUN-RES-001', { orders, rulePackage });
      const result = getSimulationResult('RUN-RES-001');
      expect(result).not.toBeNull();
      expect(result!.run_id).toBe('RUN-RES-001');
    });
  });
});
