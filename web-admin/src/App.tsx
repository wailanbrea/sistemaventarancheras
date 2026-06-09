import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireAdmin } from './auth/RequireAdmin'
import { AuthProvider } from './auth/AuthProvider'
import { AppShell } from './layout/AppShell'
import { ClientDetailPage } from './pages/ClientDetail'
import { ClientsPage } from './pages/Clients'
import { Dashboard } from './pages/Dashboard'
import { DeliveriesPage } from './pages/Deliveries'
import { LoginPage } from './pages/Login'
import { OrderDetailPage } from './pages/OrderDetail'
import { OrdersPage } from './pages/Orders'
import { InvoicesPage } from './pages/Invoices'
import { InvoiceDetailPage } from './pages/InvoiceDetail'
import { ReceivableDetailPage } from './pages/ReceivableDetail'
import { ReceivablesPage } from './pages/Receivables'
import { ProductsPage } from './pages/Products'
import { PdfHealthPage } from './pages/PdfHealth'
import { RouteDetailPage } from './pages/RouteDetail'
import { RoutesPage } from './pages/Routes'
import { SettingsPage } from './pages/Settings'
import { UsersPage } from './pages/Users'
import { VendorLocationsMapPage, VendorLocationsPage } from './pages/VendorLocations'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireAdmin />}>
            <Route element={<AppShell />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/:id" element={<OrderDetailPage />} />
              <Route path="/deliveries" element={<DeliveriesPage />} />
              <Route path="/invoices" element={<InvoicesPage />} />
              <Route path="/invoices/:id" element={<InvoiceDetailPage />} />
              <Route path="/clients" element={<ClientsPage />} />
              <Route path="/clients/:id" element={<ClientDetailPage />} />
              <Route path="/receivables" element={<ReceivablesPage />} />
              <Route path="/receivables/:id" element={<ReceivableDetailPage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/vendor-locations" element={<VendorLocationsPage />} />
              <Route path="/vendor-locations/map" element={<VendorLocationsMapPage />} />
              <Route path="/routes" element={<RoutesPage />} />
              <Route path="/routes/:id" element={<RouteDetailPage />} />
              <Route path="/users" element={<UsersPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/health/pdf" element={<PdfHealthPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
