import { useMemo, useState } from 'react';
import { RefreshCw, Search, Mail } from 'lucide-react';
import type { AppView, DeliveryLogEntry, NotificationRecord } from '../types/app';
import { StatusPill } from './StatusPill';
import { WhatsAppPreviewDrawer } from './WhatsAppPreviewDrawer';

interface EmailsViewProps {
  mode: 'inbox' | 'important' | 'spam';
  notifications: NotificationRecord[];
  deliveryLogs?: DeliveryLogEntry[];
  recipientNumber: string;
  lastCheckedAt: string | null;
  checking: boolean;
  retryingId: number | null;
  onModeChange: (mode: AppView) => void;
  onCheckEmails: () => void;
  onRetry: (notificationId: number) => void;
}

const PAGE_SIZE = 12;

function isSpamItem(item: NotificationRecord): boolean {
  return item.status === 'skipped' && /^spam\b/i.test(item.matchReason || '');
}

function isPreferredItem(item: NotificationRecord): boolean {
  return item.status === 'sent' || item.status === 'delivered' || item.status === 'read';
}

function formatDateTime(iso: string | null | undefined): string {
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

export function EmailsView({
  mode,
  notifications,
  deliveryLogs = [],
  recipientNumber,
  lastCheckedAt,
  checking,
  retryingId,
  onModeChange,
  onCheckEmails,
  onRetry,
}: EmailsViewProps) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<NotificationRecord | null>(null);

  const logByNotifId = useMemo(() => {
    const map = new Map<number, DeliveryLogEntry>();
    for (const log of deliveryLogs) {
      if (log.notificationId && !map.has(log.notificationId)) {
        map.set(log.notificationId, log);
      }
    }
    return map;
  }, [deliveryLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((item) => {
      if (mode === 'important' && !isPreferredItem(item)) return false;
      if (mode === 'spam' && !isSpamItem(item)) return false;
      if (q) {
        const hay = `${item.sender} ${item.subject} ${item.matchReason || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, mode, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <div className="space-y-5 min-w-0 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-3 border-b border-border-hairline dark:border-[#27272A] min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="text-xl font-bold tracking-tight text-ink dark:text-[#F4F4F5]">
              Emails
            </h1>
            <span className="text-ink-muted/75">/</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
              {lastCheckedAt ? `Last synced ${formatDateTime(lastCheckedAt)}` : 'Synced with API'}
            </span>
          </div>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
            Scanned Gmail messages, smart filter tokens, and WhatsApp delivery statuses.
          </p>
        </div>
        <button
          type="button"
          onClick={onCheckEmails}
          disabled={checking}
          className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover transition-colors whitespace-nowrap disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
          {checking ? 'Checking...' : 'Check Emails'}
        </button>
      </div>

      {/* Tabs + Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0">
        <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#121215] p-1 self-start">
          {[
            { id: 'inbox' as const, label: 'All / Inbox' },
            { id: 'important' as const, label: 'Important (Preferred)' },
            { id: 'spam' as const, label: 'Spam' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onModeChange(tab.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                mode === tab.id
                  ? 'bg-white dark:bg-[#27272A] text-ink dark:text-[#F4F4F5] shadow-xs'
                  : 'text-ink-muted dark:text-[#A1A1AA] hover:text-ink dark:hover:text-[#F4F4F5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-1 min-w-0 md:max-w-sm">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-ink-muted/75 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search sender, subject, or token..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#121215] text-xs sm:text-sm text-ink dark:text-[#F4F4F5] focus:border-brand-accent focus:outline-none"
            />
          </div>
          <span className="text-xs text-ink-muted dark:text-[#A1A1AA] whitespace-nowrap tabular-nums">
            Showing {filtered.length} {filtered.length === 1 ? 'message' : 'messages'}
          </span>
        </div>
      </div>

      {/* Interactive Table */}
      <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl overflow-hidden shadow-xs w-full min-w-0">
        {pageItems.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Mail className="w-9 h-9 text-ink-muted/75 mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
              No emails in this view
            </p>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-1">
              Click Check Emails on the top right or adjust your filter search.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA]">
                  <th className="py-3 px-4">Sender</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Filter Token</th>
                  <th className="py-3 px-4">WhatsApp Status</th>
                  <th className="py-3 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline dark:divide-[#27272A] text-sm">
                {pageItems.map((item) => {
                  const spam = isSpamItem(item);
                  const matchedLog = logByNotifId.get(item.id);
                  const priority = item.urgency || matchedLog?.priority || null;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelected(item)}
                      className={`cursor-pointer hover:bg-surface-soft dark:hover:bg-[#18181B] transition-colors ${
                        selected?.id === item.id ? 'bg-brand-tint/60 dark:bg-[#1E1B4B]/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 max-w-[200px]">
                        <p className="text-xs font-mono text-ink dark:text-[#F4F4F5] truncate">
                          {item.sender}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 max-w-[300px]">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium text-ink dark:text-[#F4F4F5] truncate">
                            {item.subject}
                          </p>
                          {priority && (
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                                priority === 'HIGH'
                                  ? 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                                  : priority === 'MEDIUM'
                                  ? 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
                                  : 'bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8]'
                              }`}
                            >
                              {priority}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-[210px]">
                        {item.matchReason ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-mono truncate max-w-full ${
                              spam
                                ? 'bg-surface-muted dark:bg-[#27272A] text-ink-muted dark:text-[#D4D4D8]'
                                : 'bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]'
                            }`}
                          >
                            {item.matchReason}
                          </span>
                        ) : (
                          <span className="text-xs text-ink-muted/75">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusPill status={item.status} isSpam={spam} />
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                        {formatDateTime(item.sentAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-border-hairline dark:border-[#27272A] flex items-center justify-between text-xs text-ink-muted dark:text-[#A1A1AA]">
            <span className="tabular-nums">
              Page {currentPage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-border-hairline dark:border-[#27272A] hover:bg-surface-muted dark:hover:bg-[#1C1C21] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-border-hairline dark:border-[#27272A] hover:bg-surface-muted dark:hover:bg-[#1C1C21] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <WhatsAppPreviewDrawer
        notification={selected}
        recipientNumber={recipientNumber}
        actionNeeded={selected ? logByNotifId.get(selected.id)?.actionNeeded || null : null}
        suggestedReplies={selected ? logByNotifId.get(selected.id)?.suggestedReplies : undefined}
        retrying={retryingId === selected?.id}
        onRetry={onRetry}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
