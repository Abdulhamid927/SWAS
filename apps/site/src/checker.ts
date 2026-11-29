// "Days since the pickup": a resident has 7 days to say a recorded pickup didn't happen.
export const WINDOW_DAYS = 7

export function verdict(days: number) {
  const ok = days <= WINDOW_DAYS
  const left = WINDOW_DAYS - days
  const tap = 'Open the pickup and tap “This didn’t happen”.'
  return {
    ok,
    unit: days === 1 ? 'day' : 'days',
    title: ok ? 'Yes, you can still disagree.' : 'Too late to disagree.',
    text: ok
      ? (left === 0 ? 'Today is your last day. ' : `You have ${left} ${left === 1 ? 'day' : 'days'} left. `) + tap
      : 'The 7 days have passed, so the record stands. You can still send the office a message if something is wrong.',
  }
}
