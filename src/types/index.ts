import { Timestamp } from 'firebase/firestore';

// ─── User ─────────────────────────────────────────────────────────────────────
export type UserRole = 'admin' | 'staff' | 'customer';
export type UserStatus = 'active' | 'inactive';

export interface AppUser {
  id: string;
  displayName: string;
  username: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Timestamp;
}

// ─── Table ────────────────────────────────────────────────────────────────────
export type TableStatus = 'available' | 'reserved' | 'occupied';
export type TableShape = 'round' | 'square' | 'rectangle';

export interface TableImage {
  name: string;        // original filename
  contentType: string; // e.g. 'image/jpeg'
  data: string;        // base64-encoded image data (no data URI prefix)
}

export interface RestaurantTable {
  id: string;
  tableNumber: string;
  capacity: number;
  location: string;
  floor?: string;
  shape?: TableShape;
  status: TableStatus;
  isActive: boolean;
  notes?: string;
  images?: TableImage[];
  createdAt?: Timestamp;
}

// ─── Reservation ──────────────────────────────────────────────────────────────
export type ReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled';

export interface Reservation {
  id: string;
  customerName: string;
  contactNumber: string;
  email?: string;
  date: string;   // YYYY-MM-DD
  time: string;   // HH:MM
  partySize: number;
  tableId: string;
  status: ReservationStatus;
  notes: string;
  createdAt: Timestamp;
  createdBy: string;
}

// ─── Customer ─────────────────────────────────────────────────────────────────
export type CustomerStatus = 'active' | 'restricted' | 'deactivated';

export interface Customer {
  id: string;
  fullName: string;
  email: string;
  contactNumber: string;
  profilePhotoUrl?: string;
  accountStatus: CustomerStatus;
  createdAt: Timestamp;
}

// ─── Billing ──────────────────────────────────────────────────────────────────
export type PaymentMethod = 'cash' | 'card' | 'gcash' | 'maya';
export type BillingStatus = 'open' | 'paid' | 'voided';

export interface LineItem {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Bill {
  id: string;
  tableId: string;
  customerId?: string;
  customerName: string;
  lineItems: LineItem[];
  totalAmount: number;
  amountTendered: number;
  change: number;
  paymentMethod: PaymentMethod;
  status: BillingStatus;
  voidReason?: string;
  createdAt: Timestamp;
  paidAt?: Timestamp;
}

// ─── Settings ─────────────────────────────────────────────────────────────────
export interface OperatingHours {
  open: string;
  close: string;
}

export interface Settings {
  restaurantName: string;
  address: string;
  contactNumber: string;
  email: string;
  operatingHours: Record<string, OperatingHours>;
  theme: 'light' | 'dark';
  accentColor: string;
  dateFormat: string;
  description?: string;
}

// ─── Reports ──────────────────────────────────────────────────────────────────
export interface DateRange {
  start: string;
  end: string;
}

// ─── Auth Context ─────────────────────────────────────────────────────────────
export interface AuthContextType {
  currentUser: import('firebase/auth').User | null;
  userProfile: AppUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}
