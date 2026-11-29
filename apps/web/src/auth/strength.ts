/* How many of the four bars under "New password" light up. Length is what counts:
   10 characters is the minimum the server accepts, and a short sentence fills all four. */
export function strength(pw: string): 0 | 1 | 2 | 3 | 4 {
  const n = pw.length
  if (n >= 18) return 4
  if (n >= 14) return 3
  if (n >= 10) return 2
  return n ? 1 : 0
}
