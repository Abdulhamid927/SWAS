import { useState } from 'react'
import { Link } from 'react-router'
import { LifeBuoy, Search, ChevronDown, ArrowRight, Keyboard, BookOpen, MessageCircle } from 'lucide-react'
import { Card, CardHeader, cx } from '../components/ui'

/* ------------------------------------------------------------------
   Help & support: short how-to guides for admins, what each status
   means, keyboard shortcuts, and who to contact.
------------------------------------------------------------------- */

const guides: { q: string; steps: string[]; to: string; cta: string }[] = [
  {
    q: 'Approve a new collector',
    steps: ['The collector installs the SWAS Collector app and taps “Create an account” with their own email.', 'Once they confirm their email, they appear at the top of Collectors under “Waiting for approval”. The menu shows a number while anyone is waiting.', 'Press Approve. They get an email and can sign in. Decline anyone who isn’t on your field team.'],
    to: '/collectors',
    cta: 'Open Collectors',
  },
  {
    q: 'See where collectors are right now',
    steps: ['Open Map view. Each collector’s phone shows while their app is open, with the path they walked today.', 'Tap a name on the right to go to them on the map.', 'Grey means the phone hasn’t sent a position for over 10 minutes.'],
    to: '/live-map',
    cta: 'Open Map view',
  },
  {
    q: 'Put a household on a collector’s round',
    steps: ['One household: open it from Households and choose the collector under “Collector and access”.', 'Many at once: on Households, tick them (or tick the box at the top to take every one listed), then press “Assign to a collector”. It suggests whoever already collects most in that area.', 'To find households nobody collects, use the “Not on a round” filter on Households.'],
    to: '/households?quick=noround',
    cta: 'Households not on a round',
  },
  {
    q: 'Change collection days',
    steps: ['Go to Schedules. Tap a day next to a household to switch it on or off. It saves straight away.', 'To change many at once, filter by area or collector, then press “Set days for…”.', 'A bin due on one of its days and not scanned by midnight counts as missed.'],
    to: '/schedules',
    cta: 'Open Schedules',
  },
  {
    q: 'Check a possible duplicate household',
    steps: ['A household registered within 20 m of another shows in Review under “Possible duplicates”, side by side with the one next to it.', 'Compare the address, resident and map. Ask the collector if you’re unsure.', '“Same place: merge” keeps one household and moves the residents, bins and history onto it. “Different places” clears the warning.'],
    to: '/review?tab=duplicates',
    cta: 'Open Review',
  },
  {
    q: 'Set up contractors and send them a scorecard',
    steps: ['Go to Contractors and press “Add contractor”. Only the company name is needed.', 'Open the contractor and press “Link collectors”, or pick the contractor on a collector’s page.', 'Choose the dates, then “Download scorecard” for a spreadsheet to send them. “Compare all” puts every contractor side by side.'],
    to: '/contractors',
    cta: 'Open Contractors',
  },
  {
    q: 'Approve a collector’s correction',
    steps: ['Collectors can ask to fix a pickup, a bin’s size or waste type, or an address from the app. Requests show in Review under “Corrections”.', 'Each one shows what the record says now and what the collector asked for, with their note.', 'Approve to fix the record. Reject with a reason: the collector sees it on their phone. Both go into the audit log.'],
    to: '/review?tab=corrections',
    cta: 'Open Review',
  },
  {
    q: 'Handle a collector’s report',
    steps: ['Go to Reports. Collectors report full, overflowing or damaged bins from the app, with photos.', 'Open a report to see the photos and where it was sent from. Call the collector if it needs a follow-up.', 'The collector closes it from the app once it’s cleared, saying what was done. It then shows as resolved here.'],
    to: '/reports',
    cta: 'Open Reports',
  },
  {
    q: 'A resident asks for their data, or to be removed',
    steps: ['Find them in Residents and open their household.', 'Download their data to send it to them, or press Erase and write the reason.', 'Erasing removes the name and phone for good. The household and its pickup history stay.'],
    to: '/users',
    cta: 'Open Residents',
  },
  {
    q: 'Print QR labels for bins',
    steps: ['Go to QR codes and press “Create labels”. They’re ticked for printing straight away.', 'Print the sheet and give the labels to collectors.', 'A label goes on a bin when the collector registers a household, or when you put it on a bin from the office.'],
    to: '/qr-codes',
    cta: 'Open QR codes',
  },
  {
    q: 'Add a household from the office',
    steps: ['On Households, press “Add household”. Click the map where the gate is, then type the address.', 'Choose the collection days and the collector, and add each bin with its size, waste type and label. Record the resident only if they agreed.', 'The bins sit at the pin until the collector’s first scan at each bin sets its exact spot.'],
    to: '/households',
    cta: 'Open Households',
  },
  {
    q: 'A bin’s label is lost, torn or wrong',
    steps: ['Open the household and find the bin. Press “Replace label” and choose a new printed label.', 'The old label is retired for good, so it can’t be scanned again. Its page keeps its history.', 'From QR codes you can also open any label to see its bin and scans, reprint it, put an unused one on a bin, or retire it.'],
    to: '/qr-codes',
    cta: 'Open QR codes',
  },
  {
    q: 'Add, change or retire a bin',
    steps: ['Open the household. Under Bins, press “Add bin”, or use “Size or type” on a bin to change it.', '“Retire” takes a stolen or removed bin off the rounds. Its label is retired too and its pickup history stays.', 'The collector’s phone gets every change at its next sync.'],
    to: '/households',
    cta: 'Open Households',
  },
  {
    q: 'A phone is lost, or a collector leaves',
    steps: ['Go to Collectors. For a lost phone, press “Sign their phone out”. Records still on the phone send after they sign in again.', 'For someone leaving, press “Switch off”. They can’t sign in, and everything they recorded stays.', 'Move their households to another collector from each household’s page.'],
    to: '/collectors',
    cta: 'Open Collectors',
  },
  {
    q: 'Share results with AEPB',
    steps: ['Open Pilot report for the totals over any dates, ready to print or save as PDF.', 'Collections and the Overview scorecards download as CSV files that open in Excel.', 'Every number comes from real scans on the server.'],
    to: '/pilot-report',
    cta: 'Open Pilot report',
  },
]

