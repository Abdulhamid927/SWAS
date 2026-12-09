/* Sign up starts with one choice (a household or a resident on an estate), then three short steps:
   1 about you, 2 your home, 3 your bins and consent.
   Each step's button only works once that step (and the ones before it) is filled in. */

export const CONSENT = 'I agree that SWAS may keep my name, phone, email and address to run waste collection at my home. I can ask for them to be removed at any time.'

export type Part = 1 | 2 | 3

/** A household: the owner; everyone there shares the bins. A resident: one person on an estate that shares one address, with their own bin. */
export type Kind = 'household' | 'resident'

/** What the checks need to know about the form */
export interface SignUpFields {
  /** Not chosen yet: null */
  kind: Kind | null
  /** A resident's house or flat on the estate */
  unit: string
  name: string
  email: string
  phone: string
  address: string
  /** A pin has been placed on the map */
  pin: boolean
  /** How many bins are listed */
  bins: number
  consent: boolean
}

const okEmail = (e: string) => /^\S+@\S+\.\S+$/.test(e.trim())

export function partReady(part: Part, f: SignUpFields): boolean {
  if (!f.kind) return false
  const you = f.name.trim().length >= 2 && okEmail(f.email) && f.phone.replace(/\D/g, '').length >= 7
  if (part === 1) return you
  const home = you && f.address.trim().length >= 3 && f.pin && (f.kind !== 'resident' || f.unit.trim().length >= 1)
  if (part === 2) return home
  return home && f.bins >= 1 && f.consent
}
