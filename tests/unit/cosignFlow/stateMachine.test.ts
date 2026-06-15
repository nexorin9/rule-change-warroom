/**
 * 会签流程状态机单元测试
 */

import {
  CosignStatus,
  CosignRole,
  CosignAction,
} from '../../../src/server/services/cosignFlow/types';
import {
  CosignStateMachine,
  createNewCosignEntry,
  restoreStateMachine,
} from '../../../src/server/services/cosignFlow/stateMachine';

describe('CosignStateMachine', () => {
  describe('状态转换规则矩阵', () => {
    it('PENDING_SIMULATION -> INFO_TECH 可启动演练', () => {
      const entry = createNewCosignEntry('run_001');
      const sm = new CosignStateMachine(entry);
      const result = sm.advance(CosignRole.INFO_TECH, CosignAction.START_SIMULATION);
      expect(result.entry.currentStatus).toBe(CosignStatus.SIMULATION_RUNNING);
    });

    it('PENDING_SIMULATION -> 非 INFO_TECH 角色无法启动演练', () => {
      const entry = createNewCosignEntry('run_001');
      const sm = new CosignStateMachine(entry);
      expect(() =>
        sm.advance(CosignRole.MEDICAL_AFFAIRS, CosignAction.START_SIMULATION)
      ).toThrow();
    });

    it('SIMULATION_RUNNING -> INFO_TECH 可完成演练', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.SIMULATION_RUNNING;
      const sm = new CosignStateMachine(entry);
      const result = sm.advance(CosignRole.INFO_TECH, CosignAction.SIMULATION_COMPLETE);
      expect(result.entry.currentStatus).toBe(CosignStatus.PENDING_SIGNATURE);
    });

    it('PENDING_SIGNATURE -> 医务科可提交意见', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.PENDING_SIGNATURE;
      const sm = new CosignStateMachine(entry);
      const result = sm.advance(CosignRole.MEDICAL_AFFAIRS, CosignAction.SUBMIT_COMMENT, '同意');
      expect(result.entry.currentStatus).toBe(CosignStatus.PENDING_SIGNATURE);
      expect(result.entry.comments).toHaveLength(1);
    });

    it('PENDING_SIGNATURE -> 医务科可签署', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.PENDING_SIGNATURE;
      const sm = new CosignStateMachine(entry);
      const result = sm.advance(CosignRole.MEDICAL_AFFAIRS, CosignAction.APPROVE);
      expect(result.entry.currentStatus).toBe(CosignStatus.SIGNED);
    });

    it('PENDING_SIGNATURE -> 医务科可驳回（回到待演练）', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.PENDING_SIGNATURE;
      const sm = new CosignStateMachine(entry);
      const result = sm.advance(CosignRole.MEDICAL_AFFAIRS, CosignAction.REJECT, '需重新评估');
      expect(result.entry.currentStatus).toBe(CosignStatus.PENDING_SIMULATION);
    });

    it('SIGNED -> INFO_TECH 可部署', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.SIGNED;
      const sm = new CosignStateMachine(entry);
      const result = sm.advance(CosignRole.INFO_TECH, CosignAction.DEPLOY);
      expect(result.entry.currentStatus).toBe(CosignStatus.PENDING_DEPLOYMENT);
    });

    it('PENDING_DEPLOYMENT 状态不允许任何动作', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.PENDING_DEPLOYMENT;
      const sm = new CosignStateMachine(entry);
      expect(() =>
        sm.advance(CosignRole.INFO_TECH, CosignAction.DEPLOY)
      ).toThrow();
    });

    it('无效动作抛出异常', () => {
      const entry = createNewCosignEntry('run_001');
      const sm = new CosignStateMachine(entry);
      expect(() =>
        sm.advance(CosignRole.MEDICAL_AFFAIRS, CosignAction.APPROVE)
      ).toThrow();
    });
  });

  describe('辅助方法', () => {
    it('getCurrentStatus 返回当前状态', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.SIMULATION_RUNNING;
      const sm = new CosignStateMachine(entry);
      expect(sm.getCurrentStatus()).toBe(CosignStatus.SIMULATION_RUNNING);
    });

    it('getTransitionHistory 返回转换历史', () => {
      const entry = createNewCosignEntry('run_001');
      const sm = new CosignStateMachine(entry);
      sm.advance(CosignRole.INFO_TECH, CosignAction.START_SIMULATION);
      sm.advance(CosignRole.INFO_TECH, CosignAction.SIMULATION_COMPLETE);
      const history = sm.getTransitionHistory();
      expect(history).toHaveLength(2);
      expect(history[0].from).toBe(CosignStatus.PENDING_SIMULATION);
      expect(history[0].to).toBe(CosignStatus.SIMULATION_RUNNING);
      expect(history[1].from).toBe(CosignStatus.SIMULATION_RUNNING);
      expect(history[1].to).toBe(CosignStatus.PENDING_SIGNATURE);
    });

    it('isAllSigned 正确判断全员签署', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.PENDING_SIGNATURE;
      const sm = new CosignStateMachine(entry);
      expect(sm.isAllSigned([
        CosignRole.MEDICAL_AFFAIRS,
        CosignRole.INSURANCE,
        CosignRole.PHARMACY,
      ])).toBe(true);
      expect(sm.isAllSigned([
        CosignRole.MEDICAL_AFFAIRS,
        CosignRole.INSURANCE,
      ])).toBe(false);
    });

    it('restoreStateMachine 恢复已有 entry', () => {
      const entry = createNewCosignEntry('run_001');
      entry.currentStatus = CosignStatus.PENDING_SIGNATURE;
      entry.comments.push({
        role: CosignRole.MEDICAL_AFFAIRS,
        comment: '初步同意',
        createdAt: new Date(),
      });
      const sm = restoreStateMachine(entry);
      expect(sm.getCurrentStatus()).toBe(CosignStatus.PENDING_SIGNATURE);
      expect(sm.getComments()).toHaveLength(1);
    });
  });
});