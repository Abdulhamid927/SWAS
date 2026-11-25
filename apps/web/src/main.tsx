import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import './index.css'
import { AppShell } from './layout/AppShell'
import { Login } from './pages/Login'
import { RequireAuth } from './auth/RequireAuth'
import { Overview } from './pages/Overview'
import { Collectors } from './pages/Collectors'
import { NewCollector } from './pages/NewCollector'
import { CollectorProfile } from './pages/CollectorProfile'
import { BinDetail } from './pages/BinDetail'
import { Bins } from './pages/Bins'
import { Users } from './pages/Users'
import { QrCodes } from './pages/QrCodes'
import { QrDetail } from './pages/QrDetail'
import { Reports } from './pages/Reports'
import { LiveMapPage } from './pages/LiveMapPage'
import { Review } from './pages/Review'
import { ReportDetail } from './pages/ReportDetail'
import { UserDetail } from './pages/UserDetail'
import { Schedules } from './pages/Schedules'
import { Contractors, ContractorDetail } from './pages/Contractors'
import { Audit } from './pages/Audit'
import { Settings } from './pages/Settings'
import { Help } from './pages/Help'
import { useMode } from './pilot/mode'
import { PilotOverview } from './pilot/pages/PilotOverview'
import { Households, HouseholdPage } from './pilot/pages/Households'
import { Collections } from './pilot/pages/Collections'
import { PilotCollectors } from './pilot/pages/Collectors'
import { PilotReports, PilotReportPage } from './pilot/pages/Reports'
import { PilotQr } from './pilot/pages/QrLabels'
import { PilotAreas } from './pilot/pages/Areas'
import { PilotSummary } from './pilot/pages/Summary'
import { Account } from './pilot/pages/Account'

/* Home: the pilot overview in Pilot mode, the sample city overview in Full demo */
function Home() {
  return useMode() === 'pilot' ? <Navigate to="/pilot" replace /> : <Overview />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="login" element={<Login />} />
        <Route path="signed-out" element={<Navigate to="/login?out=1" replace />} />
        <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          {/* Pilot: real field data from the SWAS server */}
          <Route path="pilot" element={<PilotOverview />} />
          <Route path="pilot/households" element={<Households />} />
          <Route path="pilot/households/:id" element={<HouseholdPage />} />
          <Route path="pilot/collections" element={<Collections />} />
          <Route path="pilot/collectors" element={<PilotCollectors />} />
          <Route path="pilot/reports" element={<PilotReports />} />
          <Route path="pilot/reports/:id" element={<PilotReportPage />} />
          <Route path="pilot/qr" element={<PilotQr />} />
          <Route path="pilot/areas" element={<PilotAreas />} />
          <Route path="pilot/summary" element={<PilotSummary />} />
          <Route path="account" element={<Account />} />
          {/* Full demo: the sample city */}
          <Route path="bins" element={<Bins />} />
          <Route path="bins/:id" element={<BinDetail />} />
          <Route path="qr-codes" element={<QrCodes />} />
          <Route path="qr-codes/:code" element={<QrDetail />} />
          <Route path="collectors" element={<Collectors />} />
          <Route path="collectors/new" element={<NewCollector />} />
          <Route path="collectors/:id" element={<CollectorProfile />} />
          <Route path="users" element={<Users />} />
          <Route path="users/:id" element={<UserDetail />} />
          <Route path="reports" element={<Reports />} />
          <Route path="review" element={<Review />} />
          <Route path="live-map" element={<LiveMapPage />} />
          <Route path="reports/:id" element={<ReportDetail />} />
          <Route path="schedules" element={<Schedules />} />
          <Route path="contractors" element={<Contractors />} />
          <Route path="contractors/:id" element={<ContractorDetail />} />
          <Route path="audit" element={<Audit />} />
          <Route path="settings" element={<Settings />} />
          <Route path="help" element={<Help />} />
        </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)
