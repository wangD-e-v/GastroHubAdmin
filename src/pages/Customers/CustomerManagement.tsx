import { useEffect, useState } from 'react';
import { collection, onSnapshot, updateDoc, doc, query, where, orderBy } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Customer, CustomerStatus, Reservation } from '../../types';
import StatusBadge from '../../components/shared/StatusBadge/StatusBadge';
import ConfirmDialog from '../../components/shared/ConfirmDialog/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { formatTimestamp, formatTime } from '../../utils/helpers';

export default function CustomerManagement() {
  const { userProfile } = useAuth();
  const { addToast } = useToast();
  const isAdmin = userProfile?.role === 'admin';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CustomerStatus>('all');

  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerReservations, setCustomerReservations] = useState<Reservation[]>([]);

  const [confirmAction, setConfirmAction] = useState<{ customer: Customer; action: CustomerStatus } | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'customers'), (snap) => {
      setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Customer)));
      setLoading(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!selectedCustomer) return;
    const unsub = onSnapshot(
      query(collection(db, 'reservations'), where('customerId', '==', selectedCustomer.id), orderBy('date', 'desc')),
      (snap) => setCustomerReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation)))
    );
    return unsub;
  }, [selectedCustomer?.id]);

  const filtered = customers.filter((c) => {
    const q = search.toLowerCase();
    const matchSearch = !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || c.accountStatus === statusFilter;
    return matchSearch && matchStatus;
  });

  async function handleStatusChange(customer: Customer, newStatus: CustomerStatus) {
    try {
      await updateDoc(doc(db, 'customers', customer.id), { accountStatus: newStatus });
      addToast(`Account ${newStatus}.`, 'success');
      if (selectedCustomer?.id === customer.id) setSelectedCustomer({ ...customer, accountStatus: newStatus });
    } catch { addToast('Failed to update account status.', 'error'); }
    setConfirmAction(null);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap">
        <input type="search" placeholder="Search by name or email..." value={search} onChange={(e) => setSearch(e.target.value)}
          className="w-72 px-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | CustomerStatus)}
          className="border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500">
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="restricted">Restricted</option>
          <option value="deactivated">Deactivated</option>
        </select>
        <span className="text-sm text-gray-500 dark:text-gray-400">{filtered.length} customers</span>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-gray-200 border-t-primary-600 rounded-full animate-spin" /></div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-700">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr>
                {['Customer', 'Email', 'Contact', 'Status', 'Joined', 'Actions'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={6} className="py-12 text-center text-sm text-gray-400">No customers found.</td></tr>
              ) : filtered.map((c) => (
                <tr key={c.id} onClick={() => setSelectedCustomer(c)} className="hover:bg-gray-50 dark:hover:bg-gray-800/60 cursor-pointer transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                        {c.fullName.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-medium text-gray-800 dark:text-gray-200">{c.fullName}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{c.email}</td>
                  <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{c.contactNumber}</td>
                  <td className="px-4 py-3"><StatusBadge status={c.accountStatus} /></td>
                  <td className="px-4 py-3 text-xs text-gray-500">{formatTimestamp(c.createdAt)}</td>
                  <td className="px-4 py-3">
                    {isAdmin && (
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        {c.accountStatus !== 'restricted' && (
                          <button onClick={() => setConfirmAction({ customer: c, action: 'restricted' })}
                            className="px-2 py-1 text-xs text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-900/20 rounded-lg transition-colors">Restrict</button>
                        )}
                        {c.accountStatus !== 'active' && (
                          <button onClick={() => setConfirmAction({ customer: c, action: 'active' })}
                            className="px-2 py-1 text-xs text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded-lg transition-colors">Activate</button>
                        )}
                        {c.accountStatus !== 'deactivated' && (
                          <button onClick={() => setConfirmAction({ customer: c, action: 'deactivated' })}
                            className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors">Deactivate</button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Customer Profile Panel */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setSelectedCustomer(null)} />
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg p-6 fade-in overflow-y-auto max-h-[90vh]">
            <div className="flex items-start justify-between mb-5">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-gradient-to-br from-primary-400 to-primary-600 flex items-center justify-center text-white text-xl font-bold shadow">
                  {selectedCustomer.fullName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">{selectedCustomer.fullName}</h3>
                  <p className="text-sm text-gray-500">{selectedCustomer.email}</p>
                  <StatusBadge status={selectedCustomer.accountStatus} size="md" />
                </div>
              </div>
              <button onClick={() => setSelectedCustomer(null)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm mb-5">
              <div><p className="text-gray-500">Contact</p><p className="font-medium text-gray-800 dark:text-gray-200">{selectedCustomer.contactNumber}</p></div>
              <div><p className="text-gray-500">Member Since</p><p className="font-medium text-gray-800 dark:text-gray-200">{formatTimestamp(selectedCustomer.createdAt)}</p></div>
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Reservation History</p>
              {customerReservations.length === 0 ? (
                <p className="text-sm text-gray-400 py-4 text-center">No reservations found.</p>
              ) : (
                <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                  {customerReservations.map((r) => (
                    <li key={r.id} className="py-2 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm text-gray-800 dark:text-gray-200">{r.date} · {formatTime(r.time)}</p>
                        <p className="text-xs text-gray-500">Table {r.tableId} · Party of {r.partySize}</p>
                      </div>
                      <StatusBadge status={r.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {isAdmin && (
              <div className="flex gap-2 mt-5 pt-4 border-t border-gray-100 dark:border-gray-700">
                {selectedCustomer.accountStatus !== 'restricted' && (
                  <button onClick={() => setConfirmAction({ customer: selectedCustomer, action: 'restricted' })}
                    className="flex-1 py-2 text-sm font-medium text-orange-700 bg-orange-50 hover:bg-orange-100 dark:bg-orange-900/20 dark:text-orange-400 rounded-xl transition-colors">Restrict</button>
                )}
                {selectedCustomer.accountStatus !== 'active' && (
                  <button onClick={() => setConfirmAction({ customer: selectedCustomer, action: 'active' })}
                    className="flex-1 py-2 text-sm font-medium text-green-700 bg-green-50 hover:bg-green-100 dark:bg-green-900/20 dark:text-green-400 rounded-xl transition-colors">Activate</button>
                )}
                {selectedCustomer.accountStatus !== 'deactivated' && (
                  <button onClick={() => setConfirmAction({ customer: selectedCustomer, action: 'deactivated' })}
                    className="flex-1 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 rounded-xl transition-colors">Deactivate</button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirmAction}
        title={`${confirmAction?.action === 'active' ? 'Activate' : confirmAction?.action === 'restricted' ? 'Restrict' : 'Deactivate'} Account`}
        message={`Are you sure you want to ${confirmAction?.action} ${confirmAction?.customer.fullName}'s account?`}
        confirmLabel="Confirm"
        variant={confirmAction?.action === 'deactivated' ? 'danger' : 'info'}
        onConfirm={() => confirmAction && handleStatusChange(confirmAction.customer, confirmAction.action)}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
