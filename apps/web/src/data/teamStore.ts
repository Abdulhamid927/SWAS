/* ------------------------------------------------------------------
   Admin team (AEPB staff who use this dashboard) and what each role
   may do. Prototype: roles are shown and managed here, but nothing is
   enforced until real sign-in exists; everyone is "Mr Abdulhamid".
------------------------------------------------------------------- */
import { useSyncExternalStore } from 'react'
import { getLga, getDistrict } from './abuja'
import { logAudit, ME } from './auditStore'

export type Role = 'super' | 'ops' | 'supervisor' | 'viewer'

export const roles: { id: Role; label: string; text: string }[] = [
  { id: 'super', label: 'Super admin', text: 'Everything, including the admin team and roles.' },
  { id: 'ops', label: 'Operations manager', text: 'Runs day-to-day operations everywhere in their scope.' },
  { id: 'supervisor', label: 'Zone supervisor', text: 'Runs operations in one zone or LGA only.' },
  { id: 'viewer', label: 'Viewer', text: 'Sees dashboards and exports reports. Can’t change anything.' },
]
export const roleLabel = (r: Role) => roles.find((x) => x.id === r)!.label

/* What each role can do ('scope' = only inside their LGA or zone) */
export type Grant = 'yes' | 'scope' | 'no'
export const permissions: { label: string; grants: Record<Role, Grant> }[] = [
  { label: 'See dashboards, maps and records', grants: { super: 'yes', ops: 'yes', supervisor: 'scope', viewer: 'scope' } },
  { label: 'Create and edit bins, print QR codes', grants: { super: 'yes', ops: 'yes', supervisor: 'scope', viewer: 'no' } },
  { label: 'Add collectors, draw routes, reorder paths', grants: { super: 'yes', ops: 'yes', supervisor: 'scope', viewer: 'no' } },
  { label: 'Assign reports, decide review queue', grants: { super: 'yes', ops: 'yes', supervisor: 'scope', viewer: 'no' } },
  { label: 'Set zone schedules', grants: { super: 'yes', ops: 'yes', supervisor: 'no', viewer: 'no' } },
  { label: 'Deactivate collectors, retire bins, remove residents', grants: { super: 'yes', ops: 'yes', supervisor: 'no', viewer: 'no' } },
  { label: 'Manage contractors, export scorecards', grants: { super: 'yes', ops: 'yes', supervisor: 'no', viewer: 'no' } },
  { label: 'Read and export the audit log', grants: { super: 'yes', ops: 'yes', supervisor: 'no', viewer: 'yes' } },
  { label: 'Manage the admin team and roles', grants: { super: 'yes', ops: 'no', supervisor: 'no', viewer: 'no' } },
]

/** 'all', 'lga:<id>' or a zone id */
export type Scope = string
export const scopeLabel = (s: Scope) => (s === 'all' ? 'All of Abuja' : s.startsWith('lga:') ? getLga(s.slice(4))?.name ?? s : getDistrict(s)?.name ?? s)

export interface Admin {
  id: string
  name: string
  email: string
  phone: string
  role: Role
  scope: Scope
  status: 'active' | 'invited' | 'deactivated'
  lastActive: string | null
  me?: boolean
}

let team: Admin[] = [
  { id: 'adm-1', name: ME, email: 'abdulhamid@aepb.example.gov.ng', phone: '0803 210 4471', role: 'super', scope: 'all', status: 'active', lastActive: 'Now', me: true },
  { id: 'adm-2', name: 'Hauwa Danjuma', email: 'h.danjuma@aepb.example.gov.ng', phone: '0806 334 1182', role: 'ops', scope: 'all', status: 'active', lastActive: 'Today, 09:12' },
  { id: 'adm-3', name: 'Ifeoma Nnaji', email: 'i.nnaji@aepb.example.gov.ng', phone: '0813 778 2045', role: 'supervisor', scope: 'garki', status: 'active', lastActive: 'Yesterday' },
  { id: 'adm-4', name: 'Bello Usman', email: 'b.usman@aepb.example.gov.ng', phone: '0703 552 9910', role: 'viewer', scope: 'all', status: 'invited', lastActive: null },
]

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const useTeam = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => team,
  )

const activeSupers = () => team.filter((a) => a.role === 'super' && a.status === 'active').length

export function inviteAdmin(input: Pick<Admin, 'name' | 'email' | 'phone' | 'role' | 'scope'>) {
  const rec: Admin = { ...input, id: `adm-${Date.now()}`, status: 'invited', lastActive: null }
  team = [...team, rec]
  emit()
  logAudit('team', 'Invited admin', rec.name, { link: '/settings', detail: `Role: ${roleLabel(rec.role)} · ${scopeLabel(rec.scope)}` })
}

/** Returns an error message instead of changing anything when a rule would break */
export function updateAdmin(id: string, patch: Pick<Admin, 'role' | 'scope'>): string | null {
  const a = team.find((x) => x.id === id)
  if (!a) return 'Not found'
  if (a.me && patch.role !== a.role) return 'You can’t change your own role. Ask another super admin.'
  if (a.role === 'super' && patch.role !== 'super' && a.status === 'active' && activeSupers() <= 1) return 'There must always be at least one active super admin.'
  team = team.map((x) => (x.id === id ? { ...x, ...patch } : x))
  emit()
  const parts = [patch.role !== a.role && `${roleLabel(a.role)} → ${roleLabel(patch.role)}`, patch.scope !== a.scope && `${scopeLabel(a.scope)} → ${scopeLabel(patch.scope)}`].filter(Boolean)
  if (parts.length) logAudit('team', 'Changed admin role', a.name, { link: '/settings', detail: parts.join(' · ') })
  return null
}

export function setAdminStatus(id: string, status: 'active' | 'deactivated', reason?: string): string | null {
  const a = team.find((x) => x.id === id)
  if (!a) return 'Not found'
  if (a.me) return 'You can’t deactivate yourself.'
  if (status === 'deactivated' && a.role === 'super' && a.status === 'active' && activeSupers() <= 1) return 'There must always be at least one active super admin.'
  team = team.map((x) => (x.id === id ? { ...x, status: status === 'active' ? (x.lastActive ? 'active' : 'invited') : 'deactivated' } : x))
  emit()
  logAudit('team', status === 'active' ? 'Reactivated admin' : 'Deactivated admin', a.name, { link: '/settings', detail: reason ? `Reason: ${reason}` : undefined })
  return null
}
