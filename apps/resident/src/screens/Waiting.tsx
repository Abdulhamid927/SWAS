/* All a pending account sees: its email is confirmed and the office has not approved it yet. */
import { Check, MapPin } from 'lucide-react'
import { cx, maskEmail } from '../ui'
import { AuthFrame, BigTitle, FloatCard, GoButton, HELP } from '../AuthFrame'

export function Waiting({ email, name, onSignIn }: { email: string; name?: string; onSignIn: () => void }) {
  const first = name?.trim().split(/\s+/)[0]
  const steps: { title: string; text: string; state: 'done' | 'now' | 'next' }[] = [
    { title: 'Account created', text: 'Your email is confirmed.', state: 'done' },
    { title: 'The office checks your home', text: 'We make sure the address and the map pin match.', state: 'now' },
    { title: 'You get an email', text: `To ${maskEmail(email)}. Then sign in with that address.`, state: 'next' },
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
        <BigTitle sub="We’re checking your home.">{first ? `Thanks, ${first}.` : 'Thank you.'}</BigTitle>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">Your sign-up is in. Nothing else to do for now.</p>
        <ol className="mt-8 flex flex-col">
          {steps.map((s, i) => (
            <li key={s.title} className="relative grid grid-cols-[28px_1fr] gap-4 pb-6 last:pb-0">
              {i < steps.length - 1 && <span aria-hidden className={cx('absolute top-9 bottom-1 left-[13px] w-0.5 rounded', s.state === 'done' ? 'bg-good' : 'bg-line')} />}
              <span
                className={cx(
                  'relative mt-0.5 grid size-7 place-items-center rounded-full',
                  s.state === 'done' && 'bg-good text-white',
                  s.state === 'now' && 'bg-brand ring-[6px] ring-brand/15',
                  s.state === 'next' && 'border-2 border-line bg-surface',
                )}
              >
                {s.state === 'done' && <Check className="size-4" strokeWidth={3} />}
                {s.state === 'now' && <span className="size-2 animate-pulse rounded-full bg-white" />}
              </span>
              <span className="min-w-0">
                <b className={cx('block text-[16px] font-semibold', s.state === 'next' && 'text-ink-2')}>{s.title}</b>
                <span className="mt-0.5 block text-[14px] leading-relaxed break-words text-ink-2">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <GoButton onClick={onSignIn} className="mt-9">
          I’ve been approved, sign in
        </GoButton>
      </div>
    </AuthFrame>
  )
}
