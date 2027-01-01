interface MailFlowAnimationProps {
  compact?: boolean;
}

const CAPTIONS = [
  { label: 'Sent', cls: 'm2w-flow-cap-1' },
  { label: 'Inbox', cls: 'm2w-flow-cap-2' },
  { label: 'Filtered', cls: 'm2w-flow-cap-3' },
  { label: 'Delivered', cls: 'm2w-flow-cap-4' },
  { label: 'Read', cls: 'm2w-flow-cap-5' },
];

export function MailFlowAnimation({ compact = false }: MailFlowAnimationProps) {
  return (
    <div
      aria-label="Email filtering to chat delivery preview"
      className={`w-full select-none ${compact ? 'space-y-2' : 'space-y-3.5'}`}
    >
      {/* Visual Stage */}
      <div
        className={`relative w-full rounded-2xl border border-[#E6C27A] bg-white/55 backdrop-blur-md overflow-hidden ${
          compact ? 'h-32 px-3 py-2.5' : 'h-56 px-4 py-4'
        }`}
      >
        {/* Subtle dashed connector path */}
        <svg
          viewBox="0 0 360 160"
          fill="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
        >
          <path
            d="M72 80 C110 52, 130 52, 166 80 C205 56, 232 56, 276 80"
            stroke="#5B1A03"
            strokeWidth="1.6"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative z-10 h-full grid grid-cols-12 items-center gap-1.5">
          {/* Step 1: Sender composes & presses Send */}
          <div className="col-span-3 flex flex-col items-center justify-center relative">
            <div className="m2w-flow-compose w-full max-w-[88px] rounded-xl bg-white text-[#5B1A03] p-2 shadow-md border border-[#E6C27A]">
              <div className="flex items-center gap-1 mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                <span className="h-1.5 w-8 rounded-full bg-[#E6C27A]/70" />
              </div>
              <div className="space-y-1 mb-2">
                <div className="h-1.5 w-full rounded-full bg-[#BCCCDC]" />
                <div className="h-1.5 w-4/5 rounded-full bg-[#E5E7EB]" />
              </div>
              <div className="flex justify-end">
                <span className="m2w-flow-send-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#5B1A03] text-[9px] font-semibold text-[#FFF4D2]">
                  Send
                  <svg className="w-2.5 h-2.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path
                      d="M2 8L14 2L10 14L8 9L2 8Z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </div>
            </div>

            {/* Flying envelope toward inbox */}
            <div className="m2w-flow-env-fly pointer-events-none absolute right-[-6px] top-1/2 -translate-y-1/2">
              <div className="w-8 h-6 rounded-md bg-white shadow-md border border-[#E6C27A] flex items-center justify-center">
                <svg className="w-5 h-4 text-[#2563EB]" viewBox="0 0 24 18" fill="none" aria-hidden="true">
                  <rect x="1.5" y="1.5" width="21" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M2.5 3L12 10.5L21.5 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </div>
            </div>
          </div>

          {/* Steps 2, 3, 4: Inbox -> Open letter slides out -> Spam drops (red), Important continues (green) */}
          <div className="col-span-5 flex items-center justify-center relative h-full">
            {/* Inbox Envelope + Sliding Letter */}
            <div className="relative flex flex-col items-center">
              {/* Sliding Letter Sheet */}
              <div className="m2w-flow-letter pointer-events-none absolute -top-2 w-12 h-11 rounded-md bg-white shadow-md border border-[#E6C27A] p-1.5 flex flex-col justify-center gap-1 z-0">
                <span className="h-1.5 w-7 rounded-full bg-[#16A34A]" />
                <span className="h-1 w-full rounded-full bg-[#BCCCDC]" />
                <span className="h-1 w-4/5 rounded-full bg-[#E5E7EB]" />
              </div>

              {/* Inbox Envelope Body */}
              <div className="relative z-10 w-16 h-12 rounded-xl bg-white border border-[#E6C27A] shadow-lg flex flex-col items-center justify-center">
                <svg className="w-11 h-8 text-[#2563EB]" viewBox="0 0 44 32" fill="none" aria-hidden="true">
                  <rect x="2" y="6" width="40" height="24" rx="4" fill="#EFF6FF" stroke="#2563EB" strokeWidth="2" />
                  <path
                    className="m2w-flow-flap"
                    d="M3 8L22 20L41 8"
                    stroke="#2563EB"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              {!compact && (
                <span className="mt-1 text-[10px] font-semibold text-[#5B1A03]">Inbox Filter</span>
              )}
            </div>

            {/* Red Spam Envelope Dropping Away */}
            <div className="m2w-flow-spam pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20">
              <div className="px-1.5 py-1 rounded-md bg-[#FEE2E2] border border-[#F87171] shadow-md flex items-center gap-1">
                <svg className="w-4 h-3.5 text-[#DC2626]" viewBox="0 0 24 18" fill="none" aria-hidden="true">
                  <rect x="1.5" y="1.5" width="21" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M2.5 3L12 10L21.5 3" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                <span className="text-[8px] font-bold uppercase text-[#B91C1C]">Spam</span>
              </div>
            </div>

            {/* Important Green Envelope Gliding Right */}
            <div className="m2w-flow-important pointer-events-none absolute left-1/2 top-1/2 -translate-y-1/2 z-20">
              <div className="px-1.5 py-1 rounded-md bg-[#DCFCE7] border border-[#4ADE80] shadow-md flex items-center gap-1">
                <svg className="w-4 h-3.5 text-[#15803D]" viewBox="0 0 24 18" fill="none" aria-hidden="true">
                  <rect x="1.5" y="1.5" width="21" height="15" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M2.5 3L12 10L21.5 3" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                <span className="text-[8px] font-bold uppercase text-[#166534]">VIP</span>
              </div>
            </div>
          </div>

          {/* Steps 5 & 6: Phone + Chat Bubble + Double Ticks Turning Blue */}
          <div className="col-span-4 flex justify-center">
            <div
              className={`rounded-2xl bg-[#0F172A] border-2 border-white/30 shadow-xl flex flex-col justify-between ${
                compact ? 'w-[92px] h-[100px] p-1.5' : 'w-[114px] h-[150px] p-2.5'
              }`}
            >
              {/* Phone Top Notch + Mini Header */}
              <div className="flex flex-col items-center gap-1">
                <span className="w-7 h-1 rounded-full bg-white/25" />
                <div className="w-full flex items-center gap-1.5 pt-0.5">
                  <span className="w-3.5 h-3.5 rounded-full bg-[#22C55E]/30 border border-[#4ADE80] shrink-0" />
                  <span className="h-1.5 w-10 rounded-full bg-white/30" />
                </div>
              </div>

              {/* Chat Bubble with Double Check Ticks */}
              <div className="m2w-flow-bubble rounded-xl rounded-br-sm bg-[#16A34A] text-white p-2 shadow-sm">
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-white/90" />
                  <div className="h-1.5 w-3/4 rounded-full bg-white/75" />
                </div>
                <div className="mt-1.5 flex items-center justify-end gap-1">
                  <svg
                    className="m2w-flow-ticks w-4 h-3"
                    viewBox="0 0 20 12"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M1.5 6.5L5 10L12.5 2.5"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M7.5 6.5L11 10L18.5 2.5"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>

              {/* Bottom indicator bar */}
              <div className="flex justify-center">
                <span className="w-8 h-1 rounded-full bg-white/20" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5 Step Captions */}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {CAPTIONS.map((cap) => (
          <span
            key={cap.label}
            className={`${cap.cls} px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-[#E6C27A] transition-colors`}
          >
            {cap.label}
          </span>
        ))}
      </div>
    </div>
  );
}
