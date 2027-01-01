import type {
  AnalyticsSummary,
  AutomationSettings,
  DashboardSummary,
  DeliveryLogEntry,
  EmailCheckResult,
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
} from '../types/app';

const TOKEN_STORAGE_KEY = 'mail2whatsapp_jwt';
const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

export class ApiAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiAuthError';
  }
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    message?: string;
    code?: string;
  };
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    token?: string | null;
    body?: Record<string, unknown>;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;

  if (res.status === 401) {
    throw new ApiAuthError(payload.error?.message || 'Session expired. Please sign in again.');
  }

  if (!res.ok || !payload.success || payload.data === undefined) {
    throw new Error(payload.error?.message || `Request failed (${res.status})`);
  }

  return payload.data;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return apiRequest<HealthStatus>('/api/health');
}

export async function registerUser(payload: {
  name: string;
  email: string;
  password: string;
  whatsappNumber?: string;
}): Promise<{ user: UserProfile; token: string }> {
  return apiRequest('/api/auth/register', { method: 'POST', body: payload });
}

export async function loginUser(payload: {
  email: string;
  password: string;
}): Promise<{ user: UserProfile; token: string }> {
  return apiRequest('/api/auth/login', { method: 'POST', body: payload });
}

export async function loginWithGoogle(
  credential: string
): Promise<{ user: UserProfile; token: string }> {
  return apiRequest('/api/auth/google', {
    method: 'POST',
    body: { credential },
  });
}

export async function fetchCurrentUser(token: string): Promise<{ user: UserProfile }> {
  return apiRequest('/api/auth/me', { token });
}

export async function updateProfile(
  token: string,
  payload: { name?: string; whatsappNumber?: string }
): Promise<{ user: UserProfile }> {
  return apiRequest('/api/auth/me', { method: 'PUT', token, body: payload });
}

export async function deleteAccount(
  token: string,
  payload: { password: string; confirm: boolean | string }
): Promise<{ deleted: boolean }> {
  return apiRequest('/api/auth/me', { method: 'DELETE', token, body: payload });
}

export async function fetchDashboardSummary(token: string): Promise<DashboardSummary> {
  return apiRequest('/api/dashboard/summary', { token });
}

export async function fetchPreferences(token: string): Promise<{ preferences: UserPreferences }> {
  return apiRequest('/api/preferences', { token });
}

export async function updatePreferences(
  token: string,
  payload: {
    preferredSenders: string[];
    priorityKeywords: string[];
    spamKeywords: string[];
  }
): Promise<{ preferences: UserPreferences }> {
  return apiRequest('/api/preferences', { method: 'PUT', token, body: payload });
}

export async function fetchGmailConnectUrl(
  token: string
): Promise<{ url: string; mockGmail?: boolean }> {
  return apiRequest('/api/gmail/connect-url', { token });
}

export async function completeGmailCallback(
  code: string,
  state: string
): Promise<{ connected: boolean; email: string | null }> {
  const qs = new URLSearchParams({ code, state }).toString();
  return apiRequest(`/api/gmail/callback?${qs}`);
}

export async function disconnectGmail(
  token: string
): Promise<{ disconnected: boolean; wasConnected: boolean }> {
  return apiRequest('/api/gmail/disconnect', { method: 'DELETE', token });
}

export async function checkEmailsNow(token: string): Promise<EmailCheckResult> {
  return apiRequest('/api/emails/check', { method: 'POST', token });
}

export async function fetchNotifications(
  token: string,
  params: { status?: NotificationStatus; limit?: number; offset?: number } = {}
): Promise<{
  items: NotificationRecord[];
  total: number;
  limit: number;
  offset: number;
}> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest(`/api/notifications${suffix}`, { token });
}

export async function sendTestAlert(
  token: string
): Promise<{ sent: boolean; waMessageId: string | null }> {
  return apiRequest('/api/notifications/test', { method: 'POST', token });
}

export async function retryNotification(
  token: string,
  notificationId: number
): Promise<{ notification: NotificationRecord }> {
  return apiRequest(`/api/notifications/${notificationId}/retry`, {
    method: 'POST',
    token,
  });
}

