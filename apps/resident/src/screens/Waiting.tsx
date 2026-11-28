/* All a pending account sees: its email is confirmed and the office has not approved it yet. */
import { Hourglass } from 'lucide-react'
import { go } from '../route'
import { Button, Screen, maskEmail } from '../ui'

export function Waiting({ email, name }: { email: string; name?: string }) {
  const first = name?.trim().split(/\s+/)[0]
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <span className="swas-pop grid size-24 place-items-center rounded-[28px] bg-accent-50 text-accent-dark">
          <Hourglass className="size-11" strokeWidth={1.6} />
        </span>
        <h1 className="mt-7 text-[28px] leading-[1.15] font-semibold tracking-[-0.03em]">Waiting for approval</h1>
        <p className="mt-3 max-w-[330px] text-[15px] leading-relaxed text-ink-2">
          {first ? `Thanks, ${first}. ` : ''}Your email is confirmed. The office will check your sign-up and email you when it’s approved.
        </p>
        <p className="mt-4 max-w-full rounded-full bg-surface px-4 py-1.5 text-[15px] font-semibold break-all">{maskEmail(email)}</p>
        <p className="mt-4 max-w-[330px] text-[14px] leading-relaxed text-ink-2">When you get the email, come back and sign in with this address.</p>
      </div>
      <Button variant="ghost" onClick={() => go({ page: 'sign-in' })}>
        I’ve been approved, sign in
      </Button>
    </Screen>
  )
}
