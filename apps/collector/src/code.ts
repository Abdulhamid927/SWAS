/* The sign-in code box. Pure, so it can be tested.
   The input has no maxLength: a phone pasting "Subject: 123456 is your SWAS sign-in code"
   would otherwise cut it to "Subject" and lose the digits. */

/** The first 6 digits in whatever was typed or pasted */
export function codeFrom(text: string): string {
  return text.replace(/\D/g, '').slice(0, 6)
}
