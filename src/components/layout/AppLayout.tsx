import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../shared/Sidebar/Sidebar';
import Header from '../shared/Header/Header';

const PAGE_TITLES: Record<string, string> = {
  '/admin/dashboard': 'Dashboard',
  '/staff/dashboard': 'Dashboard',
  '/reservations': 'Reservation Management',
  '/tables': 'Table Monitoring',
  '/billing': 'Billing & Payment',
  '/customers': 'Customer Management',
  '/admin/users': 'User Management',
  '/admin/reports': 'Reports',
  '/admin/settings': 'Settings',
};

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const pageTitle = PAGE_TITLES[location.pathname] ?? 'GastroHub';

  const sidebarWidth = collapsed ? 72 : 260;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <Header sidebarCollapsed={collapsed} pageTitle={pageTitle} />
      <main
        style={{ marginLeft: sidebarWidth, paddingTop: 64 }}
        className="transition-all duration-300 min-h-screen"
      >
        <div className="p-6 fade-in">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
