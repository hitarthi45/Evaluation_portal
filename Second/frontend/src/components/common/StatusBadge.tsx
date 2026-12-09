import React from 'react';
import { SchemeStatus } from '../../types/index.js';
import { CheckCircle2, Clock, FileEdit, AlertCircle, Eye } from 'lucide-react';

interface Props {
  status: SchemeStatus;
  size?: 'sm' | 'md' | 'lg';
}

export const StatusBadge: React.FC<Props> = ({ status, size = 'md' }) => {
  const getBadgeConfig = () => {
    switch (status) {
      case 'DRAFT':
        return {
          label: 'Draft',
          icon: FileEdit,
          classes: 'bg-slate-100 text-slate-700 border-slate-300',
        };
      case 'SUBMITTED':
        return {
          label: 'Submitted',
          icon: Clock,
          classes: 'bg-blue-50 text-blue-700 border-blue-200',
        };
      case 'UNDER_REVIEW':
        return {
          label: 'Under Review',
          icon: Eye,
          classes: 'bg-amber-50 text-amber-700 border-amber-300 animate-pulse',
        };
      case 'RETURNED_FOR_CORRECTION':
        return {
          label: 'Returned for Correction',
          icon: AlertCircle,
          classes: 'bg-rose-50 text-rose-700 border-rose-300 font-medium',
        };
      case 'APPROVED':
        return {
          label: 'Approved',
          icon: CheckCircle2,
          classes: 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold ring-1 ring-emerald-400',
        };
      default:
        return {
          label: status,
          icon: Clock,
          classes: 'bg-gray-100 text-gray-800 border-gray-300',
        };
    }
  };

  const config = getBadgeConfig();
  const Icon = config.icon;

  const sizeClasses = {
    sm: 'text-xs px-2 py-0.5 gap-1',
    md: 'text-xs px-2.5 py-1 gap-1.5',
    lg: 'text-sm px-3 py-1.5 gap-2',
  }[size];

  return (
    <span
      className={`inline-flex items-center rounded-full border ${config.classes} ${sizeClasses} shadow-sm font-medium transition-colors`}
    >
      <Icon className={size === 'sm' ? 'w-3 h-3' : size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
      {config.label}
    </span>
  );
};
