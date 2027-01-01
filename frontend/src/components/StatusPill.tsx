import type { NotificationStatus } from '../types/app';

interface StatusPillProps {
  status: NotificationStatus;
  isSpam?: boolean;
}

const STYLE_MAP: Record<
  NotificationStatus,
  { bg: string; text: string; dot: string; label: string }
> = {
  sent: {
    bg: 'bg-success-bg dark:bg-[#052E16]',
    text: 'text-success-ink dark:text-[#6EE7B7]',
    dot: 'bg-[#1F4D36] dark:bg-[#10B981]',
    label: 'Sent',
  },
  delivered: {
    bg: 'bg-success-alt dark:bg-[#052E16]',
    text: 'text-success-ink dark:text-[#6EE7B7]',
    dot: 'bg-[#1F4D36] dark:bg-[#10B981]',
    label: 'Delivered',
  },
  read: {
    bg: 'bg-info-bg dark:bg-[#1E1B4B]',
    text: 'text-info-ink dark:text-[#C7D2FE]',
    dot: 'bg-[#0F4C5C] dark:bg-[#6366F1]',
    label: 'Read',
  },
  pending: {
    bg: 'bg-info-alt dark:bg-[#451A03]',
    text: 'text-info-ink dark:text-[#FDE68A]',
    dot: 'bg-accent-teal dark:bg-[#F59E0B]',
    label: 'Pending',
  },
  failed: {
    bg: 'bg-danger-bg dark:bg-[#4C0519]',
    text: 'text-danger-ink dark:text-[#FECDD3]',
    dot: 'bg-[#7A1C1C] dark:bg-[#F43F5E]',
    label: 'Failed',
  },
  skipped: {
    bg: 'bg-warning-bg dark:bg-[#27272A]',
    text: 'text-warning-ink dark:text-[#D4D4D8]',
    dot: 'bg-brand-accent dark:bg-[#A1A1AA]',
    label: 'Skipped',
  },
  held: {
    bg: 'bg-warning-alt dark:bg-[#1E1B4B]',
    text: 'text-warning-ink dark:text-[#C7D2FE]',
    dot: 'bg-accent-sage dark:bg-[#818CF8]',
    label: 'Held',
  },
};

export function StatusPill({ status, isSpam = false }: StatusPillProps) {
  const cfg = STYLE_MAP[status] || STYLE_MAP.skipped;
  const label = status === 'skipped' && isSpam ? 'Skipped / Spam' : cfg.label;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${cfg.bg} ${cfg.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`} />
      <span>{label}</span>
    </span>
  );
}
