import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutGrid,
  FileBarChart2,
  Mail,
  Bell,
  BarChart2,
  Settings,
  LogOut,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
} from 'lucide-react';
import type {
  AnalyticsSummary,
  AppView,
  AutomationSettings,
  DashboardSummary,
  DeliveryLogEntry,
  HealthStatus,
  NotificationRecord,
  NotificationStatus,
  RoutingMatchType,
  RoutingRole,
  RoutingRule,
  UserPreferences,
  UserProfile,
  WhatsAppStatus,
  WhatsAppWebStatus,
  WhitelistRule,
} from './types/app';
import {
  ApiAuthError,
  addWhitelistRule,
  checkEmailsNow,
  clearStoredToken,
  completeGmailCallback,
  createRoutingRole,
  createRoutingRule,
  deleteAccount,
  deleteRoutingRole,
  deleteRoutingRule,
  deleteWhitelistRule,
  disconnectGmail,
  disconnectWhatsAppSession,
  exportNotificationsCsv,
  fetchAnalyticsSummary,
  fetchAutomationSettings,
  fetchCurrentUser,
  fetchDashboardSummary,
  fetchGmailConnectUrl,
  fetchHealth,
  fetchNotifications,
  fetchPreferences,
  fetchRoutingRoles,
  fetchRoutingRules,
  fetchWhatsAppConnectStatus,
  fetchWhatsAppLogs,
  fetchWhatsAppStatus,
  fetchWhitelist,
  getStoredToken,
  loginUser,
  loginWithGoogle,
  registerUser,
  requestWhatsAppPairingCode,
  retryNotification,
  retryWhatsAppLog,
  sendTelegramTest,
  sendTestAlert,
  setStoredToken,
  startWhatsAppQr,
  updateAutomationSettings,
  updatePreferences,
  updateProfile,
  updateRoutingRole,
  updateRoutingRule,
} from './lib/apiClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IntroAnimation } from './components/IntroAnimation';
import { BrandLogo } from './components/BrandLogo';
import { SignedOutView } from './components/SignedOutView';
import { DashboardView } from './components/DashboardView';
import { EmailsView } from './components/EmailsView';
import { NotificationsView } from './components/NotificationsView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: typeof LayoutGrid }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'details', label: 'Detailed Results', icon: FileBarChart2 },
  { id: 'inbox', label: 'Emails', icon: Mail },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'analytics', label: 'Analytics', icon: BarChart2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const THEME_STORAGE_KEY = 'mail2whatsapp_theme';
const AUTO_CHECK_STORAGE_KEY = 'm2w_auto_check_enabled';

