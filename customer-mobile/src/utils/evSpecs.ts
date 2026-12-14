/**
 * Real-World EV Battery Specifications (Capacity & Voltage Bands)
 * Cars:
 *  - Entry Level:  17–24 kWh  | 115–320 V
 *  - Mid-Size:     35–50 kWh  | 320–400 V
 *  - Long Range:   60–85 kWh  | 400–800 V
 * Motorcycles / 2-Wheelers:
 *  - Small / Commuter:    2.5–3.5 kWh | 40–50 V
 *  - Mid-Size:            4.5–5.0 kWh | 50–60 V
 *  - Large / Performance: 7–11 kWh    | 45–110 V
 */

export interface EvPreset {
  make: string;
  model: string;
  pack: string;
  kwh: string;
  voltageBand: string;
  category: string;
}

export const EV_QUICK_PRESETS: EvPreset[] = [
  {
    make: 'Ather',
    model: '450X',
    pack: 'LFP_48V_30AH',
    kwh: '2.9',
    voltageBand: '40–50V',
    category: '2W Commuter (2.5–3.5 kWh)',
  },
  {
    make: 'Ola',
    model: 'S1 Pro+',
    pack: 'LFP_48V_30AH',
    kwh: '4.8',
    voltageBand: '50–60V',
    category: '2W Mid-Size (4.5–5.0 kWh)',
  },
  {
    make: 'Ultraviolette',
    model: 'F77 Mach 2',
    pack: 'LFP_60V_40AH',
    kwh: '10.3',
    voltageBand: '45–110V',
    category: '2W Performance (7–11 kWh)',
  },
  {
    make: 'Tata',
    model: 'Tiago EV',
    pack: 'LFP_48V_30AH',
    kwh: '24.0',
    voltageBand: '115–320V',
    category: 'Entry Car (17–24 kWh)',
  },
  {
    make: 'Hyundai',
    model: 'Creta EV',
    pack: 'LFP_48V_30AH',
    kwh: '45.0',
    voltageBand: '320–400V',
    category: 'Mid-Size Car (35–50 kWh)',
  },
  {
    make: 'Hyundai',
    model: 'Ioniq 5',
    pack: 'LFP_60V_40AH',
    kwh: '72.6',
    voltageBand: '400–800V',
    category: 'Long Range Car (60–85 kWh)',
  },
];

export function resolveEvSpecBand(capacityKwh: number): {
  label: string;
  capacityRange: string;
  voltageRange: string;
  nominalVoltage: number;
} {
  if (capacityKwh >= 55) {
    return {
      label: 'Long-Range / Performance Car',
      capacityRange: '60–85 kWh',
      voltageRange: '400–800 V',
      nominalVoltage: 600,
    };
  }
  if (capacityKwh >= 30) {
    return {
      label: 'Mid-Size EV Car',
      capacityRange: '35–50 kWh',
      voltageRange: '320–400 V',
      nominalVoltage: 360,
    };
  }
  if (capacityKwh >= 15) {
    return {
      label: 'Entry-Level EV Car',
      capacityRange: '17–24 kWh',
      voltageRange: '115–320 V',
      nominalVoltage: 240,
    };
  }
  if (capacityKwh >= 6.5) {
    return {
      label: 'Performance E-Motorcycle',
      capacityRange: '7–11 kWh',
      voltageRange: '45–110 V',
      nominalVoltage: 96,
    };
  }
  if (capacityKwh >= 4.0) {
    return {
      label: 'Mid-Size E-Motorcycle',
      capacityRange: '4.5–5.0 kWh',
      voltageRange: '50–60 V',
      nominalVoltage: 54,
    };
  }
  return {
    label: 'Commuter 2-Wheeler',
    capacityRange: '2.5–3.5 kWh',
    voltageRange: '40–50 V',
    nominalVoltage: 48,
  };
}

export function estimateRangeKm(soc: number, capacityKwh: number): number {
  const usableKwh = (Math.max(0, Math.min(100, soc)) / 100) * capacityKwh;
  // ~140 Wh/km for cars (>=15 kWh), ~28 Wh/km for 2-wheelers
  const kwhPerKm = capacityKwh >= 15 ? 0.14 : 0.028;
  return Math.max(0, Math.round(usableKwh / kwhPerKm));
}
