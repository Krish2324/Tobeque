import React, { useState, useEffect, useCallback } from 'react';
import logoImage from '../../assets/Tobeque-Logo-290x57.webp';
import {
  getStoredManagerToken,
  storeManagerToken,
  clearManagerToken,
  loginEventManager,
  fetchEventManagerMe,
  logoutEventManager,
  fetchEventPortalData,
  sendRegistrationOtp,
  resendRegistrationOtp,
  verifyRegistrationOtp,
  retryRegistrationSms,
  type EventManagerProfile,
  type PortalEvent,
  type PortalCoupon,
  type EventRegistrationResult,
} from '../../services/eventPortalService';

type PortalStep = 'form' | 'otp' | 'success';

export function EventRegistrationPage() {
  const [manager, setManager] = useState<EventManagerProfile | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredManagerToken());
  const [checkingSession, setCheckingSession] = useState(true);

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Portal workspace state
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [portalPromos, setPortalPromos] = useState<PortalCoupon[]>([]);
  const [canRegisterWithoutEvent, setCanRegisterWithoutEvent] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedCouponId, setSelectedCouponId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const [step, setStep] = useState<PortalStep>('form');
  const [registrationId, setRegistrationId] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [portalError, setPortalError] = useState('');
  const [portalInfo, setPortalInfo] = useState('');

  const [completedReg, setCompletedReg] = useState<EventRegistrationResult | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [retryingSms, setRetryingSms] = useState(false);

  // Prevent search engine indexing of private portal URL
  useEffect(() => {
    document.title = manager
      ? 'Event Registration Portal | Tobeque'
      : 'Event Manager Login | Tobeque';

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
      if (created && robotsMeta) {
        robotsMeta.remove();
      } else if (robotsMeta && prevContent !== null) {
        robotsMeta.content = prevContent;
      }
    };
  }, [manager]);

  const loadAssignedEvents = useCallback(async (authToken: string) => {
    setLoadingEvents(true);
    try {
      const data = await fetchEventPortalData(authToken);
      const list = data.events || [];
      setEvents(list);
      setPortalPromos(data.promoCodes || []);
      setCanRegisterWithoutEvent(data.canRegisterWithoutEvent);
      if (list.length === 1) {
        setSelectedEventId(list[0].id);
      } else if (list.length > 1) {
        setSelectedEventId((prev) =>
          list.some((e) => e.id === prev) ? prev : list[0].id
        );
      } else {
        setSelectedEventId('');
      }
    } catch (err: any) {
      if (err.status === 401 || err.status === 403) {
        clearManagerToken();
        setManager(null);
        setToken(null);
        setLoginError(err.message || 'Session expired.');
      } else {
        setPortalError(err.message || 'Failed to load event offers.');
      }
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  // Verify existing manager session on mount / page refresh
  useEffect(() => {
    let active = true;
    const validateSession = async () => {
      const existing = getStoredManagerToken();
      if (!existing) {
        if (active) setCheckingSession(false);
        return;
      }
      try {
        const profile = await fetchEventManagerMe(existing);
        if (active) {
          setManager(profile);
          setToken(existing);
          await loadAssignedEvents(existing);
        }
      } catch {
        clearManagerToken();
        if (active) {
          setManager(null);
          setToken(null);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    };
    validateSession();
    return () => {
      active = false;
    };
  }, [loadAssignedEvents]);

  // Keep promo codes synced when returning to tab
  useEffect(() => {
    if (!token || !manager) return;
    const handleFocus = () => {
      loadAssignedEvents(token);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [token, manager, loadAssignedEvents]);

  // Countdown timer for OTP resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const selectedEvent = events.find((ev) => ev.id === selectedEventId) || null;
  const availablePromos = selectedEvent ? selectedEvent.promoCodes : portalPromos;
  const selectedPromo = availablePromos.find((p) => p.id === selectedCouponId) || null;

  // Reset selected coupon only while editing the form if previous coupon is no longer available
  useEffect(() => {
    if (step === 'form' && selectedCouponId && !availablePromos.some((p) => p.id === selectedCouponId)) {
      setSelectedCouponId('');
    }
  }, [step, selectedEventId, availablePromos, selectedCouponId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setLoginError('Please enter your username or email and password.');
      return;
    }

    setLoginLoading(true);
    setLoginError('');
    try {
      const res = await loginEventManager(identifier.trim(), password);
      storeManagerToken(res.token);
      setToken(res.token);
      setManager(res.manager);
      setPassword('');
      await loadAssignedEvents(res.token);
    } catch (err: any) {
      setLoginError(err.message || 'Invalid credentials.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await logoutEventManager(token);
    } else {
      clearManagerToken();
    }
    setManager(null);
    setToken(null);
    setEvents([]);
    setStep('form');
  };

  const handleSessionExpired = (err: any) => {
    if (err?.status === 401 || err?.status === 403) {
      clearManagerToken();
      setManager(null);
      setToken(null);
      setLoginError(err.message || 'Your session has expired. Please log in again.');
      return true;
    }
    return false;
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPortalError('');
    setPortalInfo('');

    const digits = phone.replace(/\D/g, '');
    if (!selectedCouponId) {
      setPortalError('Please select the winning promotional code.');
      return;
    }
    if (!firstName.trim()) {
      setPortalError('Please enter the first name.');
      return;
    }
    if (!lastName.trim()) {
      setPortalError('Please enter the last name.');
      return;
    }
    if (digits.length < 10) {
      setPortalError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setPortalError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendRegistrationOtp(token, {
        ...(selectedEventId ? { eventId: selectedEventId } : {}),
        couponId: selectedCouponId,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: digits.slice(-10),
        email: email.trim().toLowerCase(),
      });
      setRegistrationId(res.registrationId);
      setNormalizedPhone(res.phone);
      setOtp('');
      setResendCooldown(res.resendCooldownSeconds || 30);
      setPortalInfo(res.message);
      setStep('otp');
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'Failed to send OTP.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (!token || !registrationId || resendCooldown > 0) return;
    setSubmitting(true);
    setPortalError('');
    setPortalInfo('');
    try {
      const res = await resendRegistrationOtp(token, registrationId);
      setResendCooldown(res.resendCooldownSeconds || 30);
      setPortalInfo(res.message);
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'Failed to resend OTP.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !registrationId) return;
    if (!otp.trim() || otp.trim().length < 6) {
      setPortalError('Please enter the 6-digit OTP sent to the student.');
      return;
    }

    setSubmitting(true);
    setPortalError('');
    try {
      const res = await verifyRegistrationOtp(token, registrationId, otp.trim());
      setCompletedReg(res.registration);
      setCopiedCode(false);
      setStep('success');
      // Refresh event slots/counts silently
      loadAssignedEvents(token);
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'OTP verification failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetrySms = async () => {
    if (!token || !completedReg) return;
    setRetryingSms(true);
    try {
      const res = await retryRegistrationSms(token, completedReg.registrationId);
      setCompletedReg((prev) =>
        prev ? { ...prev, smsStatus: res.smsStatus, smsError: res.smsError } : prev
      );
    } catch (err: any) {
      setPortalError(err.message || 'Failed to retry confirmation SMS.');
    } finally {
      setRetryingSms(false);
    }
  };

  const handleCopyCode = async () => {
    if (!completedReg?.promoCode) return;
    try {
      await navigator.clipboard.writeText(completedReg.promoCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleRegisterNextStudent = () => {
    setFirstName('');
    setLastName('');
    setPhone('');
    setEmail('');
    setSelectedCouponId('');
    setRegistrationId('');
    setNormalizedPhone('');
    setOtp('');
    setCompletedReg(null);
    setPortalError('');
    setPortalInfo('');
    setResendCooldown(0);
    setStep('form');
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-surface-container/50 font-body-md text-primary flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="font-label-caps text-[11px] uppercase tracking-[0.22em] text-secondary">
            Verifying Portal Session...
          </p>
        </div>
      </div>
    );
  }

  // ── Unauthenticated: Event Manager Login Screen ────────────────────────────
  if (!manager || !token) {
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
              Event Portal
            </p>
            <h1 className="font-body-md text-xl sm:text-2xl font-semibold text-primary tracking-wide uppercase">
              Event Manager Login
            </h1>
            <p className="font-body-md text-xs sm:text-sm text-secondary mt-2 leading-relaxed">
              Sign in to access the Tobeque Event Registration Portal.
            </p>
          </div>

          {loginError && (
            <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 font-body-md text-xs leading-relaxed">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4 sm:space-y-5">
            <div>
              <label
                htmlFor="event-mgr-identifier"
                className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
              >
                Username or Email
              </label>
              <input
                id="event-mgr-identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter username or email"
                className="w-full min-h-[44px] rounded-none border border-outline-variant bg-surface px-3.5 py-2.5 font-body-md text-base sm:text-sm text-primary focus:outline-none focus:border-primary transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="event-mgr-password"
                className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="event-mgr-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              {loginLoading ? 'Signing In...' : 'Login'}
            </button>
          </form>

          <p className="font-body-md text-[11px] text-secondary text-center mt-6 leading-relaxed">
            Authorized event staff only. Need access? Contact your Tobeque administrator.
          </p>
        </div>
      </div>
    );
  }

  // ── Authenticated Event Registration Portal ────────────────────────────────
  return (
    <div className="min-h-screen bg-surface-container/50 text-primary font-body-md flex flex-col overflow-x-hidden">
      {/* Portal Header (No regular website navigation or admin sidebar) */}
      <header className="bg-surface border-b border-outline-variant px-4 sm:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-3 sticky top-0 z-20">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <img
              src={logoImage}
              alt="Tobeque"
              className="h-[13px] sm:h-[15px] w-auto object-contain shrink-0"
              style={{ filter: 'brightness(0)' }}
            />
            <span className="font-label-caps text-[9px] sm:text-[10px] font-bold tracking-[0.22em] uppercase text-secondary truncate">
              · Event Portal
            </span>
          </div>
          <h1 className="font-body-md text-base sm:text-lg font-semibold text-primary tracking-wide uppercase truncate">
            Event Registration
          </h1>
        </div>
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          <div className="text-right hidden sm:block max-w-[160px] md:max-w-none">
            <p className="font-body-md text-xs font-semibold text-primary truncate">{manager.name}</p>
            <p className="font-label-caps text-[10px] text-secondary truncate">@{manager.username}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-[40px] border border-outline-variant px-3 sm:px-3.5 py-2 font-label-caps text-[10px] font-bold uppercase tracking-widest text-primary hover:border-primary transition-colors cursor-pointer whitespace-nowrap"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-3.5 sm:px-6 py-5 sm:py-10">
        {loadingEvents && events.length === 0 ? (
          <div className="bg-surface border border-outline-variant p-8 sm:p-10 text-center space-y-3">
            <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="font-label-caps text-[11px] text-secondary uppercase tracking-widest">
              Loading assigned events...
            </p>
          </div>
        ) : events.length === 0 && !canRegisterWithoutEvent ? (
          <div className="bg-surface border border-outline-variant p-6 sm:p-10 text-center space-y-3">
            <p className="font-body-md text-lg font-semibold text-primary tracking-wide uppercase">No Active Events Assigned</p>
            <p className="font-body-md text-xs sm:text-sm text-secondary leading-relaxed max-w-md mx-auto">
              You do not currently have any active events assigned to your account. Ask a Tobeque administrator to assign you to an active event in Event Management.
            </p>
            <button
              type="button"
              onClick={() => loadAssignedEvents(token)}
              className="mt-2 inline-flex items-center justify-center min-h-[44px] border border-primary px-5 py-2.5 font-label-caps text-[10px] font-bold uppercase tracking-widest text-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
            >
              Refresh Events
            </button>
          </div>
        ) : (
          <div className="bg-surface border border-outline-variant shadow-sm p-5 sm:p-8">
            {/* Step Progress Indicator */}
            <div className="grid grid-cols-3 gap-2 mb-5 pb-4 border-b border-outline-variant">
              {(
                [
                  { id: 'form', label: '1. Details' },
                  { id: 'otp', label: '2. Verify OTP' },
                  { id: 'success', label: '3. Assigned' },
                ] as Array<{ id: PortalStep; label: string }>
              ).map((s) => {
                const active = step === s.id;
                const completed =
                  (step === 'otp' && s.id === 'form') ||
                  (step === 'success' && s.id !== 'success');
                return (
                  <div
                    key={s.id}
                    className={`text-center py-2 px-1.5 border font-label-caps text-[10px] uppercase tracking-wider transition-colors ${
                      active
                        ? 'bg-primary text-on-primary border-primary font-bold'
                        : completed
                        ? 'bg-surface-container text-primary border-outline-variant font-semibold'
                        : 'bg-surface text-secondary border-outline-variant'
                    }`}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>

            {portalError && (
              <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 font-body-md text-xs leading-relaxed">
                {portalError}
              </div>
            )}
            {portalInfo && (
              <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-body-md text-xs leading-relaxed">
                {portalInfo}
              </div>
            )}

            {/* STEP 1: Student Registration Form */}
            {step === 'form' && (
              <form onSubmit={handleSendOtp} className="space-y-5">
                <div className="border-b border-outline-variant pb-4">
                  <p className="font-label-caps text-[10px] font-bold uppercase tracking-[0.2em] text-secondary">
                    Physical Lucky Wheel Registration
                  </p>
                  <h2 className="font-body-md text-lg sm:text-xl font-semibold text-primary tracking-wide mt-1">
                    Register Student & Assign Reward
                  </h2>
                  <p className="font-body-md text-xs sm:text-sm text-secondary mt-1.5 leading-relaxed">
                    Enter the student&apos;s details and select the winning offer from their physical wheel spin.
                  </p>
                </div>

                {/* First Name & Last Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="student-first-name"
                      className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
                    >
                      First Name *
                    </label>
                    <input
                      id="student-first-name"
                      type="text"
                      autoComplete="given-name"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="e.g. Ananya"
                      className="w-full min-h-[44px] rounded-none border border-outline-variant bg-surface px-3.5 py-2.5 font-body-md text-base sm:text-sm text-primary focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="student-last-name"
                      className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
                    >
                      Last Name *
                    </label>
                    <input
                      id="student-last-name"
                      type="text"
                      autoComplete="family-name"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="e.g. Verma"
                      className="w-full min-h-[44px] rounded-none border border-outline-variant bg-surface px-3.5 py-2.5 font-body-md text-base sm:text-sm text-primary focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                {/* Mobile & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="student-phone"
                      className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
                    >
                      Mobile Number *
                    </label>
                    <div className="flex w-full">
                      <span className="inline-flex items-center shrink-0 min-h-[44px] px-3 border border-r-0 border-outline-variant bg-surface-container font-label-caps text-xs font-semibold text-primary">
                        +91
                      </span>
                      <input
                        id="student-phone"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        maxLength={10}
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="10-digit mobile number"
                        className="min-w-0 flex-1 min-h-[44px] rounded-none border border-outline-variant bg-surface px-3.5 py-2.5 font-body-md text-base sm:text-sm text-primary focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="student-email"
                      className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
                    >
                      Email Address *
                    </label>
                    <input
                      id="student-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@example.com"
                      className="w-full min-h-[44px] rounded-none border border-outline-variant bg-surface px-3.5 py-2.5 font-body-md text-base sm:text-sm text-primary focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                {/* Winning Promotional Code Selection */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary">
                      Winning Promotional Code (From Physical Wheel) *
                    </label>
                    <button
                      type="button"
                      onClick={() => loadAssignedEvents(token)}
                      disabled={loadingEvents}
                      className="font-label-caps text-[10px] font-bold uppercase tracking-wider text-secondary hover:text-primary underline cursor-pointer disabled:opacity-50"
                    >
                      {loadingEvents ? 'Refreshing...' : 'Refresh'}
                    </button>
                  </div>
                  {availablePromos.length === 0 ? (
                    <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-800 font-body-md text-xs">
                      No eligible promotional offers are currently enabled for the event form. Enable &quot;Show on Event Registration Form&quot; in Admin Panel → Promo Codes.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {availablePromos.map((promo) => {
                        const selected = selectedCouponId === promo.id;
                        return (
                          <button
                            key={promo.id}
                            type="button"
                            onClick={() => setSelectedCouponId(promo.id)}
                            className={`text-left min-h-[58px] p-3.5 border transition-colors cursor-pointer active:scale-[0.99] ${
                              selected
                                ? 'border-primary bg-primary text-on-primary'
                                : 'border-outline-variant bg-surface text-primary hover:border-primary'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label-caps text-xs font-bold tracking-wider uppercase truncate">
                                {promo.code}
                              </span>
                              <span
                                className={`shrink-0 font-label-caps text-[10px] font-bold px-2 py-0.5 uppercase ${
                                  selected
                                    ? 'bg-white/20 text-on-primary'
                                    : 'bg-surface-container text-primary'
                                }`}
                              >
                                {promo.discountLabel}
                              </span>
                            </div>
                            <p
                              className={`font-body-md text-[11px] mt-1 ${
                                selected ? 'text-white/80' : 'text-secondary'
                              }`}
                            >
                              {promo.code} — {promo.discountLabel}
                              {promo.minOrderAmount > 0 ? ` · Min ₹${promo.minOrderAmount}` : ''}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting || availablePromos.length === 0}
                  className="w-full min-h-[48px] bg-primary text-on-primary py-4 font-label-caps text-xs font-bold uppercase tracking-[0.22em] hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Sending OTP...' : 'Send OTP'}
                </button>
              </form>
            )}

            {/* STEP 2: OTP Verification */}
            {step === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-5">
                <div className="border-b border-outline-variant pb-4">
                  <p className="font-label-caps text-[10px] font-bold uppercase tracking-[0.2em] text-secondary">
                    Step 2 · Verify Student Mobile
                  </p>
                  <h2 className="font-body-md text-lg sm:text-xl font-semibold text-primary tracking-wide mt-1">
                    Enter Verification OTP
                  </h2>
                  <p className="font-body-md text-xs sm:text-sm text-secondary mt-1.5 leading-relaxed">
                    Ask <strong className="text-primary">{`${firstName} ${lastName}`.trim()}</strong> for the 6-digit OTP sent to{' '}
                    <strong className="text-primary whitespace-nowrap">{normalizedPhone}</strong>.
                  </p>
                </div>

                <div className="p-3.5 bg-surface-container/60 border border-outline-variant font-body-md text-xs space-y-2">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      Winning Offer
                    </span>
                    <span className="font-bold text-primary">
                      {selectedPromo?.code} — {selectedPromo?.discountLabel}
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="student-otp"
                    className="block font-label-caps text-[10px] font-bold uppercase tracking-[0.18em] text-secondary mb-2"
                  >
                    6-Digit OTP *
                  </label>
                  <input
                    id="student-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    autoFocus
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full min-h-[52px] rounded-none border border-outline-variant bg-surface px-3 sm:px-4 py-3 text-center font-body-md text-lg sm:text-xl font-bold tracking-[0.25em] sm:tracking-[0.4em] text-primary focus:outline-none focus:border-primary"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] bg-primary text-on-primary py-4 font-label-caps text-xs font-bold uppercase tracking-[0.22em] hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Verifying & Assigning Reward...' : 'Verify OTP & Complete Registration'}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 font-body-md text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('form');
                      setPortalError('');
                      setPortalInfo('');
                    }}
                    className="min-h-[40px] py-2 font-label-caps text-[11px] uppercase tracking-wider text-secondary hover:text-primary underline cursor-pointer"
                  >
                    ← Edit Details
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || submitting}
                    onClick={handleResendOtp}
                    className="min-h-[40px] py-2 font-label-caps text-[11px] font-bold uppercase tracking-wider text-primary disabled:text-secondary cursor-pointer"
                  >
                    {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 3: Registration Success Screen */}
            {step === 'success' && completedReg && (
              <div className="space-y-6">
                <div className="text-center border-b border-outline-variant pb-5 sm:pb-6">
                  <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-3 text-xl font-bold">
                    ✓
                  </div>
                  <h2 className="font-body-md text-lg sm:text-xl font-semibold text-primary tracking-wide leading-snug">
                    Congratulations! Registration Completed Successfully.
                  </h2>
                  <p className="font-body-md text-xs sm:text-sm text-secondary mt-1.5 leading-relaxed">
                    The shared promotional code has been assigned to the student&apos;s verified Tobeque account.
                  </p>
                </div>

                <div className="bg-surface-container/60 border border-outline-variant p-4 sm:p-5 space-y-3.5 font-body-md text-xs">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      First Name
                    </span>
                    <span className="font-semibold text-primary sm:text-right break-words">
                      {completedReg.firstName || completedReg.studentName}
                    </span>
                  </div>
                  {completedReg.lastName && (
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                      <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                        Last Name
                      </span>
                      <span className="font-semibold text-primary sm:text-right break-words">
                        {completedReg.lastName}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      Verified Mobile Number
                    </span>
                    <span className="font-semibold text-primary sm:text-right">{completedReg.phone}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      Winning Promotional Offer
                    </span>
                    <span className="font-bold text-primary sm:text-right">{completedReg.discountLabel}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-outline-variant">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      Promotional Code
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-label-caps font-bold text-sm tracking-[0.12em] bg-surface border border-outline-variant px-3 py-1.5 text-primary uppercase">
                        {completedReg.promoCode}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="min-h-[36px] border border-primary px-3 py-1.5 font-label-caps text-[10px] font-bold uppercase tracking-wider text-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                      >
                        {copiedCode ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      Assignment Status
                    </span>
                    <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 font-label-caps font-bold uppercase text-[10px] tracking-wider">
                      {completedReg.assignmentStatus}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-label-caps text-[10px] uppercase tracking-wider text-secondary">
                      Confirmation SMS
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 font-label-caps font-bold uppercase text-[10px] tracking-wider ${
                          completedReg.smsStatus === 'sent'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {completedReg.smsStatus}
                      </span>
                      {completedReg.smsStatus !== 'sent' && (
                        <button
                          type="button"
                          disabled={retryingSms}
                          onClick={handleRetrySms}
                          className="underline font-label-caps text-[10px] font-semibold uppercase text-primary cursor-pointer"
                        >
                          {retryingSms ? 'Retrying...' : 'Retry SMS'}
                        </button>
                      )}
                    </div>
                  </div>
                  {completedReg.smsError && (
                    <p className="font-body-md text-[11px] text-amber-700 bg-amber-50 p-2.5 border border-amber-200">
                      SMS Notice: {completedReg.smsError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleRegisterNextStudent}
                  className="w-full min-h-[48px] bg-primary text-on-primary py-4 font-label-caps text-xs font-bold uppercase tracking-[0.22em] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Register Next Student
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default EventRegistrationPage;
