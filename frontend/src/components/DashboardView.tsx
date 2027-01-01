import { useMemo, useState } from 'react';
import {
  RefreshCw,
  Send,
  Mail,
  CheckCircle2,
  Clock,
  ShieldAlert,
  AlertTriangle,
  MessageSquare,
  Circle,
  Sparkles,
  Settings,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Legend,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AnalyticsSummary,
  AppView,
  DashboardSummary,
  HealthStatus,
  NotificationRecord,
  UserProfile,
  WhatsAppStatus,
  WhatsAppWebStatus,
} from '../types/app';
import { StatusPill } from './StatusPill';
import { WhatsAppPreviewDrawer } from './WhatsAppPreviewDrawer';

interface DashboardViewProps {
  section?: 'overview' | 'details';
  user: UserProfile;
  summary: DashboardSummary | null;
  analytics?: AnalyticsSummary | null;
  notifications: NotificationRecord[];
  health: HealthStatus | null;
  whatsappStatus?: WhatsAppStatus | null;
  waWebStatus?: WhatsAppWebStatus | null;
  autoCheckEnabled?: boolean;
  autoCheckCountdownSec?: number;
  lastCheckedAt: string | null;
  checking: boolean;
  testingAlert: boolean;
  testAlertOutcome?: 'idle' | 'success' | 'error';
  retryingId: number | null;
  onToggleAutoCheck?: (enabled: boolean) => void;
  onCheckEmails: () => void;
  onSendTestAlert: () => void;
  onRetry: (notificationId: number) => void;
  onNavigate: (view: AppView) => void;
}

function isSpamItem(item: NotificationRecord): boolean {
  return item.status === 'skipped' && /^spam\b/i.test(item.matchReason || '');
}

