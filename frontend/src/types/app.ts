export type NotificationStatus =
  | 'pending'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'skipped'
  | 'held';

export type AppView =
  | 'dashboard'
  | 'details'
  | 'inbox'
  | 'important'
  | 'spam'
  | 'notifications'
  | 'analytics'
  | 'settings';

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  whatsappNumber: string;
  googleId?: string;
  picture?: string | null;
  authProvider?: string;
  createdAt: string;
}

export interface UserPreferences {
  id?: number;
  userId: number;
  preferredSenders: string[];
  priorityKeywords: string[];
  spamKeywords: string[];
  updatedAt: string | null;
}

export interface NotificationRecord {
  id: number;
  userId: number;
  emailId: string;
  sender: string;
  subject: string;
  summary?: string | null;
  urgency?: 'HIGH' | 'MEDIUM' | 'LOW' | null;
  matchReason: string | null;
  status: NotificationStatus;
  deliveryChannel?: 'whatsapp' | 'telegram' | null;
  matchedRole?: string | null;
  waMessageId: string | null;
  sentAt: string | null;
  digestSentAt?: string | null;
}

export interface DashboardSummaryCounts {
  total: number;
  pending: number;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  skipped: number;
  held?: number;
}

export interface DashboardSummary {
  gmailConnected: boolean;
  summary: DashboardSummaryCounts;
  preferences: UserPreferences;
  recentNotifications: NotificationRecord[];
}

export interface EmailCheckResult {
  fetched: number;
  spam: number;
  sent: number;
  skipped: number;
  failed: number;
}

export interface HealthStatus {
  status: string;
  service: string;
  timestamp: string;
}

export interface AutomationSettings {
  userId: number;
  autoPollEnabled: boolean;
  aiSummaryEnabled: boolean;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  timezone: string;
  fallbackEnabled: boolean;
  telegramChatId: string | null;
  lastCheckedAt: string | null;
  updatedAt: string | null;
}

export type EmailPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export interface WhatsAppStatus {
  mode: 'template_mode' | 'sandbox_body';
  configured: boolean;
  lastSentAt: string | null;
}

export interface RoutingRole {
  id: number;
  userId: number;
  roleName: string;
  whatsappNumber: string;
  isDefault: boolean;
  enabled: boolean;
  createdAt: string;
}

export type RoutingMatchType = 'keyword' | 'sender' | 'domain' | 'priority';

export interface RoutingRule {
  id: number;
  userId: number;
  roleId: number;
  roleName: string | null;
  matchType: RoutingMatchType;
  matchValue: string;
  priorityOrder: number;
  enabled: boolean;
  createdAt: string;
}

export interface WhatsAppWebStatus {
  status: 'disconnected' | 'qr' | 'pairing' | 'connected';
  qrDataUrl: string | null;
  pairingCode: string | null;
  phone: string | null;
}

export interface DeliveryLogEntry {
  id: string;
  userId: number | null;
  notificationId: number | null;
  emailSubject: string;
  sender: string;
  recipient: string | null;
  twilioSid: string | null;
  status: 'sent' | 'delivered' | 'failed' | 'preview_only';
  errorMessage: string | null;
  summary: string | null;
  priority: EmailPriority | null;
  actionNeeded: string | null;
  suggestedReplies?: string[];
  timestamp: string;
}

export interface AnalyticsDailyPoint {
  date: string;
  emailsScanned: number;
  spamBlocked: number;
  alertsSent: number;
  alertsFailed: number;
}

export interface PriorityBreakdown {
  HIGH: number;
  MEDIUM: number;
  LOW: number;
}

export interface AnalyticsSummary {
  daily: AnalyticsDailyPoint[];
  totals: {
    totalScanned: number;
    totalSpamBlocked: number;
    totalAlertsSent: number;
    totalFailed: number;
  };
  priorityBreakdown: PriorityBreakdown;
}

export interface WhitelistRule {
  id: string;
  userId: number | null;
  type: 'sender' | 'keyword';
  value: string;
  createdAt: string;
}