function getInitialAutoCheck(): boolean {
  try {
    const saved = window.localStorage.getItem(AUTO_CHECK_STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function getInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M2';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const INTRO_SEEN_KEY = 'mail2whatsapp_intro_seen';

function shouldShowIntro(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const gmailStatus = params.get('gmail');
    if (gmailStatus === 'connected' || gmailStatus === 'error') {
      return false;
    }

    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }

    return window.sessionStorage.getItem(INTRO_SEEN_KEY) !== '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [showIntro, setShowIntro] = useState<boolean>(() => shouldShowIntro());
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const handleIntroComplete = useCallback(() => {
    try {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {
      // Ignore storage errors so login is never blocked
    }
    setShowIntro(false);
  }, []);

  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getInitialTheme());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences>({
    userId: 0,
    preferredSenders: [],
    priorityKeywords: [],
    spamKeywords: [],
    updatedAt: null,
  });
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [automation, setAutomation] = useState<AutomationSettings | null>(null);
  const [automationError, setAutomationError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsAppStatus | null>(null);
  const [waWebStatus, setWaWebStatus] = useState<WhatsAppWebStatus | null>(null);
  const [connectingWaWeb, setConnectingWaWeb] = useState(false);
  const [deliveryLogs, setDeliveryLogs] = useState<DeliveryLogEntry[]>([]);
  const [whitelistRules, setWhitelistRules] = useState<WhitelistRule[]>([]);
  const [routingRoles, setRoutingRoles] = useState<RoutingRole[]>([]);
  const [routingRules, setRoutingRules] = useState<RoutingRule[]>([]);
  const [savingRouting, setSavingRouting] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [autoCheckEnabled, setAutoCheckEnabled] = useState<boolean>(() => getInitialAutoCheck());
  const [autoCheckCountdownSec, setAutoCheckCountdownSec] = useState(60);
  const initialAutoCheckRanRef = useRef(false);
  const checkingEmailsRef = useRef(false);

  const [checkingEmails, setCheckingEmails] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [testAlertOutcome, setTestAlertOutcome] = useState<'idle' | 'success' | 'error'>('idle');
  const testAlertTimerRef = useRef<number | null>(null);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);
  const [savingWhitelist, setSavingWhitelist] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [connectingGmail, setConnectingGmail] = useState(false);
  const [disconnectingGmail, setDisconnectingGmail] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const navigateToView = useCallback((view: AppView) => {
    setActiveView(view);
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTo({ top: 0, behavior });
    }
    window.scrollTo({ top: 0, behavior });
  }, []);

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  const handleLogout = useCallback(() => {
    clearStoredToken();
    setToken(null);
    setUser(null);
    setSummary(null);
    setNotifications([]);
    setAutomation(null);
    setAutomationError(null);
    setLastCheckedAt(null);
    setWhatsappStatus(null);
    setWaWebStatus(null);
    setDeliveryLogs([]);
    setWhitelistRules([]);
    setRoutingRoles([]);
    setRoutingRules([]);
    setAnalytics(null);
    initialAutoCheckRanRef.current = false;
    setAutoCheckCountdownSec(60);
    setActiveView('dashboard');
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof ApiAuthError) {
        setAuthNotice(err.message);
        handleLogout();
        return;
      }
      showToast('error', err instanceof Error ? err.message : fallbackMessage);
    },
    [handleLogout, showToast]
  );

  const hydrateData = useCallback(
    async (activeToken: string) => {
      try {
        const [
          dash,
          prefRes,
          notifRes,
          autoOutcome,
          waStatusOutcome,
          waWebOutcome,
          waLogsOutcome,
          wlOutcome,
          rolesOutcome,
          rulesOutcome,
          analyticsOutcome,
        ] = await Promise.all([
            fetchDashboardSummary(activeToken),
            fetchPreferences(activeToken),
            fetchNotifications(activeToken, { limit: 100, offset: 0 }),
            fetchAutomationSettings(activeToken).then(
              (res) => ({ settings: res.settings, err: null as unknown }),
              (err: unknown) => ({ settings: null as AutomationSettings | null, err })
            ),
            fetchWhatsAppStatus(activeToken).catch(() => null),
            fetchWhatsAppConnectStatus(activeToken).catch(() => null),
            fetchWhatsAppLogs(activeToken).catch(() => ({ logs: [] as DeliveryLogEntry[] })),
            fetchWhitelist(activeToken).catch(() => ({ rules: [] as WhitelistRule[] })),
            fetchRoutingRoles(activeToken).catch(() => ({ roles: [] as RoutingRole[] })),
            fetchRoutingRules(activeToken).catch(() => ({ rules: [] as RoutingRule[] })),
            fetchAnalyticsSummary(activeToken).catch(() => null),
          ]);
        setSummary(dash);
        setPreferences(prefRes.preferences);
        setNotifications(notifRes.items);
        if (waStatusOutcome) setWhatsappStatus(waStatusOutcome);
        if (waWebOutcome) setWaWebStatus(waWebOutcome);
        setDeliveryLogs(waLogsOutcome.logs);
        setWhitelistRules(wlOutcome.rules);
        setRoutingRoles(rolesOutcome.roles);
        setRoutingRules(rulesOutcome.rules);
        if (analyticsOutcome) setAnalytics(analyticsOutcome);
        if (autoOutcome.settings) {
          setAutomation(autoOutcome.settings);
          setAutomationError(null);
          if (autoOutcome.settings.lastCheckedAt) {
            setLastCheckedAt(autoOutcome.settings.lastCheckedAt);
          }
        } else if (autoOutcome.err instanceof ApiAuthError) {
          handleApiError(autoOutcome.err, 'Session expired. Please sign in again.');
        } else {
          setAutomation(null);
          setAutomationError(
            autoOutcome.err instanceof Error
              ? autoOutcome.err.message
              : 'Failed to load automation settings from /api/automation.'
          );
        }
      } catch (err) {
        handleApiError(err, 'Failed to load dashboard data.');
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gmailStatus = params.get('gmail');
    if (gmailStatus === 'connected') {
      showToast('success', 'Gmail connected.');
      window.history.replaceState({}, '', window.location.pathname);
    } else if (gmailStatus === 'error') {
      showToast('error', 'Gmail connection failed. Please try again.');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [showToast]);

  useEffect(() => {
    const existing = getStoredToken();
    if (!existing) {
      setCheckingAuth(false);
      return;
    }

    fetchCurrentUser(existing)
      .then(async ({ user: profile }) => {
        setUser(profile);
        setToken(existing);
        await hydrateData(existing);
      })
      .catch((err) => {
        clearStoredToken();
        setToken(null);
        setUser(null);
        if (err instanceof ApiAuthError) {
          setAuthNotice(err.message);
        }
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, [hydrateData]);

  const handleLogin = async (payload: { email: string; password: string }) => {
    setAuthSubmitting(true);
    setAuthNotice(null);
    try {
      const { user: profile, token: newToken } = await loginUser(payload);
      setStoredToken(newToken);
      setToken(newToken);
      setUser(profile);
      await hydrateData(newToken);
      showToast('success', `Welcome back, ${profile.name}!`);
    } catch (err) {
      setAuthNotice(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRegister = async (payload: {
    name: string;
    email: string;
    password: string;
    whatsappNumber: string;
  }) => {
    setAuthSubmitting(true);
    setAuthNotice(null);
    try {
      const { user: profile, token: newToken } = await registerUser(payload);
      setStoredToken(newToken);
      setToken(newToken);
      setUser(profile);
      await hydrateData(newToken);
      showToast('success', 'Account created!');
    } catch (err) {
      setAuthNotice(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleAuth = async (credential: string) => {
    setAuthSubmitting(true);
    setAuthNotice(null);
    try {
      const { user: profile, token: newToken } = await loginWithGoogle(credential);
      setStoredToken(newToken);
      setToken(newToken);
      setUser(profile);
      await hydrateData(newToken);
      showToast('success', `Welcome, ${profile.name}!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthNotice(msg);
      showToast('error', msg);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleCheckEmails = useCallback(async () => {
    if (!token || checkingEmailsRef.current) return;
    checkingEmailsRef.current = true;
    setCheckingEmails(true);
    try {
      const result = await checkEmailsNow(token);
      setLastCheckedAt(new Date().toISOString());
      await hydrateData(token);
      if (result.failed > 0) {
        showToast(
          'error',
          `Checked ${result.fetched} emails: ${result.sent} sent, ${result.failed} failed (saved in Delivery History & Preview Drawer).`
        );
      } else {
        showToast(
          'success',
          `Checked ${result.fetched} emails: ${result.sent} sent, ${result.spam} spam, ${result.skipped} skipped.`
        );
      }
    } catch (err) {
      handleApiError(err, 'Email check failed.');
    } finally {
      checkingEmailsRef.current = false;
      setCheckingEmails(false);
    }
  }, [token, hydrateData, showToast, handleApiError]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AUTO_CHECK_STORAGE_KEY, String(autoCheckEnabled));
    } catch {
      // Ignore storage errors
    }
  }, [autoCheckEnabled]);

  useEffect(() => {
    if (!autoCheckEnabled || !token || !user || !summary?.gmailConnected) return;
    if (initialAutoCheckRanRef.current) return;
    initialAutoCheckRanRef.current = true;
    const timer = window.setTimeout(() => {
      if (!checkingEmailsRef.current) {
        void handleCheckEmails();
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [autoCheckEnabled, token, user, summary?.gmailConnected, handleCheckEmails]);

  useEffect(() => {
    if (!autoCheckEnabled || !token) {
      setAutoCheckCountdownSec(60);
      return;
    }
    setAutoCheckCountdownSec(60);
    const id = window.setInterval(() => {
      setAutoCheckCountdownSec((prev) => {
        if (prev <= 1) {
          void handleCheckEmails();
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoCheckEnabled, token, handleCheckEmails]);

  const handleRetryDeliveryLog = async (logId: string) => {
    if (!token || retryingLogId !== null) return;
    setRetryingLogId(logId);
    try {
      const res = await retryWhatsAppLog(token, logId);
      await hydrateData(token);
      if (res.log.status === 'sent') {
        showToast('success', `WhatsApp retry sent (${res.log.twilioSid || 'ok'}).`);
      } else {
        showToast('error', res.log.errorMessage || 'WhatsApp retry failed.');
      }
    } catch (err) {
      handleApiError(err, 'Failed to retry WhatsApp delivery.');
    } finally {
      setRetryingLogId(null);
    }
  };

  useEffect(() => {
    if (!token || !waWebStatus) return;
    if (waWebStatus.status !== 'qr' && waWebStatus.status !== 'pairing') return;
    const id = window.setInterval(() => {
      fetchWhatsAppConnectStatus(token)
        .then((next) => {
          setWaWebStatus(next);
          if (next.status === 'connected') {
            showToast('success', `Personal WhatsApp connected (${next.phone || 'Linked'}).`);
          }
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(id);
  }, [token, waWebStatus, showToast]);

  const handleStartWaQr = async () => {
    if (!token || connectingWaWeb) return;
    setConnectingWaWeb(true);
    try {
      const next = await startWhatsAppQr(token);
      setWaWebStatus(next);
      if (next.status === 'connected') {
        showToast('success', `Personal WhatsApp connected (${next.phone || 'Linked'}).`);
      }
    } catch (err) {
      handleApiError(err, 'Failed to generate WhatsApp QR code.');
    } finally {
      setConnectingWaWeb(false);
    }
  };

  const handleRequestWaPairing = async (phone: string) => {
    if (!token || connectingWaWeb) return;
    setConnectingWaWeb(true);
    try {
      const next = await requestWhatsAppPairingCode(token, phone);
      setWaWebStatus(next);
      if (next.pairingCode) {
        showToast('success', '8-digit pairing code generated. Enter it in WhatsApp Linked Devices.');
      }
    } catch (err) {
      handleApiError(err, 'Failed to request WhatsApp pairing code.');
    } finally {
      setConnectingWaWeb(false);
    }
  };

  const handleDisconnectWaWeb = async () => {
    if (!token || connectingWaWeb) return;
    setConnectingWaWeb(true);
    try {
      const next = await disconnectWhatsAppSession(token);
      setWaWebStatus(next);
      showToast('success', 'Personal WhatsApp disconnected.');
    } catch (err) {
      handleApiError(err, 'Failed to disconnect Personal WhatsApp.');
    } finally {
      setConnectingWaWeb(false);
    }
  };

  const handleCreateRoutingRole = async (payload: {
    roleName: string;
    whatsappNumber: string;
    isDefault?: boolean;
  }) => {
    if (!token) return;
    setSavingRouting(true);
    try {
      await createRoutingRole(token, payload);
      await hydrateData(token);
      showToast('success', `Role "${payload.roleName}" added.`);
    } catch (err) {
      handleApiError(err, 'Failed to add routing role.');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleToggleRoutingRole = async (role: RoutingRole) => {
    if (!token) return;
    setSavingRouting(true);
    try {
      await updateRoutingRole(token, role.id, { enabled: !role.enabled });
      await hydrateData(token);
    } catch (err) {
      handleApiError(err, 'Failed to update routing role.');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleDeleteRoutingRole = async (id: number) => {
    if (!token) return;
    setSavingRouting(true);
    try {
      await deleteRoutingRole(token, id);
      await hydrateData(token);
      showToast('success', 'Routing role deleted.');
    } catch (err) {
      handleApiError(err, 'Failed to delete routing role.');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleCreateRoutingRule = async (payload: {
    roleId: number;
    matchType: RoutingMatchType;
    matchValue: string;
    priorityOrder?: number;
  }) => {
    if (!token) return;
    setSavingRouting(true);
    try {
      await createRoutingRule(token, payload);
      await hydrateData(token);
      showToast('success', 'Routing rule added.');
    } catch (err) {
      handleApiError(err, 'Failed to add routing rule.');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleToggleRoutingRule = async (rule: RoutingRule) => {
    if (!token) return;
    setSavingRouting(true);
    try {
      await updateRoutingRule(token, rule.id, { enabled: !rule.enabled });
      await hydrateData(token);
    } catch (err) {
      handleApiError(err, 'Failed to update routing rule.');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleDeleteRoutingRule = async (id: number) => {
    if (!token) return;
    setSavingRouting(true);
    try {
      await deleteRoutingRule(token, id);
      await hydrateData(token);
      showToast('success', 'Routing rule deleted.');
    } catch (err) {
      handleApiError(err, 'Failed to delete routing rule.');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleAddWhitelistRule = async (payload: { type: 'sender' | 'keyword'; value: string }) => {
    if (!token) return;
    setSavingWhitelist(true);
    try {
      await addWhitelistRule(token, payload);
      await hydrateData(token);
      showToast('success', 'Whitelist rule added.');
    } catch (err) {
      handleApiError(err, 'Failed to add whitelist rule.');
    } finally {
      setSavingWhitelist(false);
    }
  };

  const handleDeleteWhitelistRule = async (ruleId: string) => {
    if (!token) return;
    setSavingWhitelist(true);
    try {
      await deleteWhitelistRule(token, ruleId);
      await hydrateData(token);
      showToast('success', 'Whitelist rule removed.');
    } catch (err) {
      handleApiError(err, 'Failed to remove whitelist rule.');
    } finally {
      setSavingWhitelist(false);
    }
  };

  const handleSendTestAlert = async () => {
    if (!token || testingAlert) return;
    setTestingAlert(true);
    setTestAlertOutcome('idle');
    if (testAlertTimerRef.current) window.clearTimeout(testAlertTimerRef.current);
    try {
      const res = await sendTestAlert(token);
      setTestAlertOutcome('success');
      showToast('success', `Test WhatsApp alert sent (${res.waMessageId || 'ok'}).`);
    } catch (err) {
      setTestAlertOutcome('error');
      handleApiError(err, 'Failed to send test alert.');
    } finally {
      setTestingAlert(false);
      testAlertTimerRef.current = window.setTimeout(() => setTestAlertOutcome('idle'), 2200);
    }
  };

  const handleRetryNotification = async (notificationId: number) => {
    if (!token || retryingId !== null) return;
    setRetryingId(notificationId);
    try {
      const res = await retryNotification(token, notificationId);
      await hydrateData(token);
      showToast(
        'success',
        `Notification #${res.notification.id} updated to ${res.notification.status}.`
      );
    } catch (err) {
      handleApiError(err, 'Retry failed.');
    } finally {
      setRetryingId(null);
    }
  };

  const handleRefreshNotifications = async () => {
    if (!token) return;
    setLoadingNotifications(true);
    try {
      await hydrateData(token);
    } finally {
      setLoadingNotifications(false);
    }
  };

  const handleExportCsv = async (params?: {
    status?: NotificationStatus;
    from?: string;
    to?: string;
  }) => {
    if (!token || exportingCsv) return;
    setExportingCsv(true);
    try {
      const { blob, filename } = await exportNotificationsCsv(token, params);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('success', 'CSV exported successfully.');
    } catch (err) {
      handleApiError(err, 'CSV export failed.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleSavePreferences = async (next: {
    preferredSenders: string[];
    priorityKeywords: string[];
    spamKeywords: string[];
  }) => {
    if (!token) return;
    setSavingPreferences(true);
    try {
      const res = await updatePreferences(token, next);
      setPreferences(res.preferences);
      await hydrateData(token);
      showToast('success', 'Preferences saved to MySQL.');
    } catch (err) {
      handleApiError(err, 'Failed to save preferences.');
    } finally {
      setSavingPreferences(false);
    }
  };

  const handleSaveProfile = async (next: { name: string; whatsappNumber: string }) => {
    if (!token) return;
    setSavingProfile(true);
    try {
      const res = await updateProfile(token, next);
      setUser(res.user);
      showToast('success', 'Profile & WhatsApp number updated.');
    } catch (err) {
      handleApiError(err, 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAutomation = async (
    next: Partial<{
      autoPollEnabled: boolean;
      aiSummaryEnabled: boolean;
      quietEnabled: boolean;
      quietStart: string;
      quietEnd: string;
      timezone: string;
      fallbackEnabled: boolean;
      telegramChatId: string | null;
    }>
  ) => {
    if (!token) return;
    setSavingAutomation(true);
    try {
      const res = await updateAutomationSettings(token, next);
      setAutomation(res.settings);
      setAutomationError(null);
      showToast('success', 'Automation settings updated.');
    } catch (err) {
      if (!(err instanceof ApiAuthError)) {
        setAutomationError(
          err instanceof Error ? err.message : 'Failed to update automation settings.'
        );
      }
      handleApiError(err, 'Failed to update automation settings.');
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleSendTelegramTest = async () => {
    if (!token || testingTelegram) return;
    setTestingTelegram(true);
    try {
      const res = await sendTelegramTest(token);
      showToast('success', `Telegram test alert sent (${res.messageId || 'ok'}).`);
    } catch (err) {
      handleApiError(err, 'Failed to send Telegram test alert.');
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleConnectGmail = async () => {
    if (!token) return;
    setConnectingGmail(true);
    try {
      const { url, mockGmail } = await fetchGmailConnectUrl(token);
      if (mockGmail) {
        const state = new URL(url).searchParams.get('state') || '';
        const res = await completeGmailCallback('mock_oauth_code', state);
        await hydrateData(token);
        showToast(
          'success',
          res.email ? `Gmail connected (${res.email}).` : 'Gmail connected (mock mode).'
        );
        return;
      }
      window.location.assign(url);
    } catch (err) {
      handleApiError(err, 'Could not fetch Gmail OAuth URL.');
    } finally {
      setConnectingGmail(false);
    }
  };

  const handleDisconnectGmail = async () => {
    if (!token) return;
    setDisconnectingGmail(true);
    try {
      await disconnectGmail(token);
      await hydrateData(token);
      showToast('success', 'Gmail disconnected and token deleted.');
    } catch (err) {
      handleApiError(err, 'Failed to disconnect Gmail.');
    } finally {
      setDisconnectingGmail(false);
    }
  };

  const handleDeleteAccount = async (payload: { password: string; confirm: string }) => {
    if (!token) return;
    setDeletingAccount(true);
    try {
      await deleteAccount(token, payload);
      handleLogout();
      setAuthNotice('Your account has been permanently deleted.');
    } catch (err) {
      if (
        err instanceof ApiAuthError &&
        /invalid or expired authentication|authentication required|authentication token|no longer exists/i.test(
          err.message
        )
      ) {
        setAuthNotice(err.message);
        handleLogout();
        return;
      }
      throw err instanceof Error ? err : new Error('Failed to delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <p className="text-sm text-ink-muted">Loading Mail2WhatsApp...</p>
      </div>
    );
  }

  if (!user || !token) {
    return (
      <ErrorBoundary>
        {showIntro && <IntroAnimation onComplete={handleIntroComplete} />}
        <SignedOutView
          onLogin={handleLogin}
          onRegister={handleRegister}
          onGoogleAuth={handleGoogleAuth}
          isSubmitting={authSubmitting}
          notice={authNotice}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="m2w-app-shell min-h-dvh lg:h-dvh bg-canvas dark:bg-[#09090B] text-ink dark:text-[#F4F4F5] flex flex-col lg:flex-row overflow-x-hidden lg:overflow-hidden transition-colors duration-150">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-sidebar dark:bg-[#121215] border-r border-border-hairline dark:border-[#27272A] p-4 shrink-0 h-full min-h-0 overflow-hidden">
          <div className="flex flex-col flex-1 min-h-0">
            <div className="mb-6 px-2.5 pt-1 flex items-center shrink-0">
              <BrandLogo isChecking={checkingEmails} />
            </div>

            <nav className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-1 pr-0.5">
              {(() => {
                const activeNavIdx = NAV_ITEMS.findIndex((item) => {
                  const isEmailsGroup =
                    item.id === 'inbox' &&
                    (activeView === 'inbox' || activeView === 'important' || activeView === 'spam');
                  return activeView === item.id || isEmailsGroup;
                });
                return activeNavIdx >= 0 ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 right-0 h-[40px] rounded-lg bg-brand-soft dark:bg-[#1E1B4B] transition-transform duration-200 ease-out"
                    style={{ transform: `translateY(${activeNavIdx * 44}px)` }}
                  />
                ) : null;
              })()}
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isEmailsGroup =
                  item.id === 'inbox' &&
                  (activeView === 'inbox' || activeView === 'important' || activeView === 'spam');
                const active = activeView === item.id || isEmailsGroup;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToView(item.id)}
                    className={`relative z-10 w-full flex items-center gap-3 px-3 h-[40px] rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'text-ink dark:text-[#E0E7FF]'
                        : 'text-ink-muted dark:text-[#A1A1AA] hover:bg-surface-muted dark:hover:bg-[#1C1C21]/70 hover:text-ink dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <Icon
                      key={active ? `${item.id}-active` : item.id}
                      className={`w-4 h-4 shrink-0 ${active ? 'm2w-nav-icon-bounce' : ''}`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer: User Profile + Sign Out + Theme Toggle */}
          <div className="pt-4 mt-2 border-t border-border-hairline dark:border-[#27272A] space-y-3 shrink-0">
            <div className="flex items-center gap-2.5 px-2">
              <div className="w-8 h-8 rounded-full bg-brand-soft dark:bg-[#1E1B4B] text-ink dark:text-[#C7D2FE] flex items-center justify-center text-xs font-bold shrink-0">
                {getInitials(user.name)}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink dark:text-[#F4F4F5] truncate">
                  {user.name}
                </p>
                <p className="text-[11px] font-mono text-ink-muted dark:text-[#A1A1AA] truncate">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-ink-muted dark:text-[#A1A1AA] hover:bg-[#FFF1F2] dark:hover:bg-[#4C0519]/60 hover:text-[#E11D48] dark:hover:text-[#FECDD3] transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
                className="p-2 rounded-lg border border-border-hairline dark:border-[#27272A] bg-surface-soft dark:bg-[#18181B] text-ink-muted dark:text-[#A1A1AA] hover:bg-surface-muted dark:hover:bg-[#27272A] transition-colors"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Top Bar */}
        <header className="lg:hidden bg-sidebar dark:bg-[#121215] border-b border-border-hairline dark:border-[#27272A] px-4 h-14 flex items-center justify-between sticky top-0 z-20">
          <BrandLogo isChecking={checkingEmails} compact />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-ink-muted dark:text-[#A1A1AA] hover:bg-surface-muted dark:hover:bg-[#1C1C21]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
              className="p-2 rounded-lg text-ink-muted dark:text-[#A1A1AA] hover:bg-surface-muted dark:hover:bg-[#1C1C21]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-sidebar dark:bg-[#121215] border-b border-border-hairline dark:border-[#27272A] px-4 py-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isEmailsGroup =
                item.id === 'inbox' &&
                (activeView === 'inbox' || activeView === 'important' || activeView === 'spam');
              const active = activeView === item.id || isEmailsGroup;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateToView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium ${
                    active
                      ? 'bg-brand-soft dark:bg-[#1E1B4B] text-ink dark:text-[#E0E7FF]'
                      : 'text-ink-muted dark:text-[#A1A1AA]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-[#E11D48] dark:text-[#FECDD3] hover:bg-[#FFF1F2] dark:hover:bg-[#4C0519]/60"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        {/* Main View */}
        <main
          ref={mainScrollRef}
          className="flex-1 min-w-0 min-h-0 lg:h-full lg:overflow-y-auto overflow-x-hidden"
        >
          <div className="m2w-main-inner p-4 sm:p-6 lg:p-8 max-w-[1184px] w-full mx-auto">
          {toast && (
            <div
              role="status"
              className={`mb-5 p-3.5 rounded-xl border text-sm flex items-center gap-2.5 ${
                toast.kind === 'success'
                  ? 'bg-success-bg dark:bg-[#052E16] border-success-alt dark:border-[#047857] text-success-ink dark:text-[#6EE7B7]'
                  : 'bg-danger-alt dark:bg-[#4C0519] border-danger-bg dark:border-[#9F1239] text-danger-ink dark:text-[#FECDD3]'
              }`}
            >
              {toast.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          <div key={activeView} className="m2w-page-enter min-w-0">
          {(activeView === 'dashboard' || activeView === 'details') && (
            <DashboardView
              section={activeView === 'details' ? 'details' : 'overview'}
              user={user}
              summary={summary}
              analytics={analytics}
              notifications={notifications}
              health={health}
              whatsappStatus={whatsappStatus}
              waWebStatus={waWebStatus}
              autoCheckEnabled={autoCheckEnabled}
              autoCheckCountdownSec={autoCheckCountdownSec}
              lastCheckedAt={lastCheckedAt}
              checking={checkingEmails}
              testingAlert={testingAlert}
              testAlertOutcome={testAlertOutcome}
              retryingId={retryingId}
              onToggleAutoCheck={setAutoCheckEnabled}
              onCheckEmails={handleCheckEmails}
              onSendTestAlert={handleSendTestAlert}
              onRetry={handleRetryNotification}
              onNavigate={navigateToView}
            />
          )}

          {(activeView === 'inbox' || activeView === 'important' || activeView === 'spam') && (
            <EmailsView
              mode={activeView}
              notifications={notifications}
              deliveryLogs={deliveryLogs}
              recipientNumber={user.whatsappNumber}
              lastCheckedAt={lastCheckedAt}
              checking={checkingEmails}
              retryingId={retryingId}
              onModeChange={navigateToView}
              onCheckEmails={handleCheckEmails}
              onRetry={handleRetryNotification}
            />
          )}

          {activeView === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              deliveryLogs={deliveryLogs}
              recipientNumber={user.whatsappNumber}
              lastCheckedAt={lastCheckedAt}
              loading={loadingNotifications}
              exportingCsv={exportingCsv}
              testingAlert={testingAlert}
              retryingId={retryingId}
              retryingLogId={retryingLogId}
              onRefresh={handleRefreshNotifications}
              onExportCsv={handleExportCsv}
              onSendTestAlert={handleSendTestAlert}
              onRetry={handleRetryNotification}
              onRetryDeliveryLog={handleRetryDeliveryLog}
            />
          )}

          {activeView === 'analytics' && (
            <AnalyticsView
              notifications={notifications}
              exportingCsv={exportingCsv}
              onExportCsv={handleExportCsv}
              onNavigate={navigateToView}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              user={user}
              preferences={preferences}
              automation={automation}
              automationError={automationError}
              whitelistRules={whitelistRules}
              savingWhitelist={savingWhitelist}
              waWebStatus={waWebStatus}
              connectingWaWeb={connectingWaWeb}
              routingRoles={routingRoles}
              routingRules={routingRules}
              savingRouting={savingRouting}
              gmailConnected={Boolean(summary?.gmailConnected)}
              savingPreferences={savingPreferences}
              savingProfile={savingProfile}
              savingAutomation={savingAutomation}
              testingTelegram={testingTelegram}
              connectingGmail={connectingGmail}
              disconnectingGmail={disconnectingGmail}
              deletingAccount={deletingAccount}
              onSavePreferences={handleSavePreferences}
              onAddWhitelistRule={handleAddWhitelistRule}
              onDeleteWhitelistRule={handleDeleteWhitelistRule}
              onStartWaQr={handleStartWaQr}
              onRequestWaPairing={handleRequestWaPairing}
              onDisconnectWaWeb={handleDisconnectWaWeb}
              onCreateRoutingRole={handleCreateRoutingRole}
              onToggleRoutingRole={handleToggleRoutingRole}
              onDeleteRoutingRole={handleDeleteRoutingRole}
              onCreateRoutingRule={handleCreateRoutingRule}
              onToggleRoutingRule={handleToggleRoutingRule}
              onDeleteRoutingRule={handleDeleteRoutingRule}
              onSaveProfile={handleSaveProfile}
              onSaveAutomation={handleSaveAutomation}
              onSendTelegramTest={handleSendTelegramTest}
              onConnectGmail={handleConnectGmail}
              onDisconnectGmail={handleDisconnectGmail}
              onDeleteAccount={handleDeleteAccount}
              onLogout={handleLogout}
            />
          )}
          </div>
          </div>
        </main>
      </div>
    </ErrorBoundary>
  );
}
