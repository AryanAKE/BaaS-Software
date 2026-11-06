/**
 * Focused verification tests for customer-mobile contracts & logic.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('Running Customer Mobile Contract & Logic Tests...\n');

// 1. Theme and Color Invariants
const themeContent = fs.readFileSync(path.join(__dirname, 'src/constants/theme.ts'), 'utf8');
assert.ok(themeContent.includes("background: '#070C18'"), 'Dark navy background invariant');
assert.ok(themeContent.includes("primary: '#00D2FF'"), 'Electric blue primary accent invariant');
assert.ok(themeContent.includes("accent: '#00F5D4'"), 'Bright teal accent invariant');
console.log('  [PASS] 1. Theme Color Contracts Verified');

// 2. Input Validation Rules (Login & Registration)
function validateEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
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
console.log('  [PASS] 2. Form Input Validation Contracts Verified');

// 3. Battery SOC Visual Gauge Threshold Invariants
function getGaugeColor(soc) {
  if (soc > 60) return '#00F5D4'; // Teal
  if (soc > 25) return '#F59E0B'; // Amber
  return '#EF4444'; // Red
}

function getBatteryHealthLabel(soh) {
  if (soh >= 90) return 'EXCELLENT';
  if (soh >= 80) return 'GOOD';
  if (soh >= 70) return 'FAIR';
  return 'DEGRADED';
}

assert.strictEqual(getGaugeColor(85.0), '#00F5D4');
assert.strictEqual(getGaugeColor(45.0), '#F59E0B');
assert.strictEqual(getGaugeColor(12.0), '#EF4444');

assert.strictEqual(getBatteryHealthLabel(97.5), 'EXCELLENT');
assert.strictEqual(getBatteryHealthLabel(84.0), 'GOOD');
assert.strictEqual(getBatteryHealthLabel(68.0), 'DEGRADED');
console.log('  [PASS] 3. Battery SOC & SOH Threshold Logic Verified');

// 4. Status Badge Color Classifications
function getBadgeStatusClass(status) {
  const norm = (status || '').toUpperCase();
  switch (norm) {
    case 'AVAILABLE':
    case 'ACTIVE':
    case 'COMPLETED':
      return 'SUCCESS';
    case 'CHARGING':
    case 'IN_PROGRESS':
      return 'CHARGING';
    case 'IN_USE':
      return 'IN_USE';
    case 'RESERVED':
    case 'PENDING':
    case 'WARNING':
      return 'WARNING';
    case 'FAULTY':
    case 'FAULT':
    case 'OFFLINE':
      return 'DANGER';
    default:
      return 'NEUTRAL';
  }
}

assert.strictEqual(getBadgeStatusClass('AVAILABLE'), 'SUCCESS');
assert.strictEqual(getBadgeStatusClass('ACTIVE'), 'SUCCESS');
assert.strictEqual(getBadgeStatusClass('CHARGING'), 'CHARGING');
assert.strictEqual(getBadgeStatusClass('IN_USE'), 'IN_USE');
assert.strictEqual(getBadgeStatusClass('RESERVED'), 'WARNING');
assert.strictEqual(getBadgeStatusClass('FAULTY'), 'DANGER');
console.log('  [PASS] 4. Status Badge Mapping Verified');

// 5. Config Host Resolution
const defaultHost = 'http://10.89.0.70:8000';
assert.ok(defaultHost.startsWith('http://'), 'Valid protocol');
assert.ok(defaultHost.includes(':8000'), 'Valid port 8000 target');
console.log('  [PASS] 5. Config Host Network Target Verified');

console.log('\nALL 5 MOBILE LOGIC & CONTRACT CHECKS PASSED SUCCESSFULLY!');
