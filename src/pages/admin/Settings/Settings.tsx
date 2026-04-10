import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc, collection, addDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../../../firebase/config';
import { Settings as SettingsType, RestaurantTable } from '../../../types';
import { useToast } from '../../../contexts/ToastContext';
import { useTheme } from '../../../contexts/ThemeContext';
import ConfirmDialog from '../../../components/shared/ConfirmDialog/ConfirmDialog';

type SettingsTab = 'restaurant' | 'tables' | 'display' | 'guide';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const DEFAULT_SETTINGS: SettingsType = {
  restaurantName: 'GastroHub Restaurant', address: '', contactNumber: '', email: '',
  operatingHours: Object.fromEntries(DAYS.map((d) => [d, { open: '09:00', close: '22:00' }])),
  theme: 'light', accentColor: '#e65100', dateFormat: 'MMM d, yyyy',
};

interface TableForm {
  tableNumber: string;
  capacity: number;
  location: string;
  isActive: boolean;
}

const EMPTY_TABLE_FORM: TableForm = { tableNumber: '', capacity: 4, location: 'Indoor', isActive: true };

export default function SettingsPage() {
  const { addToast } = useToast();
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<SettingsTab>('restaurant');
  const [settings, setSettings] = useState<SettingsType>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);

  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [tableForm, setTableForm] = useState<TableForm>(EMPTY_TABLE_FORM);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [showTableModal, setShowTableModal] = useState(false);
  const [savingTable, setSavingTable] = useState(false);
  const [deleteTableConfirm, setDeleteTableConfirm] = useState<RestaurantTable | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'config'), (snap) => {
      if (snap.exists()) setSettings({ ...DEFAULT_SETTINGS, ...snap.data() } as SettingsType);
    });
    const unsubTables = onSnapshot(collection(db, 'tables'), (snap) => {
      setTables(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RestaurantTable)).sort((a, b) => a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true })));
    });
    return () => { unsub(); unsubTables(); };
  }, []);

  async function handleSaveSettings() {
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'config'), settings, { merge: true });
      setTheme(settings.theme);
      addToast('Settings saved.', 'success');
    } catch { addToast('Failed to save settings.', 'error'); }
    finally { setSaving(false); }
  }

  function openAddTable() {
    setEditingTable(null);
    setTableForm(EMPTY_TABLE_FORM);
    setShowTableModal(true);
  }

  function openEditTable(t: RestaurantTable) {
    setEditingTable(t);
    setTableForm({ tableNumber: t.tableNumber, capacity: t.capacity, location: t.location, isActive: t.isActive });
    setShowTableModal(true);
  }

  async function handleSaveTable() {
    if (!tableForm.tableNumber || !tableForm.location) { addToast('Table number and location are required.', 'warning'); return; }
    setSavingTable(true);
    try {
      if (editingTable) {
        await updateDoc(doc(db, 'tables', editingTable.id), { ...tableForm });
      } else {
        await addDoc(collection(db, 'tables'), { ...tableForm, status: 'available' });
      }
      addToast(editingTable ? 'Table updated.' : 'Table added.', 'success');
      setShowTableModal(false);
    } catch { addToast('Failed to save table.', 'error'); }
    finally { setSavingTable(false); }
  }

  async function handleDeleteTable(t: RestaurantTable) {
    try {
      await deleteDoc(doc(db, 'tables', t.id));
      addToast('Table removed.', 'success');
    } catch { addToast('Failed to remove table.', 'error'); }
    setDeleteTableConfirm(null);
  }

  async function handleToggleTable(t: RestaurantTable) {
    try {
      await updateDoc(doc(db, 'tables', t.id), { isActive: !t.isActive });
    } catch { addToast('Failed to toggle table.', 'error'); }
  }

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: 'restaurant', label: 'Restaurant Info' },
    { key: 'tables', label: 'Table Configuration' },
    { key: 'display', label: 'Display & Theme' },
    { key: 'guide', label: 'User Guide' },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl w-fit flex-wrap">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            className={`px-4 py-2 text-sm rounded-lg font-medium transition-colors ${activeTab === t.key ? 'bg-white dark:bg-gray-700 shadow text-gray-800 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Restaurant Info */}
      {activeTab === 'restaurant' && (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6 shadow-sm">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white mb-5">Restaurant Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {[
              { key: 'restaurantName', label: 'Restaurant Name', type: 'text' },
              { key: 'address', label: 'Address', type: 'text' },
              { key: 'contactNumber', label: 'Contact Number', type: 'tel' },
              { key: 'email', label: 'Email', type: 'email' },
            ].map((f) => (
              <div key={f.key}>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{f.label}</label>
                <input type={f.type} value={(settings as unknown as Record<string, string>)[f.key] ?? ''}
                  onChange={(e) => setSettings((s) => ({ ...s, [f.key]: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
            ))}
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Short Description</label>
              <textarea value={settings.description ?? ''} onChange={(e) => setSettings((s) => ({ ...s, description: e.target.value }))} rows={2}
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500 resize-none" />
            </div>
          </div>
          <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Operating Hours</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
            {DAYS.map((day) => (
              <div key={day} className="flex items-center gap-3">
                <span className="w-24 text-sm text-gray-600 dark:text-gray-400 flex-shrink-0">{day}</span>
                <input type="time" value={settings.operatingHours?.[day]?.open ?? '09:00'}
                  onChange={(e) => setSettings((s) => ({ ...s, operatingHours: { ...s.operatingHours, [day]: { ...s.operatingHours?.[day], open: e.target.value } } }))}
                  className="flex-1 px-2 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500" />
                <span className="text-gray-400 text-xs">to</span>
                <input type="time" value={settings.operatingHours?.[day]?.close ?? '22:00'}
                  onChange={(e) => setSettings((s) => ({ ...s, operatingHours: { ...s.operatingHours, [day]: { ...s.operatingHours?.[day], close: e.target.value } } }))}
                  className="flex-1 px-2 py-1.5 text-sm border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-primary-500" />
              </div>
            ))}
          </div>
          <button onClick={handleSaveSettings} disabled={saving}
            className="px-6 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center gap-2">
            {saving && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            Save Settings
          </button>
        </div>
      )}

      {/* Tables */}
      {activeTab === 'tables' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500 dark:text-gray-400">{tables.length} tables configured</p>
            <button onClick={openAddTable}
              className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors shadow-sm">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
              Add Table
            </button>
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-700">
              <thead className="bg-gray-50 dark:bg-gray-900">
                <tr>
                  {['Table #', 'Capacity', 'Location', 'Status', 'Active', 'Actions'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {tables.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                    <td className="px-4 py-3 font-semibold text-gray-800 dark:text-gray-200">T{t.tableNumber}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{t.capacity}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{t.location}</td>
                    <td className="px-4 py-3"><span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${t.status === 'available' ? 'bg-green-100 text-green-800' : t.status === 'occupied' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'}`}>{t.status}</span></td>
                    <td className="px-4 py-3">
                      <button onClick={() => handleToggleTable(t)}
                        className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${t.isActive ? 'bg-primary-600' : 'bg-gray-200 dark:bg-gray-600'}`}>
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition-transform ${t.isActive ? 'translate-x-4' : 'translate-x-0'}`} />
                      </button>
                    </td>
                    <td className="px-4 py-3 flex items-center gap-2">
                      <button onClick={() => openEditTable(t)} className="text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 px-2 py-1 rounded-lg transition-colors">Edit</button>
                      <button onClick={() => setDeleteTableConfirm(t)} className="text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 py-1 rounded-lg transition-colors">Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Display & Theme */}
      {activeTab === 'display' && (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6 shadow-sm max-w-lg">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white mb-5">Display & Theme</h3>
          <div className="flex flex-col gap-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Theme</label>
              <div className="flex gap-3">
                {(['light', 'dark'] as const).map((t) => (
                  <button key={t} onClick={() => setSettings((s) => ({ ...s, theme: t }))}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl border-2 text-sm font-medium capitalize transition-all ${settings.theme === t ? 'border-primary-600 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'}`}>
                    {t === 'light' ? '☀️' : '🌙'} {t}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Accent Color</label>
              <div className="flex items-center gap-3">
                <input type="color" value={settings.accentColor} onChange={(e) => setSettings((s) => ({ ...s, accentColor: e.target.value }))}
                  className="w-10 h-10 border-0 rounded-lg cursor-pointer" />
                <span className="text-sm text-gray-600 dark:text-gray-400">{settings.accentColor}</span>
                <button onClick={() => setSettings((s) => ({ ...s, accentColor: '#e65100' }))} className="text-xs text-gray-500 hover:underline">Reset default</button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Date Format</label>
              <select value={settings.dateFormat} onChange={(e) => setSettings((s) => ({ ...s, dateFormat: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500">
                <option value="MMM d, yyyy">MMM d, yyyy (e.g., Jan 1, 2025)</option>
                <option value="MM/dd/yyyy">MM/dd/yyyy (e.g., 01/01/2025)</option>
                <option value="yyyy-MM-dd">yyyy-MM-dd (e.g., 2025-01-01)</option>
              </select>
            </div>
          </div>
          <button onClick={handleSaveSettings} disabled={saving} className="mt-6 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center gap-2">
            {saving && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            Save Settings
          </button>
        </div>
      )}

      {/* User Guide */}
      {activeTab === 'guide' && (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 p-6 shadow-sm max-w-2xl">
          <h3 className="text-base font-semibold text-gray-800 dark:text-white mb-4">User Guide</h3>
          <div className="space-y-4 text-sm text-gray-600 dark:text-gray-400">
            {[
              { title: 'Dashboard', desc: 'Your central overview. Monitor today\'s reservations, table availability, and recent billing activity at a glance.' },
              { title: 'Reservations', desc: 'Create, edit, and manage all restaurant reservations. Track status from Pending → Confirmed → Seated → Completed. Use the filters to find specific reservations quickly.' },
              { title: 'Tables', desc: 'Real-time visual floor map of all tables. Click on any table to view details and update its status. Color codes: Green = Available, Yellow = Reserved, Red = Occupied.' },
              { title: 'Billing', desc: 'Create bills for occupied tables, add line items, and process payments. Supports Cash, Card, GCash, and Maya. Print receipts directly from the bill view.' },
              { title: 'Customers', desc: 'Browse registered customers from the mobile app. View their reservation history and manage account status (Admin only).' },
              { title: 'User Management (Admin)', desc: 'Create and manage staff accounts. Set roles as Admin or Staff. Deactivate accounts without deleting them.' },
              { title: 'Reports (Admin)', desc: 'Generate and export data reports for reservations, table usage, and sales. Use date range filters to narrow down the data. Export to CSV or print.' },
              { title: 'Settings (Admin)', desc: 'Configure restaurant information, operating hours, table layout, theme, and other system settings.' },
            ].map((item) => (
              <div key={item.title} className="border-l-4 border-primary-200 dark:border-primary-800 pl-4">
                <p className="font-semibold text-gray-800 dark:text-gray-200 mb-0.5">{item.title}</p>
                <p>{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Table Modal */}
      {showTableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowTableModal(false)} />
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-sm p-6 fade-in">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">{editingTable ? 'Edit Table' : 'Add Table'}</h3>
            <div className="flex flex-col gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Table Number *</label>
                <input value={tableForm.tableNumber} onChange={(e) => setTableForm((f) => ({ ...f, tableNumber: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Capacity</label>
                <input type="number" min={1} value={tableForm.capacity} onChange={(e) => setTableForm((f) => ({ ...f, capacity: Number(e.target.value) }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Location Label *</label>
                <input placeholder="e.g., Indoor, Window, Patio" value={tableForm.location} onChange={(e) => setTableForm((f) => ({ ...f, location: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Active</label>
                <button onClick={() => setTableForm((f) => ({ ...f, isActive: !f.isActive }))}
                  className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${tableForm.isActive ? 'bg-primary-600' : 'bg-gray-200 dark:bg-gray-600'}`}>
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition-transform ${tableForm.isActive ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
              </div>
            </div>
            <div className="flex gap-3 justify-end mt-5">
              <button onClick={() => setShowTableModal(false)} className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-xl hover:bg-gray-200 transition-colors">Cancel</button>
              <button onClick={handleSaveTable} disabled={savingTable}
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-60 rounded-xl transition-colors flex items-center gap-2">
                {savingTable && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                {editingTable ? 'Save' : 'Add Table'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={!!deleteTableConfirm}
        title="Remove Table"
        message={`Remove Table ${deleteTableConfirm?.tableNumber}? This cannot be undone.`}
        confirmLabel="Remove"
        variant="danger"
        onConfirm={() => deleteTableConfirm && handleDeleteTable(deleteTableConfirm)}
        onCancel={() => setDeleteTableConfirm(null)}
      />
    </div>
  );
}
