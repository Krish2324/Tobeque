const rawEnvUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${rawEnvUrl}/api/event-portal`;

export const EVENT_MANAGER_TOKEN_KEY = 'tobeque_event_manager_token';

export interface EventManagerProfile {
  id: string;
  name: string;
  username: string;
  email: string;
  status: boolean;
  lastLoginAt?: string | null;
}

export interface PortalCoupon {
  id: string;
  code: string;
  type: 'percentage' | 'flat' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number | null;
  expiryDate: string;
  freeShipping?: boolean;
  discountLabel: string;
  availableSlots?: number | null;
}

export interface PortalEvent {
  id: string;
  name: string;
  description?: string;
  eventDate: string;
  status: 'draft' | 'active' | 'paused' | 'completed';
  registrationLimit?: number | null;
  registrationCount?: number;
  promoCodes: PortalCoupon[];
}

export interface EventRegistrationResult {
  registrationId: string;
  firstName?: string;
  lastName?: string;
  studentName: string;
  phone: string;
  email: string;
  eventName: string;
  promoCode: string;
  discountLabel: string;
  assignmentStatus: string;
  smsStatus: string;
  smsError?: string;
  emailStatus?: string;
  emailError?: string;
}

export interface EventPortalData {
  events: PortalEvent[];
  promoCodes: PortalCoupon[];
  canRegisterWithoutEvent: boolean;
}

export interface RegisteredCustomerLookup {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  phoneVerified: boolean;
  assignedCoupons: Array<{
    couponId: string;
    code: string;
    status: string;
  }>;
}

async function requestJson(url: string, options: RequestInit = {}, defaultErr = 'Request failed') {
  const res = await fetch(url, options);
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Connection Error (${res.status}): Server returned unexpected response.`);
  }
  if (!res.ok || !data.success) {
    const err = new Error(data.error || data.message || defaultErr) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

export function getStoredManagerToken(): string | null {
  return localStorage.getItem(EVENT_MANAGER_TOKEN_KEY);
}

export function storeManagerToken(token: string): void {
  localStorage.setItem(EVENT_MANAGER_TOKEN_KEY, token);
}

export function clearManagerToken(): void {
  localStorage.removeItem(EVENT_MANAGER_TOKEN_KEY);
}

export async function loginEventManager(identifier: string, password: string): Promise<{ token: string; manager: EventManagerProfile }> {
  return requestJson(
    `${API_BASE}/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password })
    },
    'Login failed'
  );
}

export async function fetchEventManagerMe(token: string): Promise<EventManagerProfile> {
  const data = await requestJson(
    `${API_BASE}/me`,
    {
      headers: { Authorization: `Bearer ${token}` }
    },
    'Session expired'
  );
  return data.manager;
}

export async function logoutEventManager(token: string): Promise<void> {
  try {
    await fetch(`${API_BASE}/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
  } finally {
    clearManagerToken();
  }
}

export async function fetchEventPortalData(token: string): Promise<EventPortalData> {
  const data = await requestJson(
    `${API_BASE}/events`,
    {
      headers: { Authorization: `Bearer ${token}` }
    },
    'Failed to load event offers'
  );
  const events: PortalEvent[] = data.events || [];
  const promoCodes: PortalCoupon[] = data.promoCodes || (events[0]?.promoCodes ?? []);
  return {
    events,
    promoCodes,
    canRegisterWithoutEvent: Boolean(data.canRegisterWithoutEvent)
  };
}

export async function fetchAssignedPortalEvents(token: string): Promise<PortalEvent[]> {
  const data = await fetchEventPortalData(token);
  return data.events;
}

export async function lookupRegisteredCustomer(
  token: string,
  phone: string
): Promise<{ found: boolean; customer: RegisteredCustomerLookup }> {
  return requestJson(
    `${API_BASE}/customers/lookup`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ phone })
    },
    'Failed to verify registered phone number'
  );
}

export async function sendRegisteredCustomerOtp(
  token: string,
  phone: string
): Promise<{ challengeId: string; phone: string; message: string; resendCooldownSeconds: number }> {
  return requestJson(
    `${API_BASE}/customers/send-otp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ phone })
    },
    'Failed to send OTP'
  );
}

export async function resendRegisteredCustomerOtp(
  token: string,
  challengeId: string
): Promise<{ message: string; resendCooldownSeconds: number }> {
  return requestJson(
    `${API_BASE}/customers/resend-otp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ challengeId })
    },
    'Failed to resend OTP'
  );
}

export async function verifyRegisteredCustomerOtp(
  token: string,
  challengeId: string,
  otp: string
): Promise<{ found: boolean; verificationToken?: string; customer: RegisteredCustomerLookup }> {
  return requestJson(
    `${API_BASE}/customers/verify-otp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ challengeId, otp })
    },
    'Failed to verify OTP'
  );
}

export async function submitEventRegistration(
  token: string,
  payload: {
    eventId?: string;
    couponId: string;
    firstName: string;
    lastName?: string;
    phone: string;
    email: string;
    verificationToken?: string;
  }
): Promise<{ registration: EventRegistrationResult; message: string }> {
  return requestJson(
    `${API_BASE}/registrations`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    },
    'Failed to complete registration'
  );
}

export async function sendRegistrationOtp(
  token: string,
  payload: {
    eventId?: string;
    couponId: string;
    firstName: string;
    lastName?: string;
    phone: string;
    email: string;
  }
): Promise<{ registrationId: string; phone: string; message: string; resendCooldownSeconds: number }> {
  return requestJson(
    `${API_BASE}/registrations/send-otp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    },
    'Failed to send OTP'
  );
}

export async function resendRegistrationOtp(
  token: string,
  registrationId: string
): Promise<{ message: string; resendCooldownSeconds: number }> {
  return requestJson(
    `${API_BASE}/registrations/${registrationId}/resend-otp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      }
    },
    'Failed to resend OTP'
  );
}

export async function verifyRegistrationOtp(
  token: string,
  registrationId: string,
  otp: string
): Promise<{ registration: EventRegistrationResult; message: string }> {
  return requestJson(
    `${API_BASE}/registrations/${registrationId}/verify-otp`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ otp })
    },
    'Failed to verify OTP'
  );
}

export async function retryRegistrationSms(
  token: string,
  registrationId: string
): Promise<{ smsStatus: string; smsError?: string }> {
  return requestJson(
    `${API_BASE}/registrations/${registrationId}/retry-sms`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      }
    },
    'Failed to retry SMS'
  );
}
