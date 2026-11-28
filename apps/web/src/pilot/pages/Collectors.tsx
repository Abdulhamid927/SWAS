/* The field collectors and their app accounts: approve sign-ups, add by email, sign a phone out, switch off, and how each phone last synced */
import { useState } from 'react'
import { Link } from 'react-router'
import { UserPlus, LogOut, UserX, UserCheck, CloudOff, Pencil, Mail, Check, X, Hourglass } from 'lucide-react'
import { Card, CardHeader, StatusChip, Avatar, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { api, useApi, type Collector } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, Loading, ago, fmtDate } from '../ui'

export function PilotCollectors() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

function Inner() {
  const { data, error, loading, reload } = useApi<{ collectors: Collector[] }>('/collectors', { pollMs: 30_000 })
  const [editing, setEditing] = useState<Collector | 'new' | null>(null)
  const [added, setAdded] = useState<Collector | null>(null)
  const [confirm, setConfirm] = useState<{ c: Collector; action: 'signout' | 'deactivate' } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const all = data?.collectors ?? []
  const waiting = all.filter((c) => c.status === 'pending')
  const rows = all.filter((c) => c.status !== 'pending')
  const [deciding, setDeciding] = useState<string | null>(null)
  const [declining, setDeclining] = useState<Collector | null>(null)

  const decide = async (c: Collector, action: 'approve' | 'decline') => {
    setDeciding(c.id)
    try {
      const r = await api<{ emailed?: boolean }>(`/collectors/${c.id}/${action}`, { body: {} })
      setToast(action === 'approve' ? (r.emailed === false ? `${c.name} approved. The email didn’t send, so tell them they can sign in.` : `${c.name} approved and emailed. They can sign in now.`) : `${c.name}’s sign-up declined`)
      void reload()
    } catch (e) {
      setToast((e as Error).message)
    } finally {
      setDeciding(null)
    }
  }

  const act = async (c: Collector, action: 'signout' | 'deactivate' | 'reactivate') => {
    await api(`/collectors/${c.id}/${action === 'signout' ? 'sign-out' : action}`, { body: {} })
    setToast(action === 'signout' ? `${c.name}’s phone is signed out` : action === 'deactivate' ? `${c.name} can no longer sign in` : `${c.name} can sign in again`)
    void reload()
  }

  return (
    <div>
      <PageHeader title="Collectors" subtitle="The Urbanice Firm Ltd. field team. Collectors create an account in the app with their own email; you approve them here. Each phone keeps records offline and sends them when it has network.">
        <Button onClick={() => setEditing('new')}>
          <UserPlus className="size-4" /> Add collector
        </Button>
      </PageHeader>
      <ErrorLine error={error} onRetry={reload} />
      {waiting.length > 0 && (
        <Card className="mb-4 p-5 ring-2 ring-accent/30">
          <CardHeader title={`Waiting for approval (${waiting.length})`} subtitle="These people created an account in the app and confirmed their email. Approve only people on your field team." />
          <ul className="mt-4 flex flex-col gap-3">
            {waiting.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-sunken p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-50 text-accent-dark">
                  <Hourglass className="size-5" strokeWidth={1.75} />
                </span>
                <div className="min-w-[180px] flex-1">
                  <div className="font-semibold">{c.name}</div>
                  <div className="text-[13px] break-all text-ink-2">
                    {c.email} · {c.phone}
                  </div>
                  <div className="text-[12px] text-ink-3">Signed up {ago(c.created_at).toLowerCase()} · email confirmed</div>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" disabled={deciding === c.id} onClick={() => setDeclining(c)}>
                    <X className="size-4" /> Decline
                  </Button>
                  <Button disabled={deciding === c.id} onClick={() => void decide(c, 'approve')}>
                    <Check className="size-4" /> {deciding === c.id ? 'Approving…' : 'Approve'}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <Table head={['Collector', 'Contact', 'Status', 'Households', 'Scans today / total', 'Reports', 'Upheld disputes', 'Resident complaints', 'Last synced', 'Waiting on phone', '']}>
            {rows.map((c) => {
              const stale = c.active && (!c.last_sync_at || Date.now() - new Date(c.last_sync_at).getTime() > 24 * 3600_000)
              return (
                <tr key={c.id} className={cx(!c.active && 'opacity-60')}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar initials={initials(c.name)} size={34} index={Number(c.code.replace(/\D/g, '')) || 0} />
                      <div>
                        <Link to={`/collectors/${c.id}`} className="font-semibold whitespace-nowrap hover:text-brand hover:underline">{c.name}</Link>
                        <div className="text-[12px] text-ink-2">
                          {c.code} · since {fmtDate(c.created_at)}
                        </div>
                        {c.contractor_name && (
                          <Link to={`/contractors/${c.contractor_id}`} className="text-[12px] font-medium text-brand hover:underline">
                            {c.contractor_name}
                          </Link>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="whitespace-nowrap">{c.phone}</div>
                    <div className="text-[12px] text-ink-2">{c.email}</div>
                  </td>
                  <td>{!c.active ? <StatusChip tone="idle">Switched off</StatusChip> : !c.first_signed_in_at ? <StatusChip tone="info">Not signed in yet</StatusChip> : <StatusChip tone="good">Active</StatusChip>}</td>
                  <td className="tabular-nums">{c.households}</td>
                  <td className="tabular-nums">
                    {c.scans_today} / {c.scans_total}
                  </td>
                  <td className="tabular-nums">{c.reports}</td>
                  <td className={cx('tabular-nums', c.upheld_disputes > 0 && 'font-semibold text-bad')}>{c.upheld_disputes ?? 0}</td>
                  <td className={cx('tabular-nums', c.resident_complaints > 0 && 'font-semibold text-warn')}>{c.resident_complaints ?? 0}</td>
                  <td className="whitespace-nowrap">
                    <span className={cx('inline-flex items-center gap-1', stale && 'font-semibold text-bad')}>
                      {stale && <CloudOff className="size-3.5" />}
                      {ago(c.last_sync_at)}
                    </span>
                    {c.app_version && <div className="text-[12px] text-ink-3">App {c.app_version}</div>}
                  </td>
                  <td>{c.pending_count > 0 ? <StatusChip tone={stale ? 'bad' : 'warn'}>{c.pending_count} records</StatusChip> : <span className="text-ink-3">None</span>}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <IconBtn label="Edit details" onClick={() => setEditing(c)}>
                        <Pencil className="size-4" />
                      </IconBtn>
                      {c.active && (
                        <IconBtn label="Sign their phone out" onClick={() => setConfirm({ c, action: 'signout' })}>
                          <LogOut className="size-4" />
                        </IconBtn>
                      )}
                      {c.active ? (
                        <IconBtn label="Switch off" danger onClick={() => setConfirm({ c, action: 'deactivate' })}>
                          <UserX className="size-4" />
                        </IconBtn>
                      ) : (
                        <IconBtn label="Switch back on" onClick={() => act(c, 'reactivate')}>
                          <UserCheck className="size-4" />
                        </IconBtn>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </Table>
        ) : (
          <Empty title="No collectors yet">Ask the field collectors to open the SWAS Collector app and tap “Create an account”. They appear above for you to approve. You can also add someone yourself with “Add collector”.</Empty>
        )}
      </Card>

      {editing && (
        <CollectorDialog
          c={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onCreated={(c) => {
            setEditing(null)
            setAdded(c)
            void reload()
          }}
          onSaved={(name) => {
            setEditing(null)
            setToast(`${name} updated`)
            void reload()
          }}
        />
      )}
      {confirm && (
        <Modal
          open
          onClose={() => setConfirm(null)}
          title={confirm.action === 'signout' ? `Sign ${confirm.c.name}’s phone out?` : `Switch off ${confirm.c.name}?`}
          subtitle={
            confirm.action === 'signout'
              ? 'Use this for a lost or swapped phone. They sign in again with a new code sent to their email. Records still waiting on the phone are kept and send after they sign in again.'
              : 'Their phone is signed out and they can’t sign in. Everything they recorded stays. You can switch them back on later.'
          }
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant={confirm.action === 'signout' ? 'primary' : 'danger'}
                onClick={() => {
                  const c = confirm
                  setConfirm(null)
                  void act(c.c, c.action).catch((e) => setToast((e as Error).message))
                }}
              >
                {confirm.action === 'signout' ? 'Sign phone out' : 'Switch off'}
              </Button>
            </>
          }
        >
          {confirm.c.pending_count > 0 && <p className="rounded-2xl bg-warn-50 px-4 py-3 text-[13px] text-warn">{confirm.c.pending_count} records are still waiting on this phone.</p>}
        </Modal>
      )}
      {declining && (
        <Modal
          open
          onClose={() => setDeclining(null)}
          title={`Decline ${declining.name}?`}
          subtitle="They won’t be able to sign in, and they leave this list. Use this for people who aren’t on your field team."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDeclining(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const c = declining
                  setDeclining(null)
                  void decide(c, 'decline')
                }}
              >
                Decline sign-up
              </Button>
            </>
          }
        >
          <p className="text-[14px] break-all text-ink-2">{declining.email}</p>
        </Modal>
      )}
      {added && <Added c={added} onClose={() => setAdded(null)} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cx('grid size-9 place-items-center rounded-full text-ink-2 transition-colors', danger ? 'hover:bg-bad-50 hover:text-bad' : 'hover:bg-sunken hover:text-ink')}>
      {children}
    </button>
  )
}

function CollectorDialog({ c, onClose, onCreated, onSaved }: { c: Collector | null; onClose: () => void; onCreated: (c: Collector) => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState(c?.name ?? '')
  const [phone, setPhone] = useState(c?.phone ?? '')
  const [email, setEmail] = useState(c?.email ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const valid = name.trim().length >= 2 && phone.replace(/\D/g, '').length >= 7 && /^\S+@\S+\.\S+$/.test(email.trim())
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const body = { name: name.trim(), phone: phone.trim(), email: email.trim() }
      if (c) {
        await api(`/collectors/${c.id}`, { method: 'PATCH', body })
        onSaved(body.name)
      } else {
        const r = await api<{ collector: Collector }>('/collectors', { body })
        onCreated(r.collector)
      }
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={c ? `Edit ${c.name}` : 'Add a collector'}
      subtitle={c ? undefined : 'They sign in to the SWAS Collector app with this email. The app sends a 6-digit code to it, so use an inbox they can open on their phone.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || busy} onClick={save}>
            {busy ? 'Saving…' : c ? 'Save' : 'Add collector'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Full name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Phone">
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="0803 000 0000" />
        </Field>
        <Field label="Email" hint="Sign-in codes are sent here">
          <input className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoCapitalize="none" />
        </Field>
        {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
      </div>
    </Modal>
  )
}

/* After adding: what to tell the collector. Nothing secret to hand over. */
function Added({ c, onClose }: { c: Collector; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={`${c.name} added`} subtitle="Tell them how to sign in. There’s no password to give them." footer={<Button onClick={onClose}>Done</Button>}>
      <ol className="flex flex-col gap-3 rounded-2xl bg-sunken p-4 text-[14px]">
        <li className="flex gap-3">
          <Num n={1} /> Open the SWAS Collector app on their phone.
        </li>
        <li className="flex gap-3">
          <Num n={2} />
          <span>
            Enter <b className="inline-flex items-center gap-1 break-all"><Mail className="size-3.5 shrink-0" />{c.email}</b>
          </span>
        </li>
        <li className="flex gap-3">
          <Num n={3} /> Type the 6-digit code that arrives in that inbox.
        </li>
      </ol>
      <p className="mt-3 text-[12px] text-ink-2">The code lasts 10 minutes. If it doesn’t arrive, check spam, then tap Resend in the app.</p>
    </Modal>
  )
}

function Num({ n }: { n: number }) {
  return <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-white">{n}</span>
}
