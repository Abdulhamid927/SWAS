import type { ReactNode } from 'react'
import { MapPin, ShieldCheck } from 'lucide-react'

/* ------------------------------------------------------------------
   Layout for the sign-in and registration pages ONLY (login, and later
   accept-invite / set-password). The rest of the dashboard keeps its
   own look.
   One white card on a soft grey page: content on the left, a picture
   panel (a photo of Abuja) on the right. On phones the photo becomes
   a short strip above the content.
------------------------------------------------------------------- */

function Mark({ className, light }: { className?: string; light?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="10" fill={light ? '#fff' : '#063B19'} />
      <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill={light ? '#063B19' : '#fff'} />
      <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
    </svg>
  )
}

/* The picture panel: a tree-lined Abuja road at golden hour.
   Photo: Macdavis Johnson on Unsplash (free Unsplash License), served from Unsplash's image CDN. */
const PHOTO = 'https://images.unsplash.com/photo-1637288099468-93ae6e3124e7?auto=format&fit=crop&w=1400&q=75'
const PHOTO_PAGE = 'https://unsplash.com/photos/a-car-driving-down-a-street-next-to-trees-hzx5kpvmgco'

function PhotoPanel() {
  return (
    <div className="relative h-44 overflow-hidden rounded-[22px] bg-[linear-gradient(160deg,#13602f,#063b19_55%,#b8410f)] sm:h-56 md:h-full">
      <img src={PHOTO} alt="" className="absolute inset-0 h-full w-full object-cover object-[58%_center]" />
      {/* Soft shade at the top and bottom so the white text stays readable */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(10_20_14/0.55)_0%,rgb(10_20_14/0.12)_30%,rgb(10_20_14/0)_55%,rgb(10_20_14/0.35)_100%)]" />

      {/* Top: two short facts, and a secure badge */}
      <div className="absolute inset-x-0 top-0 flex items-start gap-6 p-5 text-white sm:p-6">
        <p className="max-w-[170px] text-[12px] leading-snug text-white/95 sm:text-[13px]">Every pickup checked by QR scan and GPS</p>
        <p className="hidden max-w-[170px] text-[13px] leading-snug text-white/95 sm:block">Live across Garki, for the AEPB pilot</p>
        <span className="ml-auto grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/40 backdrop-blur-sm" title="Secure sign-in">
          <ShieldCheck className="size-[17px]" strokeWidth={1.8} />
        </span>
      </div>

      {/* Bottom right: where this is */}
      <div className="absolute right-4 bottom-4 hidden items-center gap-3 rounded-2xl bg-white/95 py-2.5 pr-3 pl-4 shadow-pop backdrop-blur sm:flex">
        <div className="leading-tight">
          <p className="text-[12px] font-semibold text-ink">Garki pilot</p>
          <p className="text-[11px] text-ink-2">Abuja, Nigeria</p>
        </div>
        <span className="grid size-8 place-items-center rounded-full bg-sunken text-brand">
          <MapPin className="size-4" strokeWidth={1.9} />
        </span>
      </div>

      {/* Photo credit */}
      <a href={PHOTO_PAGE} target="_blank" rel="noreferrer" className="absolute bottom-2 left-3 text-[10px] text-white/75 hover:text-white hover:underline">
        Photo: Macdavis Johnson / Unsplash
      </a>
    </div>
  )
}

export function AuthLayout({ eyebrow, title, subtitle, children }: { eyebrow: string; title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-stretch justify-center bg-[#e9ebe7] p-3 sm:p-5 lg:p-8">
      <div className="grid w-full max-w-[1280px] grid-cols-1 gap-2.5 rounded-[28px] bg-surface p-2.5 shadow-[0_30px_80px_-40px_rgb(18_23_20/0.35)] md:grid-cols-2">
        {/* Picture first on phones, right-hand side from tablet up */}
        <div className="min-h-0 md:order-2">
          <PhotoPanel />
        </div>

        {/* Content */}
        <section className="flex min-h-0 flex-col px-3 pt-3 pb-3 sm:px-6 sm:pt-5 md:min-h-[min(820px,calc(100vh-88px))]">
          <header className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Mark className="size-8" />
              <div className="leading-none">
                <p className="text-[13px] font-bold tracking-[0.18em] text-brand">SWAS</p>
                <p className="mt-1 text-[9px] font-medium tracking-[0.16em] text-ink-3 uppercase">by Urbanice · AEPB</p>
              </div>
            </div>
            <span className="rounded-full border border-line px-3 py-1.5 text-[11px] font-medium text-ink-2">Prototype</span>
          </header>

          <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-10 md:py-12">
            <p className="text-center text-[12px] font-medium text-ink-2">{eyebrow}</p>
            <h1 className="mt-3 text-center text-[32px] leading-[1.12] font-normal tracking-[-0.03em] text-ink sm:text-[40px]">{title}</h1>
            {subtitle && <p className="mt-3 text-center text-[14px] text-ink-2">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>

          <footer className="flex items-end justify-between gap-4">
            <span className="rounded-full bg-ink px-4 py-2.5 text-[12px] font-medium text-white">Admins only</span>
            <div className="flex items-center gap-3">
              <p className="text-right text-[11px] leading-tight text-ink-2">
                Abuja Environmental
                <br />
                Protection Board
              </p>
              <Mark className="size-9" light={false} />
            </div>
          </footer>
        </section>
      </div>
    </div>
  )
}
