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
  household: { address: string; district: string | null; accessNote: string | null }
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
