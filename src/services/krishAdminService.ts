const rawEnvUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const API_BASE = `${rawEnvUrl}/api/krish-admin`;

export const KRISH_ADMIN_TOKEN_KEY = 'tobeque_krish_admin_token';

export interface KrishCoupon {
  id: string;
  _id?: string;
  code: string;
  type: 'percentage' | 'flat' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number | null;
  usageLimit: number;
  usedCount: number;
  startDate: string;
  expiryDate: string;
  status: boolean;
  freeShipping: boolean;
  show_on_event_form: boolean;
}

export interface KrishEventManager {
  id: string;
  _id?: string;
  name: string;
  username: string;
  email: string;
  status: boolean;
  lastLoginAt?: string | null;
  assignedEvents?: Array<{ id: string; name: string; status: string; eventDate: string }>;
}

export interface KrishEvent {
  id: string;
  name: string;
  description: string;
  eventDate: string;
  status: 'draft' | 'active' | 'paused' | 'completed';
  promoCodes: KrishCoupon[];
  allowAllManagers?: boolean;
  assignedManagers: KrishEventManager[];
  registrationLimit?: number | null;
  promoAssignmentLimits?: Array<{ couponId: string; limit: number }>;
  stats?: {
    participantCount: number;
    totalRegistrations: number;
    assignedRewardCount: number;
    redeemedRewardCount: number;
    unusedRewardCount: number;
  };
}

export interface KrishParticipant {
  id: string;
  studentName: string;
  phone: string;
  email: string;
  event?: { id?: string; _id?: string; name: string; eventDate: string; status: string } | null;
  eventManager?: { id?: string; _id?: string; name: string; username: string; email: string } | null;
  coupon?: { id?: string; _id?: string; code: string; type: string; discountValue: number } | null;
  otpVerified: boolean;
  assignmentStatus: string;
  smsStatus: string;
  smsError?: string;
  redeemedOrder?: {
    id?: string;
    _id?: string;
    orderNumber: string;
    totalAmount: number;
    discountAmount: number;
    orderStatus: string;
  } | null;
  createdAt: string;
}

export interface KrishParticipantStats {
  totalRegistrations: number;
  totalOtpVerified: number;
  totalAssignedRewards: number;
  totalRedeemedRewards: number;
  remainingUnusedRewards: number;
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

function authHeaders(token: string) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export function getStoredKrishToken(): string | null {
  return localStorage.getItem(KRISH_ADMIN_TOKEN_KEY);
}

export function storeKrishToken(token: string): void {
  localStorage.setItem(KRISH_ADMIN_TOKEN_KEY, token);
}

export function clearKrishToken(): void {
  localStorage.removeItem(KRISH_ADMIN_TOKEN_KEY);
}

export async function loginKrishAdmin(password: string): Promise<string> {
  const data = await requestJson(
    `${API_BASE}/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    },
    'Authentication failed'
  );
  return data.token;
}

export async function verifyKrishAdminSession(token: string): Promise<boolean> {
  await requestJson(
    `${API_BASE}/me`,
    { headers: { Authorization: `Bearer ${token}` } },
    'Session expired'
  );
  return true;
}

// Events
export async function fetchKrishEvents(token: string): Promise<KrishEvent[]> {
  const data = await requestJson(`${API_BASE}/events`, { headers: authHeaders(token) });
  return data.events || [];
}

export async function createKrishEvent(token: string, payload: any): Promise<KrishEvent> {
  const data = await requestJson(`${API_BASE}/events`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function updateKrishEvent(token: string, id: string, payload: any): Promise<KrishEvent> {
  const data = await requestJson(`${API_BASE}/events/${id}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function updateKrishEventStatus(token: string, id: string, status: string): Promise<KrishEvent> {
  const data = await requestJson(`${API_BASE}/events/${id}/status`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ status }),
  });
  return data.event;
}

export async function deleteKrishEvent(token: string, id: string): Promise<void> {
  await requestJson(`${API_BASE}/events/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

// Participants & Reporting
export async function fetchKrishParticipants(
  token: string,
  params: Record<string, string>
): Promise<{ stats: KrishParticipantStats; participants: KrishParticipant[] }> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== '' && v !== undefined)
  ).toString();
  const data = await requestJson(`${API_BASE}/events/participants${qs ? `?${qs}` : ''}`, {
    headers: authHeaders(token),
  });
  return {
    stats: data.stats,
    participants: data.participants || [],
  };
}

export async function deleteKrishParticipant(token: string, id: string): Promise<{ message: string }> {
  return requestJson(`${API_BASE}/events/participants/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

// Event Managers
export async function fetchKrishManagers(token: string): Promise<KrishEventManager[]> {
  const data = await requestJson(`${API_BASE}/event-managers`, { headers: authHeaders(token) });
  return data.managers || [];
}

export async function createKrishManager(token: string, payload: any): Promise<KrishEventManager> {
  const data = await requestJson(`${API_BASE}/event-managers`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return data.manager;
}

export async function updateKrishManager(token: string, id: string, payload: any): Promise<KrishEventManager> {
  const data = await requestJson(`${API_BASE}/event-managers/${id}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return data.manager;
}

export async function resetKrishManagerPassword(token: string, id: string, password: string): Promise<void> {
  await requestJson(`${API_BASE}/event-managers/${id}/password`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ password }),
  });
}

export async function toggleKrishManagerStatus(token: string, id: string, status: boolean): Promise<void> {
  await requestJson(`${API_BASE}/event-managers/${id}/status`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ status }),
  });
}

// Promo Codes
export async function fetchKrishCoupons(token: string): Promise<KrishCoupon[]> {
  const data = await requestJson(`${API_BASE}/coupons`, { headers: authHeaders(token) });
  return data.coupons || [];
}

export async function fetchKrishEligibleCoupons(token: string): Promise<KrishCoupon[]> {
  const data = await requestJson(`${API_BASE}/coupons/event-eligible`, { headers: authHeaders(token) });
  return data.coupons || [];
}

export async function createKrishCoupon(token: string, payload: any): Promise<KrishCoupon> {
  const data = await requestJson(`${API_BASE}/coupons`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return data.coupon;
}

export async function updateKrishCoupon(token: string, id: string, payload: any): Promise<KrishCoupon> {
  const data = await requestJson(`${API_BASE}/coupons/${id}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return data.coupon;
}
