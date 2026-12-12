import React, { useState, useEffect, useCallback } from 'react';
import logoImage from '../../assets/Tobeque-Logo-290x57.webp';
import {
  getStoredKrishToken,
  storeKrishToken,
  clearKrishToken,
  loginKrishAdmin,
  verifyKrishAdminSession,
  fetchKrishEvents,
  createKrishEvent,
  updateKrishEvent,
  updateKrishEventStatus,
  deleteKrishEvent,
  fetchKrishParticipants,
  deleteKrishParticipant,
  fetchKrishManagers,
  fetchKrishCoupons,
  fetchKrishEligibleCoupons,
  createKrishCoupon,
  updateKrishCoupon,
  type KrishEvent,
  type KrishEventManager,
  type KrishCoupon,
  type KrishParticipant,
  type KrishParticipantStats,
} from '../../services/krishAdminService';

type AdminTab = 'events' | 'participants' | 'coupons';

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-neutral-100 text-neutral-600',
  active: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  paused: 'bg-amber-50 text-amber-700 border border-amber-200',
  completed: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
};

export function KrishAdminPage() {
  const [token, setToken] = useState<string | null>(() => getStoredKrishToken());
  const [authorized, setAuthorized] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  // Password Gate State
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Workspace State
  const [activeTab, setActiveTab] = useState<AdminTab>('events');
  const [couponFilterMode, setCouponFilterMode] = useState<'all' | 'event'>('all');
  const [events, setEvents] = useState<KrishEvent[]>([]);
  const [managers, setManagers] = useState<KrishEventManager[]>([]);
  const [coupons, setCoupons] = useState<KrishCoupon[]>([]);
  const [eligibleCoupons, setEligibleCoupons] = useState<KrishCoupon[]>([]);
  const [loadingBase, setLoadingBase] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Event Form Modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<KrishEvent | null>(null);
  const [evName, setEvName] = useState('');
  const [evDescription, setEvDescription] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evStatus, setEvStatus] = useState<'draft' | 'active' | 'paused' | 'completed'>('active');
  const [evPromoIds, setEvPromoIds] = useState<string[]>([]);
  const [evAllowAllManagers, setEvAllowAllManagers] = useState(true);
  const [evManagerIds, setEvManagerIds] = useState<string[]>([]);
  const [evRegLimit, setEvRegLimit] = useState('');
  const [evPromoLimits, setEvPromoLimits] = useState<Record<string, string>>({});
  const [savingEvent, setSavingEvent] = useState(false);

  // Participants & Reporting
  const [participants, setParticipants] = useState<KrishParticipant[]>([]);
  const [participantStats, setParticipantStats] = useState<KrishParticipantStats>({
    totalRegistrations: 0,
    totalOtpVerified: 0,
    totalAssignedRewards: 0,
    totalRedeemedRewards: 0,
    remainingUnusedRewards: 0,
  });
  const [loadingParticipants, setLoadingParticipants] = useState(false);
  const [filterEventId, setFilterEventId] = useState('');
  const [filterManagerId, setFilterManagerId] = useState('');
  const [filterCouponId, setFilterCouponId] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterSearch, setFilterSearch] = useState('');

  // Coupon Form Modal
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<KrishCoupon | null>(null);
  const [cpCode, setCpCode] = useState('');
  const [cpType, setCpType] = useState<'percentage' | 'fixed'>('percentage');
  const [cpDiscount, setCpDiscount] = useState('');
  const [cpMinOrder, setCpMinOrder] = useState('0');
  const [cpMaxDiscount, setCpMaxDiscount] = useState('');
  const [cpUsageLimit, setCpUsageLimit] = useState('100');
  const [cpStartDate, setCpStartDate] = useState('');
  const [cpExpiryDate, setCpExpiryDate] = useState('');
  const [cpStatus, setCpStatus] = useState(true);
  const [cpFreeShipping, setCpFreeShipping] = useState(false);
  const [cpShowOnEvent, setCpShowOnEvent] = useState(true);
  const [savingCoupon, setSavingCoupon] = useState(false);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Prevent search engine indexing
  useEffect(() => {
    document.title = authorized
      ? 'Event Management Admin | Tobeque'
      : 'Restricted Access | Tobeque';

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    const prevContent = robotsMeta?.getAttribute('content') || null;
    let created = false;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
      created = true;
    }
    robotsMeta.content = 'noindex, nofollow';

    return () => {
      if (created && robotsMeta) robotsMeta.remove();
      else if (robotsMeta && prevContent !== null) robotsMeta.content = prevContent;
    };
  }, [authorized]);

  const handleAuthFailure = useCallback((err: any) => {
    if (err?.status === 401 || err?.status === 403) {
      clearKrishToken();
      setToken(null);
      setAuthorized(false);
      setLoginError(err.message || 'Session expired. Please enter password again.');
      return true;
    }
    return false;
  }, []);

  const loadWorkspaceData = useCallback(
    async (authToken: string) => {
      setLoadingBase(true);
      try {
        const [evList, mgrList, cpList, eligList] = await Promise.all([
          fetchKrishEvents(authToken),
          fetchKrishManagers(authToken),
          fetchKrishCoupons(authToken),
          fetchKrishEligibleCoupons(authToken),
        ]);
        setEvents(evList);
        setManagers(mgrList);
        setCoupons(cpList);
        setEligibleCoupons(eligList);
      } catch (err: any) {
        if (!handleAuthFailure(err)) {
          showToast('error', err.message || 'Failed to load Event Management data.');
        }
      } finally {
        setLoadingBase(false);
      }
    },
    [handleAuthFailure, showToast]
  );

  const loadParticipants = useCallback(async () => {
    if (!token || !authorized) return;
    setLoadingParticipants(true);
    try {
      const data = await fetchKrishParticipants(token, {
        eventId: filterEventId,
        managerId: filterManagerId,
        couponId: filterCouponId,
        redemptionStatus: filterStatus === 'all' ? '' : filterStatus,
        startDate: filterStartDate,
        endDate: filterEndDate,
        search: filterSearch.trim(),
      });
      setParticipants(data.participants);
      setParticipantStats(data.stats);
    } catch (err: any) {
      if (!handleAuthFailure(err)) {
        showToast('error', err.message || 'Failed to load participants.');
      }
    } finally {
      setLoadingParticipants(false);
    }
  }, [
    token,
    authorized,
    filterEventId,
    filterManagerId,
    filterCouponId,
    filterStatus,
    filterStartDate,
    filterEndDate,
    filterSearch,
    handleAuthFailure,
    showToast,
  ]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const existing = getStoredKrishToken();
      if (!existing) {
        if (active) setCheckingSession(false);
        return;
      }
      try {
        await verifyKrishAdminSession(existing);
        if (active) {
          setToken(existing);
          setAuthorized(true);
          await loadWorkspaceData(existing);
        }
      } catch {
        clearKrishToken();
        if (active) {
          setToken(null);
          setAuthorized(false);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (authorized && activeTab === 'participants') {
      loadParticipants();
    }
  }, [authorized, activeTab, loadParticipants]);

  // Keep Krish Admin synced with promo code / manager updates made in the main Admin Panel
  useEffect(() => {
    if (!authorized || !token) return;
    if (activeTab === 'events' || activeTab === 'coupons') {
      loadWorkspaceData(token);
    }
  }, [authorized, token, activeTab, loadWorkspaceData]);

  useEffect(() => {
    if (!authorized || !token) return;
    const handleWindowFocus = () => {
      loadWorkspaceData(token);
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [authorized, token, loadWorkspaceData]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput) {
      setLoginError('Please enter the password.');
      return;
    }
    setLoginLoading(true);
    setLoginError('');
    try {
      const newToken = await loginKrishAdmin(passwordInput);
      storeKrishToken(newToken);
      setToken(newToken);
      setAuthorized(true);
      setPasswordInput('');
      await loadWorkspaceData(newToken);
    } catch (err: any) {
      setLoginError(err.message || 'Incorrect password.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    clearKrishToken();
    setToken(null);
    setAuthorized(false);
    setEvents([]);
    setManagers([]);
    setCoupons([]);
    setParticipants([]);
  };

  // ── Event Modal Actions ────────────────────────────────────────────────────
  const openEventModal = (ev: KrishEvent | null = null) => {
    if (ev) {
      setEditingEvent(ev);
      setEvName(ev.name || '');
      setEvDescription(ev.description || '');
      setEvDate(ev.eventDate ? ev.eventDate.substring(0, 10) : '');
      setEvStatus(ev.status || 'draft');
      setEvPromoIds((ev.promoCodes || []).map((c) => String(c.id || c._id)));
      setEvAllowAllManagers(ev.allowAllManagers !== false);
      setEvManagerIds((ev.assignedManagers || []).map((m) => String(m.id || m._id)));
      setEvRegLimit(ev.registrationLimit ? String(ev.registrationLimit) : '');
      const limitMap: Record<string, string> = {};
      (ev.promoAssignmentLimits || []).forEach((l) => {
        if (l.couponId) limitMap[String(l.couponId)] = String(l.limit);
      });
      setEvPromoLimits(limitMap);
    } else {
      setEditingEvent(null);
      setEvName('');
      setEvDescription('');
      setEvDate(new Date().toISOString().substring(0, 10));
      setEvStatus('active');
      setEvPromoIds([]);
      setEvAllowAllManagers(true);
      setEvManagerIds([]);
      setEvRegLimit('');
      setEvPromoLimits({});
    }
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!evName.trim() || !evDate) {
      showToast('error', 'Event name and date are required.');
      return;
    }
    if (evPromoIds.length === 0) {
      showToast('error', 'Please select at least one eligible promotional code.');
      return;
    }

    const promoAssignmentLimits = evPromoIds
      .filter((cId) => evPromoLimits[cId] && parseInt(evPromoLimits[cId], 10) > 0)
      .map((cId) => ({ couponId: cId, limit: parseInt(evPromoLimits[cId], 10) }));

    setSavingEvent(true);
    try {
      const payload = {
        name: evName.trim(),
        description: evDescription.trim(),
        eventDate: evDate,
        status: evStatus,
        promoCodes: evPromoIds,
        allowAllManagers: evAllowAllManagers,
        assignedManagers: evAllowAllManagers ? [] : evManagerIds,
        registrationLimit: evRegLimit === '' ? null : parseInt(evRegLimit, 10),
        promoAssignmentLimits,
      };
      if (editingEvent) {
        await updateKrishEvent(token, editingEvent.id, payload);
        showToast('success', 'Event updated successfully.');
      } else {
        await createKrishEvent(token, payload);
        showToast('success', 'Event created successfully.');
      }
      setEventModalOpen(false);
      await loadWorkspaceData(token);
    } catch (err: any) {
      if (!handleAuthFailure(err)) showToast('error', err.message || 'Failed to save event.');
    } finally {
      setSavingEvent(false);
    }
  };

  const handleEventQuickStatus = async (ev: KrishEvent, nextStatus: string) => {
    if (!token) return;
    try {
      await updateKrishEventStatus(token, ev.id, nextStatus);
      showToast('success', `Event "${ev.name}" marked as ${nextStatus}.`);
      await loadWorkspaceData(token);
    } catch (err: any) {
      if (!handleAuthFailure(err)) showToast('error', err.message || 'Failed to update event status.');
    }
  };

  const handleDeleteEvent = async (ev: KrishEvent) => {
    if (!token || !window.confirm(`Delete event "${ev.name}"?`)) return;
    try {
      await deleteKrishEvent(token, ev.id);
      showToast('success', `Event "${ev.name}" deleted.`);
      await loadWorkspaceData(token);
    } catch (err: any) {
      if (!handleAuthFailure(err)) showToast('error', err.message || 'Failed to delete event.');
    }
  };

  const handleRemoveParticipant = async (p: KrishParticipant) => {
    if (
      !token ||
      !window.confirm(
        `Remove "${p.studentName}" (${p.phone}) from the event registration? Their assigned promo code (${p.coupon?.code || '-'}) will also be removed and cannot be used.`
      )
    ) {
      return;
    }
    try {
      const res = await deleteKrishParticipant(token, p.id);
      showToast('success', res.message || 'User removed from event registration.');
      await Promise.all([loadParticipants(), loadWorkspaceData(token)]);
    } catch (err: any) {
      if (!handleAuthFailure(err)) showToast('error', err.message || 'Failed to remove user from event registration.');
    }
  };

  // ── Coupon Actions ─────────────────────────────────────────────────────────
  const openCouponModal = (cp: KrishCoupon | null = null) => {
    if (cp) {
      setEditingCoupon(cp);
      setCpCode(cp.code);
      setCpType(cp.type === 'percentage' ? 'percentage' : 'fixed');
      setCpDiscount(String(cp.discountValue));
      setCpMinOrder(String(cp.minOrderAmount || 0));
      setCpMaxDiscount(cp.maxDiscountAmount != null ? String(cp.maxDiscountAmount) : '');
      setCpUsageLimit(String(cp.usageLimit || 100));
      setCpStartDate(cp.startDate ? cp.startDate.substring(0, 10) : '');
      setCpExpiryDate(cp.expiryDate ? cp.expiryDate.substring(0, 10) : '');
      setCpStatus(Boolean(cp.status));
      setCpFreeShipping(Boolean(cp.freeShipping));
      setCpShowOnEvent(Boolean(cp.show_on_event_form));
    } else {
      const today = new Date().toISOString().substring(0, 10);
      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      setEditingCoupon(null);
      setCpCode('');
      setCpType('percentage');
      setCpDiscount('');
      setCpMinOrder('0');
      setCpMaxDiscount('');
      setCpUsageLimit('100');
      setCpStartDate(today);
      setCpExpiryDate(nextMonth.toISOString().substring(0, 10));
      setCpStatus(true);
      setCpFreeShipping(false);
      setCpShowOnEvent(true);
    }
    setCouponModalOpen(true);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingCoupon(true);
    try {
      const payload = {
        code: cpCode.trim().toUpperCase(),
        type: cpType,
        discountValue: cpDiscount,
        minOrderAmount: cpMinOrder,
        maxDiscountAmount: cpMaxDiscount === '' ? null : cpMaxDiscount,
        usageLimit: cpUsageLimit,
        startDate: cpStartDate,
        expiryDate: cpExpiryDate,
        status: cpStatus,
        freeShipping: cpFreeShipping,
        show_on_event_form: cpShowOnEvent,
      };
      if (editingCoupon) {
        await updateKrishCoupon(token, String(editingCoupon.id || editingCoupon._id), payload);
        showToast('success', 'Promo code updated.');
      } else {
        await createKrishCoupon(token, payload);
        showToast('success', 'Promo code created.');
      }
      setCouponModalOpen(false);
      await loadWorkspaceData(token);
    } catch (err: any) {
      if (!handleAuthFailure(err)) showToast('error', err.message || 'Failed to save promo code.');
    } finally {
      setSavingCoupon(false);
    }
  };

  const handleToggleEventFlag = async (cp: KrishCoupon) => {
    if (!token) return;
    try {
      await updateKrishCoupon(token, String(cp.id || cp._id), {
        show_on_event_form: !cp.show_on_event_form,
      });
      showToast(
        'success',
        `${cp.code} ${!cp.show_on_event_form ? 'enabled for Event Registration Form' : 'set to Standard coupon'}.`
      );
      await loadWorkspaceData(token);
    } catch (err: any) {
      if (!handleAuthFailure(err)) showToast('error', err.message || 'Failed to update promo code.');
    }
  };

  const toggleId = (id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const formatDiscount = (c?: { type?: string; discountValue?: number } | null) => {
    if (!c) return '-';
    return c.type === 'percentage' ? `${c.discountValue}% OFF` : `₹${c.discountValue} OFF`;
  };

  const isCouponExpired = (cp: KrishCoupon) =>
    Boolean(cp.expiryDate && new Date(cp.expiryDate) < new Date());

  const isCouponLimitReached = (cp: KrishCoupon) =>
    Number(cp.usedCount || 0) >= Number(cp.usageLimit || 0);

  const isCouponEventUsable = (cp: KrishCoupon) =>
    Boolean(cp.show_on_event_form) &&
    Boolean(cp.status) &&
    !isCouponExpired(cp) &&
    !isCouponLimitReached(cp);

  const sortedCoupons = [...coupons].sort((a, b) => {
    const aUsable = isCouponEventUsable(a) ? 2 : a.show_on_event_form ? 1 : 0;
    const bUsable = isCouponEventUsable(b) ? 2 : b.show_on_event_form ? 1 : 0;
    return bUsable - aUsable;
  });

  const eventUsableCount = coupons.filter(isCouponEventUsable).length;
  const visibleCoupons =
    couponFilterMode === 'event'
      ? sortedCoupons.filter((c) => Boolean(c.show_on_event_form))
      : sortedCoupons;

  const modalCouponsList = (() => {
    const map = new Map<string, KrishCoupon>(
      eligibleCoupons.map((c) => [String(c.id || c._id), c])
    );
    if (editingEvent?.promoCodes) {
      editingEvent.promoCodes.forEach((c) => {
        const key = String(c.id || c._id);
        if (!map.has(key)) map.set(key, c);
      });
    }
    return Array.from(map.values());
  })();

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-surface-container/50 font-body-md text-primary flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="font-label-caps text-[11px] uppercase tracking-[0.22em] text-secondary">
            Checking Access...
          </p>
        </div>
      </div>
    );
  }

  // ── Password Gate Screen ───────────────────────────────────────────────────
  if (!authorized || !token) {
    return (
      <div className="min-h-screen bg-surface-container/50 font-body-md text-primary flex flex-col justify-center items-center px-4 py-8 sm:py-12 overflow-x-hidden">
        <div className="w-full max-w-md bg-surface border border-outline-variant shadow-sm p-6 sm:p-10">
          <div className="text-center mb-7 sm:mb-8">
            <img
              src={logoImage}
              alt="Tobeque"
              className="h-[18px] w-auto object-contain mx-auto mb-5"
              style={{ filter: 'brightness(0)' }}
            />
            <p className="font-label-caps text-[10px] font-semibold tracking-[0.3em] uppercase text-secondary mb-2">
              Private Event Admin
            </p>
            <h1 className="font-body-md text-xl sm:text-2xl font-semibold text-primary tracking-wide uppercase">
              Event Management Access
            </h1>
            <p className="font-body-md text-xs sm:text-sm text-secondary mt-2 leading-relaxed">
              Enter your administrator password to manage events, promo code assignments, and participant reports.
            </p>
          </div>

          {loginError && (
            <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 font-body-md text-xs leading-relaxed">
              {loginError}
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4 sm:space-y-5">
            <div>
              <label
                htmlFor="krish-admin-password"
                className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
              >
                Access Password
              </label>
              <div className="relative">
                <input
                  id="krish-admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password"
                  className="w-full min-h-[44px] rounded-none border border-outline-variant bg-surface px-3.5 py-2.5 pr-16 font-body-md text-base sm:text-sm text-primary focus:outline-none focus:border-primary transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1.5 font-label-caps text-[10px] font-bold uppercase tracking-wider text-secondary hover:text-primary cursor-pointer"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full min-h-[48px] bg-primary text-on-primary py-3.5 font-label-caps text-xs font-bold uppercase tracking-[0.22em] hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer"
            >
              {loginLoading ? 'Verifying...' : 'Unlock Event Management'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Authenticated Krish Event Management Console ───────────────────────────
  return (
    <div className="min-h-screen bg-surface-container/50 text-primary font-body-md flex flex-col overflow-x-hidden">
      <header className="bg-surface border-b border-outline-variant px-4 sm:px-8 py-3.5 sm:py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 sticky top-0 z-20">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <img
              src={logoImage}
              alt="Tobeque"
              className="h-[13px] sm:h-[15px] w-auto object-contain shrink-0"
              style={{ filter: 'brightness(0)' }}
            />
            <span className="font-label-caps text-[9px] sm:text-[10px] font-bold tracking-[0.22em] uppercase text-secondary truncate">
              · Private Event Admin
            </span>
          </div>
          <h1 className="font-body-md text-base sm:text-lg font-semibold text-primary tracking-wide uppercase truncate">
            Event Management Console
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'events', label: `Events (${events.length})` },
              { id: 'participants', label: 'Participants' },
              { id: 'coupons', label: `Promo Codes (${coupons.length})` },
            ] as Array<{ id: AdminTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[40px] px-3 sm:px-3.5 py-2 font-label-caps text-[10px] sm:text-[11px] font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface text-secondary border-outline-variant hover:border-primary hover:text-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => token && loadWorkspaceData(token)}
            disabled={loadingBase}
            className="min-h-[40px] px-3 sm:px-3.5 py-2 font-label-caps text-[10px] sm:text-[11px] font-bold uppercase tracking-wider border border-outline-variant bg-surface text-primary hover:border-primary transition-colors disabled:opacity-50 cursor-pointer"
          >
            {loadingBase ? 'Syncing...' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[40px] px-3 sm:px-3.5 py-2 font-label-caps text-[10px] sm:text-[11px] font-bold uppercase tracking-wider border border-red-300 text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
          >
            Lock / Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-3.5 sm:px-8 py-5 sm:py-8 space-y-6">
        {notice && (
          <div
            className={`p-3.5 font-body-md text-xs border ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* TAB 1: EVENTS */}
        {activeTab === 'events' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-body-md text-xs sm:text-sm text-secondary">
                Create and manage offline promotional events, control manager access, and choose eligible promo codes.
              </p>
              <button
                type="button"
                onClick={() => openEventModal()}
                className="w-full sm:w-auto min-h-[44px] bg-primary text-on-primary px-5 py-2.5 font-label-caps text-[11px] font-bold uppercase tracking-widest hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                + Create Event
              </button>
            </div>

            <div className="bg-surface border border-outline-variant overflow-x-auto">
              {loadingBase && events.length === 0 ? (
                <div className="p-10 text-center font-body-md text-xs text-secondary">Loading events...</div>
              ) : events.length === 0 ? (
                <div className="p-8 sm:p-10 text-center font-body-md text-xs text-secondary space-y-2">
                  <p className="font-body-md text-sm font-semibold text-primary uppercase tracking-wider">No events configured yet.</p>
                  <p>Make sure you have enabled &quot;Show on Event Form&quot; under the Promo Codes tab and created an Event Manager in Admin Panel Settings.</p>
                </div>
              ) : (
                <table className="w-full min-w-[760px] text-left font-body-md text-xs">
                  <thead className="bg-surface-container border-b border-outline-variant font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                    <tr>
                      <th className="p-3.5 sm:p-4">Event</th>
                      <th className="p-3.5 sm:p-4">Date</th>
                      <th className="p-3.5 sm:p-4">Managers</th>
                      <th className="p-3.5 sm:p-4">Promo Codes</th>
                      <th className="p-3.5 sm:p-4">Status</th>
                      <th className="p-3.5 sm:p-4 text-center">Participants</th>
                      <th className="p-3.5 sm:p-4 text-center">Assigned</th>
                      <th className="p-3.5 sm:p-4 text-center">Redeemed</th>
                      <th className="p-3.5 sm:p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/60">
                    {events.map((ev) => (
                      <tr key={ev.id} className="hover:bg-surface-container/40">
                        <td className="p-3.5 sm:p-4">
                          <div className="font-semibold text-primary">{ev.name}</div>
                          {ev.description && <div className="text-[11px] text-secondary max-w-xs truncate">{ev.description}</div>}
                        </td>
                        <td className="p-3.5 sm:p-4 whitespace-nowrap text-primary">{new Date(ev.eventDate).toLocaleDateString()}</td>
                        <td className="p-3.5 sm:p-4">
                          {ev.allowAllManagers !== false ? (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 font-label-caps text-[10px] font-semibold">
                              All Active Managers
                            </span>
                          ) : (ev.assignedManagers || []).length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {ev.assignedManagers.map((m) => (
                                <span key={m.id || m._id} className="px-2 py-0.5 bg-surface-container text-[10px] font-semibold text-primary">
                                  {m.name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-secondary">None</span>
                          )}
                        </td>
                        <td className="p-3.5 sm:p-4">
                          <div className="flex flex-wrap gap-1">
                            {(ev.promoCodes || []).map((c) => (
                              <span key={c.id || c._id} className="px-2 py-0.5 bg-violet-50 text-violet-700 font-label-caps text-[10px] font-bold">
                                {c.code}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="p-3.5 sm:p-4">
                          <span className={`px-2 py-0.5 font-label-caps text-[10px] font-bold uppercase ${STATUS_BADGE[ev.status] || STATUS_BADGE.draft}`}>
                            {ev.status}
                          </span>
                        </td>
                        <td className="p-3.5 sm:p-4 text-center font-bold text-primary">{ev.stats?.participantCount ?? 0}</td>
                        <td className="p-3.5 sm:p-4 text-center font-bold text-indigo-700">{ev.stats?.assignedRewardCount ?? 0}</td>
                        <td className="p-3.5 sm:p-4 text-center font-bold text-emerald-700">{ev.stats?.redeemedRewardCount ?? 0}</td>
                        <td className="p-3.5 sm:p-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFilterEventId(ev.id);
                              setActiveTab('participants');
                            }}
                            className="px-2.5 py-1.5 border border-outline-variant font-label-caps text-[10px] font-bold uppercase hover:border-primary cursor-pointer"
                          >
                            Participants
                          </button>
                          <button
                            type="button"
                            onClick={() => openEventModal(ev)}
                            className="px-2.5 py-1.5 border border-outline-variant font-label-caps text-[10px] font-bold uppercase hover:border-primary cursor-pointer"
                          >
                            Edit
                          </button>
                          {ev.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleEventQuickStatus(ev, 'paused')}
                              className="px-2.5 py-1.5 border border-amber-300 text-amber-800 font-label-caps text-[10px] font-bold uppercase hover:bg-amber-50 cursor-pointer"
                            >
                              Pause
                            </button>
                          ) : ev.status !== 'completed' ? (
                            <button
                              type="button"
                              onClick={() => handleEventQuickStatus(ev, 'active')}
                              className="px-2.5 py-1.5 border border-emerald-300 text-emerald-800 font-label-caps text-[10px] font-bold uppercase hover:bg-emerald-50 cursor-pointer"
                            >
                              Activate
                            </button>
                          ) : null}
                          {ev.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleEventQuickStatus(ev, 'completed')}
                              className="px-2.5 py-1.5 border border-indigo-300 text-indigo-800 font-label-caps text-[10px] font-bold uppercase hover:bg-indigo-50 cursor-pointer"
                            >
                              Complete
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteEvent(ev)}
                            className="px-2.5 py-1.5 border border-red-300 text-red-700 font-label-caps text-[10px] font-bold uppercase hover:bg-red-50 cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: PARTICIPANTS & REPORTING */}
        {activeTab === 'participants' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                { label: 'Total Registrations', value: participantStats.totalRegistrations },
                { label: 'OTP Verified', value: participantStats.totalOtpVerified },
                { label: 'Assigned Rewards', value: participantStats.totalAssignedRewards },
                { label: 'Redeemed Rewards', value: participantStats.totalRedeemedRewards },
                { label: 'Remaining Unused', value: participantStats.remainingUnusedRewards },
              ].map((s) => (
                <div key={s.label} className="bg-surface border border-outline-variant p-4">
                  <p className="font-label-caps text-[10px] font-bold uppercase tracking-wider text-secondary">{s.label}</p>
                  <p className="font-body-md text-2xl font-semibold text-primary mt-1">{s.value}</p>
                </div>
              ))}
            </div>

            <div className="bg-surface border border-outline-variant p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <input
                type="text"
                placeholder="Search name, phone, email..."
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                className="min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary"
              />
              <select value={filterEventId} onChange={(e) => setFilterEventId(e.target.value)} className="min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary">
                <option value="">All Events</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.name}</option>
                ))}
              </select>
              <select value={filterManagerId} onChange={(e) => setFilterManagerId(e.target.value)} className="min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary">
                <option value="">All Managers</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} (@{m.username})</option>
                ))}
              </select>
              <select value={filterCouponId} onChange={(e) => setFilterCouponId(e.target.value)} className="min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary">
                <option value="">All Promo Codes</option>
                {coupons.map((c) => (
                  <option key={c.id || c._id} value={c.id || c._id}>{c.code}</option>
                ))}
              </select>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary">
                <option value="all">All Statuses</option>
                <option value="unused">Unused</option>
                <option value="redeemed">Redeemed</option>
                <option value="pending_otp">Pending OTP</option>
              </select>
              <div className="flex gap-2">
                <input type="date" value={filterStartDate} onChange={(e) => setFilterStartDate(e.target.value)} className="w-1/2 min-h-[42px] rounded-none border border-outline-variant bg-surface px-2 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary" />
                <input type="date" value={filterEndDate} onChange={(e) => setFilterEndDate(e.target.value)} className="w-1/2 min-h-[42px] rounded-none border border-outline-variant bg-surface px-2 py-2 font-body-md text-base sm:text-xs text-primary focus:outline-none focus:border-primary" />
              </div>
            </div>

            <div className="bg-surface border border-outline-variant overflow-x-auto">
              {loadingParticipants ? (
                <div className="p-10 text-center font-body-md text-xs text-secondary">Loading participants...</div>
              ) : participants.length === 0 ? (
                <div className="p-10 text-center font-body-md text-xs text-secondary">No registrations match your filters.</div>
              ) : (
                <table className="w-full min-w-[820px] text-left font-body-md text-xs">
                  <thead className="bg-surface-container border-b border-outline-variant font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                    <tr>
                      <th className="p-3.5 sm:p-4">Student</th>
                      <th className="p-3.5 sm:p-4">Event</th>
                      <th className="p-3.5 sm:p-4">Promo Won</th>
                      <th className="p-3.5 sm:p-4">Registered By</th>
                      <th className="p-3.5 sm:p-4">Date</th>
                      <th className="p-3.5 sm:p-4">OTP</th>
                      <th className="p-3.5 sm:p-4">Reward Status</th>
                      <th className="p-3.5 sm:p-4">SMS</th>
                      <th className="p-3.5 sm:p-4">Order</th>
                      <th className="p-3.5 sm:p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/60">
                    {participants.map((p) => (
                      <tr key={p.id} className="hover:bg-surface-container/40">
                        <td className="p-3.5 sm:p-4">
                          <div className="font-semibold text-primary">{p.studentName}</div>
                          <div className="text-[11px] text-secondary">{p.phone}</div>
                          <div className="text-[11px] text-secondary">{p.email}</div>
                        </td>
                        <td className="p-3.5 sm:p-4 font-semibold text-primary">{p.event?.name || '-'}</td>
                        <td className="p-3.5 sm:p-4">
                          <span className="px-2 py-0.5 bg-violet-50 text-violet-700 font-label-caps font-bold text-[11px]">{p.coupon?.code || '-'}</span>
                          <div className="text-[11px] text-secondary mt-0.5">{formatDiscount(p.coupon)}</div>
                        </td>
                        <td className="p-3.5 sm:p-4">
                          <div className="font-semibold text-primary">{p.eventManager?.name || '-'}</div>
                          {p.eventManager?.username && <div className="text-[10px] text-secondary">@{p.eventManager.username}</div>}
                        </td>
                        <td className="p-3.5 sm:p-4 whitespace-nowrap text-[11px] text-secondary">
                          {new Date(p.createdAt).toLocaleString()}
                        </td>
                        <td className="p-3.5 sm:p-4">
                          <span className={`px-2 py-0.5 font-label-caps text-[10px] font-bold uppercase ${p.otpVerified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                            {p.otpVerified ? 'Verified' : 'Pending'}
                          </span>
                        </td>
                        <td className="p-3.5 sm:p-4">
                          <span className={`px-2 py-0.5 font-label-caps text-[10px] font-bold uppercase ${
                            p.assignmentStatus === 'redeemed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : p.assignmentStatus === 'unused'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-surface-container text-secondary'
                          }`}>
                            {p.assignmentStatus}
                          </span>
                        </td>
                        <td className="p-3.5 sm:p-4">
                          <span className={`px-2 py-0.5 font-label-caps text-[10px] font-bold uppercase ${p.smsStatus === 'sent' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`} title={p.smsError || ''}>
                            {p.smsStatus}
                          </span>
                        </td>
                        <td className="p-3.5 sm:p-4 font-label-caps font-bold text-primary">
                          {p.redeemedOrder?.orderNumber ? `#${p.redeemedOrder.orderNumber}` : '-'}
                        </td>
                        <td className="p-3.5 sm:p-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleRemoveParticipant(p)}
                            title="Remove this user from the event registration"
                            className="px-2.5 py-1.5 border border-red-300 text-red-700 font-label-caps text-[10px] font-bold uppercase hover:bg-red-50 cursor-pointer"
                          >
                            Remove from Event
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: PROMO CODES (EVENT ELIGIBILITY) */}
        {activeTab === 'coupons' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-body-md text-xs sm:text-sm text-secondary">
                  Promo codes with <strong className="text-primary">Show on Event Registration Form</strong> enabled (in Admin Panel or here) are highlighted below and ready for events.
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2.5">
                  <button
                    type="button"
                    onClick={() => setCouponFilterMode('all')}
                    className={`min-h-[34px] px-3 py-1 font-label-caps text-[10px] font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                      couponFilterMode === 'all'
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface text-secondary border-outline-variant hover:border-primary'
                    }`}
                  >
                    All Promo Codes ({coupons.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCouponFilterMode('event')}
                    className={`min-h-[34px] px-3 py-1 font-label-caps text-[10px] font-bold uppercase tracking-wider border cursor-pointer transition-colors ${
                      couponFilterMode === 'event'
                        ? 'bg-violet-700 text-white border-violet-700'
                        : 'bg-violet-50 text-violet-700 border-violet-300 hover:border-violet-600'
                    }`}
                  >
                    ★ Usable in Events ({eventUsableCount})
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openCouponModal()}
                className="w-full sm:w-auto min-h-[44px] bg-primary text-on-primary px-5 py-2.5 font-label-caps text-[11px] font-bold uppercase tracking-widest hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                + Create Event Promo Code
              </button>
            </div>

            <div className="bg-surface border border-outline-variant overflow-x-auto">
              <table className="w-full min-w-[760px] text-left font-body-md text-xs">
                <thead className="bg-surface-container border-b border-outline-variant font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                  <tr>
                    <th className="p-3.5 sm:p-4">Code</th>
                    <th className="p-3.5 sm:p-4">Discount</th>
                    <th className="p-3.5 sm:p-4">Min Order</th>
                    <th className="p-3.5 sm:p-4">Usage</th>
                    <th className="p-3.5 sm:p-4">Expiry</th>
                    <th className="p-3.5 sm:p-4">Status</th>
                    <th className="p-3.5 sm:p-4">Event Form</th>
                    <th className="p-3.5 sm:p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {visibleCoupons.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center font-body-md text-xs text-secondary">
                        No promo codes found for this filter.
                      </td>
                    </tr>
                  ) : (
                    visibleCoupons.map((cp) => {
                      const usableInEvent = isCouponEventUsable(cp);
                      const flaggedOnly = Boolean(cp.show_on_event_form) && !usableInEvent;
                      const expired = isCouponExpired(cp);
                      const limitReached = isCouponLimitReached(cp);

                      return (
                        <tr
                          key={cp.id || cp._id}
                          className={
                            usableInEvent
                              ? 'bg-violet-50/75 hover:bg-violet-100/70 border-l-4 border-l-violet-600'
                              : flaggedOnly
                              ? 'bg-amber-50/50 hover:bg-amber-50 border-l-4 border-l-amber-400'
                              : 'hover:bg-surface-container/40'
                          }
                        >
                          <td className="p-3.5 sm:p-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-label-caps font-bold text-primary tracking-wider">{cp.code}</span>
                              {usableInEvent && (
                                <span className="px-2 py-0.5 bg-violet-600 text-white font-label-caps text-[9px] font-bold uppercase tracking-wider">
                                  ★ Event Ready
                                </span>
                              )}
                              {flaggedOnly && (
                                <span className="px-2 py-0.5 bg-amber-100 text-amber-800 border border-amber-300 font-label-caps text-[9px] font-bold uppercase tracking-wider">
                                  {!cp.status
                                    ? 'Event Flagged · Inactive'
                                    : expired
                                    ? 'Event Flagged · Expired'
                                    : limitReached
                                    ? 'Event Flagged · Limit Reached'
                                    : 'Event Flagged'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3.5 sm:p-4 font-semibold text-primary">
                            {formatDiscount(cp)}
                            {cp.maxDiscountAmount ? (
                              <span className="text-[10px] text-secondary block">Max ₹{cp.maxDiscountAmount}</span>
                            ) : null}
                          </td>
                          <td className="p-3.5 sm:p-4 text-primary">₹{cp.minOrderAmount || 0}</td>
                          <td className="p-3.5 sm:p-4 text-primary">
                            {cp.usedCount || 0} / {cp.usageLimit}
                          </td>
                          <td className="p-3.5 sm:p-4 whitespace-nowrap text-primary">
                            {new Date(cp.expiryDate).toLocaleDateString()}
                          </td>
                          <td className="p-3.5 sm:p-4">
                            <span
                              className={`px-2 py-0.5 font-label-caps text-[10px] font-bold uppercase ${
                                cp.status ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {cp.status ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="p-3.5 sm:p-4">
                            <button
                              type="button"
                              onClick={() => handleToggleEventFlag(cp)}
                              className={`px-2.5 py-1.5 font-label-caps text-[10px] font-bold uppercase border cursor-pointer ${
                                cp.show_on_event_form
                                  ? 'bg-violet-600 text-white border-violet-700'
                                  : 'bg-surface-container text-secondary border-outline-variant hover:border-primary'
                              }`}
                            >
                              {cp.show_on_event_form ? 'True · Event ✓' : 'False · Standard'}
                            </button>
                          </td>
                          <td className="p-3.5 sm:p-4 text-right">
                            <button
                              type="button"
                              onClick={() => openCouponModal(cp)}
                              className="px-2.5 py-1.5 border border-outline-variant bg-surface font-label-caps text-[10px] font-bold uppercase hover:border-primary cursor-pointer"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: Create / Edit Event */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4 border border-outline-variant shadow-2xl">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-body-md text-base sm:text-lg font-semibold text-primary tracking-wide uppercase">{editingEvent ? `Edit Event: ${editingEvent.name}` : 'Create Event'}</h3>
              <button type="button" onClick={() => setEventModalOpen(false)} className="w-8 h-8 flex items-center justify-center text-secondary hover:text-primary text-sm font-bold cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleSaveEvent} className="space-y-4 font-body-md text-xs">
              <div>
                <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Event Name *</label>
                <input type="text" required value={evName} onChange={(e) => setEvName(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
              </div>
              <div>
                <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Description</label>
                <textarea rows={2} value={evDescription} onChange={(e) => setEvDescription(e.target.value)} className="w-full rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Event Date *</label>
                  <input type="date" required value={evDate} onChange={(e) => setEvDate(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Status</label>
                  <select value={evStatus} onChange={(e) => setEvStatus(e.target.value as any)} className="w-full min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary">
                    <option value="draft">Draft</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Registration Limit</label>
                  <input type="number" min="1" placeholder="Unlimited" value={evRegLimit} onChange={(e) => setEvRegLimit(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
              </div>

              <div>
                <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Available Promotional Codes *</label>
                {modalCouponsList.length === 0 ? (
                  <p className="p-3 bg-amber-50 border border-amber-200 text-amber-800">No event-eligible promo codes found. Enable &quot;Event Only&quot; under the Promo Codes tab first.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto border border-outline-variant p-2.5 space-y-2">
                    {modalCouponsList.map((c) => {
                      const idStr = String(c.id || c._id);
                      const checked = evPromoIds.includes(idStr);
                      return (
                        <div
                          key={idStr}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 border transition-colors ${
                            checked
                              ? 'bg-violet-50 border-violet-500'
                              : 'bg-violet-50/40 border-violet-200 hover:border-violet-400'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                            <input type="checkbox" checked={checked} onChange={() => toggleId(idStr, setEvPromoIds)} />
                            <span className="font-label-caps font-bold text-primary">{c.code}</span>
                            <span className="px-1.5 py-0.5 bg-violet-100 text-violet-700 font-label-caps text-[9px] font-bold uppercase">
                              Event Ready
                            </span>
                            <span className="text-secondary truncate">({formatDiscount(c)}, Min ₹{c.minOrderAmount || 0})</span>
                          </label>
                          {checked && (
                            <input
                              type="number"
                              min="1"
                              placeholder="Event Cap"
                              value={evPromoLimits[idStr] || ''}
                              onChange={(e) => setEvPromoLimits((prev) => ({ ...prev, [idStr]: e.target.value }))}
                              className="w-full sm:w-24 min-h-[36px] rounded-none border border-outline-variant px-2 py-1 text-base sm:text-[11px] text-primary"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">
                  Event Manager Access
                </label>
                <label className="flex items-start gap-2.5 p-3 bg-emerald-50 border border-emerald-200 cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={evAllowAllManagers}
                    onChange={(e) => setEvAllowAllManagers(e.target.checked)}
                  />
                  <span>
                    <strong className="block text-primary">Allow All Active Event Managers (Default)</strong>
                    <span className="text-[11px] text-secondary">
                      Every manager created in Admin Panel Settings → Event Portal Access can log in to this event automatically.
                    </span>
                  </span>
                </label>
                {!evAllowAllManagers && (
                  <div className="max-h-36 overflow-y-auto border border-outline-variant p-2.5 space-y-1.5">
                    {managers.length === 0 ? (
                      <p className="text-secondary">No Event Managers created in Admin Panel Settings yet.</p>
                    ) : (
                      managers.map((m) => (
                        <label key={m.id} className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="flex items-center gap-2">
                            <input type="checkbox" checked={evManagerIds.includes(m.id)} onChange={() => toggleId(m.id, setEvManagerIds)} />
                            <span className="font-semibold text-primary">{m.name}</span>
                            <span className="text-secondary">(@{m.username})</span>
                          </span>
                          <span className={m.status ? 'text-emerald-600 font-bold' : 'text-red-500 font-bold'}>{m.status ? 'Active' : 'Inactive'}</span>
                        </label>
                      ))
                    )}
                  </div>
                )}
              </div>

              <button type="submit" disabled={savingEvent} className="w-full min-h-[46px] bg-primary text-on-primary py-3 font-label-caps text-xs font-bold uppercase tracking-widest cursor-pointer hover:opacity-90 transition-opacity">
                {savingEvent ? 'Saving...' : editingEvent ? 'Update Event' : 'Create Event'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Create / Edit Promo Code */}
      {couponModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4 border border-outline-variant shadow-2xl">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-body-md text-base sm:text-lg font-semibold text-primary tracking-wide uppercase">{editingCoupon ? `Edit Promo Code: ${editingCoupon.code}` : 'Create Event Promo Code'}</h3>
              <button type="button" onClick={() => setCouponModalOpen(false)} className="w-8 h-8 flex items-center justify-center text-secondary hover:text-primary text-sm font-bold cursor-pointer">✕</button>
            </div>
            <form onSubmit={handleSaveCoupon} className="space-y-4 font-body-md text-xs">
              <div>
                <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Promo Code *</label>
                <input type="text" required value={cpCode} onChange={(e) => setCpCode(e.target.value.toUpperCase())} placeholder="e.g. EVENT100" className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 uppercase font-body-md font-semibold tracking-wider text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Discount Type</label>
                  <select value={cpType} onChange={(e) => setCpType(e.target.value as any)} className="w-full min-h-[42px] rounded-none border border-outline-variant bg-surface px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary">
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Discount Value *</label>
                  <input type="number" required min="0" step="0.01" value={cpDiscount} onChange={(e) => setCpDiscount(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Min Order (₹)</label>
                  <input type="number" min="0" step="0.01" value={cpMinOrder} onChange={(e) => setCpMinOrder(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Max Discount (₹)</label>
                  <input type="number" min="0" step="0.01" placeholder="Optional" value={cpMaxDiscount} onChange={(e) => setCpMaxDiscount(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Usage Limit</label>
                  <input type="number" min="1" value={cpUsageLimit} onChange={(e) => setCpUsageLimit(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Start Date *</label>
                  <input type="date" required value={cpStartDate} onChange={(e) => setCpStartDate(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
                <div>
                  <label className="block font-label-caps font-bold uppercase tracking-wider text-[10px] text-secondary mb-1.5">Expiry Date *</label>
                  <input type="date" required value={cpExpiryDate} onChange={(e) => setCpExpiryDate(e.target.value)} className="w-full min-h-[42px] rounded-none border border-outline-variant px-3 py-2 text-base sm:text-sm text-primary focus:outline-none focus:border-primary" />
                </div>
              </div>
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={cpStatus} onChange={(e) => setCpStatus(e.target.checked)} />
                  <span className="font-semibold text-primary">Coupon is Active</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={cpFreeShipping} onChange={(e) => setCpFreeShipping(e.target.checked)} />
                  <span className="font-semibold text-primary">Apply Free Shipping</span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer p-3 bg-violet-50 border border-violet-200">
                  <input type="checkbox" className="mt-0.5" checked={cpShowOnEvent} onChange={(e) => setCpShowOnEvent(e.target.checked)} />
                  <span>
                    <strong className="block text-primary">Show on Event Registration Form</strong>
                    <span className="text-[11px] text-secondary">When enabled, only customers assigned this code at an event can redeem it.</span>
                  </span>
                </label>
              </div>
              <button type="submit" disabled={savingCoupon} className="w-full min-h-[46px] bg-primary text-on-primary py-3 font-label-caps text-xs font-bold uppercase tracking-widest cursor-pointer hover:opacity-90 transition-opacity">
                {savingCoupon ? 'Saving...' : editingCoupon ? 'Save Promo Code' : 'Create Promo Code'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default KrishAdminPage;