const terms: { term: string; meaning: string; dot?: string }[] = [
  { term: 'Collected', meaning: 'Scanned by the collector at the bin, within 50 m of where it was registered.', dot: 'bg-good' },
  { term: 'Still to do', meaning: 'Due today and not scanned yet.', dot: 'bg-idle' },
  { term: 'Missed', meaning: 'Due on a day and not scanned by midnight.', dot: 'bg-bad' },
  { term: 'GPS unverified', meaning: 'Scanned, but more than 50 m from the bin, or the phone had no GPS fix. It still counts as collected, marked so you can check.', dot: 'bg-warn' },
  { term: 'Couldn’t collect', meaning: 'The collector was there but couldn’t empty the bin, and chose a reason in the app.' },
  { term: 'Round', meaning: 'The households one collector looks after.' },
  { term: 'Area', meaning: 'A pilot area you drew on the map. Households inside it are grouped under its name.' },
  { term: 'Waiting on phone', meaning: 'Records the collector made offline that haven’t reached the server yet. They send when the phone has network.' },
]

const shortcuts: [string, string][] = [
  ['Enter', 'Search households from the top bar'],
  ['Esc', 'Close a dialog or menu'],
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
            {!shown.length && <li className="rounded-2xl bg-sunken p-4 text-[13px] text-ink-2">No guide matches that. To find a household, use the search in the top bar.</li>}
          </ul>
        </Card>

        <div className="flex min-w-0 flex-col gap-6 lg:col-span-4">
          <Card className="p-5">
            <CardHeader title={<span className="inline-flex items-center gap-2"><MessageCircle className="size-[18px] text-brand" />Contact support</span>} />
            <p className="mt-3 text-[13px] text-ink-2">For problems with SWAS, or to ask for a change, contact the Urbanice Firm Ltd. project team.</p>
            <p className="mt-3 text-[12px] text-ink-2">Say which page you were on, the household address or collector ID, and what you expected to happen. A screenshot helps.</p>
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
