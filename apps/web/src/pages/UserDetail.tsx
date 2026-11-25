import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Pencil, Phone, Mail, MapPin, Send, CalendarClock, Check, X, ArrowRight, Trash2, Smartphone, UserMinus, UserCheck } from 'lucide-react'
import { Card, Avatar, StatusChip } from '../components/ui'
import { Modal, Button, Toast } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { useBins, zoneName } from '../data/binStore'
import { useCollectors, phoneOk, formatPhone } from '../data/collectorStore'
import { useReports, isOpen, ago } from '../data/reportStore'
import { KindIcon } from '../components/ReportBits'
import { statusChip } from './Reports'
import { ReasonDialog, OutOfServiceBanner } from '../components/Lifecycle'
import { useAllUsers, useZoneSchedules, removeUser, restoreUser, followZoneSchedule, useRequests, updateUser, decideRequest, schedules, type Schedule, type UserRecord } from '../data/userStore'

function EditDialog({ u, onClose, onSaved }: { u: UserRecord; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(u.name)
  const [phone, setPhone] = useState(u.phone)
  const [email, setEmail] = useState(u.email ?? '')
  const [touched, setTouched] = useState(false)
  const errors = {
    name: name.trim().split(/\s+/).filter(Boolean).length < 2 && 'Enter first and last name',
    phone: !phoneOk(phone) && 'Enter an 11-digit Nigerian mobile number',
    email: email.trim() !== '' && !/^\S+@\S+\.\S+$/.test(email.trim()) && 'Check the email address',
  }
  const save = () => {
    setTouched(true)
    if (errors.name || errors.phone || errors.email) return
    updateUser(u.id, { name: name.trim().replace(/\s+/g, ' '), phone: formatPhone(phone), email: email.trim() || null })
    onSaved()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Edit details"
      subtitle="The property can’t be changed here. Create a new user for a different property."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>
            <Check className="size-4" strokeWidth={2.5} />
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Full name" error={touched && errors.name}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Phone number" error={touched && errors.phone}>
          <input className={inputCls} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} />
        </Field>
        <Field label="Email" hint="Optional" error={touched && errors.email}>
          <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 text-[13px] last:border-0">
      <span className="text-ink-2">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  )
}

