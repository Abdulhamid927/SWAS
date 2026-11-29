/* ------------------------------------------------------------------
   Residents: everyone registered at a pilot household, from the
   server. Read only here; consent, export and erase on request are
   on each household's page so data-protection actions stay in one place.
   No bulk download on purpose: personal details leave one at a time.
------------------------------------------------------------------- */
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { Search, ShieldCheck } from 'lucide-react'
import { Card, StatusChip, cx } from '../../components/ui'
import { inputCls } from '../../components/form'
import { useApi, type HouseholdRow } from '../api'
import { PageHeader, PilotGate, ErrorLine, Empty, Table, Loading, Tile, RowLink, fmtDate } from '../ui'
import { Face } from '../pictures'

export function Residents() {
  return (
    <PilotGate>
      <Inner />
    </PilotGate>
  )
}

type Show = 'all' | 'active' | 'erased' | 'nophone'

function Inner() {
  const { data, error, loading, reload } = useApi<{ households: HouseholdRow[] }>('/households', { pollMs: 60_000 })
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const show = (params.get('show') as Show) || 'all'
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v && v !== 'all') p.set(k, v)
        else p.delete(k)
        return p
      },
      { replace: true },
    )

  const people = useMemo(
    () =>
      (data?.households ?? []).flatMap((h) =>
        (h.residents ?? []).map((r) => ({ ...r, household: h })),
      ),
    [data],
  )
  const active = people.filter((p) => !p.erased)
  const counts = { all: people.length, active: active.length, erased: people.length - active.length, nophone: active.filter((p) => !p.phone).length }
  const term = q.trim().toLowerCase()
  const rows = people
    .filter((p) => (show === 'active' ? !p.erased : show === 'erased' ? p.erased : show === 'nophone' ? !p.erased && !p.phone : true))
    .filter((p) => !term || [p.full_name, p.phone, p.household.address, p.household.area_name].some((v) => v?.toLowerCase().includes(term)))
  const households = data?.households.length ?? 0
  const withNobody = (data?.households ?? []).filter((h) => !(h.residents ?? []).some((r) => !r.erased)).length

  return (
    <div>
      <PageHeader title="Residents" subtitle="People registered at pilot households by the collectors. Open a household to see consent, download someone’s data or erase it on request." />
      <ErrorLine error={error} onRetry={reload} />

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile tone="brand" label="Residents" value={counts.active} hint={`at ${households} households`} />
        <Tile label="No phone number" value={counts.nophone} hint="the collector can’t call ahead" tone={counts.nophone ? 'warn' : undefined} />
        <Tile label="Households with nobody" value={withNobody} hint="no resident on record" />
        <Tile label="Erased on request" value={counts.erased} hint="details removed, household kept" />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Search residents</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" />
            <input value={q} onChange={(e) => set('q', e.target.value)} placeholder="Name, phone or address" className={cx(inputCls, 'pl-10')} />
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
            {(
              [
                ['all', 'All'],
                ['active', 'Current'],
                ['nophone', 'No phone'],
                ['erased', 'Erased'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={show === k} onClick={() => set('show', k)} className={cx('rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors', show === k ? 'bg-ink text-white' : 'bg-sunken text-ink-2 hover:text-ink')}>
                {l} <span className="tabular-nums opacity-70">{counts[k]}</span>
              </button>
            ))}
          </div>
        </div>
        {loading && !data ? (
          <Loading />
        ) : rows.length ? (
          <Table head={['Resident', 'Phone', 'Household', 'Collector', 'Registered']}>
            {rows.map((p) => (
              <tr key={p.id} className={cx(p.erased && 'opacity-60')}>
                <td>
                  {p.erased ? (
                    <span className="inline-flex items-center gap-1.5 text-ink-2">
                      <ShieldCheck className="size-4" /> Erased on request
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <Face kind="household" id={p.household.id} name={p.full_name} size={26} />
                      <span className="font-semibold">{p.full_name || <span className="font-normal text-ink-3">No name given</span>}</span>
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap">{p.erased ? '-' : p.phone ? <a href={`tel:${p.phone}`} className="hover:text-brand">{p.phone}</a> : <StatusChip tone="warn">None</StatusChip>}</td>
                <td>
                  <RowLink to={`/households/${p.household.id}`}>{p.household.address}</RowLink>
                  {p.household.area_name && <div className="text-[12px] text-ink-2">{p.household.area_name}</div>}
                </td>
                <td>{p.household.collector_name ?? <span className="text-ink-3">Not on a round</span>}</td>
                <td className="whitespace-nowrap">{fmtDate(p.household.registered_at)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty title={people.length ? 'Nobody matches' : 'No residents yet'}>{people.length ? 'Try another name, or clear the search.' : 'Residents appear here when collectors register households in the app.'}</Empty>
        )}
      </Card>
    </div>
  )
}
