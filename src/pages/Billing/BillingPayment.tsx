import { useEffect, useRef, useState } from 'react';
import {
  collection, onSnapshot, addDoc, updateDoc, doc, serverTimestamp, query, orderBy, Timestamp,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Bill, LineItem, PaymentMethod, RestaurantTable } from '../../types';
import StatusBadge from '../../components/shared/StatusBadge/StatusBadge';
import ConfirmDialog from '../../components/shared/ConfirmDialog/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { formatCurrency, formatTimestamp } from '../../utils/helpers';

type BillTab = 'active' | 'history';

interface BillForm {
  tableId: string;
  customerName: string;
  lineItems: LineItem[];
  paymentMethod: PaymentMethod;
  amountTendered: number;
}

const EMPTY_FORM: BillForm = {
  tableId: '', customerName: '', lineItems: [{ name: '', quantity: 1, unitPrice: 0 }],
  paymentMethod: 'cash', amountTendered: 0,
};

export default function BillingPayment() {
  const { userProfile } = useAuth();
  const { addToast } = useToast();
  const printRef = useRef<HTMLDivElement>(null);

  const [bills, setBills] = useState<Bill[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<BillTab>('active');
  const [search, setSearch] = useState('');

  const [showBillModal, setShowBillModal] = useState(false);
  const [form, setForm] = useState<BillForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [viewBill, setViewBill] = useState<Bill | null>(null);
  const [voidingBill, setVoidingBill] = useState<Bill | null>(null);
  const [voidReason, setVoidReason] = useState('');

  useEffect(() => {
    const unsubBills = onSnapshot(
      query(collection(db, 'billing'), orderBy('createdAt', 'desc')),
      (snap) => { setBills(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Bill))); setLoading(false); }
    );
    const unsubTables = onSnapshot(collection(db, 'tables'), (snap) => {
      setTables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RestaurantTable)));
    });
    return () => { unsubBills(); unsubTables(); };
  }, []);

  const activeBills = bills.filter((b) => b.status === 'open');
  const historyBills = bills.filter((b) => b.status !== 'open');

  const displayBills = (tab === 'active' ? activeBills : historyBills).filter((b) => {
    const q = search.toLowerCase();
    return !q || b.customerName.toLowerCase().includes(q) || b.id.toLowerCase().includes(q);
  });

  const tableMap = Object.fromEntries(tables.map((t) => [t.id, t]));
  const occupiedTables = tables.filter((t) => t.status === 'occupied' || t.status === 'reserved');

  const totalAmount = form.lineItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const change = form.amountTendered - totalAmount;

  function updateLineItem(index: number, field: keyof LineItem, value: string | number) {
    setForm((f) => {
      const items = [...f.lineItems];
      items[index] = { ...items[index], [field]: field === 'name' ? value : Number(value) };
      return { ...f, lineItems: items };
    });
  }

  function addLineItem() {
    setForm((f) => ({ ...f, lineItems: [...f.lineItems, { name: '', quantity: 1, unitPrice: 0 }] }));
  }

  function removeLineItem(index: number) {
    setForm((f) => ({ ...f, lineItems: f.lineItems.filter((_, i) => i !== index) }));
  }

  async function handleCreateBill() {
    if (!form.tableId || !form.customerName) { addToast('Table and customer name are required.', 'warning'); return; }
    if (form.lineItems.some((i) => !i.name)) { addToast('All line items must have a name.', 'warning'); return; }
    setSaving(true);
    try {
      await addDoc(collection(db, 'billing'), {
        tableId: form.tableId, customerName: form.customerName,
        lineItems: form.lineItems, totalAmount, paymentMethod: form.paymentMethod,
        amountTendered: 0, change: 0, status: 'open',
        createdAt: serverTimestamp(), createdBy: userProfile?.id ?? '',
      });
      addToast('Bill created.', 'success');
      setShowBillModal(false);
      setForm(EMPTY_FORM);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Failed to create bill.', 'error');
    } finally { setSaving(false); }
  }

  async function handlePayBill(bill: Bill) {
    if (bill.amountTendered < bill.totalAmount) { addToast('Amount tendered is less than total.', 'warning'); return; }
    try {
      await updateDoc(doc(db, 'billing', bill.id), {
        status: 'paid', amountTendered: bill.amountTendered, change: bill.amountTendered - bill.totalAmount,
        paidAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'tables', bill.tableId), { status: 'available' });
      addToast('Payment completed. Table is now available.', 'success');
      setViewBill(null);
    } catch { addToast('Failed to process payment.', 'error'); }
  }

  async function handleVoid(bill: Bill) {
    if (!voidReason.trim()) { addToast('Void reason is required.', 'warning'); return; }
    try {
      await updateDoc(doc(db, 'billing', bill.id), { status: 'voided', voidReason });
      addToast('Bill voided.', 'success');
      setVoidingBill(null);
      setVoidReason('');
    } catch { addToast('Failed to void bill.', 'error'); }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Tabs + Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl">
          {(['active', 'history'] as BillTab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors capitalize ${tab === t ? 'bg-white dark:bg-gray-700 shadow text-gray-800 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
              {t === 'active' ? `Active Bills (${activeBills.length})` : 'Billing History'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <input type="search" placeholder="Search customer or ID..." value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-56 px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <button onClick={() => setShowBillModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors shadow-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            New Bill
          </button>
        </div>
      </div>

      {/* Bills list */}
      {loading ? (
        <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-gray-200 border-t-primary-600 rounded-full animate-spin" /></div>
      ) : displayBills.length === 0 ? (
        <div className="py-12 text-center text-gray-400 dark:text-gray-500 text-sm">
          {tab === 'active' ? 'No active bills. Create one to get started.' : 'No billing history found.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayBills.map((bill) => (
            <div key={bill.id} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-gray-800 dark:text-white">{bill.customerName}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Table {tableMap[bill.tableId]?.tableNumber ?? '?'} · {formatTimestamp(bill.createdAt)}
                  </p>
                </div>
                <StatusBadge status={bill.status} size="md" />
              </div>
              <div className="flex-1">
                <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-0.5">
                  {bill.lineItems.slice(0, 3).map((item, i) => (
                    <li key={i} className="flex justify-between">
                      <span>{item.name} × {item.quantity}</span>
                      <span>{formatCurrency(item.quantity * item.unitPrice)}</span>
                    </li>
                  ))}
                  {bill.lineItems.length > 3 && <li className="text-gray-400">+{bill.lineItems.length - 3} more items</li>}
                </ul>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-gray-700">
                <span className="text-lg font-bold text-gray-900 dark:text-white">{formatCurrency(bill.totalAmount)}</span>
                <div className="flex gap-2">
                  <button onClick={() => setViewBill(bill)}
                    className="px-3 py-1.5 text-xs font-medium text-primary-700 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20 hover:bg-primary-100 rounded-lg transition-colors">
                    {bill.status === 'open' ? 'Pay' : 'View'}
                  </button>
                  {bill.status === 'open' && userProfile?.role === 'admin' && (
                    <button onClick={() => setVoidingBill(bill)}
                      className="px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 rounded-lg transition-colors">
                      Void
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New Bill Modal */}
      {showBillModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowBillModal(false)} />
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg p-6 fade-in overflow-y-auto max-h-[90vh]">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-5">Create Bill</h3>
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Table *</label>
                  <select value={form.tableId} onChange={(e) => setForm((f) => ({ ...f, tableId: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500">
                    <option value="">Select table...</option>
                    {occupiedTables.map((t) => <option key={t.id} value={t.id}>T{t.tableNumber} ({t.status})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Customer Name *</label>
                  <input value={form.customerName} onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Line Items</label>
                  <button onClick={addLineItem} className="text-xs text-primary-600 dark:text-primary-400 hover:underline">+ Add item</button>
                </div>
                <div className="space-y-2">
                  {form.lineItems.map((item, i) => (
                    <div key={i} className="grid grid-cols-[1fr_64px_80px_32px] gap-2 items-center">
                      <input placeholder="Item name" value={item.name} onChange={(e) => updateLineItem(i, 'name', e.target.value)}
                        className="px-2 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <input type="number" min={1} placeholder="Qty" value={item.quantity} onChange={(e) => updateLineItem(i, 'quantity', e.target.value)}
                        className="px-2 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500 text-center" />
                      <input type="number" min={0} step={0.01} placeholder="Price" value={item.unitPrice} onChange={(e) => updateLineItem(i, 'unitPrice', e.target.value)}
                        className="px-2 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                      <button onClick={() => removeLineItem(i)} disabled={form.lineItems.length === 1}
                        className="text-red-400 hover:text-red-600 disabled:opacity-30 flex items-center justify-center">
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex justify-end mt-2 text-sm font-semibold text-gray-800 dark:text-gray-200">
                  Total: {formatCurrency(totalAmount)}
                </div>
              </div>
            </div>
            <div className="flex gap-3 justify-end mt-5">
              <button onClick={() => setShowBillModal(false)} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-xl hover:bg-gray-200 transition-colors">Cancel</button>
              <button onClick={handleCreateBill} disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-60 rounded-xl transition-colors flex items-center gap-2">
                {saving && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                Create Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View/Pay Bill Modal */}
      {viewBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setViewBill(null)} />
          <div ref={printRef} className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-md p-6 fade-in">
            {/* Receipt */}
            <div className="print-only text-center mb-4">
              <p className="text-xl font-bold">GastroHub</p>
              <p className="text-sm">Official Receipt</p>
            </div>
            <div className="flex items-center justify-between mb-4 no-print">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Bill Details</h3>
              <div className="flex items-center gap-2">
                <button onClick={handlePrint} className="p-2 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors" title="Print receipt">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                </button>
                <button onClick={() => setViewBill(null)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>
            <div className="space-y-1 text-sm mb-4">
              <div className="flex justify-between"><span className="text-gray-500">Customer</span><span className="font-medium">{viewBill.customerName}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Table</span><span className="font-medium">{tableMap[viewBill.tableId]?.tableNumber ?? '?'}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Date</span><span>{formatTimestamp(viewBill.createdAt)}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Status</span><StatusBadge status={viewBill.status} /></div>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-700 pt-3 mb-4">
              <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Items</p>
              {viewBill.lineItems.map((item, i) => (
                <div key={i} className="flex justify-between text-sm py-1">
                  <span>{item.name} × {item.quantity}</span>
                  <span className="font-medium">{formatCurrency(item.quantity * item.unitPrice)}</span>
                </div>
              ))}
              <div className="flex justify-between text-base font-bold pt-2 border-t border-gray-200 dark:border-gray-700 mt-2">
                <span>Total</span>
                <span>{formatCurrency(viewBill.totalAmount)}</span>
              </div>
            </div>
            {viewBill.status === 'open' && (
              <div className="space-y-3 mb-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Payment Method</label>
                  <select value={viewBill.paymentMethod}
                    onChange={(e) => setBills((bs) => bs.map((b) => b.id === viewBill.id ? { ...b, paymentMethod: e.target.value as PaymentMethod } : b))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100">
                    {(['cash','card','gcash','maya'] as PaymentMethod[]).map((m) => <option key={m} value={m} className="capitalize">{m.toUpperCase()}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Amount Tendered</label>
                  <input type="number" min={0} step={0.01} value={viewBill.amountTendered}
                    onChange={(e) => setBills((bs) => bs.map((b) => b.id === viewBill.id ? { ...b, amountTendered: Number(e.target.value) } : b))}
                    className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
                </div>
                <div className="flex justify-between text-sm font-semibold">
                  <span>Change:</span>
                  <span className={viewBill.amountTendered - viewBill.totalAmount >= 0 ? 'text-green-600' : 'text-red-500'}>
                    {formatCurrency(Math.max(0, viewBill.amountTendered - viewBill.totalAmount))}
                  </span>
                </div>
              </div>
            )}
            {viewBill.status === 'paid' && (
              <div className="space-y-1 text-sm mb-4">
                <div className="flex justify-between"><span className="text-gray-500">Payment Method</span><span className="uppercase font-medium">{viewBill.paymentMethod}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Amount Tendered</span><span>{formatCurrency(viewBill.amountTendered)}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Change</span><span>{formatCurrency(viewBill.change)}</span></div>
              </div>
            )}
            {viewBill.status === 'open' && (
              <button onClick={() => handlePayBill(viewBill)}
                className="w-full py-3 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-xl transition-colors">
                Complete Payment
              </button>
            )}
          </div>
        </div>
      )}

      {/* Void Confirm */}
      <ConfirmDialog
        isOpen={!!voidingBill}
        title="Void Bill"
        message={`Enter a reason to void the bill for ${voidingBill?.customerName}.`}
        confirmLabel="Void Bill"
        variant="danger"
        onConfirm={() => voidingBill && handleVoid(voidingBill)}
        onCancel={() => { setVoidingBill(null); setVoidReason(''); }}
      >
        <textarea value={voidReason} onChange={(e) => setVoidReason(e.target.value)} rows={2} placeholder="Reason for voiding..."
          className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
      </ConfirmDialog>
    </div>
  );
}
