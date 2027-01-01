import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import { BarChart3, CheckCircle2, ShieldAlert, Send, FileText, Download, Printer } from 'lucide-react';
import type { AppView, NotificationRecord, NotificationStatus } from '../types/app';

interface AnalyticsViewProps {
  notifications: NotificationRecord[];
  exportingCsv?: boolean;
  onExportCsv?: (params?: { status?: NotificationStatus; from?: string; to?: string }) => void;
  onNavigate?: (view: AppView) => void;
}

const COLORS: Record<string, string> = {
  Preferred: '#16A34A', // Green
  Pending: '#0EA5E9',   // Sky blue
  Held: '#38BDF8',      // Light sky blue
  Spam: '#DC2626',      // Red
  Skipped: '#7C3AED',   // Purple
  Failed: '#B91C1C',    // Deep red
};

export function AnalyticsView({
  notifications,
  exportingCsv = false,
  onExportCsv,
  onNavigate,
}: AnalyticsViewProps) {
  const sentCount = notifications.filter((n) =>
    ['sent', 'delivered', 'read'].includes(n.status)
  ).length;
  const pendingCount = notifications.filter((n) => n.status === 'pending').length;
  const spamBlockedCount = notifications.filter(
    (n) => n.status === 'skipped' && /^spam\b/i.test(n.matchReason || '')
  ).length;
  const otherSkippedCount = notifications.filter(
    (n) => n.status === 'skipped' && !/^spam\b/i.test(n.matchReason || '')
  ).length;
  const heldCount = notifications.filter((n) => n.status === 'held').length;
  const failedCount = notifications.filter((n) => n.status === 'failed').length;

  const breakdown = useMemo(
    () => [
      { name: 'Preferred', value: sentCount, color: COLORS.Preferred, fill: COLORS.Preferred },
      { name: 'Pending', value: pendingCount, color: COLORS.Pending, fill: COLORS.Pending },
      { name: 'Held', value: heldCount, color: COLORS.Held, fill: COLORS.Held },
      { name: 'Spam', value: spamBlockedCount, color: COLORS.Spam, fill: COLORS.Spam },
      { name: 'Skipped', value: otherSkippedCount, color: COLORS.Skipped, fill: COLORS.Skipped },
      { name: 'Failed', value: failedCount, color: COLORS.Failed, fill: COLORS.Failed },
    ],
    [sentCount, pendingCount, heldCount, spamBlockedCount, otherSkippedCount, failedCount]
  );

  const nonZeroBreakdown = useMemo(
    () => breakdown.filter((b) => b.value > 0),
    [breakdown]
  );

  const dailyAlerts = useMemo(() => {
    const days: Array<{ key: string; label: string; count: number }> = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      days.push({
        key,
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        count: 0,
      });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const n of notifications) {
      if (!['sent', 'delivered', 'read'].includes(n.status) || !n.sentAt) continue;
      const d = new Date(n.sentAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const bucket = dayMap.get(key);
      if (bucket) bucket.count += 1;
    }
    return days;
  }, [notifications]);

  const attemptedCount = sentCount + failedCount;
  const deliveryRate =
    attemptedCount > 0 ? `${Math.round((sentCount / attemptedCount) * 1000) / 10}%` : '—';
  const alertRate =
    notifications.length > 0 ? `${Math.round((sentCount / notifications.length) * 100)}%` : '0%';
  const skipRate =
    notifications.length > 0
      ? `${Math.round((otherSkippedCount / notifications.length) * 100)}%`
      : '0%';

  if (notifications.length === 0) {
    return (
      <div className="space-y-5">
        <div className="pb-3 border-b border-border-hairline dark:border-[#27272A]">
          <h1 className="text-xl font-bold tracking-tight text-ink dark:text-[#F4F4F5]">
            Analytics
          </h1>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
            WhatsApp delivery reliability and smart spam filtering accuracy.
          </p>
        </div>
        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl py-16 px-6 text-center shadow-xs">
          <BarChart3 className="w-10 h-10 text-ink-muted/75 mx-auto mb-3" />
          <p className="text-base font-semibold text-ink dark:text-[#F4F4F5] mb-1">
            No data to visualize yet
          </p>
          <p className="text-sm text-ink-muted dark:text-[#A1A1AA] max-w-md mx-auto">
            Click Check Emails Now on the Dashboard to process emails and view analytics.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 min-w-0 w-full">
      <div className="print-only pb-3 mb-2 border-b border-border-hairline">
        <h1 className="text-xl font-bold text-ink">Mail2WhatsApp — Analytics Report</h1>
        <p className="text-xs text-ink-muted">Generated {new Date().toLocaleString('en-IN')}</p>
      </div>

      <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border-hairline dark:border-[#27272A]">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-ink dark:text-[#F4F4F5]">
            Analytics
          </h1>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
            WhatsApp delivery reliability and smart spam filtering metrics from MySQL notifications.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onExportCsv && (
            <button
              type="button"
              onClick={() => onExportCsv()}
              disabled={exportingCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#121215] text-xs font-medium text-ink dark:text-[#F4F4F5] hover:bg-surface-soft dark:hover:bg-[#1C1C21] disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-brand-accent" />
              {exportingCsv ? 'Exporting...' : 'Export CSV'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#121215] text-xs font-medium text-ink dark:text-[#F4F4F5] hover:bg-surface-soft dark:hover:bg-[#1C1C21]"
          >
            <Printer className="w-4 h-4 text-ink-muted dark:text-[#A1A1AA]" />
            Print / PDF
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#121215] text-xs font-medium text-ink dark:text-[#F4F4F5] hover:bg-surface-soft dark:hover:bg-[#1C1C21]"
            >
              <FileText className="w-4 h-4 text-brand-accent" />
              Inspect Raw Logs
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">Delivery Rate</p>
            <CheckCircle2 className="w-4 h-4 text-[#059669]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <p className="text-2xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
              {deliveryRate}
            </p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]">
              {sentCount}/{attemptedCount || 0}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">Alert Share</p>
            <Send className="w-4 h-4 text-brand-accent" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <p className="text-2xl font-bold tabular-nums text-ink dark:text-[#818CF8]">
              {alertRate}
            </p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]">
              Preferred
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">Skipped Share</p>
            <BarChart3 className="w-4 h-4 text-[#D97706]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <p className="text-2xl font-bold tabular-nums text-[#D97706] dark:text-[#F59E0B]">
              {skipRate}
            </p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A] tabular-nums">
              {otherSkippedCount}/{notifications.length} skipped
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">Spam Blocked</p>
            <ShieldAlert className="w-4 h-4 text-[#E11D48]" />
          </div>
          <div className="mt-3 flex items-end justify-between gap-2">
            <p className="text-2xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
              {spamBlockedCount}
            </p>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8] tabular-nums">
              {notifications.length} scanned
            </span>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
        <div className="min-w-0 lg:col-span-6 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5] mb-0.5">
            Email Classification Breakdown
          </h2>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mb-4">
            All {notifications.length} scanned emails by status (Preferred, Pending, Held, Spam, Skipped, Failed)
          </p>
          <div className="min-h-[220px] w-full flex flex-col sm:flex-row items-center gap-6">
            <div className="relative h-[200px] w-[200px] shrink-0 mx-auto flex items-center justify-center">
              <PieChart width={200} height={200}>
                <Pie
                  data={nonZeroBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx={100}
                  cy={100}
                  innerRadius={60}
                  outerRadius={86}
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={nonZeroBreakdown.length > 1 ? 3 : 0}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {nonZeroBreakdown.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} stroke="#FFFFFF" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #3F3F46',
                    backgroundColor: '#18181B',
                    color: '#F4F4F5',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#F4F4F5' }}
                />
              </PieChart>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
                  {notifications.length}
                </span>
                <span className="text-[11px] text-ink-muted dark:text-[#A1A1AA]">Scanned</span>
              </div>
            </div>
            <div className="space-y-2.5 text-xs flex-1 min-w-0 w-full">
              {breakdown.map((b) => {
                const pct =
                  notifications.length > 0 ? Math.round((b.value / notifications.length) * 100) : 0;
                return (
                  <div key={b.name} className="flex items-center justify-between gap-4">
                    <span className="inline-flex items-center gap-2 text-ink-secondary dark:text-[#D4D4D8]">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                      {b.name}
                    </span>
                    <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5] shrink-0">
                      {b.value} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="min-w-0 lg:col-span-6 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5] mb-0.5">
                Daily WhatsApp Alerts Sent
              </h2>
              <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                Delivered priority alerts over the last 7 days
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7] tabular-nums">
              {sentCount} total
            </span>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyAlerts} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#6B4C3B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#6B4C3B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Bar dataKey="count" fill="#84A282" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
