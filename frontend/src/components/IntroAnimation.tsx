import { useEffect } from 'react';

interface IntroAnimationProps {
  onComplete: () => void;
}

const INTRO_DURATION_MS = 4150;

/**
 * 4-second CSS + inline SVG intro story before the login screen:
 * Emails fly in -> Filter drops red spam -> Green email becomes a chat bubble
 * -> Lands on phone with visual ping -> Brand & tagline fade into login.
 */
export function IntroAnimation({ onComplete }: IntroAnimationProps) {
  useEffect(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        onComplete();
        return;
      }
    } catch {
      // Never block login if matchMedia fails
    }

    const timer = window.setTimeout(() => {
      onComplete();
    }, INTRO_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      className="fixed inset-0 z-50 bg-canvas text-ink flex flex-col items-center justify-center p-6 m2w-stage-fade"
      role="region"
      aria-label="Mail2WhatsApp intro animation"
    >
      <button
        type="button"
        onClick={onComplete}
        className="absolute top-5 right-5 sm:top-7 sm:right-8 px-4 py-2 rounded-lg bg-surface border border-border-hairline text-xs sm:text-sm font-semibold text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors shadow-xs"
      >
        Skip
      </button>

      <div className="w-full max-w-xl bg-surface border border-border-hairline rounded-3xl p-6 sm:p-10 shadow-sm flex flex-col items-center">
        {/* Visual Story Stage */}
        <div className="relative w-full h-44 sm:h-48 flex items-center justify-between px-2 sm:px-6 overflow-hidden">
          {/* Left lane: Incoming envelopes (2 spam -> red drop, 1 important -> green) */}
          <div className="relative w-24 sm:w-28 h-32 flex items-center justify-center">
            {/* Spam envelope 1 (turns red and drops) */}
            <div className="absolute m2w-spam-1 text-[#DC2626]" aria-hidden="true">
              <svg width="34" height="26" viewBox="0 0 34 26" fill="none">
                <rect x="1.5" y="1.5" width="31" height="23" rx="4" fill="#FEF2F2" stroke="#DC2626" strokeWidth="2" />
                <path d="M3 4L17 14L31 4" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>

            {/* Spam envelope 2 (turns red and drops) */}
            <div className="absolute m2w-spam-2 text-[#DC2626]" aria-hidden="true">
              <svg width="32" height="24" viewBox="0 0 34 26" fill="none">
                <rect x="1.5" y="1.5" width="31" height="23" rx="4" fill="#FEF2F2" stroke="#DC2626" strokeWidth="2" />
                <path d="M3 4L17 14L31 4" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>

            {/* Important envelope (turns green and passes filter) */}
            <div className="absolute m2w-important" aria-hidden="true">
              <svg width="38" height="28" viewBox="0 0 38 28" fill="none">
                <rect x="1.5" y="1.5" width="35" height="25" rx="4.5" fill="#F0FDF4" stroke="#15803D" strokeWidth="2.2" />
                <path d="M3.5 4.5L19 15.5L34.5 4.5" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>

          {/* Center: Filter Funnel */}
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-brand-tint border border-brand-soft flex items-center justify-center m2w-filter">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M3 5H21L14 13V19L10 21V13L3 5Z"
                  fill="#EE7022"
                  fillOpacity="0.2"
                  stroke="#EE7022"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="mt-2 text-[11px] font-medium text-ink-muted">Filter</span>
          </div>

          {/* Traveling Green Chat Bubble */}
          <div className="absolute left-1/2 top-1/2 -translate-y-1/2 -translate-x-4 pointer-events-none m2w-bubble" aria-hidden="true">
            <svg width="38" height="30" viewBox="0 0 38 30" fill="none">
              <path
                d="M4 4C4 2.34315 5.34315 1 7 1H31C32.6569 1 34 2.34315 34 4V19C34 20.6569 32.6569 22 31 22H14L7 28V22H7C5.34315 22 4 20.6569 4 19V4Z"
                fill="#15803D"
              />
              <path d="M11 9H27M11 14H22" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>

          {/* Right: Phone with visual notification ping */}
          <div className="relative w-24 sm:w-28 h-32 flex items-center justify-center">
            <div className="relative" aria-hidden="true">
              {/* Ripple ping */}
              <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#15803D]/35 m2w-phone-ring" />
              {/* Phone SVG */}
              <svg width="52" height="82" viewBox="0 0 52 82" fill="none">
                <rect x="2" y="2" width="48" height="78" rx="10" fill="#FFFDF5" stroke="#5B1A03" strokeWidth="2.5" />
                <rect x="18" y="6" width="16" height="3" rx="1.5" fill="#DFBE82" />
                <rect x="8" y="15" width="36" height="52" rx="4" fill="#FFFFFF" stroke="#EED9B0" strokeWidth="1.5" />
                <rect x="12" y="23" width="26" height="11" rx="3" fill="#DCFCE7" />
                <path d="M15 28.5H33" stroke="#15803D" strokeWidth="2" strokeLinecap="round" />
                <rect x="12" y="38" width="20" height="7" rx="2.5" fill="#FFE9B8" />
                <circle cx="26" cy="73" r="2.2" fill="#DFBE82" />
              </svg>
              {/* Notification badge dot */}
              <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#15803D] text-white text-[10px] font-bold flex items-center justify-center shadow-xs m2w-phone-badge">
                1
              </span>
            </div>
          </div>
        </div>

        {/* Brand & Tagline */}
        <div className="text-center mt-2 m2w-brand">
          <h1
            className="text-2xl sm:text-3xl font-bold tracking-tight text-ink"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Mail2<span className="text-brand-accent">WhatsApp</span>
          </h1>
          <p className="text-sm sm:text-base text-ink-muted mt-1.5">
            Only the emails that matter, on your chat.
          </p>
        </div>
      </div>
    </div>
  );
}
