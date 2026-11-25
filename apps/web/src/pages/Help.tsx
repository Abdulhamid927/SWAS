import { useState } from 'react'
import { Link } from 'react-router'
import { LifeBuoy, Search, ChevronDown, ArrowRight, Keyboard, BookOpen, MessageCircle, Info } from 'lucide-react'
import { Card, CardHeader, cx } from '../components/ui'

/* ------------------------------------------------------------------
   Help & support: short how-to guides for admins, what each status
   means, keyboard shortcuts, and who to contact.
------------------------------------------------------------------- */

const guides: { q: string; steps: string[]; to: string; cta: string }[] = [
  {
    q: 'Register a new bin',
    steps: ['Go to Bins and press Create bin.', 'Choose the LGA, zone and area, then search for the property (or add a new one).', 'Pick the waste type and size. A collector from that zone is suggested automatically.', 'Print its QR label. The collector activates it with their first scan on site, which locks the bin’s GPS.'],
    to: '/bins',
    cta: 'Open Bins',
  },
  {
    q: 'Add a collector and draw their route',
    steps: ['Go to Collectors and press New collector.', 'Fill in their details, contractor and home zone (where they live).', 'Click on the map to draw their route area. It must stay inside their home zone and can’t overlap anyone else’s.', 'Review the bins inside and assign them in one click.'],
    to: '/collectors/new',
    cta: 'New collector',
  },
  {
    q: 'Change the order a collector walks their route',
    steps: ['Open the collector’s profile and find Today’s walking path.', 'Drag a stop up or down (or use the arrows on a phone).', 'The card shows how much extra walking your order adds. Reset order goes back to the suggested one.'],
    to: '/collectors',
    cta: 'Open Collectors',
  },
  {
    q: 'Handle a resident’s report',
    steps: ['Go to Reports. Overdue ones are marked in red.', 'Open the report and assign (or reassign) a collector.', 'The collector fixes it in the field and closes it from their app with an after photo. You don’t close reports yourself.'],
    to: '/reports',
    cta: 'Open Reports',
  },
  {
    q: 'Approve corrections and duplicate registrations',
    steps: ['Go to Review. Corrections are fixes collectors asked for; merges are possible duplicate properties from the field.', 'Check the before and after (or the two records side by side), then approve or decline.', 'Records only change when you approve.'],
    to: '/review',
    cta: 'Open Review',
  },
  {
    q: 'Change a zone’s pickup days',
    steps: ['Go to Schedules and press Edit next to the area.', 'Choose the days and start time. It tells you how many properties will change.', 'Properties with their own schedule aren’t affected. Approve or decline residents’ requests on the same page.'],
    to: '/schedules',
    cta: 'Open Schedules',
  },
  {
    q: 'A collector leaves, or a bin is damaged',
    steps: ['Open the collector, bin or resident and press Deactivate, Retire or Remove.', 'Choose a reason. For a collector, choose who takes over their bins.', 'Nothing is deleted. The record keeps its history and can be brought back.'],
    to: '/collectors',
    cta: 'Open Collectors',
  },
  {
    q: 'Send contractors their scorecards',
    steps: ['On the Overview, press the download button on Contractor scorecards to get all of them in one file.', 'Or open one contractor and press Export scorecard for a per-collector breakdown.', 'Files open in Excel or Google Sheets.'],
    to: '/contractors',
    cta: 'Open Contractors',
  },
  {
    q: 'See who changed something',
    steps: ['Go to Audit log. Every change is listed with who made it and when.', 'Filter by area or person, or search for a bin ID or name.', '“Chain intact” means no entry has been edited or deleted since it was written.'],
    to: '/audit',
    cta: 'Open Audit log',
  },
]

const terms: { term: string; meaning: string; dot?: string }[] = [
  { term: 'Collected', meaning: 'Scanned by the collector at the bin today, within 50 m of its locked GPS.', dot: 'bg-good' },
  { term: 'Pending', meaning: 'Due today and not collected yet.', dot: 'bg-idle' },
  { term: 'Missed', meaning: 'Due but not scanned on the route, or a resident reported it wasn’t emptied.', dot: 'bg-bad' },
  { term: 'GPS unverified', meaning: 'Scanned, but too far from the bin’s locked GPS to count as verified.', dot: 'bg-warn' },
  { term: 'Outside any route', meaning: 'The bin isn’t inside any collector’s route area, so nobody passes it.' },
  { term: 'QR linked / active', meaning: 'Linked: the label is on the bin but hasn’t been scanned on site yet. Active: first scan done and GPS locked.' },
  { term: 'Home zone', meaning: 'The zone a collector lives in. Their route area must stay inside it.' },
  { term: 'Own schedule', meaning: 'A property that doesn’t follow its zone’s pickup days.' },
]

