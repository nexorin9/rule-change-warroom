/**
 * 会签流程状态机
 * 五态转换规则矩阵 + 前置条件校验
 */

import {
  CosignStatus,
  CosignRole,
  CosignAction,
  StatusTransition,
  CosignEntry,
  CosignComment,
  TransitionValidation,
} from './types';

// 状态转换规则矩阵：from → action → to + allowedRoles
const TRANSITION_MATRIX: Record<
  CosignStatus,
  Record<CosignAction, { to: CosignStatus; allowedRoles: CosignRole[] } | null>
> = {
  [CosignStatus.PENDING_SIMULATION]: {
    [CosignAction.START_SIMULATION]: {
      to: CosignStatus.SIMULATION_RUNNING,
      allowedRoles: [CosignRole.INFO_TECH],
    },
    [CosignAction.SIMULATION_COMPLETE]: null,
    [CosignAction.SUBMIT_COMMENT]: null,
    [CosignAction.APPROVE]: null,
    [CosignAction.REJECT]: null,
    [CosignAction.DEPLOY]: null,
  },
  [CosignStatus.SIMULATION_RUNNING]: {
    [CosignAction.START_SIMULATION]: null,
    [CosignAction.SIMULATION_COMPLETE]: {
      to: CosignStatus.PENDING_SIGNATURE,
      allowedRoles: [CosignRole.INFO_TECH],
    },
    [CosignAction.SUBMIT_COMMENT]: null,
    [CosignAction.APPROVE]: null,
    [CosignAction.REJECT]: null,
    [CosignAction.DEPLOY]: null,
  },
  [CosignStatus.PENDING_SIGNATURE]: {
    [CosignAction.START_SIMULATION]: null,
    [CosignAction.SIMULATION_COMPLETE]: null,
    [CosignAction.SUBMIT_COMMENT]: {
      to: CosignStatus.PENDING_SIGNATURE,
      allowedRoles: [
        CosignRole.MEDICAL_AFFAIRS,
        CosignRole.INSURANCE,
        CosignRole.PHARMACY,
      ],
    },
    [CosignAction.APPROVE]: {
      to: CosignStatus.SIGNED,
      allowedRoles: [
        CosignRole.MEDICAL_AFFAIRS,
        CosignRole.INSURANCE,
        CosignRole.PHARMACY,
      ],
    },
    [CosignAction.REJECT]: {
      to: CosignStatus.PENDING_SIMULATION,
      allowedRoles: [
        CosignRole.MEDICAL_AFFAIRS,
        CosignRole.INSURANCE,
        CosignRole.PHARMACY,
      ],
    },
    [CosignAction.DEPLOY]: null,
  },
  [CosignStatus.SIGNED]: {
    [CosignAction.START_SIMULATION]: null,
    [CosignAction.SIMULATION_COMPLETE]: null,
    [CosignAction.SUBMIT_COMMENT]: null,
    [CosignAction.APPROVE]: null,
    [CosignAction.REJECT]: null,
    [CosignAction.DEPLOY]: {
      to: CosignStatus.PENDING_DEPLOYMENT,
      allowedRoles: [CosignRole.INFO_TECH],
    },
  },
  [CosignStatus.PENDING_DEPLOYMENT]: {
    [CosignAction.START_SIMULATION]: null,
    [CosignAction.SIMULATION_COMPLETE]: null,
    [CosignAction.SUBMIT_COMMENT]: null,
    [CosignAction.APPROVE]: null,
    [CosignAction.REJECT]: null,
    [CosignAction.DEPLOY]: null,
  },
};

export class CosignStateMachine {
  private entry: CosignEntry;

  constructor(entry: CosignEntry) {
    this.entry = entry;
  }

  /** 校验当前状态下指定角色是否有权执行指定动作 */
  validateAction(role: CosignRole, action: CosignAction): TransitionValidation {
    const matrixRow = TRANSITION_MATRIX[this.entry.currentStatus];
    if (!matrixRow) {
      return { valid: false, error: `未知当前状态: ${this.entry.currentStatus}` };
    }

    const transition = matrixRow[action];
    if (!transition) {
      return {
        valid: false,
        error: `当前状态 [${this.entry.currentStatus}] 不允许动作 [${action}]`,
      };
    }

    if (!transition.allowedRoles.includes(role)) {
      return {
        valid: false,
        error: `角色 [${role}] 无权在状态 [${this.entry.currentStatus}] 下执行动作 [${action}]`,
      };
    }

    return { valid: true };
  }

  /** 推进状态（advance） */
  advance(
    role: CosignRole,
    action: CosignAction,
    comment?: string
  ): { entry: CosignEntry; transition: StatusTransition } {
    const validation = this.validateAction(role, action);
    if (!validation.valid) {
      throw new Error(`状态转换校验失败: ${validation.error}`);
    }

    const matrixRow = TRANSITION_MATRIX[this.entry.currentStatus];
    const transition = matrixRow[action]!;
    const now = new Date();

    const statusTransition: StatusTransition = {
      from: this.entry.currentStatus,
      to: transition.to,
      action,
      allowedRoles: transition.allowedRoles,
      comment,
      timestamp: now,
    };

    // 更新 entry
    this.entry = {
      ...this.entry,
      currentStatus: transition.to,
      updatedAt: now,
      transitions: [...this.entry.transitions, statusTransition],
    };

    // 提交意见时单独记录 comment
    if (action === CosignAction.SUBMIT_COMMENT && comment) {
      this.entry.comments.push({
        role,
        comment,
        createdAt: now,
      });
    }

    return { entry: this.entry, transition: statusTransition };
  }

  /** 签署（approve）——别名 */
  approve(role: CosignRole, comment?: string): { entry: CosignEntry; transition: StatusTransition } {
    return this.advance(role, CosignAction.APPROVE, comment);
  }

  /** 驳回（reject）——别名 */
  reject(role: CosignRole, comment?: string): { entry: CosignEntry; transition: StatusTransition } {
    return this.advance(role, CosignAction.REJECT, comment);
  }

  /** 获取当前状态 */
  getCurrentStatus(): CosignStatus {
    return this.entry.currentStatus;
  }

  /** 获取状态转换历史 */
  getTransitionHistory(): StatusTransition[] {
    return this.entry.transitions;
  }

  /** 获取会签意见列表 */
  getComments(): CosignComment[] {
    return this.entry.comments;
  }

  /** 判断是否已全员签署（pending_signature 状态下所有角色均已签署） */
  isAllSigned(signedRoles: CosignRole[]): boolean {
    if (this.entry.currentStatus !== CosignStatus.PENDING_SIGNATURE) {
      return false;
    }
    const requiredRoles = [
      CosignRole.MEDICAL_AFFAIRS,
      CosignRole.INSURANCE,
      CosignRole.PHARMACY,
    ];
    return requiredRoles.every((r) => signedRoles.includes(r));
  }
}

/** 从已有 entry 恢复状态机 */
export function restoreStateMachine(entry: CosignEntry): CosignStateMachine {
  return new CosignStateMachine(entry);
}

/** 创建新的会签条目 */
export function createNewCosignEntry(runId: string): CosignEntry {
  const now = new Date();
  return {
    runId,
    currentStatus: CosignStatus.PENDING_SIMULATION,
    createdAt: now,
    updatedAt: now,
    comments: [],
    transitions: [],
  };
}