export async function exportNotificationsCsv(
  token: string,
  params: { status?: NotificationStatus; from?: string; to?: string } = {}
): Promise<{ blob: Blob; filename: string }> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  const res = await fetch(`${API_BASE_URL}/api/notifications/export${suffix}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'text/csv',
    },
  });

  if (res.status === 401) {
    const payload = (await res.json().catch(() => ({}))) as ApiEnvelope<never>;
    throw new ApiAuthError(payload.error?.message || 'Session expired. Please sign in again.');
  }

  if (!res.ok) {
    const payload = (await res.json().catch(() => ({}))) as ApiEnvelope<never>;
    throw new Error(payload.error?.message || `CSV export failed (${res.status})`);
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : 'mail2whatsapp-notifications.csv';
  const blob = await res.blob();
  return { blob, filename };
}

export async function fetchAutomationSettings(
  token: string
): Promise<{ settings: AutomationSettings }> {
  return apiRequest('/api/automation', { token });
}

export async function updateAutomationSettings(
  token: string,
  payload: Partial<{
    autoPollEnabled: boolean;
    aiSummaryEnabled: boolean;
    quietEnabled: boolean;
    quietStart: string;
    quietEnd: string;
    timezone: string;
    fallbackEnabled: boolean;
    telegramChatId: string | null;
  }>
): Promise<{ settings: AutomationSettings }> {
  return apiRequest('/api/automation', { method: 'PUT', token, body: payload });
}

export async function sendTelegramTest(
  token: string
): Promise<{ sent: boolean; messageId: string | null }> {
  return apiRequest('/api/automation/telegram/test', { method: 'POST', token });
}

export async function fetchWhatsAppStatus(token: string): Promise<WhatsAppStatus> {
  return apiRequest('/api/whatsapp/status', { token });
}

export async function fetchWhatsAppLogs(
  token: string
): Promise<{ logs: DeliveryLogEntry[] }> {
  return apiRequest('/api/whatsapp/logs', { token });
}

export async function retryWhatsAppLog(
  token: string,
  logId: string
): Promise<{ log: DeliveryLogEntry }> {
  return apiRequest(`/api/whatsapp/retry/${encodeURIComponent(logId)}`, {
    method: 'POST',
    token,
  });
}

export async function fetchWhitelist(
  token: string
): Promise<{ rules: WhitelistRule[] }> {
  return apiRequest('/api/whitelist', { token });
}

export async function addWhitelistRule(
  token: string,
  payload: { type: 'sender' | 'keyword'; value: string }
): Promise<{ rule: WhitelistRule }> {
  return apiRequest('/api/whitelist', { method: 'POST', token, body: payload });
}

export async function deleteWhitelistRule(
  token: string,
  ruleId: string
): Promise<{ deleted: boolean; id: string }> {
  return apiRequest(`/api/whitelist/${encodeURIComponent(ruleId)}`, {
    method: 'DELETE',
    token,
  });
}

export async function fetchAnalyticsSummary(token: string): Promise<AnalyticsSummary> {
  return apiRequest('/api/analytics/summary', { token });
}

export async function fetchWhatsAppConnectStatus(token: string): Promise<WhatsAppWebStatus> {
  return apiRequest('/api/whatsapp/connect/status', { token });
}

export async function startWhatsAppQr(token: string): Promise<WhatsAppWebStatus> {
  return apiRequest('/api/whatsapp/connect/qr', { method: 'POST', token });
}

export async function requestWhatsAppPairingCode(
  token: string,
  phone: string
): Promise<WhatsAppWebStatus> {
  return apiRequest('/api/whatsapp/connect/pairing-code', {
    method: 'POST',
    token,
    body: { phone },
  });
}

export async function disconnectWhatsAppSession(token: string): Promise<WhatsAppWebStatus> {
  return apiRequest('/api/whatsapp/connect/disconnect', { method: 'POST', token });
}

export async function fetchRoutingRoles(token: string): Promise<{ roles: RoutingRole[] }> {
  return apiRequest('/api/routing/roles', { token });
}

export async function createRoutingRole(
  token: string,
  payload: { roleName: string; whatsappNumber: string; isDefault?: boolean; enabled?: boolean }
): Promise<{ role: RoutingRole }> {
  return apiRequest('/api/routing/roles', { method: 'POST', token, body: payload });
}

export async function updateRoutingRole(
  token: string,
  id: number,
  payload: Partial<{ roleName: string; whatsappNumber: string; isDefault: boolean; enabled: boolean }>
): Promise<{ role: RoutingRole }> {
  return apiRequest(`/api/routing/roles/${id}`, { method: 'PUT', token, body: payload });
}

export async function deleteRoutingRole(
  token: string,
  id: number
): Promise<{ deleted: boolean; id: number }> {
  return apiRequest(`/api/routing/roles/${id}`, { method: 'DELETE', token });
}

export async function fetchRoutingRules(token: string): Promise<{ rules: RoutingRule[] }> {
  return apiRequest('/api/routing/rules', { token });
}

export async function createRoutingRule(
  token: string,
  payload: {
    roleId: number;
    matchType: RoutingMatchType;
    matchValue: string;
    priorityOrder?: number;
    enabled?: boolean;
  }
): Promise<{ rule: RoutingRule }> {
  return apiRequest('/api/routing/rules', { method: 'POST', token, body: payload });
}

export async function updateRoutingRule(
  token: string,
  id: number,
  payload: Partial<{
    roleId: number;
    matchType: RoutingMatchType;
    matchValue: string;
    priorityOrder: number;
    enabled: boolean;
  }>
): Promise<{ rule: RoutingRule }> {
  return apiRequest(`/api/routing/rules/${id}`, { method: 'PUT', token, body: payload });
}

export async function deleteRoutingRule(
  token: string,
  id: number
): Promise<{ deleted: boolean; id: number }> {
  return apiRequest(`/api/routing/rules/${id}`, { method: 'DELETE', token });
}
