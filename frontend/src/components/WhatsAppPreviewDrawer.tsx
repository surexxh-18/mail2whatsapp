import { useState } from 'react';
import { X, ShieldCheck, CheckCheck, Check, RotateCcw, Copy, Sparkles } from 'lucide-react';
import type { NotificationRecord } from '../types/app';
import { StatusPill } from './StatusPill';

interface WhatsAppPreviewDrawerProps {
  notification: NotificationRecord | null;
  recipientNumber: string;
  actionNeeded?: string | null;
  suggestedReplies?: string[];
  retrying?: boolean;
  onRetry?: (notificationId: number) => void;
  onClose: () => void;
}

function deriveFallbackReplies(notification: NotificationRecord): string[] {
  const text = `${notification.subject || ''} ${notification.summary || ''}`.toLowerCase();
  if (/\b(meeting|interview|zoom|meet|teams|call|invite)\b/.test(text)) {
    return ["I'll join the meeting.", 'Can we reschedule?', 'Thanks for the invite!'];
  }
  if (/\b(otp|verify|verification|2fa)\b/.test(text)) {
    return ['Verification completed, thank you.', 'I did not request this — securing account.'];
  }
  if (notification.urgency === 'LOW') {
    return ['Thanks for sharing!', 'Noted, thank you.'];
  }
  return [
    'Thanks, received. I will get back to you shortly.',
    'Noted with thanks!',
  ];
}