export function UserDetail() {
  const { id } = useParams()
  const users = useAllUsers()
  const zoneSchedules = useZoneSchedules()
  const [removing, setRemoving] = useState(false)
  const requests = useRequests()
  const bins = useBins()
  const collectors = useCollectors()
  const allReports = useReports()
  const [editing, setEditing] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const u = users.find((x) => x.id === id)
  if (!u) {
    return (
      <Card className="mx-auto mt-10 max-w-md p-8 text-center">
        <h1 className="text-[22px] font-semibold">User not found</h1>
        <p className="mt-2 text-[14px] text-ink-2">They may have been added in an earlier session. Prototype data resets when the page reloads.</p>
        <Link to="/users" className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-white">
          <ArrowLeft className="size-4" />
          Back to users
        </Link>
      </Card>
    )
  }

  const index = users.indexOf(u)
  const mine = requests.filter((r) => r.userId === u.id)
  const pending = mine.find((r) => r.status === 'pending')
  const past = mine.filter((r) => r.status !== 'pending')
  const propertyBins = bins.filter((b) => b.property === u.property)
  const collectorIds = [...new Set(propertyBins.map((b) => b.collectorId).filter(Boolean))] as string[]
  const propertyCollectors = collectors.filter((c) => collectorIds.includes(c.id))
  const reports = allReports.filter((r) => r.userId === u.id)
  const openReports = reports.filter(isOpen).length

  const decide = (approve: boolean) => {
    if (!pending) return
    decideRequest(pending.id, approve)
    setToast(approve ? `Approved · ${u.property} now on ${pending.to}` : 'Request declined · schedule unchanged')
  }
  const changeSchedule = (s: Schedule) => {
    if (s === u.schedule) return
    updateUser(u.id, { schedule: s })
    setToast(`Schedule changed to ${s}`)
  }

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <Link to="/users" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4" />
          Users
        </Link>
      </div>

      {/* Header */}
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <Avatar initials={u.initials} index={index} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">{u.name}</h1>
            {u.removed ? <StatusChip tone="idle">Removed</StatusChip> : u.status === 'active' ? <StatusChip tone="good">Active</StatusChip> : <StatusChip tone="info">Invited</StatusChip>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
            <span className="inline-flex items-center gap-1.5"><Phone className="size-4" />{u.phone}</span>
            <span className="inline-flex items-center gap-1.5"><Mail className="size-4" />{u.email ?? 'No email'}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{u.property} · {zoneName(u.zoneId)}</span>
          </div>
        </div>
        {u.removed ? (
          <Button
            onClick={() => {
              restoreUser(u.id)
              setToast(`${u.name} restored`)
            }}
          >
            <UserCheck className="size-4" />
            Restore
          </Button>
        ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="quiet" onClick={() => setRemoving(true)}>
            <UserMinus className="size-4" />
            Remove
          </Button>
          {u.status === 'invited' && (
            <Button variant="ghost" onClick={() => setToast('Invite not sent · resident sign-in isn’t set up in the prototype')}>
              <Send className="size-4" />
              Resend invite
            </Button>
          )}
          <Button variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
            Edit details
          </Button>
        </div>
        )}
      </Card>

      {u.removed && (
        <OutOfServiceBanner
          icon={UserMinus}
          title={`Removed on ${u.removed.date}`}
          text={<>Reason: {u.removed.reason}. They can’t sign in or send reports. Their past reports stay on record. The property and its bins are unchanged.</>}
        />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          {/* Schedule */}
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Pickup schedule</h2>
                <p className="mt-0.5 text-[13px] text-ink-2">
                  {u.scheduleOwn ? (
                    <>
                      This property has its own schedule (the zone’s is {zoneSchedules[u.zoneId]?.schedule ?? '–'}).{' '}
                      <button type="button" className="font-semibold text-brand hover:underline" onClick={() => (followZoneSchedule(u.id), setToast('Back on the zone schedule'))}>
                        Follow the zone instead
                      </button>
                    </>
                  ) : (
                    <>
                      Follows {zoneName(u.zoneId)}’s schedule, set on the{' '}
                      <Link to="/schedules" className="font-semibold text-brand hover:underline">
                        Schedules
                      </Link>{' '}
                      page. Changing it here gives this property its own.
                    </>
                  )}
                </p>
              </div>
              <label className="flex items-center gap-2 text-[13px] text-ink-2">
                Change to
                <select aria-label="Change schedule" value={u.schedule} onChange={(e) => changeSchedule(e.target.value as Schedule)} className="h-9 rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-ink outline-none hover:border-ink-3 focus:border-brand">
                  {schedules.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-4 flex items-center gap-4 rounded-2xl bg-brand-50 p-4">
              <span className="grid size-12 place-items-center rounded-2xl bg-brand text-white">
                <CalendarClock className="size-5" strokeWidth={1.75} />
              </span>
              <div>
                <div className="text-[22px] font-semibold tracking-[-0.02em]">{u.schedule}</div>
                <div className="text-[12px] text-ink-2">Bins due out by 07:00 on pickup days</div>
              </div>
            </div>

            {pending && (
              <div className="mt-4 rounded-2xl border-2 border-accent/40 bg-accent-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-accent-dark">Change requested · {pending.requested}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                      {pending.from} <ArrowRight className="size-4 text-ink-3" /> {pending.to}
                    </p>
                    <p className="mt-1 text-[13px] text-ink-2">“{pending.reason}”</p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" onClick={() => decide(false)}>
                      <X className="size-4" />
                      Decline
                    </Button>
                    <Button onClick={() => decide(true)}>
                      <Check className="size-4" strokeWidth={2.5} />
                      Approve
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {past.length > 0 && (
              <div className="mt-4">
                <p className="text-[12px] font-medium text-ink-2">Earlier requests</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {past.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3 text-[13px]">
                      <span className="font-medium">{r.from} → {r.to}</span>
                      <span className="text-ink-2">{r.requested}</span>
                      <span className="ml-auto">{r.status === 'approved' ? <StatusChip tone="good">Approved</StatusChip> : <StatusChip tone="idle">Declined</StatusChip>}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>

          {/* Reports */}
          <Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Reports</h2>
                <p className="mt-0.5 text-[13px] text-ink-2">{reports.length ? `${reports.length} sent · ${openReports} open` : 'Nothing reported yet'}</p>
              </div>
            </div>
            {reports.length === 0 ? (
              <p className="mt-4 rounded-2xl bg-sunken px-4 py-6 text-center text-[13px] text-ink-2">
                {u.status === 'invited' ? 'This user hasn’t signed in yet, so they can’t send reports.' : 'When this resident reports a full bin, a missed pickup or dumping, it shows here.'}
              </p>
            ) : (
              <ul className="mt-4 flex flex-col">
                {reports.map((r) => (
                  <li key={r.id} className="border-b border-line last:border-0">
                    <Link to={`/reports/${r.id}`} className="flex items-center gap-3 rounded-xl py-3 hover:bg-sunken">
                      <KindIcon kind={r.kind} size={16} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold">{r.kind} <span className="font-mono text-[11px] font-medium text-ink-3">{r.id}</span></span>
                        <span className="block truncate text-[12px] text-ink-2">{r.note} · {ago(r.createdAt)}</span>
                      </span>
                      <StatusChip tone={statusChip[r.status].tone}>{statusChip[r.status].label}</StatusChip>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-4">
          {/* Property */}
          <Card className="p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Property</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">{u.property} · {zoneName(u.zoneId)}</p>
            <ul className="mt-4 flex flex-col gap-2">
              {propertyBins.map((b) => (
                <li key={b.id}>
                  <Link to={`/bins/${b.id}`} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5 transition-colors hover:bg-sunken">
                    <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand"><Trash2 className="size-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold">{b.id}</span>
                      <span className="block text-[12px] text-ink-2">{b.wasteType} · {b.size}</span>
                    </span>
                    <ArrowRight className="size-4 text-ink-3" />
                  </Link>
                </li>
              ))}
              {propertyBins.length === 0 && <li className="rounded-2xl bg-sunken px-3 py-4 text-center text-[13px] text-ink-2">No bins registered at this property</li>}
            </ul>
            <p className="mt-4 text-[12px] font-medium text-ink-2">Collector</p>
            {propertyCollectors.length ? (
              propertyCollectors.map((c) => (
                <Link key={c.id} to={`/collectors/${c.id}`} className="mt-2 flex items-center gap-3 rounded-2xl px-1 py-1.5 hover:bg-sunken">
                  <Avatar initials={c.initials} index={collectors.indexOf(c)} size={34} />
                  <span className="text-[13px] font-semibold">{c.name}</span>
                </Link>
              ))
            ) : (
              <p className="mt-2 text-[13px] text-bad">No collector assigned yet</p>
            )}
          </Card>

          {/* Account */}
          <Card className="p-5">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Account</h2>
            <div className="mt-2">
              <Row label="Joined">{u.joined}</Row>
              <Row label="Last active">{u.lastActive ?? 'Never'}</Row>
              <Row label="App sign-in">Not set up yet</Row>
            </div>
            <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-sunken p-3 text-[12px] text-ink-2">
              <Smartphone className="mt-0.5 size-4 shrink-0 text-ink-3" />
              How residents sign in (SMS, WhatsApp or email) is still to be decided.
            </div>
          </Card>
        </div>
      </div>

      {editing && <EditDialog u={u} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), setToast('Details saved'))} />}
      {removing && (
        <ReasonDialog
          title={`Remove ${u.name}?`}
          subtitle={`From ${u.property}. They lose access to the resident app; the property and its bins stay.`}
          reasons={['Moved out', 'Duplicate account', 'Asked for their account to be closed', 'Wrong person registered']}
          confirmLabel="Remove resident"
          onClose={() => setRemoving(false)}
          onConfirm={(reason) => {
            removeUser(u.id, reason)
            setRemoving(false)
            setToast(`${u.name} removed`)
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
