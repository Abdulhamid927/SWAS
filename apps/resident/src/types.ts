/* The shapes the residents' API sends back (see apps/api/src/controllers/resident.controller.ts). Types only. */
export interface PickupDay {
  date: string
  status: 'collected' | 'missed' | 'not_collected' | 'pending'
  scanId: string | null
  at: string | null
  reason: string | null
  canDispute: boolean
  canReportMissed: boolean
  disputed: boolean
  missedReported: boolean
}

export interface HomeBin {
  id: string
  code: string
  wasteType: string
  size: string
  label: 'Waiting to print' | 'On the way' | 'On the bin' | 'On the gate or wall' | 'No label yet'
}

export interface Me {
  resident: { name: string; email: string; firstName: string }
  /** kind: a household owner (has Units) or a resident on an estate (has their house or flat in unit) */
  household: { kind: 'household' | 'resident'; unit: string | null; address: string; district: string | null; accessNote: string | null }
  collector: string
  bins: HomeBin[]
  nextPickup: { date: string; collectedAt: string | null } | null
  month: { done: number; due: number }
  recent: PickupDay[]
}

export type ReportStatus = 'open' | 'in_progress' | 'resolved'

export interface MyReport {
  id: string
  kind: string
  kindWords: string
  note: string | null
  status: ReportStatus
  reported_at: string
  resolution: string | null
  missed_date: string | null
  scan_date: string | null
  photos: string[]
  replies: { at: string; body: string }[]
}

/** GET /res/track: the collector's trip to this house today (see apps/api/src/tracking.ts) */
export interface Track {
  state: 'not_today' | 'not_started' | 'on_the_way' | 'nearly' | 'collected' | 'not_collected'
  nextDate: string | null
  home: [number, number]
  /** Only while the collector is on the way to this house today */
  collector: { lat: number; lng: number; at: string } | null
  distanceM: number | null
  etaMin: number | null
  stopsBefore: number | null
  scannedAt: string | null
  /** "Bin label scanned 4 m from your gate" */
  scannedM: number | null
  reason: string | null
  collectorName: string
  firstName: string | null
  round: { done: number; total: number; startedAt: string | null } | null
  notify: boolean
  rating: number | null
  refreshSec: number
}
