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
  sendRegisteredCustomerOtp,
  resendRegisteredCustomerOtp,
  verifyRegisteredCustomerOtp,
  submitEventRegistration,
  // OTP flow preserved (commented out for direct submission)
  // sendRegistrationOtp,
  // resendRegistrationOtp,
  // verifyRegistrationOtp,
  retryRegistrationSms,
  type EventManagerProfile,
  type PortalEvent,
  type PortalCoupon,
  type EventRegistrationResult,
  type RegisteredCustomerLookup,
} from '../../services/eventPortalService';

type PortalStep = 'form' | 'lookup' | 'success'; // 'form' | 'otp' | 'success' when OTP flow enabled

const EVENT_INPUT_BASE =
  'h-[46px] md:h-[50px] rounded-none border border-[#F9A8D4] bg-white px-3.5 font-body-md text-base text-[#500724] placeholder-[#C08497] placeholder:text-[13px] placeholder:font-normal placeholder:tracking-normal focus:outline-none focus:border-[#9D174D] transition-colors';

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
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupChallengeId, setLookupChallengeId] = useState('');
  const [lookupVerifiedPhone, setLookupVerifiedPhone] = useState('');
  const [lookupOtp, setLookupOtp] = useState('');
  const [lookupResendCooldown, setLookupResendCooldown] = useState(0);
  const [lookingUp, setLookingUp] = useState(false);
  const [verifiedCustomer, setVerifiedCustomer] = useState<RegisteredCustomerLookup | null>(null);
  const [existingVerificationToken, setExistingVerificationToken] = useState('');
  /* OTP verification state preserved (commented out for direct submission)
  const [registrationId, setRegistrationId] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  */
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

  // Countdown timer for Already Registered User OTP resend
  useEffect(() => {
    if (lookupResendCooldown <= 0) return;
    const timer = setInterval(() => {
      setLookupResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lookupResendCooldown]);

  /* Countdown timer for OTP resend (commented out for direct submission)
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);
  */

  const selectedEvent = events.find((ev) => ev.id === selectedEventId) || null;
  const availablePromos = selectedEvent ? selectedEvent.promoCodes : portalPromos;
  // const selectedPromo = availablePromos.find((p) => p.id === selectedCouponId) || null;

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
    setVerifiedCustomer(null);
    setExistingVerificationToken('');
    setLookupPhone('');
    setLookupChallengeId('');
    setLookupVerifiedPhone('');
    setLookupOtp('');
    setLookupResendCooldown(0);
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

  const handleOpenExistingUserLookup = () => {
    setPortalError('');
    setPortalInfo('');
    setLookupPhone(phone.replace(/\D/g, '').slice(-10));
    setLookupChallengeId('');
    setLookupVerifiedPhone('');
    setLookupOtp('');
    setLookupResendCooldown(0);
    setStep('lookup');
  };

  const handleSendExistingCustomerOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPortalError('');
    setPortalInfo('');

    const digits = lookupPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setPortalError('Please enter a valid 10-digit registered mobile number.');
      return;
    }

    setLookingUp(true);
    try {
      const res = await sendRegisteredCustomerOtp(token, digits.slice(-10));
      setLookupChallengeId(res.challengeId);
      setLookupVerifiedPhone(res.phone);
      setLookupOtp('');
      setLookupResendCooldown(res.resendCooldownSeconds || 30);
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'No registered user found with this mobile number.');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleResendExistingCustomerOtp = async () => {
    if (!token || !lookupChallengeId || lookupResendCooldown > 0) return;
    setLookingUp(true);
    setPortalError('');
    setPortalInfo('');
    try {
      const res = await resendRegisteredCustomerOtp(token, lookupChallengeId);
      setLookupResendCooldown(res.resendCooldownSeconds || 30);
      setPortalInfo('A new 6-digit OTP has been sent.');
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'Failed to resend OTP.');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleVerifyExistingCustomerOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !lookupChallengeId) return;
    setPortalError('');
    setPortalInfo('');

    if (!lookupOtp.trim() || lookupOtp.trim().length < 6) {
      setPortalError('Please enter the 6-digit OTP sent to the registered mobile number.');
      return;
    }

    setLookingUp(true);
    try {
      const res = await verifyRegisteredCustomerOtp(token, lookupChallengeId, lookupOtp.trim());
      const cust = res.customer;
      const phone10 = String(cust.phone || lookupPhone).replace(/\D/g, '').slice(-10);

      setVerifiedCustomer(cust);
      setExistingVerificationToken(res.verificationToken || '');
      setFirstName(cust.firstName || '');
      setLastName(cust.lastName || '');
      setPhone(phone10);
      setEmail(cust.email || '');
      setSelectedCouponId('');
      setLookupChallengeId('');
      setLookupVerifiedPhone('');
      setLookupOtp('');
      setLookupResendCooldown(0);
      setStep('form');
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'OTP verification failed.');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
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
      const res = await submitEventRegistration(token, {
        ...(selectedEventId ? { eventId: selectedEventId } : {}),
        couponId: selectedCouponId,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: digits.slice(-10),
        email: email.trim().toLowerCase(),
        ...(verifiedCustomer && existingVerificationToken ? { verificationToken: existingVerificationToken } : {}),
      });
      setCompletedReg(res.registration);
      setVerifiedCustomer(null);
      setExistingVerificationToken('');
      setCopiedCode(false);
      setStep('success');
      // Refresh event slots/counts silently
      loadAssignedEvents(token);
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'Registration failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  /* OTP verification handlers preserved (commented out for direct submission)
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
      setPortalInfo('');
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
      setPortalInfo('A new 6-digit OTP has been sent.');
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
    setPortalInfo('');
    try {
      const res = await verifyRegistrationOtp(token, registrationId, otp.trim());
      setCompletedReg(res.registration);
      setCopiedCode(false);
      setStep('success');
      loadAssignedEvents(token);
    } catch (err: any) {
      if (!handleSessionExpired(err)) {
        setPortalError(err.message || 'OTP verification failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };
  */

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
    setVerifiedCustomer(null);
    setExistingVerificationToken('');
    setLookupPhone('');
    setCompletedReg(null);
    setPortalError('');
    setPortalInfo('');
    setStep('form');
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#FFF5F8] via-[#FCE7F3]/75 to-[#FBCFE8]/50 font-body-md text-[#500724] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#9D174D] border-t-transparent rounded-full animate-spin" />
          <p className="font-label-caps text-[11px] uppercase tracking-[0.22em] text-[#9D4D70]">
            Verifying Session...
          </p>
        </div>
      </div>
    );
  }

  // ── Unauthenticated: Event Manager Login Screen ────────────────────────────
  if (!manager || !token) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#FFF5F8] via-[#FCE7F3]/75 to-[#FBCFE8]/50 font-body-md text-[#500724] flex flex-col justify-center items-center px-4 sm:px-6 py-8 sm:py-12 overflow-x-hidden">
        <div className="w-full max-w-md md:max-w-xl bg-white border border-[#F9A8D4]/80 shadow-[0_12px_36px_rgba(157,23,77,0.08)] p-6 sm:p-10 md:p-12">
          <div className="text-center mb-7 sm:mb-8">
            <img
              src={logoImage}
              alt="Tobeque"
              className="h-[24px] sm:h-[28px] md:h-[32px] w-auto object-contain mx-auto mb-3.5"
              style={{ filter: 'brightness(0)' }}
            />
            <h1 className="font-body-md text-xs sm:text-sm md:text-base font-medium text-[#9D4D70] tracking-[0.2em] uppercase">
              Event Manager Login
            </h1>
            <p className="font-body-md text-xs sm:text-sm text-[#9D4D70]/85 mt-1.5 leading-relaxed">
              Sign in to access Tobeque Event Registration.
            </p>
          </div>

          {loginError && (
            <div className="mb-5 p-3.5 md:p-4 bg-red-50 border border-red-200 text-red-700 font-body-md text-xs md:text-sm leading-relaxed">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4 sm:space-y-5 md:space-y-6">
            <div>
              <label
                htmlFor="event-mgr-identifier"
                className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-2"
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
                className={`w-full ${EVENT_INPUT_BASE}`}
              />
            </div>

            <div>
              <label
                htmlFor="event-mgr-password"
                className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-2"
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
                  className={`w-full pr-16 ${EVENT_INPUT_BASE}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1.5 font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-wider text-[#9D4D70] hover:text-[#831843] cursor-pointer"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full min-h-[48px] md:min-h-[56px] bg-[#9D174D] hover:bg-[#831843] text-white py-3.5 font-label-caps text-xs md:text-sm font-bold uppercase tracking-[0.22em] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loginLoading ? 'Signing In...' : 'Login'}
            </button>
          </form>

          <p className="font-body-md text-[11px] md:text-xs text-[#9D4D70] text-center mt-6 leading-relaxed">
            Authorized event staff only. Need access? Contact your Tobeque administrator.
          </p>
        </div>
      </div>
    );
  }

  // ── Authenticated Event Registration ───────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#FFF5F8] via-[#FCE7F3]/75 to-[#FBCFE8]/50 text-[#500724] font-body-md flex flex-col overflow-x-hidden">
      {/* Header (No regular website navigation or admin sidebar) */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-[#F9A8D4]/70 px-4 sm:px-6 md:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-3 sticky top-0 z-20">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <img
              src={logoImage}
              alt="Tobeque"
              className="h-[24px] sm:h-[28px] md:h-[34px] w-auto object-contain shrink-0"
              style={{ filter: 'brightness(0)' }}
            />
          </div>
          <h1 className="font-body-md text-[9px] sm:text-[10px] font-normal text-[#9D4D70]/85 tracking-[0.22em] uppercase truncate">
            Event Registration
          </h1>
        </div>
        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <div className="text-right hidden sm:block max-w-[180px] md:max-w-none">
            <p className="font-body-md text-xs md:text-sm font-semibold text-[#500724] truncate">{manager.name}</p>
            <p className="font-label-caps text-[10px] md:text-[11px] text-[#9D4D70] truncate">@{manager.username}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign Out"
            title="Sign Out"
            className="p-1.5 text-[#9D4D70]/75 hover:text-[#831843] bg-transparent border-0 shadow-none focus:outline-none transition-colors cursor-pointer inline-flex items-center justify-center"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-5 h-5 md:w-[22px] md:h-[22px]"
              aria-hidden="true"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </button>
        </div>
      </header>

      <main className="w-full max-w-2xl md:max-w-4xl mx-auto px-3 sm:px-5 md:px-6 py-3 sm:py-5">
        {loadingEvents && events.length === 0 ? (
          <div className="bg-white border border-[#F9A8D4]/80 p-6 sm:p-8 text-center space-y-3">
            <div className="w-7 h-7 md:w-9 md:h-9 border-2 border-[#9D174D] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="font-label-caps text-[11px] md:text-xs text-[#9D4D70] uppercase tracking-widest">
              Loading assigned events...
            </p>
          </div>
        ) : events.length === 0 && !canRegisterWithoutEvent ? (
          <div className="bg-white border border-[#F9A8D4]/80 p-5 sm:p-8 text-center space-y-3">
            <p className="font-body-md text-lg md:text-2xl font-semibold text-[#831843] tracking-wide uppercase">No Active Events Assigned</p>
            <p className="font-body-md text-xs sm:text-sm md:text-base text-[#9D4D70] leading-relaxed max-w-lg mx-auto">
              You do not currently have any active events assigned to your account. Ask a Tobeque administrator to assign you to an active event in Event Management.
            </p>
            <button
              type="button"
              onClick={() => loadAssignedEvents(token)}
              className="mt-2 inline-flex items-center justify-center min-h-[44px] md:min-h-[48px] border border-[#9D174D] px-5 md:px-6 py-2.5 font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-widest text-[#9D174D] hover:bg-[#9D174D] hover:text-white transition-colors cursor-pointer"
            >
              Refresh Events
            </button>
          </div>
        ) : (
          <div className="bg-white border border-[#F9A8D4]/80 shadow-[0_12px_36px_rgba(157,23,77,0.08)] p-4 sm:p-6 md:p-7">
            {portalError && (
              <div className="mb-4 p-3 md:p-3.5 bg-red-50 border border-red-200 text-red-700 font-body-md text-xs md:text-sm leading-relaxed space-y-2">
                <p>{portalError}</p>
                {step === 'form' && portalError.includes('Already Registered User') && (
                  <button
                    type="button"
                    onClick={handleOpenExistingUserLookup}
                    className="inline-flex items-center font-label-caps text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#9D174D] hover:text-[#831843] underline cursor-pointer"
                  >
                    Go to Already Registered User →
                  </button>
                )}
              </div>
            )}
            {portalInfo && (
              <div className="mb-4 p-3 md:p-3.5 bg-[#FDF2F8] border border-[#F9A8D4] text-[#831843] font-body-md text-xs md:text-sm leading-relaxed">
                {portalInfo}
              </div>
            )}

            {/* Lookup Existing Registered User by Phone + OTP Verification */}
            {step === 'lookup' && !lookupChallengeId && (
              <form onSubmit={handleSendExistingCustomerOtp} className="space-y-4">
                <div className="border-b border-[#FBCFE8] pb-2.5 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-body-md text-sm sm:text-base md:text-lg font-medium text-[#831843] tracking-wide">
                      Verify Already Registered User
                    </h2>
                    <p className="font-body-md text-[11px] sm:text-xs text-[#9D4D70] mt-0.5">
                      Enter the registered mobile number to send an OTP and load their account details.
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="lookup-phone"
                    className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-1.5"
                  >
                    Registered Mobile Number *
                  </label>
                  <div className="flex w-full">
                    <span className="inline-flex items-center justify-center shrink-0 h-[46px] md:h-[50px] px-3.5 border border-r-0 border-[#F9A8D4] bg-[#FDF2F8] font-label-caps text-xs md:text-sm font-semibold text-[#831843]">
                      +91
                    </span>
                    <input
                      id="lookup-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={10}
                      required
                      autoFocus
                      value={lookupPhone}
                      onChange={(e) => setLookupPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile number"
                      className={`min-w-0 flex-1 ${EVENT_INPUT_BASE}`}
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={lookingUp}
                    className="flex-1 min-h-[46px] md:min-h-[52px] bg-[#9D174D] hover:bg-[#831843] text-white py-3 font-label-caps text-xs md:text-sm font-bold uppercase tracking-[0.2em] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {lookingUp ? 'Sending OTP...' : 'Send OTP'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPortalError('');
                      setPortalInfo('');
                      setStep('form');
                    }}
                    className="sm:w-auto min-h-[46px] md:min-h-[52px] border border-[#F9A8D4] bg-[#FFF9FB] hover:border-[#9D174D] text-[#831843] px-5 py-3 font-label-caps text-xs font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </form>
            )}

            {step === 'lookup' && lookupChallengeId && (
              <form onSubmit={handleVerifyExistingCustomerOtp} className="space-y-4">
                <div className="border-b border-[#FBCFE8] pb-2.5">
                  <h2 className="font-body-md text-sm sm:text-base md:text-lg font-medium text-[#831843] tracking-wide">
                    Enter Verification OTP
                  </h2>
                  <p className="font-body-md text-[11px] sm:text-xs text-[#9D4D70] mt-0.5 leading-relaxed">
                    Enter the 6-digit OTP sent to <strong className="text-[#500724] whitespace-nowrap">{lookupVerifiedPhone}</strong> to load user details.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="lookup-otp"
                    className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-1.5"
                  >
                    6-Digit OTP *
                  </label>
                  <input
                    id="lookup-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    autoFocus
                    value={lookupOtp}
                    onChange={(e) => setLookupOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    className={`w-full text-center font-bold tracking-[0.25em] sm:tracking-[0.35em] ${EVENT_INPUT_BASE} !text-lg sm:!text-xl placeholder:!text-[13px] placeholder:!font-normal placeholder:!tracking-normal`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={lookingUp}
                  className="w-full min-h-[46px] md:min-h-[52px] bg-[#9D174D] hover:bg-[#831843] text-white py-3 font-label-caps text-xs md:text-sm font-bold uppercase tracking-[0.2em] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {lookingUp ? 'Verifying OTP...' : 'Verify OTP & Load User Details'}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 font-body-md text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupChallengeId('');
                      setLookupVerifiedPhone('');
                      setLookupOtp('');
                      setLookupResendCooldown(0);
                      setPortalError('');
                      setPortalInfo('');
                    }}
                    className="min-h-[36px] py-1.5 font-label-caps text-[11px] uppercase tracking-wider text-[#9D4D70] hover:text-[#831843] underline cursor-pointer"
                  >
                    ← Change Number
                  </button>
                  <button
                    type="button"
                    disabled={lookupResendCooldown > 0 || lookingUp}
                    onClick={handleResendExistingCustomerOtp}
                    className="min-h-[36px] py-1.5 font-label-caps text-[11px] font-bold uppercase tracking-wider text-[#9D174D] disabled:text-[#C08497] cursor-pointer"
                  >
                    {lookupResendCooldown > 0 ? `Resend OTP in ${lookupResendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </form>
            )}

            {/* STEP 1: Student Registration Form */}
            {step === 'form' && (
              <form onSubmit={handleSubmitRegistration} className="space-y-4">
                <div className="border-b border-[#FBCFE8] pb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-body-md text-sm sm:text-base md:text-lg font-medium text-[#831843] tracking-wide">
                    {verifiedCustomer ? 'Existing User Details & Assign Reward' : 'Register Student & Assign Reward'}
                  </h2>
                  <button
                    type="button"
                    onClick={handleOpenExistingUserLookup}
                    className="px-3.5 py-1.5 border border-[#9D174D] bg-white hover:bg-[#9D174D] text-[#9D174D] hover:text-white font-label-caps text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer shrink-0"
                  >
                    Already Registered User
                  </button>
                </div>

                {verifiedCustomer && (
                  <div className="p-3 bg-[#FDF2F8] border border-[#F9A8D4] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#831843]">
                        ✓ Verified Registered User: {[verifiedCustomer.firstName, verifiedCustomer.lastName].filter(Boolean).join(' ') || verifiedCustomer.phone} ({verifiedCustomer.phone})
                      </p>
                      {verifiedCustomer.assignedCoupons.length > 0 && (
                        <p className="text-[11px] text-[#9D4D70] mt-0.5">
                          Existing Promo Codes:{' '}
                          {verifiedCustomer.assignedCoupons
                            .map((ac) => `${ac.code} (${ac.status})`)
                            .join(', ')}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVerifiedCustomer(null);
                        setExistingVerificationToken('');
                        setFirstName('');
                        setLastName('');
                        setPhone('');
                        setEmail('');
                        setSelectedCouponId('');
                      }}
                      className="font-label-caps text-[10px] font-bold uppercase tracking-wider text-[#9D174D] hover:text-[#831843] underline cursor-pointer shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* First Name & Last Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label
                      htmlFor="student-first-name"
                      className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-1.5"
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
                      className={`w-full ${EVENT_INPUT_BASE}`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="student-last-name"
                      className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-1.5"
                    >
                      Last Name (Optional)
                    </label>
                    <input
                      id="student-last-name"
                      type="text"
                      autoComplete="family-name"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="e.g. Verma"
                      className={`w-full ${EVENT_INPUT_BASE}`}
                    />
                  </div>
                </div>

                {/* Mobile & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label
                      htmlFor="student-phone"
                      className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-1.5"
                    >
                      Mobile Number *
                    </label>
                    <div className="flex w-full">
                      <span className="inline-flex items-center justify-center shrink-0 h-[46px] md:h-[50px] px-3.5 border border-r-0 border-[#F9A8D4] bg-[#FDF2F8] font-label-caps text-xs md:text-sm font-semibold text-[#831843]">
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
                        className={`min-w-0 flex-1 ${EVENT_INPUT_BASE}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="student-email"
                      className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-1.5"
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
                      className={`w-full ${EVENT_INPUT_BASE}`}
                    />
                  </div>
                </div>

                {/* Winning Promotional Code Selection */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70]">
                      Winning Promotional Code *
                    </label>
                    <button
                      type="button"
                      onClick={() => loadAssignedEvents(token)}
                      disabled={loadingEvents}
                      className="font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-wider text-[#9D4D70] hover:text-[#831843] underline cursor-pointer disabled:opacity-50"
                    >
                      {loadingEvents ? 'Refreshing...' : 'Refresh'}
                    </button>
                  </div>
                  {availablePromos.length === 0 ? (
                    <div className="p-3 md:p-4 bg-[#FDF2F8] border border-[#F9A8D4] text-[#831843] font-body-md text-xs md:text-sm">
                      No eligible promotional offers are currently enabled for the event form. Enable &quot;Show on Event Registration Form&quot; in Admin Panel → Promo Codes.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                      {availablePromos.map((promo) => {
                        const selected = selectedCouponId === promo.id;
                        const assignedCount = verifiedCustomer
                          ? verifiedCustomer.assignedCoupons.filter(
                              (ac) => ac.couponId === promo.id || ac.code === promo.code
                            ).length
                          : 0;
                        return (
                          <button
                            key={promo.id}
                            type="button"
                            onClick={() => setSelectedCouponId(promo.id)}
                            className={`min-w-0 text-left min-h-[54px] sm:min-h-[60px] md:min-h-[68px] p-2.5 sm:p-3 md:p-4 border transition-colors cursor-pointer active:scale-[0.99] ${
                              selected
                                ? 'border-[#9D174D] bg-[#9D174D] text-white'
                                : 'border-[#F9A8D4]/80 bg-[#FFF9FB] text-[#500724] hover:border-[#9D174D]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                              <span className="font-label-caps text-[11px] sm:text-xs md:text-sm font-bold tracking-wider uppercase truncate">
                                {promo.code}
                                {assignedCount > 0 ? ` (×${assignedCount})` : ''}
                              </span>
                              <span
                                className={`shrink-0 font-label-caps text-[9px] sm:text-[10px] md:text-xs font-bold px-1.5 sm:px-2.5 py-0.5 uppercase ${
                                  selected
                                    ? 'bg-white/20 text-white'
                                    : 'bg-[#FCE7F3] text-[#9D174D]'
                                }`}
                              >
                                {promo.discountLabel}
                              </span>
                            </div>
                            <p
                              className={`font-body-md text-[10px] sm:text-[11px] md:text-xs mt-1 truncate ${
                                selected ? 'text-white/85' : 'text-[#9D4D70]'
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
                  className="w-full min-h-[46px] md:min-h-[52px] bg-[#9D174D] hover:bg-[#831843] text-white py-3.5 font-label-caps text-xs md:text-sm font-bold uppercase tracking-[0.22em] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit'}
                </button>
              </form>
            )}

            {/* STEP 2: OTP Verification (commented out for direct submission)
            {step === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="border-b border-[#FBCFE8] pb-3">
                  <h2 className="font-body-md text-lg sm:text-xl md:text-2xl font-semibold text-[#831843] tracking-wide">
                    Enter Verification OTP
                  </h2>
                  <p className="font-body-md text-xs sm:text-sm md:text-base text-[#9D4D70] mt-1.5 leading-relaxed">
                    Ask <strong className="text-[#500724]">{`${firstName} ${lastName}`.trim()}</strong> for the 6-digit OTP sent to{' '}
                    <strong className="text-[#500724] whitespace-nowrap">{normalizedPhone}</strong>.
                  </p>
                </div>

                <div className="p-3.5 md:p-5 bg-[#FDF2F8] border border-[#F9A8D4]/80 font-body-md text-xs md:text-sm space-y-2">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Winning Offer
                    </span>
                    <span className="font-bold text-[#831843]">
                      {selectedPromo?.code} — {selectedPromo?.discountLabel}
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="student-otp"
                    className="block font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-[0.18em] text-[#9D4D70] mb-2"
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
                    className={`w-full text-center font-bold tracking-[0.25em] sm:tracking-[0.35em] ${EVENT_INPUT_BASE} !text-lg sm:!text-xl placeholder:!text-[13px] placeholder:!font-normal placeholder:!tracking-normal`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] md:min-h-[56px] bg-[#9D174D] hover:bg-[#831843] text-white py-4 font-label-caps text-xs md:text-sm font-bold uppercase tracking-[0.22em] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Verifying & Assigning Reward...' : 'Verify OTP & Complete Registration'}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 font-body-md text-xs md:text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('form');
                      setPortalError('');
                      setPortalInfo('');
                    }}
                    className="min-h-[40px] py-2 font-label-caps text-[11px] md:text-xs uppercase tracking-wider text-[#9D4D70] hover:text-[#831843] underline cursor-pointer"
                  >
                    ← Edit Details
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || submitting}
                    onClick={handleResendOtp}
                    className="min-h-[40px] py-2 font-label-caps text-[11px] md:text-xs font-bold uppercase tracking-wider text-[#9D174D] disabled:text-[#C08497] cursor-pointer"
                  >
                    {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : 'Resend OTP'}
                  </button>
                </div>
              </form>
            )}
            */}

            {/* Registration Success Screen */}
            {step === 'success' && completedReg && (
              <div className="space-y-6">
                <div className="text-center border-b border-[#FBCFE8] pb-5 sm:pb-6">
                  <div className="w-12 h-12 md:w-14 md:h-14 rounded-full bg-[#FCE7F3] text-[#9D174D] flex items-center justify-center mx-auto mb-3 text-xl md:text-2xl font-bold">
                    ✓
                  </div>
                  <h2 className="font-body-md text-lg sm:text-xl md:text-2xl font-semibold text-[#831843] tracking-wide leading-snug">
                    Congratulations! Registration Completed Successfully.
                  </h2>
                  <p className="font-body-md text-xs sm:text-sm md:text-base text-[#9D4D70] mt-1.5 leading-relaxed">
                    The promotional code has been assigned to the customer&apos;s Tobeque account.
                  </p>
                </div>

                <div className="bg-[#FDF2F8] border border-[#F9A8D4]/80 p-4 sm:p-5 md:p-7 space-y-3.5 md:space-y-4 font-body-md text-xs md:text-sm">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      First Name
                    </span>
                    <span className="font-semibold text-[#500724] sm:text-right break-words">
                      {completedReg.firstName || completedReg.studentName}
                    </span>
                  </div>
                  {completedReg.lastName && (
                    <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                      <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                        Last Name
                      </span>
                      <span className="font-semibold text-[#500724] sm:text-right break-words">
                        {completedReg.lastName}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Mobile Number
                    </span>
                    <span className="font-semibold text-[#500724] sm:text-right">{completedReg.phone}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Email Address
                    </span>
                    <span className="font-semibold text-[#500724] sm:text-right break-all">{completedReg.email}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Winning Promotional Offer
                    </span>
                    <span className="font-bold text-[#831843] sm:text-right">{completedReg.discountLabel}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3 border-t border-[#FBCFE8]">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Promotional Code
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-label-caps font-bold text-sm md:text-base tracking-[0.12em] bg-white border border-[#F9A8D4] px-3 py-1.5 text-[#831843] uppercase">
                        {completedReg.promoCode}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="min-h-[36px] md:min-h-[42px] border border-[#9D174D] px-3.5 py-1.5 font-label-caps text-[10px] md:text-xs font-bold uppercase tracking-wider text-[#9D174D] hover:bg-[#9D174D] hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedCode ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Assignment Status
                    </span>
                    <span className="px-2.5 py-0.5 bg-[#FCE7F3] text-[#831843] font-label-caps font-bold uppercase text-[10px] md:text-xs tracking-wider">
                      {completedReg.assignmentStatus}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                      Confirmation SMS
                    </span>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 font-label-caps font-bold uppercase text-[10px] md:text-xs tracking-wider ${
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
                          className="underline font-label-caps text-[10px] md:text-xs font-semibold uppercase text-[#9D174D] cursor-pointer"
                        >
                          {retryingSms ? 'Retrying...' : 'Retry SMS'}
                        </button>
                      )}
                    </div>
                  </div>
                  {completedReg.emailStatus && (
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-label-caps text-[10px] md:text-xs uppercase tracking-wider text-[#9D4D70]">
                        Confirmation Email
                      </span>
                      <span
                        className={`px-2.5 py-0.5 font-label-caps font-bold uppercase text-[10px] md:text-xs tracking-wider ${
                          completedReg.emailStatus === 'sent'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {completedReg.emailStatus}
                      </span>
                    </div>
                  )}
                  {completedReg.emailError && completedReg.emailStatus !== 'sent' && (
                    <p className="font-body-md text-[11px] md:text-xs text-amber-700 bg-amber-50 p-2.5 border border-amber-200">
                      Email Notice: {completedReg.emailError}
                    </p>
                  )}
                  {completedReg.smsError && (
                    <p className="font-body-md text-[11px] md:text-xs text-amber-700 bg-amber-50 p-2.5 border border-amber-200">
                      SMS Notice: {completedReg.smsError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleRegisterNextStudent}
                  className="w-full min-h-[48px] md:min-h-[56px] bg-[#9D174D] hover:bg-[#831843] text-white py-4 font-label-caps text-xs md:text-sm font-bold uppercase tracking-[0.22em] transition-colors cursor-pointer"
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
