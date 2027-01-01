interface BrandLogoProps {
  isChecking?: boolean;
  compact?: boolean;
}

export function BrandLogo({ isChecking = false, compact = false }: BrandLogoProps) {
  return (
    <div className="m2w-logo-enter m2w-logo-trigger inline-flex items-center gap-2.5 select-none">
      <div
        className={`m2w-logo-icon-box ${
          compact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'
        } shrink-0 ${isChecking ? 'm2w-logo-checking' : ''}`}
      >
        {isChecking && (
          <span
            aria-hidden="true"
            className="m2w-logo-ring absolute inset-0 rounded-xl bg-gradient-to-tr from-[#2563EB]/45 to-[#22C55E]/45 pointer-events-none"
          />
        )}
        <div
          className={`m2w-logo-sheen relative w-full h-full ${
            compact ? 'rounded-lg' : 'rounded-xl'
          } overflow-hidden bg-white/80 dark:bg-[#18181B] shadow-xs`}
        >
          <img
            src="/logo.png"
            alt="Mail2WhatsApp"
            className="w-full h-full object-contain"
          />
        </div>
      </div>

      <span
        className={`${
          compact ? 'text-[15px]' : 'text-base'
        } font-bold tracking-tight leading-none`}
        style={{ fontFamily: 'var(--font-display)' }}
      >
        <span className="text-ink dark:text-white">Mail</span>
        <span className="text-[#2563EB]">2</span>
        <span className="text-[#22C55E]">WhatsApp</span>
      </span>
    </div>
  );
}