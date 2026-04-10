import { capitalize } from '../../../utils/helpers';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
}

const colorMap: Record<string, string> = {
  // greens
  available: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  confirmed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  active: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  paid: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  completed: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300',
  // blues
  seated: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  admin: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  // yellows
  pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  reserved: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  open: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300',
  // oranges
  restricted: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
  // reds
  occupied: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  deactivated: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  voided: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  // grays
  inactive: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400',
  // staff — green
  staff: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
};

export default function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const color = colorMap[status.toLowerCase()] ?? 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400';
  const sz = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm';
  return (
    <span className={`inline-flex items-center font-medium rounded-full ${sz} ${color}`}>
      {capitalize(status)}
    </span>
  );
}
