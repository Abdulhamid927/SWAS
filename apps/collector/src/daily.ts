/* The once-a-day pages: the first time a collector opens the app each day (Abuja time)
   they see two short pages before the app or the log-in page. These are the rules. */

/** Phone key holding the Abuja date the daily pages were last seen (YYYY-MM-DD) */
export const DAILY_KEY = 'swas.dailySeen'

export function greeting(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

/** The hour now in Abuja (0–23) */
export function abujaHour(d = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', hourCycle: 'h23' }).format(d))
}

export function firstName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const rest = words[0] && /^(mr|mrs|ms|dr)\.?$/i.test(words[0]) ? words.slice(1) : words
  // Same as the home screen: skip "Demo"/"Collector" in sample account names
  return rest.find((w) => !/^demo$|^collector$/i.test(w)) ?? rest[0] ?? ''
}

export function dayLine(total: number, done: number): string {
  if (total <= 0) return 'No pickups on your round today'
  return `${total} ${total === 1 ? 'stop' : 'stops'} today · ${done} done`
}

export type Reminder = { title: string; text: string }
export const REMINDERS: Reminder[] = [
  { title: 'Scan every bin', text: 'Even when it’s empty. That’s your proof you came.' },
  { title: 'Damaged label? Report it', text: 'Open the bin’s page and tell the office. A new label comes on your round.' },
  { title: 'Wear your vest', text: 'So residents know you’re SWAS when you come to the gate.' },
  { title: 'No network? Keep going', text: 'Pickups wait on your phone and send by themselves later.' },
]

/** One reminder per day, taking turns by day of the year */
export function reminderFor(date: string): Reminder {
  const [y, m, d] = date.split('-').map(Number)
  const day = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000)
  return REMINDERS[day % REMINDERS.length]
}

/** Show the daily pages unless they were seen today. Storage that can't be read counts as seen (never loop). */
export function shouldShowDaily(read: () => string | null, today: string): boolean {
  try {
    return read() !== today
  } catch {
    return false
  }
}

export function readDailySeen(): string | null {
  return localStorage.getItem(DAILY_KEY)
}

export function markDailySeen(today: string): void {
  try {
    localStorage.setItem(DAILY_KEY, today)
  } catch {
    /* storage blocked: shouldShowDaily already treats this as seen */
  }
}
