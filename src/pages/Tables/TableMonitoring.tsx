import { useEffect, useRef, useState } from 'react';
import {
  collection, onSnapshot, updateDoc, doc, setDoc, deleteDoc,
  query, where, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import { RestaurantTable, TableImage, TableShape, TableStatus, Reservation } from '../../types';
import StatusBadge from '../../components/shared/StatusBadge/StatusBadge';
import ConfirmDialog from '../../components/shared/ConfirmDialog/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { formatTime } from '../../utils/helpers';

// ── Constants ─────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<TableStatus, string> = {
  available: 'border-green-400 bg-green-50/80 dark:bg-green-900/20 dark:border-green-700',
  reserved:  'border-yellow-400 bg-yellow-50/80 dark:bg-yellow-900/20 dark:border-yellow-700',
  occupied:  'border-red-400 bg-red-50/80 dark:bg-red-900/20 dark:border-red-700',
};

const STATUS_DOT: Record<TableStatus, string> = {
  available: 'bg-green-500',
  reserved:  'bg-yellow-500',
  occupied:  'bg-red-500',
};

const STATUS_BTN: Record<TableStatus, string> = {
  available: 'bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/20 dark:text-green-400',
  reserved:  'bg-yellow-100 text-yellow-700 hover:bg-yellow-200 dark:bg-yellow-900/20 dark:text-yellow-400',
  occupied:  'bg-red-100 text-red-700 hover:bg-red-200 dark:bg-red-900/20 dark:text-red-400',
};

// ── Shape icon ────────────────────────────────────────────────────────────────

function ShapeIcon({ shape, className = '' }: { shape: TableShape; className?: string }) {
  if (shape === 'round') return (
    <svg viewBox="0 0 40 40" className={className} fill="none">
      <circle cx="20" cy="20" r="14" stroke="currentColor" strokeWidth="2.5" />
      {[0, 90, 180, 270].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const x = 20 + 20 * Math.sin(rad);
        const y = 20 - 20 * Math.cos(rad);
        return <circle key={deg} cx={x} cy={y} r="2.5" fill="currentColor" opacity="0.5" />;
      })}
    </svg>
  );
  if (shape === 'square') return (
    <svg viewBox="0 0 40 40" className={className} fill="none">
      <rect x="8" y="8" width="24" height="24" rx="2" stroke="currentColor" strokeWidth="2.5" />
      {[[4,20],[36,20],[20,4],[20,36]].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="2.5" fill="currentColor" opacity="0.5" />
      ))}
    </svg>
  );
  return (
    <svg viewBox="0 0 56 40" className={className} fill="none">
      <rect x="6" y="10" width="44" height="20" rx="2" stroke="currentColor" strokeWidth="2.5" />
      {[[3,20],[53,20],[20,6],[36,6],[20,34],[36,34]].map(([cx, cy], i) => (
        <circle key={i} cx={cx} cy={cy} r="2.5" fill="currentColor" opacity="0.5" />
      ))}
    </svg>
  );
}

// ── Form types ────────────────────────────────────────────────────────────────

interface TableForm {
  tableNumber: string;
  capacity: number;
  location: string;
  floor: string;
  shape: TableShape;
  status: TableStatus;
  isActive: boolean;
  notes: string;
}

const EMPTY_FORM: TableForm = {
  tableNumber: '', capacity: 4, location: '', floor: '',
  shape: 'round', status: 'available', isActive: true, notes: '',
};

// ── Input helper ──────────────────────────────────────────────────────────────

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500';

// ── Canvas image compression ──────────────────────────────────────────────────
// Resizes and converts a File to a base64 JPEG string stored in Firestore.
// Max 800×600, quality 0.75 → typically 30–120 KB per image.

