/**
 * 会签流程状态机类型定义
 * 五状态枚举与角色权限矩阵
 */

// 五状态枚举：待演练 → 演练中 → 待会签 → 已签署 → 待部署
export enum CosignStatus {
  PENDING_SIMULATION = 'pending_simulation',   // 待演练
  SIMULATION_RUNNING = 'simulation_running',   // 演练中
  PENDING_SIGNATURE = 'pending_signature',      // 待会签
  SIGNED = 'signed',                            // 已签署
  PENDING_DEPLOYMENT = 'pending_deployment',    // 待部署
}

// 角色枚举
export enum CosignRole {
  MEDICAL_AFFAIRS = 'medical_affairs',    // 医务科科长
  INSURANCE = 'insurance',                // 医保办主任
  PHARMACY = 'pharmacy',                  // 药剂科临床药师
  INFO_TECH = 'info_tech',                // 信息科工程师
}

// 状态转换动作枚举
export enum CosignAction {
  START_SIMULATION = 'start_simulation',    // 发起演练
  SIMULATION_COMPLETE = 'simulation_complete', // 演练完成
  SUBMIT_COMMENT = 'submit_comment',        // 提交意见
  APPROVE = 'approve',                     // 签署同意
  REJECT = 'reject',                       // 驳回
  DEPLOY = 'deploy',                       // 部署
}

// 状态转换记录
export interface StatusTransition {
  from: CosignStatus;
  to: CosignStatus;
  action: CosignAction;
  allowedRoles: CosignRole[];
  comment?: string;
  timestamp: Date;
}

// 会签条目
export interface CosignEntry {
  runId: string;
  currentStatus: CosignStatus;
  createdAt: Date;
  updatedAt: Date;
  comments: CosignComment[];
  transitions: StatusTransition[];
}

// 会签意见
export interface CosignComment {
  role: CosignRole;
  comment: string;
  createdAt: Date;
}

// 状态转换前置条件校验结果
export interface TransitionValidation {
  valid: boolean;
  error?: string;
}