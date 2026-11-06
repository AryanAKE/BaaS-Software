/**
 * BaaS Customer Mobile — TypeScript API Definitions
 * Matches FastAPI backend v1 response and request schemas.
 */

export type UserRole = 'CUSTOMER' | 'OPERATOR' | 'ADMIN';

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  is_verified: boolean;
  profile_picture_url: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  phone?: string;
  password: string;
}

export type BatteryStatus =
  | 'AVAILABLE'
  | 'CHARGING'
  | 'IN_USE'
  | 'RESERVED'
  | 'FAULTY'
  | 'MAINTENANCE'
  | 'RETIRED';

export interface BatteryPassport {
  id: number;
  battery_uid: string;
  qr_code: string;
  manufacturer: string;
  model_name: string;
  battery_type: string;
  capacity_kwh: number;
  nominal_voltage: number;
  manufacture_date: string;
  warranty_expiry: string;
  soh: number;
  soc: number;
  charge_cycles: int;
  status: BatteryStatus;
  is_active: boolean;
  updated_at: string;
}

// Helper int type alias
type int = number;

export type BillingCycle = 'MONTHLY' | 'ANNUAL' | 'PAY_PER_SWAP';

export interface Subscription {
  id: number;
  plan_id: number;
  plan_name: string;
  plan_description: string | null;
  billing_cycle: BillingCycle;
  price_inr: number;
  swaps_included: number;
  swaps_used: number;
  remaining_swaps: number | null; // null = unlimited
  started_at: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export type StationStatus = 'ACTIVE' | 'MAINTENANCE' | 'OFFLINE';

export interface Station {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  status: StationStatus;
  total_slots: number;
  supported_battery_types: string[];
  image_url: string | null;
  available_batteries: number;
  charging_batteries: number;
  active_reservations: number;
  available_capacity: number;
  updated_at: string;
}

export type ReservationStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface Reservation {
  id: number;
  customer_id: number;
  station_id: number;
  station_name: string | null;
  station_address: string | null;
  vehicle_id: number;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_license_plate: string | null;
  vehicle_battery_type: string | null;
  status: ReservationStatus;
  scheduled_time: string;
  expires_at: string;
  price_amount: number;
  currency: string;
  transaction_id: number | null;
  notes: string | null;
  created_at: string;
}

export interface SwapHistory {
  id: number;
  reservation_id: number | null;
  station_id: number;
  customer_id: number;
  battery_returned_id: number | null;
  battery_given_id: number | null;
  battery_given_soc: number | null;
  battery_given_soh: number | null;
  swap_started_at: string;
  swap_completed_at: string | null;
  amount_charged: number;
  currency: string;
  created_at: string;
}