function compressToBase64(file: File): Promise<TableImage> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      const MAX_W = 800, MAX_H = 600;
      let { width, height } = img;
      if (width > MAX_W || height > MAX_H) {
        const ratio = Math.min(MAX_W / width, MAX_H / height);
        width  = Math.round(width  * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width  = width;
      canvas.height = height;
      canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(objUrl);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
      resolve({
        name: file.name,
        contentType: 'image/jpeg',
        data: dataUrl.split(',')[1], // strip the "data:image/jpeg;base64," prefix
      });
    };
    img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error(`Failed to load ${file.name}`)); };
    img.src = objUrl;
  });
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function TableMonitoring() {
  const { addToast } = useToast();

  // Data
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // UI
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [statusFilter, setStatusFilter] = useState<'all' | TableStatus>('all');
  const [search, setSearch] = useState('');
  const [galleryIdx, setGalleryIdx] = useState(0);

  // Detail panel
  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(null);

  // Add/Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [form, setForm] = useState<TableForm>(EMPTY_FORM);
  const [existingImages, setExistingImages] = useState<TableImage[]>([]);
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [newPreviews, setNewPreviews] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [compressProgress, setCompressProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<RestaurantTable | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Data fetching ────────────────────────────────────────────────────────────

  useEffect(() => {
    const unsubTables = onSnapshot(
      collection(db, 'tables'),
      (snap) => {
        setTables(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as RestaurantTable))
            .sort((a, b) => a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true }))
        );
        setLoading(false);
      },
      (err) => { setFetchError(err.message); setLoading(false); }
    );
    const unsubRes = onSnapshot(
      query(collection(db, 'reservations'), where('status', 'in', ['pending', 'confirmed', 'seated'])),
      (snap) => setReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Reservation))),
      (err) => setFetchError(err.message)
    );
    return () => { unsubTables(); unsubRes(); };
  }, []);

  // ── Derived ───────────────────────────────────────────────────────────────────

  const getTableReservation = (tableId: string) => reservations.find((r) => r.tableId === tableId);

  const filtered = tables.filter((t) => {
    const q = search.toLowerCase();
    const matchStatus = statusFilter === 'all' || t.status === statusFilter;
    const matchSearch = !q || t.tableNumber.toLowerCase().includes(q)
      || t.location.toLowerCase().includes(q)
      || (t.floor ?? '').toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const counts = {
    available: tables.filter((t) => t.status === 'available' && t.isActive).length,
    reserved:  tables.filter((t) => t.status === 'reserved').length,
    occupied:  tables.filter((t) => t.status === 'occupied').length,
  };

  // ── Image helpers ─────────────────────────────────────────────────────────────

  const MAX_TOTAL_IMAGES = 8;

  function addFiles(files: FileList | File[]) {
    const currentTotal = existingImages.length + newFiles.length;
    const remaining = MAX_TOTAL_IMAGES - currentTotal;
    if (remaining <= 0) {
      addToast(`Maximum ${MAX_TOTAL_IMAGES} images per table.`, 'warning');
      return;
    }
    const validated: File[] = [];
    const skipped: string[] = [];
    Array.from(files).slice(0, remaining).forEach((f) => {
      if (!f.type.startsWith('image/')) {
        skipped.push(`${f.name} (not an image)`);
      } else {
        validated.push(f);
      }
    });
    if (skipped.length) addToast(`Skipped: ${skipped.join(', ')}`, 'warning');
    if (validated.length) {
      setNewFiles((prev) => [...prev, ...validated]);
      setNewPreviews((prev) => [...prev, ...validated.map((f) => URL.createObjectURL(f))]);
    }
  }

  function removeExistingImage(img: TableImage) {
    setExistingImages((prev) => prev.filter((i) => i.name !== img.name || i.data !== img.data));
  }

  function removeNewFile(idx: number) {
    URL.revokeObjectURL(newPreviews[idx]);
    setNewFiles((prev) => prev.filter((_, i) => i !== idx));
    setNewPreviews((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    addFiles(e.dataTransfer.files);
  }

  // ── Modal open/close ──────────────────────────────────────────────────────────

  function openAdd() {
    setEditingTable(null);
    setForm(EMPTY_FORM);
    setExistingImages([]);
    setNewFiles([]);
    setNewPreviews([]);
    setShowModal(true);
  }

  function openEdit(table: RestaurantTable) {
    setEditingTable(table);
    setForm({
      tableNumber: table.tableNumber,
      capacity: table.capacity,
      location: table.location,
      floor: table.floor ?? '',
      shape: table.shape ?? 'round',
      status: table.status,
      isActive: table.isActive,
      notes: table.notes ?? '',
    });
    setExistingImages(table.images ?? []);
    setNewFiles([]);
    setNewPreviews([]);
    setSelectedTable(null);
    setShowModal(true);
  }

  function closeModal() {
    newPreviews.forEach((p) => URL.revokeObjectURL(p));
    setNewPreviews([]);
    setNewFiles([]);
    setShowModal(false);
  }

  // ── Save ──────────────────────────────────────────────────────────────────────

  async function handleSave() {
    if (!form.tableNumber.trim() || !form.location.trim()) {
      addToast('Table number and location are required.', 'warning');
      return;
    }
    setSaving(true);
    setCompressProgress(0);
    try {
      const tableData = {
        tableNumber: form.tableNumber.trim(),
        capacity: Number(form.capacity),
        location: form.location.trim(),
        floor: form.floor.trim(),
        shape: form.shape,
        status: form.status,
        isActive: form.isActive,
        notes: form.notes.trim(),
      };

      // Compress each selected file to a base64 JPEG via Canvas, then store
      // the result directly in the Firestore document — no Firebase Storage needed.
      const compressed: TableImage[] = [];
      for (let i = 0; i < newFiles.length; i++) {
        const result = await compressToBase64(newFiles[i]);
        compressed.push(result);
        setCompressProgress(Math.round(((i + 1) / newFiles.length) * 100));
      }

      const finalImages = [...existingImages, ...compressed];

      const tableId = editingTable
        ? editingTable.id
        : doc(collection(db, 'tables')).id;

      if (editingTable) {
        await updateDoc(doc(db, 'tables', tableId), { ...tableData, images: finalImages });
      } else {
        await setDoc(doc(db, 'tables', tableId), {
          ...tableData,
          images: finalImages,
          createdAt: serverTimestamp(),
        });
      }

      addToast(editingTable ? 'Table updated.' : 'Table created.', 'success');
      closeModal();
    } catch (err) {
      console.error('[TableMonitoring] Save failed:', err);
      addToast(`Save failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setSaving(false);
      setCompressProgress(0);
    }
  }

  // ── Status change ─────────────────────────────────────────────────────────────

  async function handleStatusChange(table: RestaurantTable, newStatus: TableStatus) {
    try {
      await updateDoc(doc(db, 'tables', table.id), { status: newStatus });
      addToast(`Table ${table.tableNumber} → ${newStatus}.`, 'success');
      if (selectedTable?.id === table.id) setSelectedTable({ ...table, status: newStatus });
    } catch {
      addToast('Failed to update status.', 'error');
    }
  }

  // ── Delete ────────────────────────────────────────────────────────────────────

  async function handleDelete(table: RestaurantTable) {
    try {
      await deleteDoc(doc(db, 'tables', table.id));
      addToast(`Table ${table.tableNumber} deleted.`, 'success');
      setDeleteTarget(null);
      setSelectedTable(null);
    } catch {
      addToast('Failed to delete table.', 'error');
    }
  }

  const selectedRes = selectedTable ? getTableReservation(selectedTable.id) : null;
  const allImages = selectedTable?.images ?? [];

  // ── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-5">
      {fetchError && (
        <div className="px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
          Failed to load tables: {fetchError}
        </div>
      )}

      {/* ── Summary cards ── */}
      <div className="grid grid-cols-3 gap-4">
        {(['available', 'reserved', 'occupied'] as TableStatus[]).map((s) => (
          <button key={s} onClick={() => setStatusFilter(statusFilter === s ? 'all' : s)}
            className={`flex items-center gap-3 p-4 rounded-2xl border-2 transition-all ${statusFilter === s ? STATUS_COLORS[s] + ' shadow-md' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'}`}>
            <div className={`w-3 h-3 rounded-full flex-shrink-0 ${STATUS_DOT[s]}`} />
            <div className="text-left">
              <p className="text-xl font-bold text-gray-900 dark:text-white">{counts[s]}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 capitalize">{s}</p>
            </div>
          </button>
        ))}
      </div>

      {/* ── Toolbar ── */}
      <div className="flex items-center gap-3 flex-wrap justify-between">
        <div className="flex items-center gap-3 flex-wrap">
          <input type="search" placeholder="Search table, location, floor..." value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-60 px-4 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500" />
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {filtered.length} of {tables.length} tables
            {statusFilter !== 'all' && <span> · <strong className="capitalize">{statusFilter}</strong></span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-xl p-1">
            {(['grid', 'list'] as const).map((m) => (
              <button key={m} onClick={() => setViewMode(m)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${viewMode === m ? 'bg-white dark:bg-gray-700 shadow text-gray-800 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
                {m === 'grid'
                  ? <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
                  : <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>}
              </button>
            ))}
          </div>
          <button onClick={openAdd}
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium rounded-xl transition-colors shadow-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
            Add Table
          </button>
        </div>
      </div>

      {/* ── Loading skeleton ── */}
      {loading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
          ))}
        </div>
      )}

      {/* ── Grid view ── */}
      {viewMode === 'grid' && !loading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {filtered.map((table) => {
            const res = getTableReservation(table.id);
            const coverImg = table.images?.[0];
            const coverSrc = coverImg ? `data:${coverImg.contentType};base64,${coverImg.data}` : null;
            return (
              <button key={table.id} onClick={() => { setSelectedTable(table); setGalleryIdx(0); }}
                className={`relative rounded-2xl border-2 text-left transition-all hover:shadow-lg hover:scale-[1.02] overflow-hidden ${STATUS_COLORS[table.status]} ${!table.isActive ? 'opacity-50' : ''}`}>
                {coverSrc ? (
                  <div className="relative h-28 w-full">
                    <img src={coverSrc} alt={`T${table.tableNumber}`} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                    <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
                      <span className="font-bold text-white text-base drop-shadow">T{table.tableNumber}</span>
                      <div className={`w-2 h-2 rounded-full ${STATUS_DOT[table.status]} ring-1 ring-white/50`} />
                    </div>
                    {(table.images?.length ?? 0) > 1 && (
                      <span className="absolute top-2 right-2 text-[10px] bg-black/50 text-white rounded-full px-1.5 py-0.5">
                        +{(table.images?.length ?? 0) - 1}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="h-20 flex items-center justify-center">
                    <ShapeIcon shape={table.shape ?? 'round'} className="w-10 h-8 text-gray-400 dark:text-gray-500" />
                  </div>
                )}
                <div className="p-3 pt-2">
                  {!coverSrc && (
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-gray-800 dark:text-gray-100">T{table.tableNumber}</span>
                      <div className={`w-2.5 h-2.5 rounded-full ${STATUS_DOT[table.status]}`} />
                    </div>
                  )}
                  <p className="text-xs text-gray-500 dark:text-gray-400">Cap: {table.capacity}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500 truncate">
                    {table.location}{table.floor ? ` · ${table.floor}` : ''}
                  </p>
                  {res && <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mt-1 truncate">{res.customerName}</p>}
                </div>
                {!table.isActive && (
                  <span className="absolute top-2 left-2 text-[10px] bg-gray-800/70 text-white rounded px-1.5 py-0.5">OFF</span>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="col-span-full text-center py-16 text-gray-400">No tables found.</div>
          )}
        </div>
      )}

      {/* ── List view ── */}
      {viewMode === 'list' && !loading && (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          <table className="min-w-full divide-y divide-gray-100 dark:divide-gray-700">
            <thead className="bg-gray-50 dark:bg-gray-900">
              <tr>
                {['', 'Table #', 'Capacity', 'Location / Floor', 'Shape', 'Status', 'Reservation', 'Actions'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {filtered.map((table) => {
                const res = getTableReservation(table.id);
                const thumbImg = table.images?.[0];
                const thumbSrc = thumbImg ? `data:${thumbImg.contentType};base64,${thumbImg.data}` : null;
                return (
                  <tr key={table.id} onClick={() => { setSelectedTable(table); setGalleryIdx(0); }}
                    className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors cursor-pointer">
                    <td className="pl-4 pr-2 py-2.5 w-12">
                      {thumbSrc
                        ? <img src={thumbSrc} alt="" className="w-10 h-10 rounded-lg object-cover" />
                        : <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                            <ShapeIcon shape={table.shape ?? 'round'} className="w-6 h-6 text-gray-400" />
                          </div>}
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-800 dark:text-gray-200">
                      {!table.isActive && <span className="mr-1 text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 rounded px-1">OFF</span>}
                      T{table.tableNumber}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">{table.capacity} pax</td>
                    <td className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                      {table.location}{table.floor ? ` · ${table.floor}` : ''}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400 capitalize">{table.shape ?? '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={table.status} /></td>
                    <td className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">
                      {res ? `${res.customerName} · ${formatTime(res.time)}` : '—'}
                    </td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(table)}
                          className="px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg transition-colors">Edit</button>
                        <button onClick={() => setDeleteTarget(table)}
                          className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors">Delete</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="text-center py-10 text-gray-400">No tables found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Table Detail Modal ─────────────────────────────────────────────────────── */}
      {selectedTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedTable(null)} />
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto fade-in">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-3">
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">Table {selectedTable.tableNumber}</h3>
                <StatusBadge status={selectedTable.status} />
                {!selectedTable.isActive && (
                  <span className="text-xs bg-gray-200 dark:bg-gray-700 text-gray-500 rounded px-2 py-0.5">Inactive</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => openEdit(selectedTable)}
                  className="px-3 py-1.5 text-sm text-blue-600 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 rounded-xl transition-colors">Edit</button>
                <button onClick={() => { setDeleteTarget(selectedTable); setSelectedTable(null); }}
                  className="px-3 py-1.5 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 rounded-xl transition-colors">Delete</button>
                <button onClick={() => setSelectedTable(null)} className="ml-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
              {/* Left: Image gallery */}
              <div>
                {allImages.length > 0 ? (
                  <>
                    <div className="relative rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-700 aspect-video">
                      <img src={`data:${allImages[galleryIdx].contentType};base64,${allImages[galleryIdx].data}`} alt={`Table ${selectedTable.tableNumber} photo ${galleryIdx + 1}`}
                        className="w-full h-full object-cover" />
                      {allImages.length > 1 && (
                        <>
                          <button onClick={() => setGalleryIdx((i) => (i - 1 + allImages.length) % allImages.length)}
                            className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                          </button>
                          <button onClick={() => setGalleryIdx((i) => (i + 1) % allImages.length)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                          </button>
                          <span className="absolute bottom-2 right-2 text-xs text-white bg-black/50 rounded-full px-2 py-0.5">
                            {galleryIdx + 1} / {allImages.length}
                          </span>
                        </>
                      )}
                    </div>
                    {allImages.length > 1 && (
                      <div className="flex gap-1.5 mt-2 overflow-x-auto pb-1">
                        {allImages.map((img, i) => (
                          <button key={i} onClick={() => setGalleryIdx(i)}
                            className={`flex-shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 transition-all ${i === galleryIdx ? 'border-primary-500' : 'border-transparent opacity-50 hover:opacity-100'}`}>
                            <img src={`data:${img.contentType};base64,${img.data}`} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="aspect-video rounded-xl bg-gray-100 dark:bg-gray-700 flex flex-col items-center justify-center gap-2">
                    <ShapeIcon shape={selectedTable.shape ?? 'round'} className="w-16 h-16 text-gray-300 dark:text-gray-600" />
                    <p className="text-xs text-gray-400">No photos</p>
                  </div>
                )}
              </div>

              {/* Right: Info + status controls */}
              <div className="flex flex-col gap-4">
                <div className="space-y-2.5">
                  {[
                    { label: 'Capacity', value: `${selectedTable.capacity} persons` },
                    { label: 'Location', value: selectedTable.location },
                    { label: 'Floor / Area', value: selectedTable.floor || '—' },
                    { label: 'Shape', value: selectedTable.shape ? selectedTable.shape.charAt(0).toUpperCase() + selectedTable.shape.slice(1) : '—' },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex justify-between text-sm">
                      <span className="text-gray-500 dark:text-gray-400">{label}</span>
                      <span className="font-medium text-gray-800 dark:text-gray-200">{value}</span>
                    </div>
                  ))}
                  {selectedTable.notes && (
                    <p className="text-xs text-gray-400 italic pt-2 border-t border-gray-100 dark:border-gray-700">
                      "{selectedTable.notes}"
                    </p>
                  )}
                </div>

                {selectedRes && (
                  <div className="p-3 bg-blue-50 dark:bg-blue-900/10 rounded-xl border border-blue-100 dark:border-blue-800">
                    <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase mb-1.5">Current Reservation</p>
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200">{selectedRes.customerName}</p>
                    <p className="text-xs text-gray-500">{selectedRes.date} · {formatTime(selectedRes.time)} · Party of {selectedRes.partySize}</p>
                    {selectedRes.notes && <p className="text-xs text-gray-400 mt-1 italic">"{selectedRes.notes}"</p>}
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-2">Update Status</p>
                  <div className="flex flex-col gap-2">
                    {(['available', 'reserved', 'occupied'] as TableStatus[]).map((s) => (
                      <button key={s} onClick={() => handleStatusChange(selectedTable, s)}
                        disabled={selectedTable.status === s}
                        className={`py-2 px-4 rounded-xl text-sm font-medium transition-colors capitalize disabled:opacity-40 ${STATUS_BTN[s]}`}>
                        Set {s}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Add / Edit Modal ───────────────────────────────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeModal} />
          <div className="relative bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col fade-in">
            {/* Modal header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex-shrink-0">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                {editingTable ? `Edit Table ${editingTable.tableNumber}` : 'Add New Table'}
              </h3>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            {/* Modal body */}
            <div className="overflow-y-auto flex-1 p-6 space-y-7">

              {/* Step 1 – Basic info */}
              <section>
                <SectionLabel step={1} title="Basic Information" />
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Table Number *</label>
                    <input value={form.tableNumber} onChange={(e) => setForm((f) => ({ ...f, tableNumber: e.target.value }))}
                      placeholder="e.g. 5" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Capacity *</label>
                    <input type="number" min={1} max={100} value={form.capacity}
                      onChange={(e) => setForm((f) => ({ ...f, capacity: Number(e.target.value) }))}
                      className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Location *</label>
                    <input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                      placeholder="e.g. Terrace, Indoor, Garden" className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Floor / Area</label>
                    <input value={form.floor} onChange={(e) => setForm((f) => ({ ...f, floor: e.target.value }))}
                      placeholder="e.g. Ground Floor, Rooftop" className={inputCls} />
                  </div>
                </div>
              </section>

              {/* Step 2 – Shape */}
              <section>
                <SectionLabel step={2} title="Table Shape" />
                <div className="grid grid-cols-3 gap-3 mt-3">
                  {(['round', 'square', 'rectangle'] as TableShape[]).map((s) => (
                    <button key={s} type="button" onClick={() => setForm((f) => ({ ...f, shape: s }))}
                      className={`flex flex-col items-center gap-2 py-4 px-2 rounded-xl border-2 transition-all ${form.shape === s ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'}`}>
                      <ShapeIcon shape={s} className={`w-10 h-8 ${form.shape === s ? 'text-primary-600 dark:text-primary-400' : 'text-gray-400'}`} />
                      <span className={`text-xs font-medium capitalize ${form.shape === s ? 'text-primary-600 dark:text-primary-400' : 'text-gray-500'}`}>{s}</span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Step 3 – Settings */}
              <section>
                <SectionLabel step={3} title="Settings" />
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Status</label>
                    <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TableStatus }))}
                      className={inputCls}>
                      <option value="available">Available</option>
                      <option value="reserved">Reserved</option>
                      <option value="occupied">Occupied</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-3 pt-5">
                    <button type="button" onClick={() => setForm((f) => ({ ...f, isActive: !f.isActive }))}
                      className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${form.isActive ? 'bg-primary-600' : 'bg-gray-200 dark:bg-gray-600'}`}>
                      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${form.isActive ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                    <span className="text-sm text-gray-700 dark:text-gray-300">{form.isActive ? 'Active' : 'Inactive'}</span>
                  </div>
                </div>
              </section>

              {/* Step 4 – Notes */}
              <section>
                <SectionLabel step={4} title="Notes" />
                <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  rows={2} placeholder="Special notes, features, or arrangement details…"
                  className={`${inputCls} mt-3 resize-none`} />
              </section>

              {/* Step 5 – Photos */}
              <section>
                <SectionLabel step={5} title="Photos" />
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`mt-3 border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors select-none ${isDragging ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/10' : 'border-gray-200 dark:border-gray-700 hover:border-primary-400 hover:bg-gray-50 dark:hover:bg-gray-700/30'}`}>
                  <svg className="w-8 h-8 mx-auto mb-2 text-gray-300 dark:text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    Drop images here or <span className="text-primary-600 dark:text-primary-400 font-medium">browse files</span>
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">PNG, JPG, WEBP — multiple files supported</p>
                </div>
                <input ref={fileInputRef} type="file" multiple accept="image/*" className="hidden"
                  onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />

                {(existingImages.length > 0 || newPreviews.length > 0) && (
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {existingImages.map((img, i) => (
                      <div key={`ex-${i}`} className="relative group rounded-xl overflow-hidden aspect-square bg-gray-100 dark:bg-gray-700">
                        <img src={`data:${img.contentType};base64,${img.data}`} alt="" className="w-full h-full object-cover" />
                        <button type="button" onClick={() => removeExistingImage(img)}
                          className="absolute top-1 right-1 w-5 h-5 bg-red-500 hover:bg-red-600 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow">
                          ×
                        </button>
                      </div>
                    ))}
                    {newPreviews.map((preview, i) => (
                      <div key={`new-${i}`} className="relative group rounded-xl overflow-hidden aspect-square bg-gray-100 dark:bg-gray-700 ring-2 ring-primary-400 ring-offset-1 dark:ring-offset-gray-800">
                        <img src={preview} alt="" className="w-full h-full object-cover" />
                        <div className="absolute top-1 left-1 bg-primary-500 text-white text-[9px] font-bold rounded px-1">NEW</div>
                        <button type="button" onClick={() => removeNewFile(i)}
                          className="absolute top-1 right-1 w-5 h-5 bg-red-500 hover:bg-red-600 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow">
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Modal footer */}
            <div className="px-6 py-4 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between flex-shrink-0">
              <p className="text-xs text-gray-400">
                {existingImages.length + newFiles.length > 0
                  ? `${existingImages.length + newFiles.length} photo${existingImages.length + newFiles.length !== 1 ? 's' : ''}`
                  : ''}
                {saving && newFiles.length > 0 && compressProgress > 0
                  ? ` · Compressing ${compressProgress}%`
                  : ''}
              </p>
              <div className="flex gap-3">
                <button onClick={closeModal} disabled={saving}
                  className="px-4 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-xl hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors disabled:opacity-60">
                  Cancel
                </button>
                <button onClick={handleSave} disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-60 rounded-xl transition-colors flex items-center gap-2">
                  {saving && <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  {editingTable ? 'Save Changes' : 'Create Table'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirm ── */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete Table"
        message={`Permanently delete Table ${deleteTarget?.tableNumber}? All associated photos will also be removed. This cannot be undone.`}
        confirmLabel="Delete Table"
        variant="danger"
        onConfirm={() => deleteTarget && handleDelete(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ── Small helpers ──────────────────────────────────────────────────────────────

function SectionLabel({ step, title }: { step: number; title: string }) {
  return (
    <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
      <span className="w-6 h-6 rounded-full bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400 text-xs flex items-center justify-center font-bold flex-shrink-0">
        {step}
      </span>
      {title}
    </h4>
  );
}
