import { useEffect, useRef, useState, type FormEvent } from 'react';
import { User, Mail, Lock, Phone, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { MailFlowAnimation } from './MailFlowAnimation';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          prompt: (cb?: (notification: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface SignedOutViewProps {
  onLogin: (payload: { email: string; password: string }) => Promise<void>;
  onRegister: (payload: {
    name: string;
    email: string;
    password: string;
    whatsappNumber: string;
  }) => Promise<void>;
  onGoogleAuth?: (credential: string) => Promise<void>;
  isSubmitting: boolean;
  notice: string | null;
}

export function SignedOutView({
  onLogin,
  onRegister,
  onGoogleAuth,
  isSubmitting,
  notice,
}: SignedOutViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const gsiHiddenRef = useRef<HTMLDivElement | null>(null);
  const googleClientId = String(import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

  useEffect(() => {
    if (!googleClientId || !onGoogleAuth) return;

    const initGsi = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi) return;
      gsi.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response.credential) {
            setGoogleLoading(false);
            setGoogleNotice('Google Sign-In was cancelled or returned no credential.');
            return;
          }
          setGoogleLoading(true);
          setGoogleNotice(null);
          try {
            await onGoogleAuth(response.credential);
          } catch (err) {
            setGoogleNotice(err instanceof Error ? err.message : 'Google Sign-In failed.');
          } finally {
            setGoogleLoading(false);
          }
        },
      });
      if (gsiHiddenRef.current) {
        gsiHiddenRef.current.innerHTML = '';
        gsi.renderButton(gsiHiddenRef.current, {
          theme: 'outline',
          size: 'large',
          type: 'standard',
        });
      }
    };

    if (window.google?.accounts?.id) {
      initGsi();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existingScript) {
      existingScript.addEventListener('load', initGsi);
      return () => existingScript.removeEventListener('load', initGsi);
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initGsi;
    script.onerror = () => setGoogleNotice('Could not load Google Sign-In script.');
    document.head.appendChild(script);
  }, [googleClientId, onGoogleAuth]);

  const handleGoogleClick = () => {
    setGoogleNotice(null);
    if (!googleClientId) {
      setGoogleNotice(
        'Google Sign-In is not configured yet (set VITE_GOOGLE_CLIENT_ID in frontend/.env). Use email & password below.'
      );
      return;
    }
    const gsi = window.google?.accounts?.id;
    if (!gsi) {
      setGoogleNotice('Google Sign-In is still loading. Please try again in a moment.');
      return;
    }
    setGoogleLoading(true);
    const hiddenBtn = gsiHiddenRef.current?.querySelector<HTMLElement>('[role="button"]');
    if (hiddenBtn) {
      hiddenBtn.click();
      window.setTimeout(() => setGoogleLoading(false), 1500);
      return;
    }
    gsi.prompt((notification) => {
      if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.()) {
        setGoogleLoading(false);
        setGoogleNotice('Google Sign-In popup was dismissed or blocked by browser settings.');
      }
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      await onLogin({ email, password });
    } else {
      await onRegister({ name, email, password, whatsappNumber });
    }
  };

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setShowPassword(false);
  };

  return (
    <div className="min-h-screen w-full bg-[#FEFAF3] text-[#5B1A03] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-xl shadow-[#5B1A03]/10 border border-[#E6C27A]/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Panel (Desktop): Warm sidebar-matched gradient panel with animation & short tagline */}
        <aside className="hidden lg:flex lg:col-span-6 bg-gradient-to-br from-[#FFF4D2] via-[#FFE2A8] to-[#FFC15C] text-[#5B1A03] p-8 xl:p-10 flex-col justify-between relative overflow-hidden border-r border-[#E6C27A]/70">
          <div className="pointer-events-none absolute -top-20 -right-20 w-64 h-64 rounded-full bg-white/40 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#EE7022]/15 blur-3xl" />

          <div className="relative z-10 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#16A34A] shadow-sm flex items-center justify-center">
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2.5" y="5" width="19" height="14" rx="3" stroke="currentColor" strokeWidth="1.9" />
                <path d="M4 7L12 13L20 7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
            </div>
            <span
              className="text-lg font-bold tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <span className="text-[#5B1A03]">Mail</span>
              <span className="text-[#2563EB]">2</span>
              <span className="text-[#16A34A]">WhatsApp</span>
            </span>
          </div>

          <div className="relative z-10 my-4">
            <MailFlowAnimation />
          </div>

          <div className="relative z-10">
            <h2
              className="text-xl font-bold tracking-tight text-[#5B1A03]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Important emails, delivered fast.
            </h2>
            <p className="text-sm text-[#6B4C3B] mt-1.5 leading-relaxed">
              Spam stays out of your way. Preferred messages reach your WhatsApp right away.
            </p>
          </div>
        </aside>

        {/* Right Panel: Form (on mobile shows a small animation above the form) */}
        <section className="lg:col-span-6 p-5 sm:p-8 lg:px-10 lg:py-8 flex flex-col justify-center bg-white">
          {/* Mobile Small Animation Banner above Form */}
          <div className="lg:hidden mb-5 rounded-2xl bg-gradient-to-br from-[#FFF4D2] via-[#FFE2A8] to-[#FFC15C] border border-[#E6C27A] p-3.5 text-[#5B1A03]">
            <div className="flex items-center justify-between mb-2.5">
              <span
                className="text-sm font-bold tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <span className="text-[#5B1A03]">Mail</span>
                <span className="text-[#2563EB]">2</span>
                <span className="text-[#16A34A]">WhatsApp</span>
              </span>
              <span className="text-[11px] text-[#6B4C3B]">Filtered email alerts</span>
            </div>
            <MailFlowAnimation compact />
          </div>

          <div key={mode} className="m2w-form-swap">
            <div className="mb-5">
              <h1
                className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#5B1A03]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h1>
              <p className="text-sm text-[#6B4C3B] mt-1">
                {mode === 'login'
                  ? 'Sign in to manage your inbox filters and WhatsApp alerts.'
                  : 'Connect Gmail, block spam, and get priority alerts on WhatsApp.'}
              </p>
            </div>

            {(notice || googleNotice) && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs sm:text-sm text-[#991B1B]"
              >
                {googleNotice || notice}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#5B1A03] mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6B4C3B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Priya Kumar"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#BCCCDC] bg-[#FEFAF3]/60 text-sm text-[#5B1A03] placeholder:text-[#6B4C3B]/65 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#5B1A03] mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#6B4C3B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#BCCCDC] bg-[#FEFAF3]/60 text-sm text-[#5B1A03] placeholder:text-[#6B4C3B]/65 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#5B1A03] mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#6B4C3B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#BCCCDC] bg-[#FEFAF3]/60 text-sm text-[#5B1A03] placeholder:text-[#6B4C3B]/65 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#6B4C3B] hover:text-[#5B1A03] transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="auth-whatsapp" className="block text-xs font-medium text-[#5B1A03]">
                      WhatsApp Number
                    </label>
                    <span className="text-[11px] text-[#6B4C3B]">Include country code, e.g. +91</span>
                  </div>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6B4C3B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-whatsapp"
                      type="tel"
                      required
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#BCCCDC] bg-[#FEFAF3]/60 text-sm text-[#5B1A03] placeholder:text-[#6B4C3B]/65 focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B1A03] hover:bg-[#431202] text-[#FFF4D2] text-sm font-semibold shadow-md shadow-[#5B1A03]/20 transition-colors disabled:opacity-60"
              >
                {isSubmitting
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#BCCCDC]/75" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B4C3B]">
                OR
              </span>
              <div className="h-px flex-1 bg-[#BCCCDC]/75" />
            </div>

            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={isSubmitting || googleLoading}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-[#BCCCDC] bg-white hover:bg-[#FEFAF3] text-sm font-semibold text-[#5B1A03] shadow-xs transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{googleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
            </button>
            <div ref={gsiHiddenRef} className="hidden" aria-hidden="true" />

            <div className="mt-5 pt-4 border-t border-[#E6C27A]/50 text-center text-sm text-[#6B4C3B]">
              {mode === 'login' ? (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
                  >
                    Create account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
