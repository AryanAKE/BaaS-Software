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

export interface UpdateProfilePayload {
  full_name?: string;
  phone?: string;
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
  charge_cycles: number;
  status: BatteryStatus;
  is_active: boolean;
  updated_at: string;
}

export interface TelemetryRecord {
  id: number;
  recorded_at: string;
  soc: number;
  soh: number;
  voltage: number;
  current: number;
  temperature: number;
  power_kw: number;
  is_charging: boolean;
}

export interface SafetyAlert {
  id: number;
  battery_id?: number;
  alert_type: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  message: string;
  triggered_value: number | null;
  threshold_value: number | null;
  is_resolved: boolean;
  created_at: string;
}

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

export interface Plan {
  id: number;
  name: string;
  description: string;
  billing_cycle: BillingCycle;
  price_inr: number;
  swaps_included: number;
  swap_discount_pct: number;
  is_active: boolean;
}

export interface SubscribePayload {
  plan_id: number;
  simulate_failure?: boolean;
}

export type StationStatus = 'ACTIVE' | 'MAINTENANCE' | 'OFFLINE';
export type SlotStatus = 'AVAILABLE' | 'CHARGING' | 'RESERVED' | 'FAULT' | 'EMPTY';

export interface SlotDetail {
  id: number;
  slot_number: number;
  status: SlotStatus;
  battery_id: number | null;
  battery_uid?: string | null;
  battery_type?: string | null;
  battery_soc?: number | null;
}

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
  operator_name?: string | null;
  operator_email?: string | null;
  updated_at: string;
}

export interface StationAvailability {
  station_id: number;
  station_name: string;
  station_status: StationStatus;
  total_slots: number;
  supported_battery_types: string[];
  available_batteries: number;
  charging_batteries: number;
  active_reservations: number;
  available_capacity: number;
  reserved_slots: number;
  empty_slots: number;
  fault_slots: number;
  slots: SlotDetail[];
}

export type ReservationStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'CHECKED_IN'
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

export interface CreateReservationPayload {
  station_id: number;
  vehicle_id: number;
  scheduled_time?: string;
  notes?: string;
}

export interface SwapHistory {
  id: number;
  reservation_id: number | null;
  station_id: number;
  station_name?: string | null;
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

export interface Vehicle {
  id: number;
  owner_id: number;
  make: string;
  model: string;
  year: number;
  license_plate: string;
  battery_type: string;
  battery_capacity_kwh: number;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateVehiclePayload {
  make: string;
  model: string;
  year: number;
  license_plate: string;
  battery_type: string;
  battery_capacity_kwh: number;
  is_primary?: boolean;
}

export interface Transaction {
  id: number;
  user_id: number;
  transaction_type: 'SUBSCRIPTION_PURCHASE' | 'PAY_PER_SWAP' | 'REFUND';
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  amount_inr: number;
  description: string;
  gateway_reference: string | null;
  failure_reason: string | null;
  created_at: string;
}

export type DeliveryType = 'BREAKDOWN' | 'DISASTER_EMERGENCY';
export type DeliveryStatus = 'PENDING' | 'DISPATCHED' | 'DELIVERED' | 'CANCELLED';

export interface ServiceRequest {
  id: number;
  customer_id: number;
  vehicle_id: number | null;
  vehicle_label: string | null;
  station_id: number | null;
  station_name: string | null;
  request_type: DeliveryType;
  status: DeliveryStatus;
  location_address: string;
  latitude: number | null;
  longitude: number | null;
  contact_phone: string | null;
  notes: string | null;
  estimated_eta_minutes: number;
  fee_inr: number;
  created_at: string;
}

export interface CreateServiceRequestPayload {
  vehicle_id?: number;
  station_id?: number;
  request_type: DeliveryType;
  location_address: string;
  latitude?: number;
  longitude?: number;
  contact_phone?: string;
  notes?: string;
}