const shortcuts: [string, string][] = [
  ['Ctrl K or /', 'Search for anything'],
  ['↑ ↓ then Enter', 'Pick a search result'],
  ['Esc', 'Close a dialog, menu or search'],
]

function Guide({ g, open, onToggle }: { g: (typeof guides)[number]; open: boolean; onToggle: () => void }) {
  return (
    <li className="rounded-2xl border border-line">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-[14px] font-semibold hover:bg-sunken/60">
        <span className="flex-1">{g.q}</span>
        <ChevronDown className={cx('size-4 shrink-0 text-ink-2 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="px-4 pb-4">
          <ol className="flex flex-col gap-2 text-[13px] text-ink-2">
            {g.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <Link to={g.to} className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:underline">
            {g.cta}
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      )}
    </li>
  )
}

export function Help() {
  const [openIdx, setOpenIdx] = useState<number | null>(0)
  const [q, setQ] = useState('')
  const shown = guides.map((g, i) => ({ g, i })).filter(({ g }) => !q.trim() || `${g.q} ${g.steps.join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <div className="flex flex-col gap-6 pb-10">
      <div>
        <p className="text-[13px] font-medium text-ink-2">Support</p>
        <h1 className="mt-1 text-[34px] leading-tight font-semibold tracking-[-0.03em] sm:text-[40px]">Help & support</h1>
        <p className="mt-1 text-[14px] text-ink-2">How to do the common jobs in SWAS, and what everything means.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="min-w-0 p-5 lg:col-span-8">
          <CardHeader title={<span className="inline-flex items-center gap-2"><BookOpen className="size-[18px] text-brand" />How do I…</span>} subtitle={`${guides.length} short guides`} />
          <label className="mt-4 flex h-10 items-center gap-2 rounded-full bg-sunken px-4">
            <Search className="size-4 text-ink-2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the guides…" className="w-full min-w-0 bg-transparent text-[13px] outline-none placeholder:text-ink-3" />
          </label>
          <ul className="mt-4 flex flex-col gap-2">
            {shown.map(({ g, i }) => (
              <Guide key={g.q} g={g} open={openIdx === i || (!!q.trim() && shown.length <= 2)} onToggle={() => setOpenIdx(openIdx === i ? null : i)} />
            ))}
            {!shown.length && <li className="rounded-2xl bg-sunken p-4 text-[13px] text-ink-2">No guide matches that. Try the top-bar search (Ctrl K) to find a record instead.</li>}
          </ul>
        </Card>

        <div className="flex min-w-0 flex-col gap-6 lg:col-span-4">
          <Card className="p-5">
            <CardHeader title={<span className="inline-flex items-center gap-2"><MessageCircle className="size-[18px] text-brand" />Contact support</span>} />
            <p className="mt-3 text-[13px] text-ink-2">For problems with SWAS, or to request a change, contact the Urbanice support team.</p>
            <div className="mt-3 flex items-start gap-2 rounded-2xl bg-accent-50 p-3 text-[12px] text-accent-dark">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              <span>Prototype: the support email, phone and hours are added before the pilot starts.</span>
            </div>
            <p className="mt-3 text-[12px] text-ink-2">When you report a problem, include the bin, collector or report ID and what you expected to happen.</p>
          </Card>

          <Card className="p-5">
            <CardHeader title={<span className="inline-flex items-center gap-2"><Keyboard className="size-[18px] text-brand" />Shortcuts</span>} />
            <dl className="mt-3 flex flex-col gap-2 text-[13px]">
              {shortcuts.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <dt>
                    <kbd className="rounded-md bg-sunken px-2 py-1 text-[12px] font-semibold">{k}</kbd>
                  </dt>
                  <dd className="text-right text-ink-2">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>

      <Card className="p-5">
        <CardHeader title={<span className="inline-flex items-center gap-2"><LifeBuoy className="size-[18px] text-brand" />What things mean</span>} />
        <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
          {terms.map((t) => (
            <div key={t.term} className="flex gap-3 text-[13px]">
              <span className={cx('mt-1.5 size-2.5 shrink-0 rounded-full', t.dot ?? 'bg-line')} />
              <div>
                <dt className="font-semibold">{t.term}</dt>
                <dd className="text-ink-2">{t.meaning}</dd>
              </div>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  )
}
