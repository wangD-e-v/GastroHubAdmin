import { Timestamp } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';

export function formatDate(date: string | Timestamp, fmt = 'MMM d, yyyy'): string {
  if (!date) return '—';
  if (date instanceof Timestamp) {
    return format(date.toDate(), fmt);
  }
  return format(parseISO(date), fmt);
}

export function formatTime(time: string): string {
  if (!time) return '—';
  const [h, m] = time.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(amount);
}

export function formatTimestamp(ts: Timestamp | undefined): string {
  if (!ts) return '—';
  return format(ts.toDate(), 'MMM d, yyyy h:mm a');
}

export function todayString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function generateId(): string {
  return Math.random().toString(36).substr(2, 9).toUpperCase();
}

export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    available: 'green',
    confirmed: 'green',
    active: 'green',
    paid: 'green',
    seated: 'blue',
    pending: 'yellow',
    reserved: 'yellow',
    open: 'yellow',
    occupied: 'red',
    cancelled: 'red',
    deactivated: 'red',
    voided: 'red',
    inactive: 'gray',
    restricted: 'orange',
    completed: 'purple',
  };
  return map[status] ?? 'gray';
}
