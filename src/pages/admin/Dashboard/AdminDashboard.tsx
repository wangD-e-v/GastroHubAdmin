import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';
import { db } from '../../../firebase/config';
import { Reservation, RestaurantTable, Bill } from '../../../types';
import { formatCurrency, formatTimestamp, todayString, formatTime } from '../../../utils/helpers';
import LoadingSpinner from '../../../components/shared/LoadingSpinner/LoadingSpinner';
import StatusBadge from '../../../components/shared/StatusBadge/StatusBadge';
import { useNavigate } from 'react-router-dom';

interface StatCardProps {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  color: string;
  onClick?: () => void;
}

function StatCard({ label, value, icon, color, onClick }: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={`bg-white dark:bg-gray-800 rounded-2xl p-5 border border-gray-100 dark:border-gray-700 shadow-sm flex items-center gap-4 ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
    >
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900 dark:text-white">{value}</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [todayReservations, setTodayReservations] = useState<Reservation[]>([]);
  const [upcomingReservations, setUpcomingReservations] = useState<Reservation[]>([]);
  const [recentBills, setRecentBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const today = todayString();

    const unsubTables = onSnapshot(collection(db, 'tables'), (snap) => {
      setTables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RestaurantTable)));
    });

    const unsubTodayRes = onSnapshot(
      query(collection(db, 'reservations'), where('date', '==', today)),
      (snap) => {
        setTodayReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation)));
        setLoading(false);
      }
    );

    const unsubUpcoming = onSnapshot(
      query(collection(db, 'reservations'), where('date', '>=', today), where('status', 'in', ['pending', 'confirmed']), orderBy('date'), orderBy('time'), limit(5)),
      (snap) => {
        setUpcomingReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation)));
      }
    );

    const unsubBills = onSnapshot(
      query(collection(db, 'billing'), orderBy('createdAt', 'desc'), limit(8)),
      (snap) => {
        setRecentBills(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Bill)));
      }
    );

    return () => { unsubTables(); unsubTodayRes(); unsubUpcoming(); unsubBills(); };
  }, []);

  const available = tables.filter((t) => t.status === 'available' && t.isActive).length;
  const occupied = tables.filter((t) => t.status === 'occupied').length;
  const reserved = tables.filter((t) => t.status === 'reserved').length;

  if (loading) return <LoadingSpinner message="Loading dashboard..." />;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold text-gray-800 dark:text-white">Good day, Admin</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Here's what's happening at the restaurant today.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Reservations Today"
          value={todayReservations.length}
          color="bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
          onClick={() => navigate('/reservations')}
          icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>}
        />
        <StatCard
          label="Available Tables"
          value={available}
          color="bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400"
          onClick={() => navigate('/tables')}
          icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>}
        />
        <StatCard
          label="Occupied Tables"
          value={occupied}
          color="bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400"
          onClick={() => navigate('/tables')}
          icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>}
        />
        <StatCard
          label="Reserved Tables"
          value={reserved}
          color="bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400"
          onClick={() => navigate('/tables')}
          icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Upcoming Reservations */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-800 dark:text-white">Upcoming Reservations</h3>
            <button onClick={() => navigate('/reservations')} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">View all</button>
          </div>
          {upcomingReservations.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">No upcoming reservations.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {upcomingReservations.map((r) => (
                <li key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{r.customerName}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{r.date} · {formatTime(r.time)} · Party of {r.partySize}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-800 dark:text-white">Recent Transactions</h3>
            <button onClick={() => navigate('/billing')} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">View all</button>
          </div>
          {recentBills.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">No billing records yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {recentBills.map((b) => (
                <li key={b.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">{b.customerName}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{formatTimestamp(b.createdAt)} · {b.paymentMethod}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-gray-900 dark:text-white">{formatCurrency(b.totalAmount)}</p>
                    <StatusBadge status={b.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Quick Nav */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5">
        <h3 className="font-semibold text-gray-800 dark:text-white mb-4">Quick Navigation</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Reservations', path: '/reservations', color: 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400', icon: '📅' },
            { label: 'Tables', path: '/tables', color: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400', icon: '🪑' },
            { label: 'Billing', path: '/billing', color: 'bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400', icon: '💳' },
            { label: 'Customers', path: '/customers', color: 'bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400', icon: '👥' },
            { label: 'Users', path: '/admin/users', color: 'bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400', icon: '👤' },
            { label: 'Reports', path: '/admin/reports', color: 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400', icon: '📊' },
          ].map((item) => (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center gap-2 p-4 rounded-xl font-medium text-sm hover:shadow-md transition-shadow ${item.color}`}
            >
              <span className="text-2xl">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
