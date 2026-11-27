/* ------------------------------------------------------------------
   Admin team: who can use this dashboard, and what each role may do.
   Everyone can see the list; only super admins add people, change
   roles, send password links or switch someone off. The server checks
   all of this too, so hiding a button here is only for clarity.
------------------------------------------------------------------- */
import { useState } from 'react'
import { UserPlus, Pencil, Send, UserX, UserCheck, Check, Minus, Copy } from 'lucide-react'
import { Card, CardHeader, StatusChip, Avatar, cx } from '../../components/ui'
import { Button, Modal, Toast } from '../../components/overlay'
import { Field, inputCls } from '../../components/form'
import { useSession, useRole, ROLE_LABEL, type AdminRole } from '../../auth/auth'
import { api, useApi } from '../api'
import { PageHeader, PilotGate, ErrorLine, Table, Loading, ago, fmtDate } from '../ui'

interface AdminRow {
  id: string
  username: string
  name: string
  email: string | null
  role: AdminRole
  active: boolean
  created_at: string
  last_active_at: string | null
  password_set: boolean
  invited_by_name: string | null
  link_sent_at: string | null
}

const ROLES: { role: AdminRole; what: string }[] = [
  { role: 'super_admin', what: 'Everything, including adding admins and changing roles.' },
  { role: 'operations', what: 'Day-to-day work: approve collectors, rounds, schedules, areas, QR codes.' },
  { role: 'viewer', what: 'Looks at every page and downloads reports. Can’t change anything.' },
]
const CAN: [string, boolean, boolean, boolean][] = [
  ['See every page and download reports', true, true, true],
  ['Approve collectors and change rounds', true, true, false],
  ['Collection days, areas and QR codes', true, true, false],
  ['Erase a resident’s details on request', true, true, false],
  ['Add admins, change roles, reset passwords', true, false, false],
]
const initials = (n: string) => n.replace(/^(Mr|Mrs|Ms|Dr)\.? /, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

export function Team() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

function Inner() {
  const { data, error, loading, reload } = useApi<{ admins: AdminRow[] }>('/admins', { pollMs: 60_000 })
  const session = useSession()
  const isSuper = useRole() === 'super_admin'
  const [editing, setEditing] = useState<AdminRow | 'new' | null>(null)
  const [confirm, setConfirm] = useState<{ a: AdminRow; action: 'deactivate' | 'link' } | null>(null)
  const [link, setLink] = useState<{ name: string; url: string } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const rows = data?.admins ?? []

  const act = async (a: AdminRow, action: 'deactivate' | 'reactivate' | 'link') => {
    try {
      if (action === 'link') {
        const r = await api<{ purpose: 'invite' | 'reset'; emailed: boolean; sentTo: string; link?: string }>(`/admins/${a.id}/send-link`, { body: {} })
        if (r.emailed) setToast(`${r.purpose === 'invite' ? 'Invite' : 'Password link'} sent to ${r.sentTo}`)
        else if (r.link) setLink({ name: a.name, url: r.link })
      } else {
        await api(`/admins/${a.id}/${action}`, { body: {} })
        setToast(action === 'deactivate' ? `${a.name} is switched off and signed out` : `${a.name} is switched back on`)
      }
      void reload()
    } catch (e) {
      setToast((e as Error).message)
    }
  }

  return (
    <div>
      <PageHeader title="Admin team" subtitle="Who can sign in to this dashboard, and what their role lets them do.">
        {isSuper && (
          <Button onClick={() => setEditing('new')}>
            <UserPlus className="size-4" /> Add admin
          </Button>
        )}
      </PageHeader>
      <ErrorLine error={error} onRetry={reload} />

      <Card className="mb-4">
        {loading && !data ? (
          <Loading />
        ) : (
          <Table head={['Admin', 'Role', 'Status', 'Last active', '']}>
            {rows.map((a) => {
              const me = a.username === session?.username
              return (
                <tr key={a.id} className={cx(!a.active && 'opacity-60')}>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar initials={initials(a.name)} size={34} />
                      <div className="min-w-0">
                        <div className="font-semibold whitespace-nowrap">
                          {a.name} {me && <span className="font-normal text-ink-2">(you)</span>}
                        </div>
                        <div className="text-[12px] break-all text-ink-2">
                          {a.username}
                          {a.email && ` · ${a.email}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap font-medium">{ROLE_LABEL[a.role]}</td>
                  <td>
                    {!a.active ? (
                      <StatusChip tone="idle">Switched off</StatusChip>
                    ) : !a.password_set ? (
                      <>
                        <StatusChip tone="info">Invited</StatusChip>
                        <div className="mt-1 text-[12px] text-ink-2">{a.link_sent_at ? `Link sent ${ago(a.link_sent_at).toLowerCase()}` : 'Link expired, send a new one'}</div>
                      </>
                    ) : (
                      <StatusChip tone="good">Active</StatusChip>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {a.password_set ? ago(a.last_active_at) : '-'}
                    <div className="text-[12px] text-ink-3">Added {fmtDate(a.created_at)}{a.invited_by_name ? ` by ${a.invited_by_name}` : ''}</div>
                  </td>
                  <td>
                    {isSuper && (
                      <div className="flex justify-end gap-1">
                        <IconBtn label="Edit name, email or role" onClick={() => setEditing(a)}>
                          <Pencil className="size-4" />
                        </IconBtn>
                        {a.active && !me && (
                          <IconBtn label={a.password_set ? 'Send a password reset link' : 'Send the invite again'} onClick={() => setConfirm({ a, action: 'link' })}>
                            <Send className="size-4" />
                          </IconBtn>
                        )}
                        {!me &&
                          (a.active ? (
                            <IconBtn label="Switch off" danger onClick={() => setConfirm({ a, action: 'deactivate' })}>
                              <UserX className="size-4" />
                            </IconBtn>
                          ) : (
                            <IconBtn label="Switch back on" onClick={() => void act(a, 'reactivate')}>
                              <UserCheck className="size-4" />
                            </IconBtn>
                          ))}
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </Table>
        )}
      </Card>

      {/* What each role can do */}
      <Card className="p-5">
        <CardHeader title="What each role can do" subtitle="The SWAS server checks every action against the role, not just this screen." />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-[13px]">
            <thead>
              <tr className="text-left text-ink-2">
                <th className="py-2 pr-3 font-medium"> </th>
                {ROLES.map((r) => (
                  <th key={r.role} className="px-3 py-2 text-center font-semibold text-ink">
                    {ROLE_LABEL[r.role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CAN.map(([what, ...cells]) => (
                <tr key={what} className="border-t border-line">
                  <td className="py-2.5 pr-3">{what}</td>
                  {cells.map((ok, i) => (
                    <td key={i} className="px-3 py-2.5 text-center">
                      {ok ? <Check className="mx-auto size-4 text-good" aria-label="Yes" /> : <Minus className="mx-auto size-4 text-ink-3" aria-label="No" />}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-[12px] text-ink-2">Nobody can change their own role or switch themselves off, and there is always at least one super admin.</p>
      </Card>

      {editing && (
        <AdminDialog
          a={editing === 'new' ? null : editing}
          isMe={editing !== 'new' && editing.username === session?.username}
          onClose={() => setEditing(null)}
          onDone={(msg, l) => {
            setEditing(null)
            if (l) setLink(l)
            else setToast(msg)
            void reload()
          }}
        />
      )}
      {confirm && (
        <Modal
          open
          onClose={() => setConfirm(null)}
          title={confirm.action === 'link' ? (confirm.a.password_set ? `Reset ${confirm.a.name}’s password?` : `Send ${confirm.a.name}’s invite again?`) : `Switch off ${confirm.a.name}?`}
          subtitle={
            confirm.action === 'link'
              ? `SWAS emails ${confirm.a.email ?? 'them'} a link to choose a ${confirm.a.password_set ? 'new ' : ''}password. It works once, for 7 days. Any older link stops working.${confirm.a.password_set ? ' Their current password keeps working until they set the new one.' : ''}`
              : 'They’re signed out everywhere and can’t sign in. Nothing they did is deleted. You can switch them back on later.'
          }
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant={confirm.action === 'link' ? 'primary' : 'danger'}
                onClick={() => {
                  const c = confirm
                  setConfirm(null)
                  void act(c.a, c.action)
                }}
              >
                {confirm.action === 'link' ? 'Send link' : 'Switch off'}
              </Button>
            </>
          }
        >
          {null}
        </Modal>
      )}
      {link && <LinkFallback name={link.name} url={link.url} onClose={() => setLink(null)} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  )
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className={cx('grid size-9 place-items-center rounded-full transition-colors', danger ? 'text-ink-2 hover:bg-bad-50 hover:text-bad' : 'text-ink-2 hover:bg-sunken hover:text-ink')}>
      {children}
    </button>
  )
}

function AdminDialog({ a, isMe, onClose, onDone }: { a: AdminRow | null; isMe: boolean; onClose: () => void; onDone: (msg: string, link?: { name: string; url: string }) => void }) {
  const [name, setName] = useState(a?.name ?? '')
  const [username, setUsername] = useState(a?.username ?? '')
  const [email, setEmail] = useState(a?.email ?? '')
  const [role, setRole] = useState<AdminRole>(a?.role ?? 'operations')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const valid = name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(email.trim()) && (a ? true : /^[a-z0-9._-]{3,40}$/.test(username.trim().toLowerCase()))
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      if (a) {
        await api(`/admins/${a.id}`, { method: 'PATCH', body: { name: name.trim(), email: email.trim(), ...(isMe ? {} : { role }) } })
        onDone(`${name.trim()} updated`)
      } else {
        const r = await api<{ emailed: boolean; sentTo: string; link?: string }>('/admins', { body: { name: name.trim(), username: username.trim().toLowerCase(), email: email.trim(), role } })
        if (r.emailed) onDone(`Invite sent to ${r.sentTo}`)
        else onDone('', { name: name.trim(), url: r.link ?? '' })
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
      title={a ? `Edit ${a.name}` : 'Add an admin'}
      subtitle={a ? undefined : 'SWAS emails them a link to choose their own password. Nobody else sees it.'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || busy} onClick={save}>
            {busy ? 'Saving…' : a ? 'Save' : 'Send invite'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Full name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        {!a && (
          <Field label="Username" hint="What they type to sign in. Letters, numbers, dots or dashes.">
            <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} autoCapitalize="none" autoComplete="off" placeholder="e.g. a.bello" />
          </Field>
        )}
        <Field label="Email" hint="Invites and password links go here">
          <input className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoCapitalize="none" />
        </Field>
        <fieldset disabled={isMe}>
          <legend className="mb-2 text-[13px] font-semibold">Role</legend>
          {isMe && <p className="mb-2 text-[12px] text-ink-2">You can’t change your own role. Ask another super admin.</p>}
          <div className="flex flex-col gap-2">
            {ROLES.map((r) => (
              <label key={r.role} className={cx('flex cursor-pointer gap-3 rounded-2xl border p-3 transition-colors', role === r.role ? 'border-brand bg-brand-50' : 'border-line hover:bg-sunken', isMe && 'cursor-not-allowed opacity-60')}>
                <input type="radio" name="role" className="mt-1 accent-[var(--color-brand)]" checked={role === r.role} onChange={() => setRole(r.role)} />
                <span>
                  <span className="block text-[14px] font-semibold">{ROLE_LABEL[r.role]}</span>
                  <span className="block text-[12px] text-ink-2">{r.what}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
      </div>
    </Modal>
  )
}

/** Only when the email didn't send: the super admin passes the link on themselves */
function LinkFallback({ name, url, onClose }: { name: string; url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <Modal
      open
      onClose={onClose}
      title="The email didn’t send"
      subtitle={`Give this link to ${name} yourself, privately (for example by WhatsApp to their own number). It works once, for 7 days, and lets them choose their password.`}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex items-center gap-2 rounded-2xl bg-sunken p-3">
        <code className="min-w-0 flex-1 truncate text-[12px]">{url}</code>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => setCopied(true))
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-[12px] font-semibold"
        >
          <Copy className="size-3.5" /> {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </Modal>
  )
}
