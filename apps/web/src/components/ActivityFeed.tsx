import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Megaphone, TriangleAlert, QrCode, CircleX, CloudUpload, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { Card, CardHeader, OpenButton, cx } from './ui'
import { getCollectors } from '../data/collectorStore'
import { getBinById } from '../data/binStore'
import { zones } from '../data/sample'
import { useOverviewFilter, zoneLabel } from '../data/overviewFilter'

/* Which zone an event belongs to: its last part names it, or the bin it mentions */
function zoneOf(a: Activity): string | null {
  const last = a.detail.split(' · ').pop()
  const z = zones.find((x) => x.name === last)
  if (z) return z.id
  const bin = a.detail.match(/BN-\d{5}/)?.[0]
  return bin ? getBinById(bin)?.zoneId ?? null : null
}
import { initialActivity, incomingActivity, type Activity, type ActivityKind } from '../data/sample'

const kinds: Record<ActivityKind, { icon: LucideIcon; tint: string }> = {
  scan: { icon: CheckCircle2, tint: 'bg-good-50 text-good' },
  report: { icon: Megaphone, tint: 'bg-accent-50 text-accent-dark' },
  incident: { icon: TriangleAlert, tint: 'bg-warn-50 text-warn' },
  qr: { icon: QrCode, tint: 'bg-info-50 text-info' },
  missed: { icon: CircleX, tint: 'bg-bad-50 text-bad' },
  sync: { icon: CloudUpload, tint: 'bg-brand-50 text-brand' },
}

/* Where an event should open: the bin it names, else the collector, else missed bins */
function linkFor(a: Activity): string | null {
  const bin = a.detail.match(/BN-\d{5}/)?.[0]
  if (bin) return `/bins/${bin}`
  const who = a.detail.split(' · ')[0]
  const c = getCollectors().find((x) => x.name === who)
  if (c) return `/collectors/${c.id}`
  if (a.kind === 'missed') return '/bins?status=missed'
  return null
}

const ago = (m: number) => (m < 1 ? 'Just now' : `${m} min ago`)

/*
  Live activity. In the prototype a new event arrives every few seconds;
  later this listens to the backend over WebSockets.
*/
export function ActivityFeed() {
  const [items, setItems] = useState<Activity[]>(initialActivity)
  const next = useRef(0)
  const { zoneId } = useOverviewFilter()
  const shown = (zoneId === 'all' ? items : items.filter((a) => zoneOf(a) === zoneId)).slice(0, 9)

  useEffect(() => {
    const t = setInterval(() => {
      const src = incomingActivity[next.current % incomingActivity.length]
      next.current++
      setItems((prev) =>
        [{ ...src, id: `live-${Date.now()}`, minutesAgo: 0 }, ...prev.map((p) => ({ ...p, minutesAgo: p.minutesAgo + 1 }))].slice(0, 40),
      )
    }, 7000)
    return () => clearInterval(t)
  }, [])

  return (
    <Card className="flex h-full min-h-[460px] flex-col p-5">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            Live activity
            <span className="inline-flex items-center gap-1.5 rounded-full bg-good-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-good uppercase">
              <span className="relative size-1.5 rounded-full bg-good text-good live-dot" />
              Live
            </span>
          </span>
        }
        subtitle={zoneId === 'all' ? 'Scans, reports and incidents as they happen' : `Live events in ${zoneLabel(zoneId)}`}
      >
        <OpenButton label="Open audit log" to="/audit" />
      </CardHeader>

      <ol className="mt-4 -mx-2 flex-1 space-y-1 overflow-y-auto" aria-live="polite">
        {shown.length === 0 && (
          <li className="px-2 py-6 text-center text-[13px] text-ink-2">Nothing in {zoneLabel(zoneId)} in the last few minutes. New events appear here as they happen.</li>
        )}
        {shown.map((a) => {
          const { icon: Icon, tint } = kinds[a.kind]
          const href = linkFor(a)
          const Row = href ? Link : 'div'
          return (
            <li key={a.id} className={cx(a.minutesAgo === 0 && 'feed-enter')}>
              <Row {...((href ? { to: href } : {}) as { to: string })} className="flex items-start gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-sunken">
              <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', tint)}>
                <Icon className="size-[17px]" strokeWidth={1.9} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[14px] font-semibold">{a.title}</p>
                  <span className="shrink-0 text-[11px] text-ink-3">{ago(a.minutesAgo)}</span>
                </div>
                <p className="truncate text-[12px] text-ink-2">{a.detail}</p>
              </div>
              </Row>
            </li>
          )
        })}
      </ol>
    </Card>
  )
}
