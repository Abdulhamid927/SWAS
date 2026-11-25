import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { UserPlus, Pencil, UserX, UserCheck, Check, Minus, CircleDot, Info, ShieldCheck } from 'lucide-react'
import { Card, CardHeader, Avatar, StatusChip, PillToggle, cx } from '../components/ui'
import { Button, Modal, Toast } from '../components/overlay'
import { Field, inputCls } from '../components/form'
import { ReasonDialog } from '../components/Lifecycle'
import { useTeam, inviteAdmin, updateAdmin, setAdminStatus, roles, roleLabel, permissions, scopeLabel, type Admin, type Role, type Grant } from '../data/teamStore'
import { lgas, districtsIn } from '../data/abuja'
import { phoneOk, formatPhone, initialsOf } from '../data/collectorStore'

/* ------------------------------------------------------------------
   Settings › Admin team: AEPB staff who use the dashboard, their role
   and the area they're responsible for. Roles › what each role can do.
------------------------------------------------------------------- */

/* Scope: all of Abuja, a whole LGA, or one zone */
function ScopeSelect({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <select className={inputCls} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="all">All of Abuja</option>
      {lgas.map((l) => (
        <optgroup key={l.id} label={l.name}>
          <option value={`lga:${l.id}`}>All of {l.name}</option>
          {districtsIn(l.id).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} zone
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

function RolePicker({ value, onChange, disabled }: { value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      {roles.map((r) => (
        <label key={r.id} className={cx('flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 transition-colors', value === r.id ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken', disabled && 'cursor-not-allowed opacity-60')}>
          <input type="radio" name="role" className="mt-1 size-4 accent-[#063B19]" checked={value === r.id} onChange={() => onChange(r.id)} />
          <span>
            <span className="block text-[14px] font-semibold">{r.label}</span>
            <span className="block text-[12px] text-ink-2">{r.text}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

/* Invite a new admin, or change an existing one's role and scope */
function AdminDialog({ a, onClose, onDone }: { a: Admin | null; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = useState(a?.name ?? '')
  const [email, setEmail] = useState(a?.email ?? '')
  const [phone, setPhone] = useState(a?.phone ?? '')
  const [role, setRole] = useState<Role>(a?.role ?? 'supervisor')
  const [scope, setScope] = useState(a?.scope ?? 'garki')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errors = {
    name: name.trim().split(/\s+/).filter(Boolean).length < 2 && 'Enter first and last name',
    email: !/^\S+@\S+\.\S+$/.test(email.trim()) && 'Enter a work email address',
    phone: !phoneOk(phone) && 'Enter an 11-digit Nigerian mobile number',
  }
  // Super admins and operations managers cover everything by default; supervisors need an area
  const scopeMatters = role === 'supervisor' || role === 'viewer'
  const save = () => {
    if (a) {
      const err = updateAdmin(a.id, { role, scope: scopeMatters ? scope : 'all' })
      if (err) return setError(err)
      return onDone(`${a.name} updated`)
    }
    setTouched(true)
    if (Object.values(errors).some(Boolean)) return
    inviteAdmin({ name: name.trim(), email: email.trim().toLowerCase(), phone: formatPhone(phone), role, scope: scopeMatters ? scope : 'all' })
    onDone(`Invite saved for ${name.trim()} · email sign-in isn’t set up in the prototype`)
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={a ? `Edit ${a.name}` : 'Invite an admin'}
      subtitle={a ? a.email : 'They get an email to set up their sign-in (once sign-in exists).'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save}>
            <Check className="size-4" strokeWidth={2.5} />
            {a ? 'Save changes' : 'Send invite'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {!a && (
          <>
            <Field label="Full name" error={touched && errors.name}>
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Work email" error={touched && errors.email}>
                <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label="Phone" error={touched && errors.phone}>
                <input className={inputCls} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => setPhone(formatPhone(phone))} />
              </Field>
            </div>
          </>
        )}
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Role</span>
          <RolePicker value={role} onChange={(r) => (setRole(r), r === 'supervisor' && scope === 'all' && setScope('garki'))} disabled={a?.me} />
          {a?.me && <span className="text-[12px] text-ink-2">You can’t change your own role.</span>}
        </div>
        {scopeMatters && (
          <Field label="Responsible for" hint="They only see and act on this area">
            <ScopeSelect value={scope} onChange={setScope} />
          </Field>
        )}
        {error && <p className="rounded-2xl bg-bad-50 p-3 text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Modal>
  )
}

const grantCell: Record<Grant, { icon: typeof Check; cls: string; label: string }> = {
  yes: { icon: Check, cls: 'bg-good-50 text-good', label: 'Yes' },
  scope: { icon: CircleDot, cls: 'bg-info-50 text-info', label: 'In their area' },
  no: { icon: Minus, cls: 'bg-sunken text-ink-3', label: 'No' },
}

export function Settings() {
  const team = useTeam()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'roles' ? 'roles' : 'team'
  const [dialog, setDialog] = useState<Admin | 'new' | null>(null)
  const [deactivating, setDeactivating] = useState<Admin | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const order: Record<Admin['status'], number> = { active: 0, invited: 1, deactivated: 2 }
  const rows = [...team].sort((x, y) => order[x.status] - order[y.status])

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-ink-2">Settings</p>
          <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">Admin team</h1>
          <p className="mt-1 text-[14px] text-ink-2">AEPB staff who use this dashboard, what they can do, and where.</p>
        </div>
        <Button variant="accent" onClick={() => setDialog('new')}>
          <UserPlus className="size-[18px]" />
          Invite admin
        </Button>
      </div>

      <div className="flex items-start gap-3 rounded-card bg-info-50 p-4 text-[13px]">
        <Info className="mt-0.5 size-4 shrink-0 text-info" />
        <p>
          <span className="font-semibold">Prototype:</span> roles are set up here but only take effect once staff sign-in is built. Until then everyone using this copy is signed in as {team.find((a) => a.me)?.name}.
        </p>
      </div>

      <PillToggle
        options={[
          { value: 'team', label: `Team (${team.filter((a) => a.status !== 'deactivated').length})` },
          { value: 'roles', label: 'What each role can do' },
        ]}
        value={tab}
        onChange={(v) => setParams(v === 'roles' ? { tab: 'roles' } : {}, { replace: true })}
      />

      {tab === 'team' ? (
        <Card className="p-3 sm:p-5">
          <div className="swas-scroll overflow-x-auto">
            <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr className="text-[12px] text-ink-2">
                  <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Name</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Role</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Responsible for</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Last active</th>
                  <th className="bg-sunken px-3 py-3 font-medium">Status</th>
                  <th className="rounded-r-2xl bg-sunken px-3 py-3 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a, i) => (
                  <tr key={a.id} className={cx('group', a.status === 'deactivated' && 'opacity-55')}>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <span className="flex items-center gap-3">
                        <Avatar initials={initialsOf(a.name.replace(/^Mr\s+/, ''))} index={i} size={34} />
                        <span className="min-w-0">
                          <span className="block font-semibold">
                            {a.name}
                            {a.me && <span className="ml-1.5 text-[11px] font-semibold text-ink-3">(you)</span>}
                          </span>
                          <span className="block truncate text-[12px] text-ink-2">{a.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      <span className={cx('inline-flex items-center gap-1.5 font-semibold', a.role === 'super' && 'text-brand')}>
                        {a.role === 'super' && <ShieldCheck className="size-4" />}
                        {roleLabel(a.role)}
                      </span>
                    </td>
                    <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{scopeLabel(a.scope)}</td>
                    <td className="border-b border-line px-3 py-3 text-ink-2 group-hover:bg-sunken">{a.lastActive ?? 'Not signed in yet'}</td>
                    <td className="border-b border-line px-3 py-3 group-hover:bg-sunken">
                      {a.status === 'active' ? <StatusChip tone="good">Active</StatusChip> : a.status === 'invited' ? <StatusChip tone="info">Invited</StatusChip> : <StatusChip tone="idle">Deactivated</StatusChip>}
                    </td>
                    <td className="border-b border-line px-3 py-3 text-right whitespace-nowrap group-hover:bg-sunken">
                      {a.status === 'deactivated' ? (
                        <button type="button" onClick={() => setToast(setAdminStatus(a.id, 'active') ?? `${a.name} reactivated`)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold hover:bg-surface">
                          <UserCheck className="size-3.5" />
                          Reactivate
                        </button>
                      ) : (
                        <span className="inline-flex gap-1.5">
                          <button type="button" onClick={() => setDialog(a)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold hover:bg-surface">
                            <Pencil className="size-3.5" />
                            Edit
                          </button>
                          {!a.me && (
                            <button type="button" aria-label={`Deactivate ${a.name}`} title="Deactivate" onClick={() => setDeactivating(a)} className="grid size-9 place-items-center rounded-full text-ink-2 hover:bg-bad-50 hover:text-bad">
                              <UserX className="size-4" />
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card className="p-3 sm:p-5">
          <div className="px-1 pb-4">
            <CardHeader title="What each role can do" subtitle="‘In their area’ means only inside the LGA or zone they’re responsible for" />
          </div>
          <div className="swas-scroll overflow-x-auto">
            <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-[13px]">
              <thead>
                <tr className="text-[12px] text-ink-2">
                  <th className="rounded-l-2xl bg-sunken px-3 py-3 font-medium">Can…</th>
                  {roles.map((r, i) => (
                    <th key={r.id} className={cx('bg-sunken px-3 py-3 text-center font-medium', i === roles.length - 1 && 'rounded-r-2xl')}>
                      {r.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {permissions.map((p) => (
                  <tr key={p.label}>
                    <td className="border-b border-line px-3 py-3 font-medium">{p.label}</td>
                    {roles.map((r) => {
                      const g = grantCell[p.grants[r.id]]
                      return (
                        <td key={r.id} className="border-b border-line px-3 py-3 text-center">
                          <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold', g.cls)}>
                            <g.icon className="size-3.5" strokeWidth={2.5} />
                            {g.label}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {dialog && <AdminDialog a={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} onDone={(m) => (setDialog(null), setToast(m))} />}
      {deactivating && (
        <ReasonDialog
          title={`Deactivate ${deactivating.name}?`}
          subtitle="They can no longer sign in to the dashboard. Everything they did stays in the audit log under their name."
          reasons={['Left AEPB', 'Moved to another department', 'Access no longer needed', 'Security concern']}
          confirmLabel="Deactivate admin"
          onClose={() => setDeactivating(null)}
          onConfirm={(reason) => {
            const err = setAdminStatus(deactivating.id, 'deactivated', reason)
            setDeactivating(null)
            setToast(err ?? `${deactivating.name} deactivated`)
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}
