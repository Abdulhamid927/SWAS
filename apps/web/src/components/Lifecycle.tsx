import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Archive, type LucideIcon } from 'lucide-react'
import { Modal, Button } from './overlay'
import { inputCls } from './form'
import { cx } from './ui'

/* ------------------------------------------------------------------
   Shared pieces for taking things out of service (deactivate a
   collector, retire a bin, remove a resident): a dialog that asks why,
   and a banner on the record afterwards. Nothing is ever deleted, so
   history and the audit log stay complete, and it can be undone.
------------------------------------------------------------------- */

export function ReasonDialog({ title, subtitle, reasons, confirmLabel, onConfirm, onClose, children, canConfirm = true }: {
  title: string
  subtitle?: string
  reasons: string[]
  confirmLabel: string
  onConfirm: (reason: string) => void
  onClose: () => void
  /** Extra choices shown under the reasons (e.g. what happens to the collector's bins) */
  children?: ReactNode
  canConfirm?: boolean
}) {
  const [pick, setPick] = useState(reasons[0])
  const [other, setOther] = useState('')
  const reason = pick === 'Other' ? other.trim() : pick
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!reason || !canConfirm} onClick={() => onConfirm(reason)}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-[13px] font-semibold">Reason</legend>
          {[...reasons, 'Other'].map((r) => (
            <label key={r} className={cx('flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-[14px] transition-colors', pick === r ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken')}>
              <input type="radio" name="reason" className="size-4 accent-[#063B19]" checked={pick === r} onChange={() => setPick(r)} />
              {r}
            </label>
          ))}
          {pick === 'Other' && <input className={inputCls} autoFocus placeholder="Say why, in a few words" value={other} onChange={(e) => setOther(e.target.value)} />}
        </fieldset>
        {children}
        <p className="text-[12px] text-ink-2">Nothing is deleted. The record and its history stay, the change is written to the audit log, and it can be undone.</p>
      </div>
    </Modal>
  )
}

/* Shown at the top of a record that's out of service */
export function OutOfServiceBanner({ title, text, icon: Icon = Archive, action }: { title: string; text: ReactNode; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card bg-sunken p-4 text-[13px] ring-1 ring-line">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-ink-2">
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-[200px] flex-1">
        <p className="font-semibold">{title}</p>
        <p className="text-ink-2">{text}</p>
      </div>
      {action}
    </div>
  )
}

/* Compact list of records taken out of service, at the foot of a list page */
export function OutOfServiceList({ title, items }: { title: string; items: { id: string; to: string; label: string; sub: string }[] }) {
  if (!items.length) return null
  return (
    <details className="group rounded-card bg-surface p-5 shadow-card">
      <summary className="flex cursor-pointer list-none items-center gap-3 text-[15px] font-semibold">
        <Archive className="size-[18px] text-ink-2" />
        {title} <span className="text-ink-3">{items.length}</span>
        <span className="ml-auto text-[13px] font-medium text-brand group-open:hidden">Show</span>
        <span className="ml-auto hidden text-[13px] font-medium text-brand group-open:inline">Hide</span>
      </summary>
      <ul className="mt-4 divide-y divide-line">
        {items.map((i) => (
          <li key={i.id}>
            <Link to={i.to} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-3 text-[13px] hover:text-brand">
              <span className="font-semibold">{i.label}</span>
              <span className="text-ink-2">{i.sub}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
