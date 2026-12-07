/**
 * Controller identification and button profiles (TC-04, IN-01..IN-04).
 * Logical buttons follow the W3C "standard" gamepad layout, which is positional.
 */

export type Btn =
  | 'south' | 'east' | 'west' | 'north' | 'l1' | 'r1' | 'l2' | 'r2' | 'select' | 'start'
  | 'l3' | 'r3' | 'up' | 'down' | 'left' | 'right' | 'home' | 'touchpad';

export const STANDARD_BUTTONS: Btn[] = [
  'south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'select', 'start',
  'l3', 'r3', 'up', 'down', 'left', 'right', 'home', 'touchpad',
];

export type Family = 'ps' | 'xbox' | 'nintendo' | 'generic';

export interface Profile {
  /** Button index for each logical button. */
  buttons: Partial<Record<Btn, number>>;
  /** Axis indices: left stick x/y, right stick x/y. */
  axes: { lx: number; ly: number; rx: number; ry: number };
  /** Some HID pads report the D-pad as a single "hat" axis. */
  hatAxis?: number;
}

export const STANDARD_PROFILE: Profile = {
  buttons: Object.fromEntries(STANDARD_BUTTONS.map((b, i) => [b, i])) as Profile['buttons'],
  axes: { lx: 0, ly: 1, rx: 2, ry: 3 },
};

/** Vendor/product IDs parsed from gamepad.id; the format differs per browser (Appendix A row 12). */
export function parseIds(id: string): { vendor: string | null; product: string | null } {
  // Chrome: "Name (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)" / "Name (Vendor: 1234 Product: 5678)"
  let m = /Vendor:\s*([0-9a-f]{4})\s*Product:\s*([0-9a-f]{4})/i.exec(id);
  if (m) return { vendor: m[1].toLowerCase(), product: m[2].toLowerCase() };
  // Firefox: "054c-0ce6-Name"
  m = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
  if (m) return { vendor: m[1].padStart(4, '0').toLowerCase(), product: m[2].padStart(4, '0').toLowerCase() };
  return { vendor: null, product: null };
}

/** Controller family for button prompts (AR-11): vendor ID first, then the name. */
export function familyOf(id: string): Family {
  const { vendor } = parseIds(id);
  if (vendor === '054c') return 'ps';
  if (vendor === '045e') return 'xbox';
  if (vendor === '057e') return 'nintendo';
  const n = id.toLowerCase();
  if (/dualsense|dualshock|playstation|wireless controller|ps[345]/.test(n)) return 'ps';
  if (/xbox|xinput|microsoft/.test(n)) return 'xbox';
  if (/pro controller|joy-con|nintendo|switch/.test(n)) return 'nintendo';
  return 'generic';
}

/** Stable key for "the same controller model" (saved mappings, IN-04). */
export function modelKey(id: string): string {
  const { vendor, product } = parseIds(id);
  if (vendor && product) return `${vendor}:${product}`;
  return id.replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 80);
}

/**
 * Built-in profiles for controllers that some browsers report without the standard mapping (IN-02).
 * Keyed by vendor:product. Any other controller without the standard mapping uses the standard positions;
 * the controller setup in the Parent corner (IN-04) fixes its buttons if needed.
 */
export const BUILT_IN_PROFILES: Record<string, Profile> = {
  // DualSense over Bluetooth on browsers without a standard mapping (e.g. older Firefox, bug 1849039).
  '054c:0ce6': {
    buttons: { west: 0, south: 1, east: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, home: 12, touchpad: 13 },
    axes: { lx: 0, ly: 1, rx: 2, ry: 5 },
    hatAxis: 9,
  },
};

/** The profile to use for a gamepad: saved user mapping > standard > built-in > generic guess. */
export function profileFor(pad: { id: string; mapping: string }, saved: Record<string, Profile>): Profile {
  const key = modelKey(pad.id);
  if (saved[key]) return saved[key];
  if (pad.mapping === 'standard') return STANDARD_PROFILE;
  if (BUILT_IN_PROFILES[key]) return BUILT_IN_PROFILES[key];
  return STANDARD_PROFILE;
}

/** Decode a D-pad "hat" axis value (−1 … 1 in 8 steps, >1 when released). */
export function decodeHat(v: number): { up: boolean; down: boolean; left: boolean; right: boolean } {
  const step = Math.round((v + 1) / (2 / 7));
  // Only the 8 exact hat positions count; anything else (rest values like 0 or 1.29) is "released".
  if (step < 0 || step > 7 || Math.abs(v - (-1 + step * (2 / 7))) > 0.04) return { up: false, down: false, left: false, right: false };
  return {
    up: step === 0 || step === 1 || step === 7,
    right: step >= 1 && step <= 3,
    down: step >= 3 && step <= 5,
    left: step >= 5 && step <= 7,
  };
}
