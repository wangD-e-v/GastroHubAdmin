import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where, orderBy } from 'firebase/firestore';
import { db } from '../../../firebase/config';
import { Reservation, Bill, RestaurantTable } from '../../../types';
import DateRangePicker from '../../../components/shared/DateRangePicker/DateRangePicker';
import StatusBadge from '../../../components/shared/StatusBadge/StatusBadge';
import { DateRange, PaymentMethod } from '../../../types';
import { formatCurrency, todayString, formatTimestamp } from '../../../utils/helpers';
import { subDays, format } from 'date-fns';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend,
} from 'recharts';

type ReportTab = 'reservations' | 'table-usage' | 'sales';

function defaultRange(): DateRange {
  return {
    start: format(subDays(new Date(), 30), 'yyyy-MM-dd'),
    end: todayString(),
  };
}

function downloadCSV(filename: string, rows: string[][]): void {
  const content = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
  const blob = new Blob([content], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Reports() {
  const [tab, setTab] = useState<ReportTab>('reservations');
  const [dateRange, setDateRange] = useState<DateRange>(defaultRange);
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);

  useEffect(() => {
    const unsubRes = onSnapshot(collection(db, 'reservations'), (snap) => {
      setReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation)));
    });
    const unsubBills = onSnapshot(query(collection(db, 'billing'), orderBy('createdAt', 'desc')), (snap) => {
      setBills(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Bill)));
    });
    const unsubTables = onSnapshot(collection(db, 'tables'), (snap) => {
      setTables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RestaurantTable)));
    });
    return () => { unsubRes(); unsubBills(); unsubTables(); };
  }, []);

  const inRange = (date: string) => (!dateRange.start || date >= dateRange.start) && (!dateRange.end || date <= dateRange.end);

  // ── Reservation Report ──────────────────────────────────────────────────────
  const filteredReservations = reservations.filter((r) => inRange(r.date));
  const confirmed = filteredReservations.filter((r) => ['confirmed', 'seated', 'completed'].includes(r.status)).length;
  const cancelled = filteredReservations.filter((r) => r.status === 'cancelled').length;

  function exportReservations() {
    const rows = [
      ['ID', 'Customer', 'Date', 'Time', 'Table', 'Party Size', 'Status'],
      ...filteredReservations.map((r) => [r.id, r.customerName, r.date, r.time, r.tableId, String(r.partySize), r.status]),
    ];
    downloadCSV('reservations.csv', rows);
  }

  // ── Table Usage Report ─────────────────────────────────────────────────────
  const tableUsage = tables.map((t) => {
    const uses = filteredReservations.filter((r) => r.tableId === t.id && ['completed', 'seated'].includes(r.status)).length;
    return { id: t.id, tableNumber: t.tableNumber, location: t.location, capacity: t.capacity, uses };
  }).sort((a, b) => b.uses - a.uses);

  const tableBarData = tableUsage.slice(0, 10).map((t) => ({ name: `T${t.tableNumber}`, uses: t.uses }));

  function exportTableUsage() {
    const rows = [['Table #', 'Location', 'Capacity', 'Total Uses'], ...tableUsage.map((t) => [t.tableNumber, t.location, String(t.capacity), String(t.uses)])];
    downloadCSV('table-usage.csv', rows);
  }

  // ── Sales Report ──────────────────────────────────────────────────────────
  const filteredBills = bills.filter((b) => {
    const billDate = b.paidAt ? format(b.paidAt.toDate(), 'yyyy-MM-dd') : b.createdAt ? format(b.createdAt.toDate(), 'yyyy-MM-dd') : '';
    return b.status === 'paid' && inRange(billDate) && (paymentFilter === 'all' || b.paymentMethod === paymentFilter);
  });

  const totalRevenue = filteredBills.reduce((s, b) => s + b.totalAmount, 0);
  const avgBillSize = filteredBills.length > 0 ? totalRevenue / filteredBills.length : 0;
  const revenueByMethod: Record<string, number> = {};
  filteredBills.forEach((b) => { revenueByMethod[b.paymentMethod] = (revenueByMethod[b.paymentMethod] ?? 0) + b.totalAmount; });

  // Daily revenue chart
  const dailyRevenue: Record<string, number> = {};
  filteredBills.forEach((b) => {
    const d = b.paidAt ? format(b.paidAt.toDate(), 'yyyy-MM-dd') : '';
    if (d) dailyRevenue[d] = (dailyRevenue[d] ?? 0) + b.totalAmount;
  });
  const revenueChartData = Object.entries(dailyRevenue).sort(([a], [b]) => a.localeCompare(b)).map(([date, revenue]) => ({ date, revenue }));

  function exportSales() {
    const rows = [['Bill ID', 'Date', 'Customer', 'Total', 'Payment Method'], ...filteredBills.map((b) => [b.id, b.paidAt ? format(b.paidAt.toDate(), 'yyyy-MM-dd') : '', b.customerName, String(b.totalAmount), b.paymentMethod])];
    downloadCSV('sales.csv', rows);
  }

  const tabs: { key: ReportTab; label: string }[] = [
    { key: 'reservations', label: 'Reservation Report' },
    { key: 'table-usage', label: 'Table Usage' },
    { key: 'sales', label: 'Sales Report' },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Tab bar */}
      <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl w-fit">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${tab === t.key ? 'bg-white dark:bg-gray-700 shadow text-gray-800 dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-end gap-4 flex-wrap">
        <DateRangePicker value={dateRange} onChange={setDateRange} />
        {tab === 'sales' && (
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500 dark:text-gray-400">Payment Method</label>
            <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)}
              className="border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-1.5 text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500">
              <option value="all">All Methods</option>
              {(['cash','card','gcash','maya'] as PaymentMethod[]).map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
            </select>
          </div>
        )}
        <button
          onClick={tab === 'reservations' ? exportReservations : tab === 'table-usage' ? exportTableUsage : exportSales}
          className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-xl transition-colors mt-auto">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
          Export CSV
        </button>
        <button onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-xl transition-colors mt-auto no-print">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
          Print
        </button>
      </div>

      {/* ── Reservation Report ─────────────────────────────────────────────── */}
      {tab === 'reservations' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Total Reservations', value: filteredReservations.length, color: 'text-blue-600' },
              { label: 'Confirmed Rate', value: filteredReservations.length > 0 ? `${((confirmed / filteredReservations.length) * 100).toFixed(1)}%` : '0%', color: 'text-green-600' },
              { label: 'Cancellation Rate', value: filteredReservations.length > 0 ? `${((cancelled / filteredReservations.length) * 100).toFixed(1)}%` : '0%', color: 'text-red-600' },
            ].map((s) => (
              <div key={s.label} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-4 shadow-sm">
                <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">{s.label}</p>
              </div>
            ))}
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr>
                  {['ID', 'Customer', 'Date', 'Time', 'Party', 'Status'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredReservations.slice(0, 50).map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                    <td className="px-4 py-2 text-xs font-mono text-gray-400">{r.id.slice(0, 8)}</td>
                    <td className="px-4 py-2 text-sm text-gray-800 dark:text-gray-200">{r.customerName}</td>
                    <td className="px-4 py-2 text-sm text-gray-600">{r.date}</td>
                    <td className="px-4 py-2 text-sm text-gray-600">{r.time}</td>
                    <td className="px-4 py-2 text-sm text-gray-600">{r.partySize}</td>
                    <td className="px-4 py-2"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Table Usage Report ─────────────────────────────────────────────── */}
      {tab === 'table-usage' && (
        <div className="flex flex-col gap-5">
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-5">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Occupancy per Table (Top 10)</h3>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={tableBarData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="uses" fill="#e65100" radius={[6, 6, 0, 0]} name="Uses" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
            <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr>
                  {['Table #', 'Location', 'Capacity', 'Total Uses'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {tableUsage.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                    <td className="px-4 py-2 font-semibold text-gray-800 dark:text-gray-200">T{t.tableNumber}</td>
                    <td className="px-4 py-2 text-sm text-gray-600">{t.location}</td>
                    <td className="px-4 py-2 text-sm text-gray-600">{t.capacity}</td>
                    <td className="px-4 py-2 text-sm font-medium text-gray-800 dark:text-gray-200">{t.uses}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Sales Report ───────────────────────────────────────────────────── */}
      {tab === 'sales' && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-3 gap-4">
            {[
              { label: 'Total Revenue', value: formatCurrency(totalRevenue), color: 'text-green-600' },
              { label: 'Total Transactions', value: filteredBills.length, color: 'text-blue-600' },
              { label: 'Avg Bill Size', value: formatCurrency(avgBillSize), color: 'text-purple-600' },
            ].map((s) => (
              <div key={s.label} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-4 shadow-sm">
                <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">{s.label}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* Revenue chart */}
            <div className="xl:col-span-2 bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-5">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Daily Revenue</h3>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={revenueChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₱${(v / 1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                  <Line type="monotone" dataKey="revenue" stroke="#e65100" strokeWidth={2} dot={{ r: 3 }} name="Revenue" />
                </LineChart>
              </ResponsiveContainer>
            </div>
            {/* Revenue by method */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-5">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Revenue by Method</h3>
              {Object.entries(revenueByMethod).length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-8">No data</p>
              ) : (
                <ul className="space-y-3">
                  {Object.entries(revenueByMethod).map(([method, amount]) => (
                    <li key={method} className="flex items-center justify-between">
                      <span className="text-sm uppercase font-medium text-gray-700 dark:text-gray-300">{method}</span>
                      <span className="text-sm font-semibold text-gray-900 dark:text-white">{formatCurrency(amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="overflow-x-auto bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700">
            <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr>
                  {['Bill ID', 'Customer', 'Date', 'Total', 'Method', 'Status'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredBills.slice(0, 50).map((b) => (
                  <tr key={b.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
                    <td className="px-4 py-2 text-xs font-mono text-gray-400">{b.id.slice(0, 8)}</td>
                    <td className="px-4 py-2 text-sm text-gray-800 dark:text-gray-200">{b.customerName}</td>
                    <td className="px-4 py-2 text-sm text-gray-600">{b.paidAt ? format(b.paidAt.toDate(), 'yyyy-MM-dd') : '—'}</td>
                    <td className="px-4 py-2 text-sm font-semibold text-gray-800 dark:text-gray-200">{formatCurrency(b.totalAmount)}</td>
                    <td className="px-4 py-2 text-sm text-gray-600 uppercase">{b.paymentMethod}</td>
                    <td className="px-4 py-2"><StatusBadge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
