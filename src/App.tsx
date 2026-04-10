import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import ToastContainer from './components/shared/Toast/Toast';
import ProtectedRoute from './components/layout/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';

// Pages
import LoginPage from './pages/Login/LoginPage';
import AdminDashboard from './pages/admin/Dashboard/AdminDashboard';
import StaffDashboard from './pages/staff/Dashboard/StaffDashboard';
import UserManagement from './pages/admin/UserManagement/UserManagement';
import Reports from './pages/admin/Reports/Reports';
import SettingsPage from './pages/admin/Settings/Settings';
import ReservationManagement from './pages/Reservations/ReservationManagement';
import TableMonitoring from './pages/Tables/TableMonitoring';
import BillingPayment from './pages/Billing/BillingPayment';
import CustomerManagement from './pages/Customers/CustomerManagement';

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <ToastContainer />
            <Routes>
              {/* Public */}
              <Route path="/login" element={<LoginPage />} />

              {/* Protected — Admin & Staff */}
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  {/* Admin-only routes */}
                  <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
                    <Route path="/admin/dashboard" element={<AdminDashboard />} />
                    <Route path="/admin/users" element={<UserManagement />} />
                    <Route path="/admin/reports" element={<Reports />} />
                    <Route path="/admin/settings" element={<SettingsPage />} />
                  </Route>

                  {/* Staff-only routes */}
                  <Route element={<ProtectedRoute allowedRoles={['staff']} />}>
                    <Route path="/staff/dashboard" element={<StaffDashboard />} />
                  </Route>

                  {/* Shared routes */}
                  <Route path="/reservations" element={<ReservationManagement />} />
                  <Route path="/tables" element={<TableMonitoring />} />
                  <Route path="/billing" element={<BillingPayment />} />
                  <Route path="/customers" element={<CustomerManagement />} />
                </Route>
              </Route>

              {/* Default redirect */}
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
