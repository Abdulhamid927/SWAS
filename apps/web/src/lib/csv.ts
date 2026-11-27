/* Build a CSV file in the browser and download it (Excel opens these).
   A byte-order mark keeps names like "Ọmọ" readable in Excel. */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  // A text cell starting with = + - @ (or a tab/return) would make Excel run it as a formula:
  // prefix it with ' so it stays plain text
  const esc = (v: string | number | null | undefined) => {
    let t = String(v ?? '')
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`
    return `"${t.replace(/"/g, '""')}"`
  }
  const text = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** e.g. "2026-11-23" for file names */
export const stamp = () => new Date().toISOString().slice(0, 10)