function formatStamp(iso: string | null | undefined): string {
  if (!iso) return 'Not sent';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WhatsAppPreviewDrawer({
  notification,
  recipientNumber,
  actionNeeded = null,
  suggestedReplies,
  retrying = false,
  onRetry,
  onClose,
}: WhatsAppPreviewDrawerProps) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  if (!notification) return null;

  const replies =
    Array.isArray(suggestedReplies) && suggestedReplies.length > 0
      ? suggestedReplies
      : deriveFallbackReplies(notification);

  const handleCopyReply = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored if clipboard unavailable
    }
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 1800);
  };

  const isSpam =
    notification.status === 'skipped' && /^spam\b/i.test(notification.matchReason || '');
  const isDeliveredOrRead =
    notification.status === 'delivered' || notification.status === 'read';
  const isRead = notification.status === 'read';
  const isSent = notification.status === 'sent' || isDeliveredOrRead;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#5B1A03]/40 dark:bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-preview-drawer-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-white dark:bg-[#121215] border-l border-border-hairline dark:border-[#27272A] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Drawer Header */}
        <div className="px-5 py-4 border-b border-border-hairline dark:border-[#27272A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2
              id="wa-preview-drawer-title"
              className="text-base font-semibold text-ink dark:text-[#F4F4F5] truncate"
            >
              Alert Preview
            </h2>
            <StatusPill status={notification.status} isSpam={isSpam} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview drawer"
            className="p-1.5 rounded-lg text-ink-muted dark:text-[#A1A1AA] hover:bg-surface-muted dark:hover:bg-[#1C1C21] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Drawer Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Original Email Metadata */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA] mb-2">
              Original Email Metadata
            </p>
            <div className="rounded-xl border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] p-4 space-y-2.5">
              <div>
                <p className="text-xs font-mono text-ink-muted dark:text-[#A1A1AA] truncate">
                  {notification.sender}
                </p>
                <p className="text-sm font-semibold text-ink dark:text-[#F4F4F5] mt-1 leading-snug">
                  {notification.subject}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-hairline dark:border-[#27272A]">
                <span className="text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums">
                  {formatStamp(notification.sentAt)}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                  {notification.urgency && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide ${
                        notification.urgency === 'HIGH'
                          ? 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                          : notification.urgency === 'MEDIUM'
                          ? 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
                          : 'bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8]'
                      }`}
                    >
                      {notification.urgency}
                    </span>
                  )}
                  {actionNeeded && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]">
                      {actionNeeded}
                    </span>
                  )}
                  {notification.matchReason && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE] max-w-full truncate">
                      {notification.matchReason}
                    </span>
                  )}
                </div>
              </div>
              {notification.summary && (
                <div className="pt-2 border-t border-border-hairline dark:border-[#27272A]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted dark:text-[#A1A1AA] mb-1">
                    AI Summary
                  </p>
                  <p className="text-xs text-ink-secondary dark:text-[#E4E4E7] leading-relaxed">
                    {notification.summary}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* WhatsApp Message Preview */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA] mb-2">
              WhatsApp Message Preview
            </p>
            <div className="rounded-xl overflow-hidden border border-[#059669]/30 dark:border-[#10B981]/30 shadow-xs">
              {/* Emerald Header */}
              <div className="bg-[#059669] dark:bg-[#065F46] text-white px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0 text-xs font-bold">
                    M2
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight truncate">Mail2WhatsApp</p>
                    <p className="text-[11px] text-white/85 leading-tight">
                      Verified Business Alert
                    </p>
                  </div>
                </div>
                <ShieldCheck className="w-4 h-4 text-white/90 shrink-0" />
              </div>

              {/* Chat Canvas & Formatted Alert Bubble */}
              <div className="bg-success-bg dark:bg-[#052E16] p-4">
                <div className="rounded-xl rounded-tl-sm bg-white dark:bg-[#064E3B] border border-success-alt dark:border-[#047857] p-3.5 shadow-xs space-y-2 text-xs">
                  <p className="font-semibold text-success-ink dark:text-[#ECFDF5]">
                    *Mail2WhatsApp Priority Alert*
                  </p>
                  <p className="text-ink dark:text-[#D1FAE5] break-words">
                    <span className="font-medium">From:</span> {notification.sender}
                  </p>
                  <p className="text-ink dark:text-[#D1FAE5] break-words">
                    <span className="font-medium">Subject:</span> {notification.subject}
                  </p>
                  {notification.summary && (
                    <p className="text-ink dark:text-[#D1FAE5] break-words">
                      <span className="font-medium">Summary:</span>{' '}
                      {notification.urgency ? `[${notification.urgency}] ` : ''}
                      {notification.summary}
                    </p>
                  )}
                  {actionNeeded && (
                    <p className="text-ink dark:text-[#D1FAE5] break-words">
                      <span className="font-medium">Action Needed:</span> {actionNeeded}
                    </p>
                  )}
                  {notification.matchReason && (
                    <p className="text-ink-muted dark:text-[#A7F3D0] font-mono text-[11px] pt-1 border-t border-border-hairline dark:border-[#047857]">
                      Matched Rule: {notification.matchReason}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-1 pt-0.5 text-[10px] text-ink-muted dark:text-[#A7F3D0] tabular-nums">
                    <span>{formatShortTime(notification.sentAt)}</span>
                    {isDeliveredOrRead ? (
                      <CheckCheck
                        className={`w-3.5 h-3.5 ${
                          isRead
                            ? 'text-[#38BDF8]'
                            : 'text-[#059669] dark:text-[#6EE7B7]'
                        }`}
                      />
                    ) : isSent ? (
                      <Check className="w-3.5 h-3.5 text-[#059669] dark:text-[#6EE7B7]" />
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Smart Reply Suggestions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA] inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-brand-accent dark:text-[#818CF8]" />
                Smart Reply Suggestions
              </p>
              {copiedIdx !== null && (
                <span className="text-[11px] font-medium text-[#059669] dark:text-[#6EE7B7]">
                  Copied!
                </span>
              )}
            </div>
            <div className="flex flex-col gap-2">
              {replies.map((reply, idx) => (
                <button
                  key={`${idx}-${reply}`}
                  type="button"
                  onClick={() => handleCopyReply(reply, idx)}
                  className="w-full text-left px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] hover:border-brand-accent dark:hover:border-[#6366F1] flex items-center justify-between gap-2 text-xs text-ink dark:text-[#F4F4F5] transition-colors"
                >
                  <span className="truncate">{reply}</span>
                  <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-ink dark:text-[#818CF8]">
                    {copiedIdx === idx ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#059669]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Delivery Audit Details */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA] mb-2">
              Delivery Audit Details
            </p>
            <div className="rounded-xl border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] divide-y divide-border-hairline dark:divide-[#27272A] text-xs">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-ink-muted dark:text-[#A1A1AA]">Recipient Number</span>
                <span className="font-mono font-medium text-ink dark:text-[#F4F4F5] tabular-nums">
                  {recipientNumber || 'Not configured'}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-ink-muted dark:text-[#A1A1AA] shrink-0">Email ID</span>
                <span className="font-mono text-ink dark:text-[#F4F4F5] truncate">
                  {notification.emailId}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-ink-muted dark:text-[#A1A1AA] shrink-0">Message ID</span>
                <span className="font-mono text-ink dark:text-[#F4F4F5] truncate">
                  {notification.waMessageId || '—'}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-ink-muted dark:text-[#A1A1AA]">Status</span>
                <div className="flex items-center gap-1.5">
                  <StatusPill status={notification.status} isSpam={isSpam} />
                  {notification.deliveryChannel && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8]">
                      {notification.deliveryChannel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {notification.status === 'failed' && onRetry && (
            <button
              type="button"
              onClick={() => onRetry(notification.id)}
              disabled={retrying}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              <RotateCcw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Retrying Delivery...' : 'Retry Failed Alert'}
            </button>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-border-hairline dark:border-[#27272A] flex justify-end bg-surface-soft dark:bg-[#121215]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm font-medium text-ink dark:text-[#F4F4F5] hover:bg-surface-muted dark:hover:bg-[#27272A] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
