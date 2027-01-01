import { useMemo, useState } from 'react';
import { Bell, Search, RefreshCw, Send, RotateCcw, Download, Printer } from 'lucide-react';
import type { DeliveryLogEntry, NotificationRecord, NotificationStatus } from '../types/app';
import { StatusPill } from './StatusPill';
import { WhatsAppPreviewDrawer } from './WhatsAppPreviewDrawer';

interface NotificationsViewProps {
  notifications: NotificationRecord[];
  deliveryLogs?: DeliveryLogEntry[];
  recipientNumber: string;
  lastCheckedAt: string | null;
  loading: boolean;
  exportingCsv?: boolean;
  testingAlert: boolean;
  retryingId: number | null;
  retryingLogId?: string | null;
  onRefresh: () => void;
  onExportCsv?: (params?: { status?: NotificationStatus; from?: string; to?: string }) => void;
  onSendTestAlert: () => void;
  onRetry: (notificationId: number) => void;
  onRetryDeliveryLog?: (logId: string) => void;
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

export function NotificationsView({
  notifications,
  deliveryLogs = [],
  recipientNumber,
  lastCheckedAt,
  loading,
  exportingCsv = false,
  testingAlert,
  retryingId,
  retryingLogId = null,
  onRefresh,
  onExportCsv,
  onSendTestAlert,
  onRetry,
  onRetryDeliveryLog,
}: NotificationsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | NotificationStatus>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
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
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00.000Z`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999Z`).getTime() : null;
    return notifications.filter((n) => {
      if (statusFilter !== 'ALL' && n.status !== statusFilter) return false;
      if (fromMs !== null || toMs !== null) {
        if (!n.sentAt) return false;
        const ms = new Date(n.sentAt).getTime();
        if (Number.isNaN(ms)) return false;
        if (fromMs !== null && ms < fromMs) return false;
        if (toMs !== null && ms > toMs) return false;
      }
      if (q) {
        const hay = `${n.subject} ${n.sender} ${n.matchReason || ''} ${n.waMessageId || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, search, statusFilter, fromDate, toDate]);

  const counts = {
    total: notifications.length,
    sentOrDelivered: notifications.filter((n) =>
      ['sent', 'delivered', 'read'].includes(n.status)
    ).length,
    skipped: notifications.filter((n) => n.status === 'skipped').length,
    held: notifications.filter((n) => n.status === 'held').length,
    failed: notifications.filter((n) => n.status === 'failed').length,
  };

  return (
    <div className="space-y-5 min-w-0 w-full">
      <div className="print-only pb-3 mb-2 border-b border-border-hairline">
        <h1 className="text-xl font-bold text-ink">Mail2WhatsApp — Notifications Report</h1>
        <p className="text-xs text-ink-muted">
          Exported {new Date().toLocaleString('en-IN')} · Filter: {statusFilter}
          {fromDate ? ` · From: ${fromDate}` : ''}
          {toDate ? ` · To: ${toDate}` : ''}
        </p>
      </div>

      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-3 border-b border-border-hairline dark:border-[#27272A] min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 text-sm">
            <h1 className="text-xl font-bold tracking-tight text-ink dark:text-[#F4F4F5]">
              Notifications Log
            </h1>
            <span className="text-ink-muted/75">/</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
              {lastCheckedAt ? `Last synced ${formatDateTime(lastCheckedAt)}` : 'Live audit log'}
            </span>
          </div>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
            Audit trail of every WhatsApp alert attempt, message ID, and inline retry action.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onExportCsv && (
            <button
              type="button"
              onClick={() =>
                onExportCsv({
                  status: statusFilter === 'ALL' ? undefined : statusFilter,
                  from: fromDate || undefined,
                  to: toDate || undefined,
                })
              }
              disabled={exportingCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] text-ink dark:text-[#F4F4F5] text-sm font-medium hover:bg-surface-soft dark:hover:bg-[#1C1C21] transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-brand-accent dark:text-[#818CF8]" />
              {exportingCsv ? 'Exporting...' : 'Export CSV'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] text-ink dark:text-[#F4F4F5] text-sm font-medium hover:bg-surface-soft dark:hover:bg-[#1C1C21] transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-ink-muted dark:text-[#A1A1AA]" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={onSendTestAlert}
            disabled={testingAlert}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#14532D] dark:bg-[#121215] border border-[#14532D] dark:border-[#27272A] text-white dark:text-[#F4F4F5] text-sm font-medium hover:bg-[#0F3D22] dark:hover:bg-[#1C1C21] transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Send className="w-4 h-4 text-[#BBF1D2] dark:text-[#10B981]" />
            {testingAlert ? 'Sending...' : 'Send Test Alert'}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh Log
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 min-w-0">
        <div className="min-w-0 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mb-1">Total Records</p>
          <p className="text-xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
            {counts.total}
          </p>
        </div>
        <div className="min-w-0 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mb-1">Sent / Delivered</p>
          <p className="text-xl font-bold tabular-nums text-[#059669] dark:text-[#10B981]">
            {counts.sentOrDelivered}
          </p>
        </div>
        <div className="min-w-0 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mb-1">Held</p>
          <p className="text-xl font-bold tabular-nums text-ink dark:text-[#818CF8]">
            {counts.held}
          </p>
        </div>
        <div className="min-w-0 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mb-1">Skipped</p>
          <p className="text-xl font-bold tabular-nums text-[#D97706] dark:text-[#F59E0B]">
            {counts.skipped}
          </p>
        </div>
        <div className="min-w-0 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mb-1">Failed</p>
          <p className="text-xl font-bold tabular-nums text-[#E11D48] dark:text-[#F43F5E]">
            {counts.failed}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="no-print bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-3 flex flex-col lg:flex-row gap-3 shadow-xs min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-ink-muted/75 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by subject, sender, reason, or wamid..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5] focus:border-brand-accent focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] text-sm bg-white dark:bg-[#18181B] text-ink dark:text-[#F4F4F5]"
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] text-sm bg-white dark:bg-[#18181B] text-ink dark:text-[#F4F4F5]"
          />
          <select
            aria-label="Filter by delivery status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | NotificationStatus)}
            className="px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] text-sm bg-white dark:bg-[#18181B] text-ink dark:text-[#F4F4F5]"
          >
            <option value="ALL">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="sent">Sent</option>
            <option value="delivered">Delivered</option>
            <option value="read">Read</option>
            <option value="held">Held (Quiet Hours)</option>
            <option value="skipped">Skipped</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl overflow-hidden shadow-xs w-full min-w-0">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Bell className="w-9 h-9 text-ink-muted/75 mx-auto mb-2.5" />
            <p className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
              No notifications yet
            </p>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-1">
              Click any notification row once processed to inspect the WhatsApp Alert Preview.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA]">
                  <th className="py-3 px-4">Email Subject</th>
                  <th className="py-3 px-4">Recipient Number</th>
                  <th className="py-3 px-4">Message ID</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline dark:divide-[#27272A] text-sm">
                {filtered.map((item) => {
                  const isSpam =
                    item.status === 'skipped' && /^spam\b/i.test(item.matchReason || '');
                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelected(item)}
                      className={`cursor-pointer hover:bg-surface-soft dark:hover:bg-[#18181B] transition-colors ${
                        selected?.id === item.id ? 'bg-brand-tint/60 dark:bg-[#1E1B4B]/40' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 max-w-[300px]">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-ink dark:text-[#F4F4F5] truncate">
                            {item.subject}
                          </p>
                          {item.matchedRole && (
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]">
                              {item.matchedRole}
                            </span>
                          )}
                          {item.urgency && (
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${
                                item.urgency === 'HIGH'
                                  ? 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                                  : item.urgency === 'MEDIUM'
                                  ? 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
                                  : 'bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8]'
                              }`}
                            >
                              {item.urgency}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-ink-muted dark:text-[#A1A1AA] truncate">
                          {item.sender}
                        </p>
                        {item.summary && (
                          <p className="text-xs text-ink-muted dark:text-[#D4D4D8] truncate mt-0.5">
                            {item.summary}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                        {recipientNumber || '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-ink-muted dark:text-[#A1A1AA] max-w-[190px] truncate">
                        {item.waMessageId || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill status={item.status} isSpam={isSpam} />
                          {item.deliveryChannel && (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide ${
                                item.deliveryChannel === 'telegram'
                                  ? 'bg-info-bg dark:bg-[#0C4A6E] text-info-ink dark:text-[#BAE6FD]'
                                  : 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                              }`}
                            >
                              {item.deliveryChannel}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                        {formatDateTime(item.sentAt)}
                      </td>
                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.status === 'failed' ? (
                          <button
                            type="button"
                            onClick={() => onRetry(item.id)}
                            disabled={retryingId === item.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border-hairline dark:border-[#27272A] text-xs font-medium text-ink dark:text-[#818CF8] hover:bg-brand-tint dark:hover:bg-[#1E1B4B] transition-colors disabled:opacity-60"
                          >
                            <RotateCcw
                              className={`w-3.5 h-3.5 ${retryingId === item.id ? 'animate-spin' : ''}`}
                            />
                            {retryingId === item.id ? 'Retrying...' : 'Retry'}
                          </button>
                        ) : (
                          <span className="text-xs text-ink-muted/75">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delivery History (Twilio Logs) */}
      <div className="no-print bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl overflow-hidden shadow-xs w-full min-w-0">
        <div className="px-4 py-3 border-b border-border-hairline dark:border-[#27272A] flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
              Twilio Delivery History
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
              Every WhatsApp send attempt recorded in deliveryLogs.json with SID and error fallback.
            </p>
          </div>
          <span className="text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums shrink-0">
            {deliveryLogs.length} {deliveryLogs.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
        {deliveryLogs.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-ink-muted dark:text-[#A1A1AA]">
            No Twilio delivery attempts logged yet. Run Check Emails to record attempts.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] text-[11px] font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA]">
                  <th className="py-2.5 px-4">Subject</th>
                  <th className="py-2.5 px-4">Sender</th>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Twilio SID</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline dark:divide-[#27272A] text-xs">
                {deliveryLogs.slice(0, 20).map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-surface-soft dark:hover:bg-[#18181B] transition-colors"
                  >
                    <td className="py-3 px-4 max-w-[260px]">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-ink dark:text-[#F4F4F5] truncate">
                          {log.emailSubject}
                        </span>
                        {log.priority && (
                          <span
                            className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              log.priority === 'HIGH'
                                ? 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                                : log.priority === 'MEDIUM'
                                ? 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
                                : 'bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8]'
                            }`}
                          >
                            {log.priority}
                          </span>
                        )}
                      </div>
                      {log.errorMessage && (
                        <p className="text-[11px] text-[#E11D48] dark:text-[#FDA4AF] truncate mt-0.5">
                          {log.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-ink-muted dark:text-[#A1A1AA] max-w-[180px] truncate">
                      {log.sender}
                    </td>
                    <td className="py-3 px-4 text-ink-muted dark:text-[#A1A1AA] tabular-nums whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                          log.status === 'sent' || log.status === 'delivered'
                            ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                            : log.status === 'preview_only'
                            ? 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
                            : 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                        }`}
                      >
                        {log.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-ink-muted dark:text-[#A1A1AA] max-w-[160px] truncate">
                      {log.twilioSid || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {(log.status === 'failed' || log.status === 'preview_only') &&
                      onRetryDeliveryLog ? (
                        <button
                          type="button"
                          onClick={() => onRetryDeliveryLog(log.id)}
                          disabled={retryingLogId === log.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border-hairline dark:border-[#27272A] text-xs font-medium text-ink dark:text-[#818CF8] hover:bg-brand-tint dark:hover:bg-[#1E1B4B] disabled:opacity-60"
                        >
                          <RotateCcw
                            className={`w-3 h-3 ${retryingLogId === log.id ? 'animate-spin' : ''}`}
                          />
                          {retryingLogId === log.id ? 'Retrying...' : 'Retry'}
                        </button>
                      ) : (
                        <span className="text-ink-muted/75">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
