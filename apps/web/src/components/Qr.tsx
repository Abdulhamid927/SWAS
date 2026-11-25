import { useEffect, useMemo, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { qrPayload, binForQr, getQr, zoneName } from '../data/binStore'

/* ------------------------------------------------------------------
   QR drawing + the printed label.
   The QR matrix is built locally (no network), and drawn as one SVG
   path so it stays sharp at any print size.
------------------------------------------------------------------- */

export function QrSvg({ code, size = 120, className }: { code: string; size?: number | string; className?: string }) {
  const { d, n } = useMemo(() => {
    // Level M: survives ~15% damage (scratches, dirt on an outdoor bin)
    const qr = QRCode.create(qrPayload(code), { errorCorrectionLevel: 'M' })
    const n = qr.modules.size
    let d = ''
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`
    return { d, n }
  }, [code])
  const q = 2 // quiet zone, in modules
  return (
    <svg viewBox={`${-q} ${-q} ${n + q * 2} ${n + q * 2}`} width={size} height={size} className={className} role="img" aria-label={`QR code ${code}`} shapeRendering="crispEdges">
      <rect x={-q} y={-q} width={n + q * 2} height={n + q * 2} fill="#fff" />
      <path d={d} fill="#121714" />
    </svg>
  )
}

/* One label. Same layout every time it is printed, so reprints match. */
export function QrLabel({ code }: { code: string }) {
  const bin = binForQr(code)
  const rec = getQr(code)
  return (
    <div className="swas-label">
      <div className="swas-label-head">
        <svg viewBox="0 0 32 32" width="16" height="16" aria-hidden>
          <rect width="32" height="32" rx="10" fill="#063B19" />
          <path d="M9 19.5c0-5 4-9 9.5-9.5-.5 5.5-4.5 9.5-9.5 9.5Z" fill="#fff" />
          <circle cx="21.5" cy="21.5" r="3" fill="#D34E15" />
        </svg>
        <span>SWAS · AEPB Abuja</span>
      </div>
      <QrSvg code={code} size="40mm" />
      <div className="swas-label-code">{code}</div>
      <div className="swas-label-prop">{bin ? bin.property : 'Not yet assigned'}</div>
      <div className="swas-label-meta">{bin ? `${bin.id} · ${zoneName(bin.zoneId)}` : rec?.batch}</div>
      <div className="swas-label-foot">Scan with the SWAS Collector app</div>
    </div>
  )
}

/* Print sheet: A4, 3 × 4 labels per page. Rendered only while printing. */
export function PrintSheet({ codes, onDone }: { codes: string[] | null; onDone: (printed: string[]) => void }) {
  useEffect(() => {
    if (!codes?.length) return
    // Let the sheet render, then open the browser's print dialog
    const t = setTimeout(() => {
      window.print()
      onDone(codes)
    }, 150)
    return () => clearTimeout(t)
  }, [codes]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!codes?.length) return null
  return createPortal(
    <div className="swas-print" aria-hidden>
      {codes.map((c) => (
        <QrLabel key={c} code={c} />
      ))}
    </div>,
    document.body,
  )
}

/* On-screen preview frame around a label */
export function LabelPreview({ code, children }: { code: string; children?: ReactNode }) {
  return (
    <div className="swas-label-preview">
      <QrLabel code={code} />
      {children}
    </div>
  )
}
