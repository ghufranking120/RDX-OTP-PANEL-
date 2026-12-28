export interface SiteSettings {
  brand_name: string;
  agency_name: string;
  tagline: string;
  logo_url: string;
  announcement_enabled: string;
  announcement_text: string;
  support_whatsapp: string;
  support_telegram?: string;
  support_email: string;
  youtube_channel_url?: string;
  whatsapp_channel_url?: string;
  maintenance_mode: string;
  maintenance_message: string;
  referral_commission_percent?: string;
  order_expiry_minutes?: string;
  min_deposit_usd?: string;
}

export interface Country {
  id: number;
  code: string;
  name: string;
  flag: string;
  dial_code: string;
  provider_country_id?: string | null;
  enabled?: number;
}

export interface ServiceItem {
  id: number;
  slug: string;
  name: string;
  category: 'sms' | 'otp' | 'platform';
  description: string;
  provider_service_code?: string | null;
  enabled?: number;
}

export interface InventoryItem {
  id: number;
  country_id: number;
  service_id: number;
  cost_cents?: number;
  price_cents: number;
  stock: number;
  provider_supported: number;
  country_code: string;
  country_name: string;
  country_flag: string;
  dial_code: string;
  provider_country_id?: string | null;
  service_slug: string;
  service_name: string;
  service_category: string;
  provider_service_code?: string | null;
}

export interface PaymentMethod {
  id: number;
  name: string;
  account_title: string;
  account_number: string;
  instructions: string;
  min_amount_cents: number;
  max_amount_cents: number;
  fee_percent?: number;
  enabled?: number;
}

export interface PublicBootstrap {
  settings: SiteSettings;
  currencyRates: Record<string, number>;
  countries: Country[];
  services: ServiceItem[];
  inventory: InventoryItem[];
  paymentMethods: PaymentMethod[];
  providersConfigured: {
    sms: boolean;
    paymentGateway: boolean;
    primaryProviderName?: string | null;
  };
  googleAuthEnabled: boolean;
}

export interface UserProfile {
  id: number;
  full_name: string;
  username: string;
  email: string;
  auth_provider?: 'email' | 'google';
  email_verified: number;
  two_factor_enabled: number;
  login_alerts: number;
  wallet_balance_cents: number;
  total_deposits_cents: number;
  total_spent_cents: number;
  referral_code?: string | null;
  referral_earnings_cents?: number;
  is_suspended?: number;
  api_key_prefix?: string | null;
  api_key_created_at?: string | null;
  webhook_url?: string | null;
  default_country_code?: string | null;
  created_at: string;
}

export interface OrderRecord {
  id: string;
  country_id: number;
  service_id: number;
  country_name: string;
  country_flag: string;
  service_name: string;
  phone_number: string | null;
  otp_code: string | null;
  sms_text?: string | null;
  price_cents: number;
  cost_cents?: number;
  status: 'Pending' | 'Active' | 'Completed' | 'Cancelled' | 'Refunded';
  refund_status: 'None' | 'Refunded';
  provider_ref: string | null;
  provider_id?: number | null;
  order_source?: 'web' | 'api';
  expires_at: string;
  created_at: string;
}

export interface DepositRecord {
  id: string;
  method_name: string;
  amount_cents: number;
  reference_code: string;
  proof_filename: string | null;
  status: 'Pending' | 'Approved' | 'Rejected';
  admin_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface TransactionRecord {
  id: string;
  type: 'deposit' | 'purchase' | 'refund' | 'adjustment' | 'bonus' | 'referral';
  amount_cents: number;
  balance_after_cents: number;
  description: string;
  reference_id: string | null;
  created_at: string;
}

export interface TicketMessage {
  id: number;
  sender_role: 'user' | 'support';
  sender_name: string;
  message: string;
  created_at: string;
}

export interface SupportTicket {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: 'Open' | 'Answered' | 'Closed';
  created_at: string;
  updated_at: string;
  messages: TicketMessage[];
}

export interface AppNotification {
  id: number;
  category: 'order' | 'payment' | 'security' | 'announcement' | 'support';
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface ActiveSession {
  id: number;
  device_label: string;
  ip_address: string;
  created_at: string;
  last_active_at: string;
  expires_at: string;
  isCurrent: boolean;
}

export interface LoginHistoryRow {
  id: number;
  ip_address: string;
  device_label: string;
  status: 'success' | 'failed';
  created_at: string;
}

export type SmsProviderProtocol = 'sms_activate' | 'fivesim' | 'smspool' | 'rest_bearer' | 'query_api';

export interface SmsProviderItem {
  id: number;
  name: string;
  protocol: SmsProviderProtocol;
  base_url: string;
  has_api_key: boolean;
  masked_key: string;
  profit_margin_percent: number;
  is_primary: number;
  enabled: number;
  last_balance: string | null;
  last_status: string | null;
  last_tested_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PromoCode {
  id: number;
  code: string;
  description: string;
  bonus_type: 'fixed' | 'percent';
  bonus_value: number;
  min_deposit_cents: number;
  max_uses: number;
  used_count: number;
  active: number;
  expires_at: string | null;
  created_at: string;
}

export interface ReferralData {
  referralCode: string;
  commissionPercent: number;
  totalEarnedCents: number;
  totalInvited: number;
  invitedUsers: Array<{
    id: number;
    username: string;
    total_deposits_cents: number;
    created_at: string;
  }>;
  earnings: Array<{
    id: string;
    amount_cents: number;
    description: string;
    created_at: string;
  }>;
}

export interface AuditLogItem {
  id: number;
  actor: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
}
