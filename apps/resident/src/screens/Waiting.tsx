/* All a pending account sees: its email is confirmed and the office has not approved it yet.
   Approved mockup: docs/mockups/waiting-v1. A warm welcome, what happens next, and what waits on the dashboard. */
import type { ReactNode } from 'react'
import { Check, CircleAlert, LayoutGrid, MapPin, Trash2 } from 'lucide-react'
import type { Pending } from '../api'
import { cx, maskEmail } from '../ui'
import { AuthFrame, BigTitle, FloatCard, GoButton, HELP } from '../AuthFrame'

export function Waiting({ email, who, onSignIn }: { email: string; who: Pending; onSignIn: () => void }) {
  const first = who.name?.trim().split(/\s+/)[0]
  const resident = who.kind === 'resident'
  const steps: { title: string; text: string; state: 'done' | 'now' | 'next' }[] = [
    { title: 'Email confirmed', text: 'Your sign-up is in.', state: 'done' },
    { title: 'The office checks your home', text: resident && who.unit ? `${who.unit} and the map pin.` : 'Making sure the address and map pin match.', state: 'now' },
    { title: 'You get an email, then sign in', text: 'Your dashboard opens straight away.', state: 'next' },
  ]
  const soon: { icon: ReactNode; title: string; text: string }[] = [
    { icon: <Check className="size-[18px]" strokeWidth={2.4} />, title: 'Every pickup', text: 'See when your bin was collected.' },
    { icon: <MapPin className="size-[18px]" />, title: 'Live tracking', text: 'Know when the collector is near.' },
    { icon: <CircleAlert className="size-[18px]" />, title: 'Report a problem', text: 'A missed pickup or a full bin.' },
    resident
      ? { icon: <Trash2 className="size-[18px]" />, title: 'Your own bin', text: 'With its own QR label.' }
      : { icon: <LayoutGrid className="size-[18px]" />, title: 'Your flats or units', text: 'List who shares your bins.' },
  ]
  return (
    <AuthFrame
      photo="office"
      focus="50% 50%"
      cardAt="middle-right"
      card={<FloatCard icon={<MapPin className="size-5" />} tone="accent" pulse label="SWAS office" when="now" title="Checking your home" text="Address and map pin" />}
      caption="A real person checks every new home."
      captionSub="So collectors come to the right gate, every time."
      foot={HELP}
    >
      <div className="swas-screen flex flex-col">
        <div className="flex items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-good text-white shadow-[0_0_0_8px_rgb(31_138_70/0.14),0_0_0_16px_rgb(31_138_70/0.06)]">
            <svg viewBox="0 0 24 24" className="swas-tick size-7" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <span className="rounded-full bg-brand-50 px-3 py-1.5 text-[13px] font-bold text-brand-700">{resident ? 'Resident on an estate' : 'Household'}</span>
        </div>
        <div className="mt-6">
          <BigTitle sub="Almost ready.">{first ? `You’re in, ${first}.` : 'You’re in.'}</BigTitle>
        </div>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">
          Thanks for joining SWAS. The office is checking your home now. We’ll email <b className="font-semibold break-all text-ink">{maskEmail(email)}</b> as soon as you’re approved.
        </p>

        <ol className="mt-6 flex flex-col rounded-[22px] bg-surface p-[18px]">
          {steps.map((s, i) => (
            <li key={s.title} className="relative grid grid-cols-[26px_1fr] gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden className={cx('absolute top-[30px] bottom-0.5 left-3 w-0.5 rounded', s.state === 'done' ? 'bg-good' : 'bg-line')} />}
              <span
                className={cx(
                  'relative grid size-[26px] place-items-center rounded-full',
                  s.state === 'done' && 'bg-good text-white',
                  s.state === 'now' && 'bg-brand ring-[6px] ring-brand/15',
                  s.state === 'next' && 'border-2 border-line bg-surface',
                )}
              >
                {s.state === 'done' && <Check className="size-3.5" strokeWidth={3.2} />}
                {s.state === 'now' && <span className="size-2 animate-pulse rounded-full bg-white" />}
              </span>
              <span className="min-w-0">
                <b className={cx('block text-[15px] font-semibold', s.state === 'next' && 'text-ink-2')}>{s.title}</b>
                <span className="mt-0.5 block text-[13.5px] leading-snug break-words text-ink-2">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>

        <p className="mt-6 text-[15px] font-bold">Waiting for you on your dashboard</p>
        <ul className="mt-2.5 grid grid-cols-2 gap-2.5">
          {soon.map((t) => (
            <li key={t.title} className="rounded-[18px] bg-surface p-3.5">
              <span className="grid size-9 place-items-center rounded-[11px] bg-brand-50 text-brand">{t.icon}</span>
              <b className="mt-2.5 block text-[14.5px] font-semibold tracking-[-0.01em]">{t.title}</b>
              <span className="mt-0.5 block text-[13px] leading-snug text-ink-2">{t.text}</span>
            </li>
          ))}
        </ul>

        <GoButton onClick={onSignIn} className="mt-7">
          I’ve been approved, sign in
        </GoButton>
        <p className="mt-2.5 text-center text-[13px] text-ink-3">You can close this page. The email will bring you back.</p>
      </div>
    </AuthFrame>
  )
}