function isSentAlert(item: NotificationRecord): boolean {
  return item.status === 'sent' || item.status === 'delivered' || item.status === 'read';
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function getSenderInitials(sender: string): string {
  const clean = sender.replace(/<.*>/, '').trim() || sender;
  const parts = clean.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function DashboardView({
  section = 'overview',
  user,
  summary,
  analytics = null,
  notifications,
  health,
  whatsappStatus = null,
  waWebStatus = null,
  autoCheckEnabled = false,
  autoCheckCountdownSec = 60,
  lastCheckedAt,
  checking,
  testingAlert,
  testAlertOutcome = 'idle',
  retryingId,
  onToggleAutoCheck,
  onCheckEmails,
  onSendTestAlert,
  onRetry,
  onNavigate,
}: DashboardViewProps) {
  const [feedFilter, setFeedFilter] = useState<'all' | 'important' | 'spam'>('all');
  const [selectedNotification, setSelectedNotification] = useState<NotificationRecord | null>(null);
  const dashboardTab = section;

  const counts = summary?.summary || {
    total: 0,
    pending: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    skipped: 0,
    held: 0,
  };

  const sentTotal = counts.sent + counts.delivered + counts.read;
  const heldCount = counts.held ?? 0;
  const isOver100 = counts.total > 100;
  const spamCount = notifications.filter(isSpamItem).length;
  const skippedCount = notifications.filter(
    (item) => item.status === 'skipped' && !isSpamItem(item)
  ).length;

  const hasWhatsappNumber = Boolean(user.whatsappNumber && user.whatsappNumber.trim().length > 0);
  const gmailConnected = Boolean(summary?.gmailConnected);
  const prefSenderCount = summary?.preferences.preferredSenders.length ?? 0;
  const priorityKeywordCount = summary?.preferences.priorityKeywords.length ?? 0;
  const spamKeywordCount = summary?.preferences.spamKeywords.length ?? 0;
  const hasPreferences =
    prefSenderCount > 0 || priorityKeywordCount > 0 || spamKeywordCount > 0;

  const checklistItems = [
    {
      id: 'whatsapp',
      label: 'Add your WhatsApp number',
      done: hasWhatsappNumber,
      detail: hasWhatsappNumber ? 'WhatsApp configured' : 'Required for WhatsApp Cloud API delivery',
    },
    {
      id: 'gmail',
      label: 'Connect your Gmail account',
      done: gmailConnected,
      detail: gmailConnected ? 'OAuth read-only connected' : 'Authorize Gmail inbox access',
    },
    {
      id: 'preferences',
      label: 'Add filter preferences',
      done: hasPreferences,
      detail: hasPreferences
        ? `${prefSenderCount} senders · ${priorityKeywordCount} priority · ${spamKeywordCount} spam`
        : 'Add preferred senders or priority keywords',
    },
  ];
  const completedSteps = checklistItems.filter((s) => s.done).length;
  const showChecklist = summary !== null && completedSteps < checklistItems.length;

  const latestSentAt = useMemo(() => {
    let latestMs = -1;
    let latestIso: string | null = null;
    for (const item of notifications) {
      if (!isSentAlert(item) || !item.sentAt) continue;
      const ms = new Date(item.sentAt).getTime();
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = item.sentAt;
      }
    }
    return latestIso;
  }, [notifications]);

  // Donut breakdown using real counts
  const donutData = [
    { name: 'Delivered', value: counts.delivered + counts.sent, color: '#16A34A' },
    { name: 'Read', value: counts.read, color: '#0EA5E9' },
    { name: 'Spam Blocked', value: spamCount, color: '#DC2626' },
    { name: 'Skipped', value: skippedCount, color: '#7C3AED' },
    { name: 'Held', value: heldCount, color: '#38BDF8' },
    { name: 'Failed', value: counts.failed, color: '#B91C1C' },
  ].filter((d) => d.value > 0);

  // 7-day trend computed from real sentAt timestamps
  const trendData = useMemo(() => {
    const days: Array<{ key: string; label: string; sent: number; failed: number }> = [];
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
        sent: 0,
        failed: 0,
      });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const item of notifications) {
      if (!item.sentAt) continue;
      const d = new Date(item.sentAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const bucket = dayMap.get(key);
      if (!bucket) continue;
      if (isSentAlert(item)) bucket.sent += 1;
      if (item.status === 'failed') bucket.failed += 1;
    }
    return days;
  }, [notifications]);

  // Filter tags count derived directly from real notifications matchReason
  const matchedTags = useMemo(() => {
    const map = new Map<string, { label: string; kind: 'Priority' | 'Blocked' | 'Skipped'; count: number }>();
    for (const n of notifications) {
      if (!n.matchReason) continue;
      const reason = n.matchReason.trim();
      if (!reason) continue;
      const isSpam = isSpamItem(n);
      const kind: 'Priority' | 'Blocked' | 'Skipped' = isSpam
        ? 'Blocked'
        : isSentAlert(n)
        ? 'Priority'
        : 'Skipped';
      const existing = map.get(reason);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(reason, { label: reason, kind, count: 1 });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [notifications]);

  const maxTagCount = matchedTags.reduce((acc, t) => Math.max(acc, t.count), 1);

  const feedItems = useMemo(() => {
    return notifications
      .filter((n) => {
        if (feedFilter === 'important') return isSentAlert(n);
        if (feedFilter === 'spam') return n.status === 'skipped';
        return true;
      })
      .slice(0, 5);
  }, [notifications, feedFilter]);

  const matchPct = counts.total > 0 ? Math.round((sentTotal / counts.total) * 100) : 0;
  const spamPct = counts.total > 0 ? Math.round((spamCount / counts.total) * 100) : 0;
  const isAllEmpty = summary !== null && counts.total === 0 && notifications.length === 0;

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb Status Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border-hairline dark:border-[#27272A]">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted dark:text-[#A1A1AA]">
          <span className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
            {dashboardTab === 'details' ? 'Detailed Results' : 'Overview'}
          </span>
          <span>/</span>
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                health?.status === 'ok' ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#E11D48]'
              }`}
            />
            {lastCheckedAt ? `Checked ${formatDateTime(lastCheckedAt)}` : 'Not checked in this session'}
          </span>
          {latestSentAt && (
            <span className="hidden sm:inline tabular-nums">
              · Last alert sent: {formatDateTime(latestSentAt)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {waWebStatus && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                waWebStatus.status === 'connected'
                  ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                  : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted dark:text-[#D4D4D8]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  waWebStatus.status === 'connected' ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#94A3B8]'
                }`}
              />
              {waWebStatus.status === 'connected' ? 'WhatsApp Connected' : 'WhatsApp Not Linked'}
            </button>
          )}
          {whatsappStatus && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                whatsappStatus.configured
                  ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                  : 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  whatsappStatus.configured ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#E11D48]'
                }`}
              />
              {whatsappStatus.configured
                ? `Twilio Sandbox: Connected · ${
                    whatsappStatus.mode === 'template_mode' ? 'Template Mode' : 'Sandbox Body'
                  }`
                : 'Twilio Sandbox: Not Configured'}
            </span>
          )}
          {onToggleAutoCheck && (
            <button
              type="button"
              role="switch"
              aria-checked={autoCheckEnabled}
              onClick={() => onToggleAutoCheck(!autoCheckEnabled)}
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${
                autoCheckEnabled
                  ? 'bg-[#DBEAFE] dark:bg-[#1E1B4B] border-[#93C5FD] dark:border-[#4338CA] text-[#1E40AF] dark:text-[#C7D2FE]'
                  : 'bg-white dark:bg-[#121215] border-border-hairline dark:border-[#27272A] text-ink-muted dark:text-[#A1A1AA]'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  autoCheckEnabled ? 'bg-[#2563EB] animate-pulse' : 'bg-[#94A3B8]'
                }`}
              />
              <span>Auto-check every 60s</span>
              {autoCheckEnabled && (
                <span className="tabular-nums opacity-80">({autoCheckCountdownSec}s)</span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
              gmailConnected
                ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                : 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                gmailConnected ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#D97706]'
              }`}
            />
            {gmailConnected ? 'Gmail Connected' : 'Gmail Not Connected'}
          </button>

          {(!waWebStatus || waWebStatus.status !== 'connected') && (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                hasWhatsappNumber
                  ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                  : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted dark:text-[#D4D4D8]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  hasWhatsappNumber ? 'bg-[#059669] dark:bg-[#10B981]' : 'bg-[#94A3B8]'
                }`}
              />
              {hasWhatsappNumber ? 'WhatsApp' : 'WhatsApp Not Set'}
            </button>
          )}
        </div>
      </div>

      {/* Greeting Action Card */}
      {dashboardTab === 'overview' && (
      <>
      <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink dark:text-[#F4F4F5]">
              {getGreeting()}, {user.name.split(' ')[0]}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                gmailConnected
                  ? 'bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]'
                  : 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  gmailConnected ? 'bg-brand dark:bg-[#6366F1]' : 'bg-[#D97706]'
                }`}
              />
              {gmailConnected ? 'Smart Filter Ready' : 'Setup Needed'}
            </span>
          </div>
          <p className="text-sm text-ink-muted dark:text-[#A1A1AA] mt-1">
            Smart filter scans <span className="font-mono text-xs">{user.email}</span> and routes priority alerts to WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onCheckEmails}
            disabled={checking}
            className="m2w-btn-motion inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover dark:hover:bg-[#4F46E5] whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking Emails...' : 'Check Emails Now'}
          </button>
          <button
            type="button"
            onClick={onSendTestAlert}
            disabled={testingAlert}
            className={`m2w-btn-motion inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#14532D] dark:bg-[#10B981] text-white dark:text-[#022C22] text-sm font-medium hover:bg-[#0F3D22] dark:hover:bg-[#059669] whitespace-nowrap disabled:opacity-60 ${
              testAlertOutcome === 'error' ? 'm2w-btn-shake' : ''
            }`}
          >
            {testAlertOutcome === 'success' && !testingAlert ? (
              <CheckCircle2 className="w-4 h-4 m2w-check-pop" />
            ) : (
              <Send className={`w-4 h-4 ${testingAlert ? 'm2w-plane-fly' : ''}`} />
            )}
            {testingAlert
              ? 'Sending...'
              : testAlertOutcome === 'success'
              ? 'Test Sent!'
              : 'Send Test Alert'}
          </button>
        </div>
      </div>

      {/* Getting Started Checklist (auto-hides when all 3 steps are configured) */}
      {showChecklist && (
        <section className="bg-white dark:bg-[#121215] border border-accent-aqua dark:border-[#312E81] rounded-xl p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                Getting started checklist
              </h2>
              <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                Complete these steps to start receiving live WhatsApp alerts.
              </p>
            </div>
            <span className="self-start sm:self-auto px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE] tabular-nums">
              {completedSteps} of {checklistItems.length} complete
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {checklistItems.map((step) => (
              <button
                key={step.id}
                type="button"
                onClick={() => onNavigate('settings')}
                className={`text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                  step.done
                    ? 'bg-success-bg dark:bg-[#052E16]/50 border-success-alt dark:border-[#047857]'
                    : 'bg-surface-soft dark:bg-[#18181B] border-border-hairline dark:border-[#27272A] hover:border-brand-accent dark:hover:border-[#6366F1]'
                }`}
              >
                {step.done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#10B981] shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-4 h-4 text-brand-accent dark:text-[#6366F1] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p
                    className={`text-xs font-semibold ${
                      step.done
                        ? 'text-success-ink dark:text-[#6EE7B7] line-through'
                        : 'text-ink dark:text-[#F4F4F5]'
                    }`}
                  >
                    {step.label}
                  </p>
                  <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] mt-0.5 truncate">
                    {step.detail}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Top 4 KPI Icon Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="m2w-card-hover bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-ink-muted dark:text-[#A1A1AA]">
                Total Emails Fetched
              </p>
              <p className="text-xs text-ink-muted dark:text-[#71717A] mt-0.5">Inbox scan</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#818CF8] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <span className="text-2xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
              {counts.total}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]">
              Synced
            </span>
          </div>
        </div>

        <div className="m2w-card-hover bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-ink-muted dark:text-[#A1A1AA]">
                Preferred Alerts Sent
              </p>
              <p className="text-xs text-ink-muted dark:text-[#71717A] mt-0.5">Sent &amp; forwarded</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-success-bg dark:bg-[#052E16] text-[#059669] dark:text-[#10B981] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <span className="text-2xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
              {sentTotal}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7] tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[#059669] dark:bg-[#10B981]" />
              {matchPct}% match
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-ink-muted dark:text-[#A1A1AA]">
                Pending Alerts
              </p>
              <p className="text-xs text-ink-muted dark:text-[#71717A] mt-0.5">Queued / Skipped</p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-warning-bg dark:bg-[#451A03] text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <span className="text-2xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
              {counts.pending}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A] tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
              {heldCount} held · {skippedCount} skipped
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-ink-muted dark:text-[#A1A1AA]">
                Spam Blocked
              </p>
              <p className="text-xs text-ink-muted dark:text-[#71717A] mt-0.5">
                {isOver100 ? 'Recent 100 emails' : 'Auto-ignored'}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-danger-alt dark:bg-[#4C0519] text-[#E11D48] dark:text-[#F43F5E] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-4 flex items-end justify-between gap-2">
            <span className="text-2xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
              {spamCount}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3] tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48]" />
              {isOver100 ? 'Recent 100' : `${spamPct}%`}
            </span>
          </div>
        </div>
      </div>

      {/* Channel Statistics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#818CF8] flex items-center justify-center">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                  Email &amp; Inbox Statistics
                </h2>
                <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                  Gmail OAuth ingestion &amp; classification
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="text-xs font-medium text-brand-accent dark:text-[#818CF8] hover:underline shrink-0"
            >
              Inspect inbox
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA]">Total Fetched</p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {counts.total}
              </p>
            </div>
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                Forwarded
              </p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {sentTotal}
              </p>
            </div>
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                Skipped
              </p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {skippedCount}
              </p>
            </div>
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48]" />
                Spam
              </p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {spamCount}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-success-bg dark:bg-[#052E16] text-[#059669] dark:text-[#10B981] flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                  WhatsApp Alert Statistics
                </h2>
                <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                  Outbound delivery pipeline status
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-medium text-brand-accent dark:text-[#818CF8] hover:underline shrink-0"
            >
              Delivery log
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA]">Total Queued</p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {sentTotal + counts.pending + counts.failed}
              </p>
            </div>
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                Sent / Read
              </p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {sentTotal}
              </p>
            </div>
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                Pending
              </p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {counts.pending}
              </p>
            </div>
            <div className="rounded-lg bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] p-3">
              <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E11D48]" />
                Failed
              </p>
              <p className="text-base font-bold tabular-nums text-ink dark:text-[#F4F4F5] mt-1">
                {counts.failed}
              </p>
            </div>
          </div>
        </div>
      </div>

      </>
      )}

      {dashboardTab === 'details' && (
        <>
      {isAllEmpty ? (
        <div className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-8 sm:p-10 text-center shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#818CF8] flex items-center justify-center mx-auto mb-3.5">
            <Sparkles className="w-6 h-6" />
          </div>
          <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5]">
            No email notifications yet
          </h2>
          <p className="text-sm text-ink-muted dark:text-[#A1A1AA] max-w-md mx-auto mt-1">
            Connect Gmail and configure your filter preferences, then click Check Emails Now to scan your inbox.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onCheckEmails}
              disabled={checking}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand text-brand-fg text-sm font-medium hover:bg-brand-hover transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
              Check Emails Now
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm font-medium text-ink dark:text-[#F4F4F5] hover:bg-surface-muted dark:hover:bg-[#27272A]"
            >
              <Settings className="w-4 h-4 text-brand-accent" />
              Review Settings
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Donut Breakdown + 7-Day Area Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                    Message Breakdown
                  </h2>
                  <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                    Classification &amp; delivery distribution
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-border-hairline dark:border-[#27272A] text-ink-muted dark:text-[#A1A1AA]">
                  {isOver100 ? 'All + Recent 100' : 'All records'}
                </span>
              </div>

              <div className="relative h-44 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={54}
                      outerRadius={76}
                      paddingAngle={2}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="#FFFFFF" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E5E7EB',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {counts.total}
                  </span>
                  <span className="text-[11px] text-ink-muted dark:text-[#A1A1AA]">
                    Total Messages
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 mt-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A1A1AA]">
                    <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                    Sent / Delivered
                  </span>
                  <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {counts.delivered + counts.sent}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A1A1AA]">
                    <span className="w-2 h-2 rounded-full bg-[#DC2626]" />
                    Spam Blocked
                  </span>
                  <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {spamCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A1A1AA]">
                    <span className="w-2 h-2 rounded-full bg-[#0EA5E9]" />
                    Read
                  </span>
                  <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {counts.read}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A1A1AA]">
                    <span className="w-2 h-2 rounded-full bg-[#7C3AED]" />
                    Skipped
                  </span>
                  <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {skippedCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A1A1AA]">
                    <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                    Held (Quiet Hours)
                  </span>
                  <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {heldCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted dark:text-[#A1A1AA]">
                    <span className="w-2 h-2 rounded-full bg-[#B91C1C]" />
                    Failed
                  </span>
                  <span className="font-semibold tabular-nums text-ink dark:text-[#F4F4F5]">
                    {counts.failed}
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                    7-Day WhatsApp Alert Trend
                  </h2>
                  <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                    Sent alerts vs. delivery failures by recorded date
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-ink-muted dark:text-[#A1A1AA]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#84A282]" />
                    Sent WhatsApp
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#FF9D9D]" />
                    Failed
                  </span>
                </div>
              </div>

              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 8, right: 10, left: -24, bottom: 0 }}>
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
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E5E7EB',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="sent"
                      stroke="#84A282"
                      strokeWidth={2}
                      fill="#84A282"
                      fillOpacity={0.14}
                    />
                    <Area
                      type="monotone"
                      dataKey="failed"
                      stroke="#E11D48"
                      strokeWidth={2}
                      fill="#E11D48"
                      fillOpacity={0.12}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="pt-3 mt-3 border-t border-border-hairline dark:border-[#27272A] flex items-center justify-between text-xs text-ink-muted dark:text-[#A1A1AA]">
                <span>Derived from stored notification timestamps</span>
                <button
                  type="button"
                  onClick={() => onNavigate('analytics')}
                  className="font-medium text-brand-accent dark:text-[#818CF8] hover:underline"
                >
                  View full analytics
                </button>
              </div>
            </div>
          </div>

          {/* Analytics & Metrics (Daily/Weekly Bar Chart + Priority Breakdown Donut) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                    Analytics &amp; Metrics — Daily / Weekly Activity
                  </h2>
                  <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                    Emails Scanned vs. Spam Blocked vs. WhatsApp Alerts Sent
                  </p>
                </div>
                {analytics && (
                  <span className="text-xs text-ink-muted dark:text-[#A1A1AA] tabular-nums">
                    {analytics.totals.totalScanned} scanned · {analytics.totals.totalAlertsSent} sent
                  </span>
                )}
              </div>

              {!analytics || analytics.daily.length === 0 ? (
                <div className="h-52 flex items-center justify-center text-xs text-ink-muted dark:text-[#A1A1AA] border border-dashed border-border-hairline dark:border-[#27272A] rounded-lg">
                  No delivery or scan logs recorded yet. Check emails to populate analytics.
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analytics.daily}
                      margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="date"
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
                      <Tooltip
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E5E7EB',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="emailsScanned"
                        name="Emails Scanned"
                        fill="#EE7022"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="spamBlocked"
                        name="Spam Blocked"
                        fill="#E11D48"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="alertsSent"
                        name="WhatsApp Alerts Sent"
                        fill="#84A282"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                  Priority Breakdown
                </h2>
                <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                  Distribution of HIGH, MEDIUM, and LOW priority alerts
                </p>
              </div>

              {(() => {
                const pb = analytics?.priorityBreakdown || { HIGH: 0, MEDIUM: 0, LOW: 0 };
                const totalP = pb.HIGH + pb.MEDIUM + pb.LOW;
                const pct = (val: number) => (totalP > 0 ? Math.round((val / totalP) * 100) : 0);
                const priorityPie = [
                  { name: 'HIGH', value: pb.HIGH, color: '#E11D48' },
                  { name: 'MEDIUM', value: pb.MEDIUM, color: '#D97706' },
                  { name: 'LOW', value: pb.LOW, color: '#0EA5E9' },
                ].filter((d) => d.value > 0);

                return totalP === 0 ? (
                  <div className="h-44 flex items-center justify-center text-xs text-ink-muted dark:text-[#A1A1AA] border border-dashed border-border-hairline dark:border-[#27272A] rounded-lg">
                    No priority-tagged alerts yet.
                  </div>
                ) : (
                  <>
                    <div className="h-40 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={priorityPie}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={44}
                            outerRadius={66}
                            paddingAngle={3}
                            stroke="none"
                          >
                            {priorityPie.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              borderRadius: '10px',
                              border: '1px solid #E5E7EB',
                              fontSize: '12px',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 text-xs">
                      <div className="rounded-lg px-2.5 py-1.5 bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3] text-center">
                        <p className="font-semibold">HIGH</p>
                        <p className="tabular-nums font-bold">
                          {pb.HIGH} ({pct(pb.HIGH)}%)
                        </p>
                      </div>
                      <div className="rounded-lg px-2.5 py-1.5 bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A] text-center">
                        <p className="font-semibold">MEDIUM</p>
                        <p className="tabular-nums font-bold">
                          {pb.MEDIUM} ({pct(pb.MEDIUM)}%)
                        </p>
                      </div>
                      <div className="rounded-lg px-2.5 py-1.5 bg-[#ECFEFF] dark:bg-[#083344] text-[#0E7490] dark:text-[#A5F3FC] text-center">
                        <p className="font-semibold">LOW</p>
                        <p className="tabular-nums font-bold">
                          {pb.LOW} ({pct(pb.LOW)}%)
                        </p>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Bottom Row: Recent Emails & Alerts + Most Matched Filter Tags */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                    Recent Emails &amp; Alerts
                  </h2>
                  <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                    Click any row to open the WhatsApp Message-Preview Drawer
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-border-hairline dark:border-[#27272A] p-0.5 bg-surface-soft dark:bg-[#18181B]">
                  {(['all', 'important', 'spam'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFeedFilter(tab)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                        feedFilter === tab
                          ? 'bg-white dark:bg-[#27272A] text-ink dark:text-[#F4F4F5] shadow-xs'
                          : 'text-ink-muted dark:text-[#A1A1AA] hover:text-ink dark:hover:text-[#F4F4F5]'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {feedItems.length === 0 ? (
                <p className="text-xs text-ink-muted dark:text-[#A1A1AA] py-8 text-center">
                  No matching messages in this filter.
                </p>
              ) : (
                <div className="divide-y divide-border-hairline dark:divide-[#27272A]">
                  {feedItems.map((item) => {
                    const spam = isSpamItem(item);
                    const important = isSentAlert(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedNotification(item)}
                        className="w-full text-left py-3 flex items-center justify-between gap-3 hover:bg-surface-soft dark:hover:bg-[#18181B] px-2 -mx-2 rounded-lg transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE] flex items-center justify-center text-xs font-bold shrink-0">
                            {spam ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-[#E11D48]" />
                            ) : (
                              getSenderInitials(item.sender)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink dark:text-[#F4F4F5] truncate">
                              {item.subject}
                            </p>
                            <p className="text-xs font-mono text-ink-muted dark:text-[#A1A1AA] truncate">
                              {item.sender} · {formatDateTime(item.sentAt)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              important
                                ? 'bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]'
                                : spam
                                ? 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                                : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted dark:text-[#D4D4D8]'
                            }`}
                          >
                            {important ? 'Important' : spam ? 'Spam' : 'Skipped'}
                          </span>
                          <StatusPill status={item.status} isSpam={spam} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 mt-3 border-t border-border-hairline dark:border-[#27272A] flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('inbox')}
                  className="font-medium text-brand-accent dark:text-[#818CF8] hover:underline"
                >
                  Open full inbox
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('notifications')}
                  className="font-medium text-brand-accent dark:text-[#818CF8] hover:underline"
                >
                  View delivery log
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                      Most Matched Filter Rules
                    </h2>
                    <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                      Top reasons recorded across processed emails
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="text-xs font-medium text-brand-accent dark:text-[#818CF8] hover:underline shrink-0"
                  >
                    Edit rules
                  </button>
                </div>

                {matchedTags.length === 0 ? (
                  <p className="text-xs text-ink-muted dark:text-[#A1A1AA] py-8 text-center">
                    No matched filter rules recorded yet.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {matchedTags.map((tag) => {
                      const pct = Math.max(8, Math.round((tag.count / maxTagCount) * 100));
                      const barColor =
                        tag.kind === 'Priority'
                          ? 'bg-[#059669] dark:bg-[#10B981]'
                          : tag.kind === 'Blocked'
                          ? 'bg-[#E11D48] dark:bg-[#F43F5E]'
                          : 'bg-[#64748B]';
                      return (
                        <div key={tag.label} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-ink dark:text-[#F4F4F5] truncate">
                                {tag.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                                  tag.kind === 'Priority'
                                    ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                                    : tag.kind === 'Blocked'
                                    ? 'bg-danger-alt dark:bg-[#4C0519] text-danger-ink dark:text-[#FECDD3]'
                                    : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted dark:text-[#D4D4D8]'
                                }`}
                              >
                                {tag.kind}
                              </span>
                            </div>
                            <span className="text-ink-muted dark:text-[#A1A1AA] tabular-nums shrink-0">
                              {tag.count} {tag.count === 1 ? 'match' : 'matches'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-surface-muted dark:bg-[#27272A] overflow-hidden">
                            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
        </>
      )}

      <WhatsAppPreviewDrawer
        notification={selectedNotification}
        recipientNumber={user.whatsappNumber}
        retrying={retryingId === selectedNotification?.id}
        onRetry={onRetry}
        onClose={() => setSelectedNotification(null)}
      />
    </div>
  );
}
