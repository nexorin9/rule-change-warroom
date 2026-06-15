import React from 'react';

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'pending' | 'running' | 'completed' | 'failed';

interface StatusBadgeProps {
  status: string;
  variant?: BadgeVariant;
  className?: string;
}

const VARIANT_MAP: Record<string, BadgeVariant> = {
  pending: 'pending',
  pending_review: 'pending',
  running: 'running',
  in_progress: 'running',
  completed: 'completed',
  completed_signed: 'completed',
  approved: 'success',
  signed: 'success',
  deploying: 'info',
  pending_deploy: 'info',
  failed: 'failed',
  rejected: 'danger',
  intercepted: 'danger',
  warned: 'warning',
  passed: 'success',
};

const CHINESE_MAP: Record<string, string> = {
  pending: '待演练',
  pending_review: '待会签',
  running: '演练中',
  in_progress: '进行中',
  completed: '已完成',
  completed_signed: '已签署',
  approved: '已批准',
  signed: '已签署',
  deploying: '部署中',
  pending_deploy: '待部署',
  failed: '失败',
  rejected: '已驳回',
  intercepted: '已拦截',
  warned: '已警告',
  passed: '已通过',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, variant, className = '' }) => {
  const v = variant || VARIANT_MAP[status] || 'default';
  const label = CHINESE_MAP[status] || status;
  return (
    <span className={`status-badge status-badge--${v} ${className}`}>
      {label}
    </span>
  );
};

export default StatusBadge;