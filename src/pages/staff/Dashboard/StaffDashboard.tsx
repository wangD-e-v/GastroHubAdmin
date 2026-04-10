import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';
import { db } from '../../../firebase/config';
import { Reservation, RestaurantTable, Bill } from '../../../types';
import { formatCurrency, formatTimestamp, formatTime, todayString } from '../../../utils/helpers';
import LoadingSpinner from '../../../components/shared/LoadingSpinner/LoadingSpinner';
import StatusBadge from '../../../components/shared/StatusBadge/StatusBadge';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';

export default function StaffDashboard() {
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [todayReservations, setTodayReservations] = useState<Reservation[]>([]);
  const [recentBills, setRecentBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const today = todayString();

    const unsubTables = onSnapshot(collection(db, 'tables'), (snap) => {
      setTables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RestaurantTable)));
    });

    const unsubRes = onSnapshot(
      query(collection(db, 'reservations'), where('date', '==', today)),
      (snap) => {
        setTodayReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation)));
        setLoading(false);
      }
    );

    const unsubBills = onSnapshot(
      query(collection(db, 'billing'), orderBy('createdAt', 'desc'), limit(5)),
      (snap) => {
        setRecentBills(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Bill)));
      }
    );

    return () => { unsubTables(); unsubRes(); unsubBills(); };
  }, []);

  const available = tables.filter((t) => t.status === 'available' && t.isActive).length;
  const occupied = tables.filter((t) => t.status === 'occupied').length;
  const reserved = tables.filter((t) => t.status === 'reserved').length;

  if (loading) return <LoadingSpinner message="Loading dashboard..." />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-bold text-gray-800 dark:text-white">
          Good day, {userProfile?.displayName?.split(' ')[0] ?? 'Staff'}
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Here's your activity summary for today.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Today's Reservations", value: todayReservations.length, color: 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' },
          { label: 'Available Tables', value: available, color: 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400' },
          { label: 'Reserved Tables', value: reserved, color: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400' },
          { label: 'Occupied Tables', value: occupied, color: 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400' },
        ].map((s) => (
          <div key={s.label} className="bg-white dark:bg-gray-800 rounded-2xl p-5 border border-gray-100 dark:border-gray-700 shadow-sm">
            <div className={`inline-flex items-center justify-center w-10 h-10 rounded-xl mb-3 ${s.color}`}>
              <span className="font-bold text-lg">{s.value}</span>
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white">{s.value}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Today's Reservations */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-800 dark:text-white">Today's Reservations</h3>
            <button onClick={() => navigate('/reservations')} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">View all</button>
          </div>
          {todayReservations.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">No reservations today.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {todayReservations.slice(0, 5).map((r) => (
                <li key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{r.customerName}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{formatTime(r.time)} · Party of {r.partySize}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Recent Billing */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-800 dark:text-white">Recent Billing</h3>
            <button onClick={() => navigate('/billing')} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">View all</button>
          </div>
          {recentBills.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500 py-6 text-center">No billing records yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700">
              {recentBills.map((b) => (
                <li key={b.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{b.customerName}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{formatTimestamp(b.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold">{formatCurrency(b.totalAmount)}</p>
                    <StatusBadge status={b.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5">
        <h3 className="font-semibold text-gray-800 dark:text-white mb-4">Quick Actions</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { label: 'Create Reservation', path: '/reservations', color: 'bg-blue-600 hover:bg-blue-700 text-white' },
            { label: 'Update Table Status', path: '/tables', color: 'bg-green-600 hover:bg-green-700 text-white' },
            { label: 'Open Billing', path: '/billing', color: 'bg-orange-600 hover:bg-orange-700 text-white' },
          ].map((a) => (
            <button
              key={a.path}
              onClick={() => navigate(a.path)}
              className={`py-3 px-4 rounded-xl font-semibold text-sm transition-colors shadow-sm ${a.color}`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
