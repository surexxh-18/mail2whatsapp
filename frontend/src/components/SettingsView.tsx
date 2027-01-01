import { useEffect, useState, type KeyboardEvent } from 'react';
import {
  Mail,
  Save,
  ShieldCheck,
  ExternalLink,
  LogOut,
  Unlink,
  Trash2,
  AlertTriangle,
  X,
  RefreshCw,
  QrCode,
  KeyRound,
  Smartphone,
} from 'lucide-react';
import type {
  AutomationSettings,
  RoutingMatchType,
  RoutingRole,
  RoutingRule,
  UserPreferences,
  UserProfile,
  WhatsAppWebStatus,
  WhitelistRule,
} from '../types/app';

interface SettingsViewProps {
  user: UserProfile;
  preferences: UserPreferences;
  automation?: AutomationSettings | null;
  automationError?: string | null;
  whitelistRules?: WhitelistRule[];
  savingWhitelist?: boolean;
  waWebStatus?: WhatsAppWebStatus | null;
  connectingWaWeb?: boolean;
  routingRoles?: RoutingRole[];
  routingRules?: RoutingRule[];
  savingRouting?: boolean;
  gmailConnected: boolean;
  savingPreferences: boolean;
  savingProfile: boolean;
  savingAutomation?: boolean;
  testingTelegram?: boolean;
  connectingGmail: boolean;
  disconnectingGmail: boolean;
  deletingAccount: boolean;
  onSavePreferences: (next: {
    preferredSenders: string[];
    priorityKeywords: string[];
    spamKeywords: string[];
  }) => Promise<void>;
  onAddWhitelistRule?: (payload: { type: 'sender' | 'keyword'; value: string }) => Promise<void>;
  onDeleteWhitelistRule?: (ruleId: string) => Promise<void>;
  onStartWaQr?: () => Promise<void>;
  onRequestWaPairing?: (phone: string) => Promise<void>;
  onDisconnectWaWeb?: () => Promise<void>;
  onCreateRoutingRole?: (payload: {
    roleName: string;
    whatsappNumber: string;
    isDefault?: boolean;
  }) => Promise<void>;
  onToggleRoutingRole?: (role: RoutingRole) => Promise<void>;
  onDeleteRoutingRole?: (id: number) => Promise<void>;
  onCreateRoutingRule?: (payload: {
    roleId: number;
    matchType: RoutingMatchType;
    matchValue: string;
    priorityOrder?: number;
  }) => Promise<void>;
  onToggleRoutingRule?: (rule: RoutingRule) => Promise<void>;
  onDeleteRoutingRule?: (id: number) => Promise<void>;
  onSaveProfile: (next: { name: string; whatsappNumber: string }) => Promise<void>;
  onSaveAutomation?: (
    next: Partial<{
      autoPollEnabled: boolean;
      aiSummaryEnabled: boolean;
      fallbackEnabled: boolean;
      telegramChatId: string | null;
      quietEnabled: boolean;
      quietStart: string;
      quietEnd: string;
      timezone: string;
    }>
  ) => Promise<void>;
  onSendTelegramTest?: () => Promise<void>;
  onConnectGmail: () => Promise<void>;
  onDisconnectGmail: () => Promise<void>;
  onDeleteAccount: (payload: { password: string; confirm: string }) => Promise<void>;
  onLogout: () => void;
}

