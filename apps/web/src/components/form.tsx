import type { ReactNode } from 'react'

export const inputCls =
  'h-11 w-full rounded-2xl border border-line bg-surface px-4 text-[14px] outline-none transition-colors placeholder:text-ink-3 focus:border-brand focus:ring-2 focus:ring-brand/15'

/* Labelled form field with an optional hint and error line */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | false; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-ink">{label}</span>
        {hint && <span className="text-[12px] text-ink-3">{hint}</span>}
      </span>
      {children}
      {error && <span className="text-[12px] font-medium text-bad">{error}</span>}
    </label>
  )
}

/* Rounded pill dropdown used in list-page filter bars */
export const pillSelectCls =
  'h-10 min-w-0 rounded-full border border-transparent bg-sunken pr-9 max-sm:flex-1 max-sm:basis-[40%] pl-4 text-[13px] font-medium text-ink outline-none transition-colors hover:bg-[#eceee9] focus:border-brand/30 focus:bg-surface appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%23545c57%27 stroke-width=%272%27 stroke-linecap=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px] bg-[right_12px_center] bg-no-repeat'
