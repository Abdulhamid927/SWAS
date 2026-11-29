/** The admin sign-in's greeting, by the hour on this computer (0-23) */
export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning.'
  if (hour >= 12 && hour < 17) return 'Good afternoon.'
  return 'Good evening.'
}