function TokenChipInput({
  id,
  label,
  placeholder,
  tokens,
  tone,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  tokens: string[];
  tone: 'indigo' | 'emerald' | 'slate';
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');

  const addDraftTokens = (raw: string) => {
    const incoming = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (incoming.length === 0) return;
    const seen = new Set(tokens.map((t) => t.toLowerCase()));
    const next = [...tokens];
    for (const item of incoming) {
      if (!seen.has(item.toLowerCase())) {
        seen.add(item.toLowerCase());
        next.push(item);
      }
    }
    onChange(next);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addDraftTokens(draft);
      setDraft('');
    } else if (e.key === 'Backspace' && draft === '' && tokens.length > 0) {
      onChange(tokens.slice(0, -1));
    }
  };

  const chipStyle =
    tone === 'indigo'
      ? 'bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE]'
      : tone === 'emerald'
      ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
      : 'bg-surface-muted dark:bg-[#27272A] text-ink-secondary dark:text-[#D4D4D8]';

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1.5"
      >
        {label}
      </label>
      <div className="min-h-[44px] w-full px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] flex flex-wrap items-center gap-1.5 focus-within:border-brand-accent dark:focus-within:border-[#6366F1]">
        {tokens.map((tok, idx) => (
          <span
            key={`${tok}-${idx}`}
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${chipStyle}`}
          >
            <span>{tok}</span>
            <button
              type="button"
              onClick={() => onChange(tokens.filter((_, i) => i !== idx))}
              aria-label={`Remove ${tok}`}
              className="hover:opacity-70"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (draft.trim()) {
              addDraftTokens(draft);
              setDraft('');
            }
          }}
          placeholder={placeholder}
          className="flex-1 min-w-[160px] bg-transparent text-sm text-ink dark:text-[#F4F4F5] placeholder:text-ink-muted/75 focus:outline-none"
        />
      </div>
    </div>
  );
}

export function SettingsView({
  user,
  preferences,
  automation = null,
  automationError = null,
  whitelistRules = [],
  savingWhitelist = false,
  waWebStatus = null,
  connectingWaWeb = false,
  routingRoles = [],
  routingRules = [],
  savingRouting = false,
  gmailConnected,
  savingPreferences,
  savingProfile,
  savingAutomation = false,
  testingTelegram = false,
  connectingGmail,
  disconnectingGmail,
  deletingAccount,
  onSavePreferences,
  onAddWhitelistRule,
  onDeleteWhitelistRule,
  onStartWaQr,
  onRequestWaPairing,
  onDisconnectWaWeb,
  onCreateRoutingRole,
  onToggleRoutingRole,
  onDeleteRoutingRole,
  onCreateRoutingRule,
  onToggleRoutingRule,
  onDeleteRoutingRule,
  onSaveProfile,
  onSaveAutomation,
  onSendTelegramTest,
  onConnectGmail,
  onDisconnectGmail,
  onDeleteAccount,
  onLogout,
}: SettingsViewProps) {
  const [nameInput, setNameInput] = useState(user.name);
  const [whatsappInput, setWhatsappInput] = useState(user.whatsappNumber);
  const [telegramChatIdInput, setTelegramChatIdInput] = useState(
    automation?.telegramChatId || ''
  );
  const [quietStartInput, setQuietStartInput] = useState(automation?.quietStart || '22:00');
  const [quietEndInput, setQuietEndInput] = useState(automation?.quietEnd || '07:00');
  const [timezoneInput, setTimezoneInput] = useState(automation?.timezone || 'Asia/Kolkata');
  const [senders, setSenders] = useState<string[]>(preferences.preferredSenders);
  const [priorityKeywords, setPriorityKeywords] = useState<string[]>(preferences.priorityKeywords);
  const [spamKeywords, setSpamKeywords] = useState<string[]>(preferences.spamKeywords);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [wlType, setWlType] = useState<'sender' | 'keyword'>('sender');
  const [wlValue, setWlValue] = useState('');
  const [waConnectTab, setWaConnectTab] = useState<'qr' | 'pairing'>('qr');
  const [waPairingPhone, setWaPairingPhone] = useState(user.whatsappNumber || '+91');
  const [newRoleName, setNewRoleName] = useState('');
  const [newRolePhone, setNewRolePhone] = useState('+91');
  const [newRoleDefault, setNewRoleDefault] = useState(false);
  const [newRuleRoleId, setNewRuleRoleId] = useState<number>(0);
  const [newRuleType, setNewRuleType] = useState<RoutingMatchType>('keyword');
  const [newRuleValue, setNewRuleValue] = useState('');

  useEffect(() => {
    setNameInput(user.name);
    setWhatsappInput(user.whatsappNumber);
  }, [user]);

  useEffect(() => {
    setSenders(preferences.preferredSenders);
    setPriorityKeywords(preferences.priorityKeywords);
    setSpamKeywords(preferences.spamKeywords);
  }, [preferences]);

  useEffect(() => {
    setTelegramChatIdInput(automation?.telegramChatId || '');
  }, [automation?.telegramChatId]);

  useEffect(() => {
    if (automation?.quietStart) setQuietStartInput(automation.quietStart);
    if (automation?.quietEnd) setQuietEndInput(automation.quietEnd);
    if (automation?.timezone) setTimezoneInput(automation.timezone);
  }, [automation?.quietStart, automation?.quietEnd, automation?.timezone]);

  const handleSavePrefs = async () => {
    await onSavePreferences({
      preferredSenders: senders,
      priorityKeywords,
      spamKeywords,
    });
  };

  const handleSaveProfile = async () => {
    await onSaveProfile({
      name: nameInput.trim(),
      whatsappNumber: whatsappInput.trim(),
    });
  };

  const handleConfirmDelete = async () => {
    setDeleteError(null);
    try {
      await onDeleteAccount({
        password: deletePassword,
        confirm: deleteConfirmText.trim(),
      });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete account.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-3 border-b border-border-hairline dark:border-[#27272A]">
        <div className="flex items-center gap-2.5 text-sm">
          <h1 className="text-xl font-bold tracking-tight text-ink dark:text-[#F4F4F5]">
            Settings
          </h1>
          <span className="text-ink-muted/75">/</span>
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted dark:text-[#A1A1AA]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
            Workspace active
          </span>
        </div>
        <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
          Manage your Gmail OAuth link, WhatsApp destination number, smart filter rules, and account security.
        </p>
      </div>

      {/* Connect Personal WhatsApp (Baileys QR & 8-digit Pairing Code) */}
      {onStartWaQr && (
        <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5] flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#059669]" />
                Connect Personal WhatsApp
              </h2>
              <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
                Link your own WhatsApp directly via QR code or 8-digit Pairing Code (primary delivery; Twilio acts as fallback).
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
                waWebStatus?.status === 'connected'
                  ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                  : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted dark:text-[#D4D4D8]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  waWebStatus?.status === 'connected' ? 'bg-[#059669]' : 'bg-[#94A3B8]'
                }`}
              />
              {waWebStatus?.status === 'connected'
                ? `Connected (${waWebStatus.phone || 'Linked'})`
                : waWebStatus?.status === 'qr'
                ? 'Scan QR Code'
                : waWebStatus?.status === 'pairing'
                ? 'Enter Pairing Code'
                : 'Disconnected'}
            </span>
          </div>

          {waWebStatus?.status === 'connected' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-success-bg/60 dark:bg-[#052E16]/40 border border-success-alt dark:border-[#047857]">
              <div className="text-xs text-success-ink dark:text-[#6EE7B7]">
                <p className="font-semibold">Personal WhatsApp is active</p>
                <p className="mt-0.5 font-mono">
                  Sending alerts to your Message Yourself chat ({waWebStatus.phone || 'Linked device'})
                </p>
              </div>
              {onDisconnectWaWeb && (
                <button
                  type="button"
                  disabled={connectingWaWeb}
                  onClick={onDisconnectWaWeb}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E11D48] text-white text-xs font-medium hover:bg-[#BE123C] disabled:opacity-60"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="inline-flex rounded-lg border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] p-1">
                <button
                  type="button"
                  onClick={() => setWaConnectTab('qr')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    waConnectTab === 'qr'
                      ? 'bg-white dark:bg-[#27272A] text-ink dark:text-[#F4F4F5] shadow-xs'
                      : 'text-ink-muted dark:text-[#A1A1AA]'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Scan QR Code
                </button>
                <button
                  type="button"
                  onClick={() => setWaConnectTab('pairing')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    waConnectTab === 'pairing'
                      ? 'bg-white dark:bg-[#27272A] text-ink dark:text-[#F4F4F5] shadow-xs'
                      : 'text-ink-muted dark:text-[#A1A1AA]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Use Pairing Code
                </button>
              </div>

              {waConnectTab === 'qr' ? (
                <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B]">
                  {waWebStatus?.qrDataUrl ? (
                    <img
                      src={waWebStatus.qrDataUrl}
                      alt="WhatsApp Link QR Code"
                      className="w-44 h-44 rounded-lg bg-white p-2 border border-border-hairline shrink-0"
                    />
                  ) : (
                    <div className="w-44 h-44 rounded-lg border border-dashed border-border-strong dark:border-[#3F3F46] flex flex-col items-center justify-center text-xs text-ink-muted shrink-0">
                      <QrCode className="w-8 h-8 mb-1.5 opacity-50" />
                      <span>Click Generate QR</span>
                    </div>
                  )}
                  <div className="space-y-2.5 text-xs text-ink-muted dark:text-[#A1A1AA]">
                    <p className="font-medium text-ink dark:text-[#F4F4F5]">
                      Open WhatsApp → Settings → Linked Devices → Link a Device
                    </p>
                    <p>Status refreshes automatically every 3 seconds once QR generation starts.</p>
                    <button
                      type="button"
                      disabled={connectingWaWeb}
                      onClick={onStartWaQr}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#059669] text-white text-xs font-medium hover:bg-[#047857] disabled:opacity-60"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      {connectingWaWeb ? 'Starting QR...' : waWebStatus?.qrDataUrl ? 'Refresh QR Code' : 'Generate QR Code'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 p-4 rounded-xl border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B]">
                  <p className="text-xs text-ink-muted dark:text-[#A1A1AA]">
                    Enter your WhatsApp number with country code (e.g. <code className="font-mono">+919876543210</code>), then enter the 8-digit code in WhatsApp → Linked Devices → Link with phone number.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="tel"
                      value={waPairingPhone}
                      onChange={(e) => setWaPairingPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="flex-1 px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#121215] font-mono text-sm text-ink dark:text-[#F4F4F5]"
                    />
                    {onRequestWaPairing && (
                      <button
                        type="button"
                        disabled={connectingWaWeb || !waPairingPhone.trim()}
                        onClick={() => onRequestWaPairing(waPairingPhone.trim())}
                        className="px-4 py-2 rounded-lg bg-brand text-brand-fg text-xs font-medium hover:bg-brand-hover disabled:opacity-60"
                      >
                        {connectingWaWeb ? 'Requesting...' : 'Get 8-Digit Code'}
                      </button>
                    )}
                  </div>
                  {waWebStatus?.pairingCode && (
                    <div className="p-3.5 rounded-lg bg-white dark:bg-[#121215] border border-accent-aqua dark:border-[#4338CA] text-center">
                      <p className="text-[11px] uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA]">
                        Your 8-Digit Pairing Code
                      </p>
                      <p className="text-2xl font-bold font-mono tracking-[0.25em] text-ink dark:text-[#818CF8] mt-1">
                        {waWebStatus.pairingCode}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Section 1: Gmail OAuth Connection */}
      <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5]">
              Gmail OAuth Connection
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
              Authorize read-only inbox scanning for automated WhatsApp routing.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
              gmailConnected
                ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                : 'bg-warning-bg dark:bg-[#451A03] text-warning-ink dark:text-[#FDE68A]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                gmailConnected ? 'bg-[#059669]' : 'bg-[#D97706]'
              }`}
            />
            {gmailConnected ? 'Connected' : 'Not Connected'}
          </span>
        </div>

        <div className="rounded-xl border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] p-3.5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#818CF8] flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-mono font-medium text-ink dark:text-[#F4F4F5] truncate">
              {user.email}
            </p>
            <p className="text-[11px] font-mono text-ink-muted dark:text-[#A1A1AA] mt-0.5">
              scope: gmail.readonly · token: {gmailConnected ? 'active & encrypted' : 'not linked'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-end items-center gap-2.5">
          {gmailConnected && (
            <button
              type="button"
              onClick={onDisconnectGmail}
              disabled={disconnectingGmail}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] text-[#E11D48] dark:text-[#FECDD3] text-sm font-medium hover:bg-danger-alt dark:hover:bg-[#4C0519]/60 transition-colors disabled:opacity-60"
            >
              <Unlink className="w-4 h-4" />
              {disconnectingGmail ? 'Disconnecting...' : 'Disconnect'}
            </button>
          )}
          <button
            type="button"
            onClick={onConnectGmail}
            disabled={connectingGmail}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover transition-colors disabled:opacity-60"
          >
            <ExternalLink className="w-4 h-4" />
            {connectingGmail ? 'Generating URL...' : gmailConnected ? 'Reconnect Gmail' : 'Connect Gmail'}
          </button>
        </div>
      </section>

      {/* Section 2: Profile & WhatsApp Destination */}
      <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#059669]" />
            Profile &amp; WhatsApp Destination
          </h2>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
            Alerts are delivered to this verified E.164 WhatsApp number.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1.5"
            >
              Full Name
            </label>
            <input
              id="profile-name"
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5] focus:border-brand-accent focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="profile-whatsapp"
              className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1.5"
            >
              WhatsApp Number (E.164)
            </label>
            <input
              id="profile-whatsapp"
              type="tel"
              value={whatsappInput}
              onChange={(e) => setWhatsappInput(e.target.value)}
              placeholder="+919876543210"
              className="w-full px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5] focus:border-brand-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSaveProfile}
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Updating...' : 'Save Profile'}
          </button>
        </div>
      </section>

      {/* Section 3: Smart Filter Preferences */}
      <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 space-y-4 shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5]">
            Smart Filter Preferences
          </h2>
          <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
            Press Enter or comma to add preferred senders, priority keywords, or spam blocklist tokens.
          </p>
        </div>

        <div className="space-y-4">
          <TokenChipInput
            id="pref-senders"
            label="Preferred Senders"
            placeholder="Add sender email or @domain..."
            tokens={senders}
            tone="indigo"
            onChange={setSenders}
          />
          <TokenChipInput
            id="pref-priority"
            label="Priority Keywords"
            placeholder="Add priority keyword..."
            tokens={priorityKeywords}
            tone="emerald"
            onChange={setPriorityKeywords}
          />
          <TokenChipInput
            id="pref-spam"
            label="Spam Keywords"
            placeholder="Add spam keyword..."
            tokens={spamKeywords}
            tone="slate"
            onChange={setSpamKeywords}
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={handleSavePrefs}
            disabled={savingPreferences}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {savingPreferences ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </section>

      {/* Section 3b: Automation — Auto-Poll */}
      <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5] flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-brand-accent dark:text-[#818CF8]" />
              Automatic Email Check (Auto-Poll)
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
              When enabled, the backend periodically checks unread emails while server auto-polling is active (server toggle OFF by default). Dashboard browser auto-check is ON by default (every 60s), saved in localStorage.
            </p>
            <p className="text-xs font-mono text-ink-muted dark:text-[#A1A1AA] mt-1.5 tabular-nums">
              Last checked:{' '}
              {automation?.lastCheckedAt
                ? new Date(automation.lastCheckedAt).toLocaleString('en-IN', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Never'}
            </p>
          </div>
          {onSaveAutomation && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(automation?.autoPollEnabled)}
              disabled={savingAutomation || (automation === null && Boolean(automationError))}
              onClick={() =>
                onSaveAutomation({ autoPollEnabled: !automation?.autoPollEnabled })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-60 ${
                automation?.autoPollEnabled
                  ? 'bg-[#2563EB] dark:bg-[#6366F1]'
                  : 'bg-border-strong dark:bg-[#3F3F46]'
              }`}
            >
              <span className="sr-only">Toggle automatic email checking</span>
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  automation?.autoPollEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          )}
        </div>
        {automationError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-danger-alt dark:bg-[#4C0519] border border-danger-bg dark:border-[#9F1239] text-xs text-danger-ink dark:text-[#FECDD3] flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E11D48]" />
            <span>Could not sync automation settings: {automationError}</span>
          </div>
        )}

        <div className="pt-4 border-t border-border-hairline dark:border-[#27272A] flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
              AI Email Summary &amp; Urgency
            </h3>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
              Generates a 1–2 line summary and urgency badge (HIGH / MEDIUM / LOW) for preferred non-spam emails using Google Gemini. OFF by default.
            </p>
            <p className="text-[11px] text-ink-muted dark:text-[#A1A1AA] mt-1.5 bg-surface-soft dark:bg-[#18181B] border border-border-hairline dark:border-[#27272A] rounded-lg px-2.5 py-1.5">
              Privacy note: When ON, only the sender, subject, and first 2,000 characters of preferred non-spam emails are sent to Google Gemini. If AI fails or times out, the original email snippet is sent instead.
            </p>
          </div>
          {onSaveAutomation && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(automation?.aiSummaryEnabled)}
              disabled={savingAutomation || (automation === null && Boolean(automationError))}
              onClick={() =>
                onSaveAutomation({ aiSummaryEnabled: !automation?.aiSummaryEnabled })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-60 ${
                automation?.aiSummaryEnabled
                  ? 'bg-[#2563EB] dark:bg-[#6366F1]'
                  : 'bg-border-strong dark:bg-[#3F3F46]'
              }`}
            >
              <span className="sr-only">Toggle AI email summary</span>
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  automation?.aiSummaryEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          )}
        </div>

        <div className="pt-4 border-t border-border-hairline dark:border-[#27272A] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                Telegram Fallback Delivery
              </h3>
              <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
                Used only if WhatsApp delivery fails (never sends on both channels when WhatsApp succeeds). OFF by default.
              </p>
            </div>
            {onSaveAutomation && (
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(automation?.fallbackEnabled)}
                disabled={savingAutomation || (automation === null && Boolean(automationError))}
                onClick={() =>
                  onSaveAutomation({ fallbackEnabled: !automation?.fallbackEnabled })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-60 ${
                  automation?.fallbackEnabled
                    ? 'bg-[#2563EB] dark:bg-[#6366F1]'
                    : 'bg-border-strong dark:bg-[#3F3F46]'
                }`}
              >
                <span className="sr-only">Toggle Telegram fallback</span>
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    automation?.fallbackEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="telegram-chat-id"
                className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1"
              >
                Telegram Chat ID
              </label>
              <input
                id="telegram-chat-id"
                type="text"
                value={telegramChatIdInput}
                onChange={(e) => setTelegramChatIdInput(e.target.value)}
                placeholder="e.g. 123456789"
                className="w-full px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5] focus:border-brand-accent focus:outline-none"
              />
            </div>
            {onSaveAutomation && (
              <button
                type="button"
                disabled={savingAutomation || (automation === null && Boolean(automationError))}
                onClick={() =>
                  onSaveAutomation({
                    telegramChatId: telegramChatIdInput.trim() || null,
                  })
                }
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-xs font-medium hover:bg-brand-hover disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save Chat ID
              </button>
            )}
            {onSendTelegramTest && (
              <button
                type="button"
                disabled={testingTelegram || !automation?.telegramChatId}
                onClick={onSendTelegramTest}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-ink dark:text-[#F4F4F5] text-xs font-medium hover:bg-surface-soft dark:hover:bg-[#27272A] disabled:opacity-60 whitespace-nowrap"
              >
                Test Telegram
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-border-hairline dark:border-[#27272A] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-ink dark:text-[#F4F4F5]">
                Quiet Hours &amp; Morning Digest
              </h3>
              <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
                During quiet hours (default 22:00–07:00), HIGH or unrated urgency sends immediately while MEDIUM and LOW are held for one morning digest. OFF by default.
              </p>
            </div>
            {onSaveAutomation && (
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(automation?.quietEnabled)}
                disabled={savingAutomation || (automation === null && Boolean(automationError))}
                onClick={() =>
                  onSaveAutomation({ quietEnabled: !automation?.quietEnabled })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors disabled:opacity-60 ${
                  automation?.quietEnabled
                    ? 'bg-[#2563EB] dark:bg-[#6366F1]'
                    : 'bg-border-strong dark:bg-[#3F3F46]'
                }`}
              >
                <span className="sr-only">Toggle quiet hours</span>
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    automation?.quietEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="quiet-start"
                className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1"
              >
                Start Time
              </label>
              <input
                id="quiet-start"
                type="time"
                value={quietStartInput}
                onChange={(e) => setQuietStartInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label
                htmlFor="quiet-end"
                className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1"
              >
                End Time
              </label>
              <input
                id="quiet-end"
                type="time"
                value={quietEndInput}
                onChange={(e) => setQuietEndInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5]"
              />
            </div>
            <div>
              <label
                htmlFor="quiet-tz"
                className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1"
              >
                Timezone (IANA)
              </label>
              <input
                id="quiet-tz"
                type="text"
                value={timezoneInput}
                onChange={(e) => setTimezoneInput(e.target.value)}
                placeholder="Asia/Kolkata"
                className="w-full px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          {onSaveAutomation && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingAutomation || (automation === null && Boolean(automationError))}
                onClick={() =>
                  onSaveAutomation({
                    quietStart: quietStartInput,
                    quietEnd: quietEndInput,
                    timezone: timezoneInput.trim() || 'Asia/Kolkata',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-xs font-medium hover:bg-brand-hover disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                Save Quiet Hours
              </button>
            </div>
          )}
        </div>
      </section>

      {onAddWhitelistRule && (
        <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5]">
              Custom Whitelist Manager
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
              Whitelisted senders (e.g. @college.edu) or keywords (e.g. interview) bypass spam filtering and are tagged HIGH priority.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              aria-label="Whitelist rule type"
              value={wlType}
              onChange={(e) => setWlType(e.target.value as 'sender' | 'keyword')}
              className="px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5]"
            >
              <option value="sender">Sender / Domain</option>
              <option value="keyword">Keyword</option>
            </select>
            <input
              type="text"
              value={wlValue}
              onChange={(e) => setWlValue(e.target.value)}
              placeholder={wlType === 'sender' ? 'e.g. @college.edu' : 'e.g. interview'}
              className="flex-1 px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5]"
            />
            <button
              type="button"
              disabled={savingWhitelist || !wlValue.trim()}
              onClick={async () => {
                if (!wlValue.trim()) return;
                await onAddWhitelistRule({ type: wlType, value: wlValue.trim() });
                setWlValue('');
              }}
              className="px-4 py-2 rounded-lg bg-brand dark:bg-[#6366F1] text-brand-fg text-sm font-medium hover:bg-brand-hover disabled:opacity-50"
            >
              {savingWhitelist ? 'Adding...' : 'Add Rule'}
            </button>
          </div>
          {whitelistRules.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {whitelistRules.map((rule) => (
                <span
                  key={rule.id}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]"
                >
                  <span className="uppercase text-[10px] opacity-75">{rule.type}:</span>
                  <span>{rule.value}</span>
                  {onDeleteWhitelistRule && (
                    <button
                      type="button"
                      onClick={() => onDeleteWhitelistRule(rule.id)}
                      aria-label={`Remove whitelist ${rule.value}`}
                      className="hover:opacity-70"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {onCreateRoutingRole && (
        <section className="bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-xl p-6 shadow-xs space-y-5">
          <div>
            <h2 className="text-base font-semibold text-ink dark:text-[#F4F4F5]">
              Roles &amp; WhatsApp Routing
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-0.5">
              Route specific emails (by keyword, sender, domain, or AI priority) to HR, Manager, Developer, or Finance WhatsApp numbers.
            </p>
          </div>

          {/* Add Role */}
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA]">
              1. Team Roles ({routingRoles.length})
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="Role name (e.g. HR, Manager)"
                className="flex-1 px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5]"
              />
              <input
                type="tel"
                value={newRolePhone}
                onChange={(e) => setNewRolePhone(e.target.value)}
                placeholder="+919876543210"
                className="sm:w-44 px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5]"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-muted dark:text-[#A1A1AA] px-2">
                <input
                  type="checkbox"
                  checked={newRoleDefault}
                  onChange={(e) => setNewRoleDefault(e.target.checked)}
                />
                Default
              </label>
              <button
                type="button"
                disabled={savingRouting || !newRoleName.trim() || !newRolePhone.trim()}
                onClick={async () => {
                  await onCreateRoutingRole({
                    roleName: newRoleName.trim(),
                    whatsappNumber: newRolePhone.trim(),
                    isDefault: newRoleDefault,
                  });
                  setNewRoleName('');
                  setNewRolePhone('+91');
                  setNewRoleDefault(false);
                }}
                className="px-4 py-2 rounded-lg bg-brand text-brand-fg text-xs font-medium hover:bg-brand-hover disabled:opacity-50"
              >
                Add Role
              </button>
            </div>

            {routingRoles.length > 0 && (
              <div className="divide-y divide-border-hairline dark:divide-[#27272A] rounded-lg border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B]">
                {routingRoles.map((role) => (
                  <div key={role.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink dark:text-[#F4F4F5]">
                        {role.roleName}
                      </span>
                      <span className="font-mono text-ink-muted dark:text-[#A1A1AA]">
                        {role.whatsappNumber}
                      </span>
                      {role.isDefault && (
                        <span className="px-1.5 py-0.5 rounded bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE] text-[10px] font-semibold">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {onToggleRoutingRole && (
                        <button
                          type="button"
                          onClick={() => onToggleRoutingRole(role)}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            role.enabled
                              ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                              : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted'
                          }`}
                        >
                          {role.enabled ? 'Enabled' : 'Disabled'}
                        </button>
                      )}
                      {onDeleteRoutingRole && (
                        <button
                          type="button"
                          onClick={() => onDeleteRoutingRole(role.id)}
                          aria-label={`Delete role ${role.roleName}`}
                          className="text-[#E11D48] hover:opacity-75 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add Routing Rule */}
          {onCreateRoutingRule && routingRoles.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-border-hairline dark:border-[#27272A]">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted dark:text-[#A1A1AA]">
                2. Routing Rules ({routingRules.length})
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  aria-label="Rule match type"
                  value={newRuleType}
                  onChange={(e) => setNewRuleType(e.target.value as RoutingMatchType)}
                  className="px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5]"
                >
                  <option value="keyword">Keyword</option>
                  <option value="sender">Sender</option>
                  <option value="domain">Domain</option>
                  <option value="priority">AI Priority</option>
                </select>
                <input
                  type="text"
                  value={newRuleValue}
                  onChange={(e) => setNewRuleValue(e.target.value)}
                  placeholder={
                    newRuleType === 'priority'
                      ? 'HIGH'
                      : newRuleType === 'domain'
                      ? '@college.edu'
                      : 'leave, resume'
                  }
                  className="flex-1 px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5]"
                />
                <select
                  aria-label="Target role"
                  value={newRuleRoleId || routingRoles[0]?.id || 0}
                  onChange={(e) => setNewRuleRoleId(Number(e.target.value))}
                  className="px-3 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5]"
                >
                  {routingRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      → {r.roleName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={savingRouting || !newRuleValue.trim()}
                  onClick={async () => {
                    const targetRoleId = newRuleRoleId || routingRoles[0]?.id;
                    if (!targetRoleId || !newRuleValue.trim()) return;
                    await onCreateRoutingRule({
                      roleId: targetRoleId,
                      matchType: newRuleType,
                      matchValue: newRuleValue.trim(),
                    });
                    setNewRuleValue('');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#059669] text-white text-xs font-medium hover:bg-[#047857] disabled:opacity-50"
                >
                  Add Rule
                </button>
              </div>

              {routingRules.length > 0 && (
                <div className="divide-y divide-border-hairline dark:divide-[#27272A] rounded-lg border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B]">
                  {routingRules.map((rule) => (
                    <div key={rule.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-surface-muted dark:bg-[#27272A] font-mono text-[10px] uppercase">
                          {rule.matchType}
                        </span>
                        <span className="font-mono text-ink dark:text-[#F4F4F5] truncate">
                          {rule.matchValue}
                        </span>
                        <span className="text-ink-muted">→</span>
                        <span className="px-2 py-0.5 rounded bg-brand-tint dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE] font-semibold">
                          {rule.roleName || `Role #${rule.roleId}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {onToggleRoutingRule && (
                          <button
                            type="button"
                            onClick={() => onToggleRoutingRule(rule)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                              rule.enabled
                                ? 'bg-success-bg dark:bg-[#052E16] text-success-ink dark:text-[#6EE7B7]'
                                : 'bg-surface-muted dark:bg-[#27272A] text-ink-muted'
                            }`}
                          >
                            {rule.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                        )}
                        {onDeleteRoutingRule && (
                          <button
                            type="button"
                            onClick={() => onDeleteRoutingRule(rule.id)}
                            aria-label="Delete routing rule"
                            className="text-[#E11D48] hover:opacity-75 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Danger Zone */}
      <section className="bg-white dark:bg-[#121215] border border-danger-bg dark:border-[#9F1239] rounded-xl p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-danger-ink dark:text-[#FECDD3] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#E11D48]" />
              Danger Zone
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] mt-1">
              Permanently delete your Mail2WhatsApp account, OAuth tokens, and alert logs.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] text-ink-secondary dark:text-[#D4D4D8] text-sm font-medium hover:bg-surface-soft dark:hover:bg-[#1C1C21] transition-colors"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={() => {
                setDeletePassword('');
                setDeleteConfirmText('');
                setDeleteError(null);
                setDeleteDialogOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E11D48] text-white text-sm font-medium hover:bg-[#BE123C] transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Delete Account
            </button>
          </div>
        </div>
      </section>

      {deleteDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#5B1A03]/40 dark:bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#121215] border border-border-hairline dark:border-[#27272A] rounded-2xl p-6 shadow-xl space-y-4">
            <h2
              id="delete-account-title"
              className="text-lg font-semibold text-danger-ink dark:text-[#FECDD3]"
            >
              Delete Account Permanently
            </h2>
            <p className="text-xs text-ink-muted dark:text-[#A1A1AA] leading-relaxed">
              This will delete your account and all related preferences, Gmail tokens, and notification logs from MySQL. Enter your password and type <code className="font-mono font-semibold">DELETE</code> to confirm.
            </p>
            {deleteError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-danger-alt dark:bg-[#4C0519] border border-danger-bg dark:border-[#9F1239] text-xs text-danger-ink dark:text-[#FECDD3]"
              >
                {deleteError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="del-password"
                  className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1"
                >
                  Current Password
                </label>
                <input
                  id="del-password"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] text-sm text-ink dark:text-[#F4F4F5] focus:border-[#E11D48] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="del-confirm"
                  className="block text-xs font-medium text-ink-secondary dark:text-[#D4D4D8] mb-1"
                >
                  Type DELETE to confirm
                </label>
                <input
                  id="del-confirm"
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full px-3.5 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-white dark:bg-[#18181B] font-mono text-sm text-ink dark:text-[#F4F4F5] focus:border-[#E11D48] focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteDialogOpen(false)}
                className="px-4 py-2 rounded-lg border border-border-hairline dark:border-[#27272A] text-sm font-medium text-ink-secondary dark:text-[#D4D4D8] hover:bg-surface-muted dark:hover:bg-[#1C1C21]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  deletingAccount ||
                  !deletePassword ||
                  deleteConfirmText.trim().toUpperCase() !== 'DELETE'
                }
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-[#E11D48] text-white text-sm font-medium hover:bg-[#BE123C] disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
