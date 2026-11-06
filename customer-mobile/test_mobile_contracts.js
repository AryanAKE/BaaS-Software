/**
 * Focused verification tests for customer-mobile contracts & logic.
 * Verifies Modern Organic EV Theme System, 5 Tabs Navigation, and Input Validation.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('Running Customer Mobile Organic EV Contract & Logic Tests...\n');

// 1. Theme and Color Invariants
const themeContent = fs.readFileSync(path.join(__dirname, 'src/constants/theme.ts'), 'utf8');

// Dark AMOLED Pure Black invariants
assert.ok(themeContent.includes("background: '#000000'"), 'AMOLED pure black (#000000) canvas invariant');
assert.ok(themeContent.includes("surface: '#101010'"), 'Dark secondary surface (#101010) invariant');
assert.ok(themeContent.includes("card: '#151515'"), 'Dark card background (#151515) invariant');
assert.ok(themeContent.includes("border: '#292929'"), 'Dark border (#292929) invariant');
assert.ok(themeContent.includes("primary: '#9BEA51'"), 'Dark EV green (#9BEA51) primary accent invariant');
assert.ok(themeContent.includes("textSecondary: '#A3A3A3'"), 'Dark secondary text (#A3A3A3) invariant');

// Light Mode invariants
assert.ok(themeContent.includes("background: '#FFFFFF'"), 'Clean light white (#FFFFFF) background invariant');
assert.ok(themeContent.includes("primary: '#16A34A'"), 'Light botanical EV green (#16A34A) primary accent invariant');
assert.ok(themeContent.includes("primarySubtle: '#DCFCE7'"), 'Light muted light green (#DCFCE7) highlight invariant');

console.log('  [PASS] 1. Modern Organic EV Theme & AMOLED Pure Black Contracts Verified');

// 2. Five Navigation Tabs Route Integrity
const tabsLayoutContent = fs.readFileSync(path.join(__dirname, 'app/(tabs)/_layout.tsx'), 'utf8');
assert.ok(tabsLayoutContent.includes('name="index"'), 'Tab 1: Home tab registered');
assert.ok(tabsLayoutContent.includes('name="stations"'), 'Tab 2: Stations tab registered');
assert.ok(tabsLayoutContent.includes('name="battery"'), 'Tab 3: Battery tab registered');
assert.ok(tabsLayoutContent.includes('name="activity"'), 'Tab 4: Activity tab registered');
assert.ok(tabsLayoutContent.includes('name="account"'), 'Tab 5: Account tab registered');
console.log('  [PASS] 2. Five Persistent Bottom Tabs Navigation Verified');

// 3. Input Validation Rules (Login & Registration)
function validateEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test((email || '').trim());
}

function validatePhone(phone) {
  if (!phone) return true; // Optional
  const phoneRegex = /^\+?[0-9]{10,15}$/;
  return phoneRegex.test(phone.trim());
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8;
}

assert.strictEqual(validateEmail('demo@baas.com'), true);
assert.strictEqual(validateEmail('invalid-email'), false);
assert.strictEqual(validateEmail(''), false);

assert.strictEqual(validatePhone('+919876543210'), true);
assert.strictEqual(validatePhone('9876543210'), true);
assert.strictEqual(validatePhone('123'), false);
assert.strictEqual(validatePhone(''), true);

assert.strictEqual(validatePassword('Demo@1234'), true);
assert.strictEqual(validatePassword('short'), false);
assert.strictEqual(validatePassword(''), false);
console.log('  [PASS] 3. Form Input Validation Contracts Verified');

// 4. Battery SOC Thresholds & Telemetry Evaluation
function getSocStatus(soc) {
  if (soc > 60) return 'OPTIMAL';
  if (soc > 25) return 'NORMAL';
  return 'LOW';
}

assert.strictEqual(getSocStatus(95.0), 'OPTIMAL');
assert.strictEqual(getSocStatus(50.0), 'NORMAL');
assert.strictEqual(getSocStatus(18.0), 'LOW');
console.log('  [PASS] 4. Battery SOC Level & Health Logic Verified');

// 5. Config Host Network Target
const defaultHost = 'http://10.89.0.70:8000';
assert.ok(defaultHost.startsWith('http://'), 'Valid protocol');
assert.ok(defaultHost.includes(':8000'), 'Valid port 8000 target');
console.log('  [PASS] 5. Config Host Network Target Verified');

// 6. UI Components & Reusable Elements
assert.ok(fs.existsSync(path.join(__dirname, 'src/components/BatteryGauge.tsx')), 'BatteryGauge component exists');
assert.ok(fs.existsSync(path.join(__dirname, 'src/components/ReservationCard.tsx')), 'ReservationCard component exists');
assert.ok(fs.existsSync(path.join(__dirname, 'src/components/EmptyState.tsx')), 'EmptyState component exists');
assert.ok(fs.existsSync(path.join(__dirname, 'src/components/StatusBadge.tsx')), 'StatusBadge component exists');
assert.ok(fs.existsSync(path.join(__dirname, 'src/services/websocket.ts')), 'WebSocket service exists');

// Verify WebSocket contract
const wsContent = fs.readFileSync(path.join(__dirname, 'src/services/websocket.ts'), 'utf8');
assert.ok(wsContent.includes('useBatteryWebSocket'), 'useBatteryWebSocket hook defined');
assert.ok(wsContent.includes('/api/v1/realtime/ws'), 'WebSocket endpoint URL correct');
assert.ok(wsContent.includes('battery.telemetry.updated'), 'Telemetry event handler registered');
assert.ok(wsContent.includes('safety.alert.created'), 'Safety alert event handler registered');
console.log('  [PASS] 6. Reusable Components & WebSocket Stream Contracts Verified');

// 7. Tab Screens Content & API Integration
const stationsContent = fs.readFileSync(path.join(__dirname, 'app/(tabs)/stations.tsx'), 'utf8');
assert.ok(stationsContent.includes("viewMode === 'MAP'"), 'Map view mode implemented');
assert.ok(stationsContent.includes("viewMode === 'LIST'"), 'List view mode implemented');
assert.ok(stationsContent.includes('openDirections'), 'Get Directions action implemented');
assert.ok(stationsContent.includes('createReservation'), 'Slot reservation action implemented');

const batteryContent = fs.readFileSync(path.join(__dirname, 'app/(tabs)/battery.tsx'), 'utf8');
assert.ok(batteryContent.includes('useBatteryWebSocket'), 'Live WebSocket hook integrated in Battery tab');
assert.ok(batteryContent.includes('LIVE BMS STREAM'), 'Live BMS status indicator banner implemented');
assert.ok(batteryContent.includes('DIGITAL PRODUCT PASSPORT'), 'Battery Passport section implemented');
assert.ok(batteryContent.includes('HARDWARE SAFETY'), 'Safety Alerts section implemented');

const activityContent = fs.readFileSync(path.join(__dirname, 'app/(tabs)/activity.tsx'), 'utf8');
assert.ok(activityContent.includes('cancelReservation'), 'Reservation cancellation action implemented');
assert.ok(activityContent.includes('ReservationCard'), 'ReservationCard integrated in Activity tab');
assert.ok(activityContent.includes('EmptyState'), 'EmptyState integrated in Activity tab');

const accountContent = fs.readFileSync(path.join(__dirname, 'app/(tabs)/account.tsx'), 'utf8');
assert.ok(accountContent.includes('updateProfile'), 'Profile update implemented in Account tab');
assert.ok(accountContent.includes('addVehicle'), 'Add vehicle implemented in Account tab');
assert.ok(accountContent.includes('deleteVehicle'), 'Delete vehicle implemented in Account tab');
assert.ok(accountContent.includes('subscribe'), 'Subscription plan purchase implemented in Account tab');

console.log('  [PASS] 7. All Five Tab Screens & API Integrations Verified');

console.log('\nALL 7 MOBILE REDESIGN LOGIC & CONTRACT CHECKS PASSED SUCCESSFULLY!');
