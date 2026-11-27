import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router'
import './index.css'
import { AppShell } from './layout/AppShell'
import { Login } from './pages/Login'
import { RequireAuth } from './auth/RequireAuth'
import { Overview } from './pages/Overview'
import { Help } from './pages/Help'
import { Households, HouseholdPage } from './pilot/pages/Households'
import { Collections } from './pilot/pages/Collections'
import { PilotCollectors } from './pilot/pages/Collectors'
import { PilotReports, PilotReportPage } from './pilot/pages/Reports'
import { PilotQr, QrLabelPage } from './pilot/pages/QrLabels'
import { PilotAreas } from './pilot/pages/Areas'
import { PilotSummary } from './pilot/pages/Summary'
import { Account } from './pilot/pages/Account'
import { LiveMapPage } from './pages/LiveMapPage'
import { CollectorProfile } from './pilot/pages/CollectorProfile'
import { Residents } from './pilot/pages/Residents'
import { Schedules } from './pilot/pages/Schedules'
import { Team } from './pilot/pages/Team'
import { AuditLog } from './pilot/pages/AuditLog'
import { ReviewQueue } from './pilot/pages/ReviewQueue'
import { Contractors, ContractorPage } from './pilot/pages/Contractors'
import { SetPassword } from './pages/SetPassword'

/* Old addresses (the separate pilot pages, and links already stored in notifications) open the new pages */
function Moved({ to }: { to: string }) {
  const p = useParams()
  return <Navigate to={to.replace(/:(\w+)/g, (_, k: string) => p[k] ?? '')} replace />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route path="set-password" element={<SetPassword />} />
        <Route path="signed-out" element={<Navigate to="/login?out=1" replace />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            {/* One dashboard: every page reads real data from the SWAS server */}
            <Route index element={<Overview />} />
            <Route path="live-map" element={<LiveMapPage />} />
            <Route path="households" element={<Households />} />
            <Route path="households/:id" element={<HouseholdPage />} />
            <Route path="collections" element={<Collections />} />
            <Route path="collectors" element={<PilotCollectors />} />
            <Route path="collectors/:id" element={<CollectorProfile />} />
            <Route path="reports" element={<PilotReports />} />
            <Route path="reports/:id" element={<PilotReportPage />} />
            <Route path="qr-codes" element={<PilotQr />} />
            <Route path="qr-codes/:code" element={<QrLabelPage />} />
            <Route path="areas" element={<PilotAreas />} />
            <Route path="pilot-report" element={<PilotSummary />} />
            <Route path="users" element={<Residents />} />
            <Route path="schedules" element={<Schedules />} />
            <Route path="team" element={<Team />} />
            <Route path="audit" element={<AuditLog />} />
            <Route path="review" element={<ReviewQueue />} />
            <Route path="contractors" element={<Contractors />} />
            <Route path="contractors/:id" element={<ContractorPage />} />
            <Route path="account" element={<Account />} />
            <Route path="help" element={<Help />} />

            {/* Moved */}
            <Route path="pilot" element={<Moved to="/" />} />
            <Route path="pilot/households" element={<Moved to="/households" />} />
            <Route path="pilot/households/:id" element={<Moved to="/households/:id" />} />
            <Route path="pilot/collections" element={<Moved to="/collections" />} />
            <Route path="pilot/collectors" element={<Moved to="/collectors" />} />
            <Route path="pilot/reports" element={<Moved to="/reports" />} />
            <Route path="pilot/reports/:id" element={<Moved to="/reports/:id" />} />
            <Route path="pilot/qr" element={<Moved to="/qr-codes" />} />
            <Route path="pilot/areas" element={<Moved to="/areas" />} />
            <Route path="pilot/summary" element={<Moved to="/pilot-report" />} />
            <Route path="bins" element={<Moved to="/households" />} />
            <Route path="settings" element={<Moved to="/account" />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
