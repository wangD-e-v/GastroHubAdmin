import { useEffect, useState } from 'react';
import {
  collection, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, query, orderBy,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Reservation, ReservationStatus, RestaurantTable } from '../../types';
import DataTable, { Column } from '../../components/shared/DataTable/DataTable';
import StatusBadge from '../../components/shared/StatusBadge/StatusBadge';
import ConfirmDialog from '../../components/shared/ConfirmDialog/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { formatTime, todayString } from '../../utils/helpers';

interface ResForm {
  customerName: string;
  contactNumber: string;
  email: string;
  date: string;
  time: string;
  partySize: number;
  tableId: string;
  notes: string;
}

const EMPTY_FORM: ResForm = {
  customerName: '', contactNumber: '', email: '', date: todayString(),
  time: '12:00', partySize: 2, tableId: '', notes: '',
};

const STATUS_FLOW: Record<ReservationStatus, ReservationStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['seated', 'cancelled'],
  seated: ['completed'],
  completed: [],
  cancelled: [],
};

export default function ReservationManagement() {
  const { userProfile } = useAuth();
  const { addToast } = useToast();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReservationStatus>('all');
  const [dateFilter, setDateFilter] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editingRes, setEditingRes] = useState<Reservation | null>(null);
  const [form, setForm] = useState<ResForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [confirmCancel, setConfirmCancel] = useState<Reservation | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    const unsubRes = onSnapshot(
      query(collection(db, 'reservations'), orderBy('date', 'desc')),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation));
        // Secondary sort by time descending, done client-side to avoid requiring a composite index
        docs.sort((a, b) => (a.date === b.date ? b.time.localeCompare(a.time) : 0));
        setReservations(docs);
        setLoading(false);
      },
      (err) => {
        setFetchError(err.message);
        setLoading(false);
      }
    );
    const unsubTables = onSnapshot(
      collection(db, 'tables'),
      (snap) => {
        setTables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RestaurantTable)));
      },
      (err) => {
        setFetchError(err.message);
      }
    );
    return () => { unsubRes(); unsubTables(); };
  }, []);

  const filtered = reservations.filter((r) => {
    const q = search.toLowerCase();
    const matchSearch = !q || r.customerName.toLowerCase().includes(q) || r.id.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || r.status === statusFilter;
    const matchDate = !dateFilter || r.date === dateFilter;
    return matchSearch && matchStatus && matchDate;
  });

  function openAdd() {
    setEditingRes(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  }

  function openEdit(res: Reservation) {
    setEditingRes(res);
    setForm({
      customerName: res.customerName, contactNumber: res.contactNumber, email: res.email ?? '',
      date: res.date, time: res.time, partySize: res.partySize, tableId: res.tableId, notes: res.notes,
    });
    setShowModal(true);
  }

  const availableTables = tables.filter((t) => t.isActive && (t.status === 'available' || (editingRes && t.id === editingRes.tableId)));

  async function handleSave() {
    if (!form.customerName || !form.contactNumber || !form.date || !form.time || !form.tableId) {
      addToast('Please fill in all required fields.', 'warning');
      return;
    }
    setSaving(true);
    try {
      if (editingRes) {
        await updateDoc(doc(db, 'reservations', editingRes.id), { ...form });
        addToast('Reservation updated.', 'success');
      } else {
        await addDoc(collection(db, 'reservations'), {
          ...form,
          status: 'pending',
          createdAt: serverTimestamp(),
          createdBy: userProfile?.id ?? '',
        });
        // Mark table as reserved
        await updateDoc(doc(db, 'tables', form.tableId), { status: 'reserved' });
        addToast('Reservation created.', 'success');
      }
      setShowModal(false);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Failed to save reservation.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(res: Reservation, newStatus: ReservationStatus) {
    try {
      await updateDoc(doc(db, 'reservations', res.id), { status: newStatus });
      if (newStatus === 'seated') await updateDoc(doc(db, 'tables', res.tableId), { status: 'occupied' });
      if (newStatus === 'completed' || newStatus === 'cancelled') {
        await updateDoc(doc(db, 'tables', res.tableId), { status: 'available' });
      }
      addToast(`Status updated to ${newStatus}.`, 'success');
    } catch {
      addToast('Failed to update status.', 'error');
    }
  }

  async function handleCancel(res: Reservation) {
    await handleStatusChange(res, 'cancelled');
    setConfirmCancel(null);
  }

  const tableMap = Object.fromEntries(tables.map((t) => [t.id, t]));

  const columns: Column<Record<string, unknown>>[] = [
    { key: 'id', label: 'ID', render: (v) => <span className="font-mono text-xs text-gray-500">{String(v).slice(0, 8)}</span> },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'contactNumber', label: 'Contact' },
    { key: 'date', label: 'Date', sortable: true },
    { key: 'time', label: 'Time', render: (v) => formatTime(String(v)) },
    { key: 'partySize', label: 'Party', sortable: true },
    {
      key: 'tableId', label: 'Table',
      render: (v) => tableMap[String(v)]?.tableNumber ?? '—',
    },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={String(v)} /> },
    {
      key: 'id', label: 'Actions', width: '200px',
      render: (_, row) => {
        const r = row as unknown as Reservation;
        const nextStatuses = STATUS_FLOW[r.status] ?? [];
        return (
          <div className="flex items-center gap-1 flex-wrap">
            <button onClick={(e) => { e.stopPropagation(); openEdit(r); }} className="p-1 text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded px-2 py-1">Edit</button>
            {nextStatuses.filter((s) => s !== 'cancelled').map((s) => (
              <button key={s} onClick={(e) => { e.stopPropagation(); handleStatusChange(r, s); }}
                className="p-1 text-xs text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 rounded px-2 py-1 capitalize">{s}</button>
            ))}
            {r.status !== 'cancelled' && r.status !== 'completed' && (
              <button onClick={(e) => { e.stopPropagation(); setConfirmCancel(r); }}
                className="p-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded px-2 py-1">Cancel</button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      {fetchError && (
        <div className="px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
          Failed to load reservations: {fetchError}
        </div>
      )}
      {/* Toolbar */}
      <div className="flex items-center gap-3 flex-wrap justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <input type="search" placeholder="Search customer or ID..." value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-64 px-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ReservationStatus)}
            className="border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500">
            <option value="all">All Status</option>
            {(['pending','confirmed','seated','completed','cancelled'] as ReservationStatus[]).map((s) => <option key={s} value={s} className="capitalize">{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
          </select>
        </div>
        <button onClick={openAdd}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors shadow-sm">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          New Reservation
        </button>
      </div>

      <DataTable columns={columns} data={filtered as unknown as Record<string, unknown>[]} loading={loading} rowKey={(r) => String(r.id)} emptyMessage="No reservations found." />

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowModal(false)} />
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg p-6 fade-in overflow-y-auto max-h-[90vh]">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-5">
              {editingRes ? 'Edit Reservation' : 'New Reservation'}
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Customer Name *</label>
                <input value={form.customerName} onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Contact Number *</label>
                <input value={form.contactNumber} onChange={(e) => setForm((f) => ({ ...f, contactNumber: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label>
                <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date *</label>
                <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Time *</label>
                <input type="time" value={form.time} onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Party Size</label>
                <input type="number" min={1} max={50} value={form.partySize} onChange={(e) => setForm((f) => ({ ...f, partySize: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Table *</label>
                <select value={form.tableId} onChange={(e) => setForm((f) => ({ ...f, tableId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500">
                  <option value="">Select table...</option>
                  {availableTables.map((t) => <option key={t.id} value={t.id}>T{t.tableNumber} – Cap: {t.capacity} ({t.location})</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes / Special Requests</label>
                <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={2}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
              </div>
            </div>
            <div className="flex gap-3 justify-end mt-5">
              <button onClick={() => setShowModal(false)} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-xl hover:bg-gray-200 transition-colors">Cancel</button>
              <button onClick={handleSave} disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-60 rounded-xl transition-colors flex items-center gap-2">
                {saving && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                {editingRes ? 'Save Changes' : 'Create Reservation'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!confirmCancel}
        title="Cancel Reservation"
        message={`Are you sure you want to cancel the reservation for ${confirmCancel?.customerName}?`}
        confirmLabel="Yes, Cancel"
        variant="danger"
        onConfirm={() => confirmCancel && handleCancel(confirmCancel)}
        onCancel={() => setConfirmCancel(null)}
      />
    </div>
  );
}
