export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
  city: string;
  pinCode: string;
}

const KNOWN_LOCATIONS: GeoPoint[] = [
  { lat: 12.9784, lng: 77.6408, label: 'Indiranagar, Bengaluru', city: 'Bengaluru', pinCode: '560038' },
  { lat: 12.9352, lng: 77.6245, label: 'Koramangala, Bengaluru', city: 'Bengaluru', pinCode: '560034' },
  { lat: 12.9756, lng: 77.6066, label: 'MG Road, Bengaluru', city: 'Bengaluru', pinCode: '560001' },
  { lat: 12.9569, lng: 77.6212, label: 'Vivek Nagar, Bengaluru', city: 'Bengaluru', pinCode: '560047' },
  { lat: 12.9279, lng: 77.6271, label: 'Ejipura, Bengaluru', city: 'Bengaluru', pinCode: '560095' },
  { lat: 12.9716, lng: 77.5946, label: 'Bengaluru Central', city: 'Bengaluru', pinCode: '560001' },
  { lat: 18.9322, lng: 72.8325, label: 'Fort, Mumbai', city: 'Mumbai', pinCode: '400001' },
  { lat: 19.0596, lng: 72.8295, label: 'Bandra West, Mumbai', city: 'Mumbai', pinCode: '400050' },
  { lat: 28.6315, lng: 77.2167, label: 'Connaught Place, New Delhi', city: 'New Delhi', pinCode: '110001' },
  { lat: 28.5494, lng: 77.2001, label: 'Hauz Khas, New Delhi', city: 'New Delhi', pinCode: '110016' },
  { lat: 17.3850, lng: 78.4867, label: 'Abids, Hyderabad', city: 'Hyderabad', pinCode: '500001' },
  { lat: 13.0827, lng: 80.2707, label: 'Parrys, Chennai', city: 'Chennai', pinCode: '600001' },
  { lat: 18.5204, lng: 73.8567, label: 'Camp, Pune', city: 'Pune', pinCode: '411001' },
];

export const DEFAULT_LOCATION: GeoPoint = KNOWN_LOCATIONS[0];

export function resolveLocationQuery(query?: string): GeoPoint | null {
  if (!query || !query.trim()) return null;
  const q = query.trim().toLowerCase();

  const exactPin = KNOWN_LOCATIONS.find((loc) => loc.pinCode === q);
  if (exactPin) return exactPin;

  const partialMatch = KNOWN_LOCATIONS.find(
    (loc) =>
      loc.label.toLowerCase().includes(q) ||
      loc.city.toLowerCase().includes(q) ||
      loc.pinCode.startsWith(q.slice(0, 3))
  );
  if (partialMatch) return partialMatch;

  // Deterministic fallback for any valid 6-digit Indian PIN code
  if (/^\d{6}$/.test(q)) {
    const firstDigit = Number(q[0]);
    const baseByZone: Record<number, GeoPoint> = {
      1: KNOWN_LOCATIONS[8],
      2: KNOWN_LOCATIONS[8],
      3: KNOWN_LOCATIONS[6],
      4: KNOWN_LOCATIONS[6],
      5: KNOWN_LOCATIONS[0],
      6: KNOWN_LOCATIONS[11],
      7: KNOWN_LOCATIONS[0],
      8: KNOWN_LOCATIONS[8],
    };
    const base = baseByZone[firstDigit] ?? DEFAULT_LOCATION;
    return {
      lat: base.lat,
      lng: base.lng,
      label: `PIN ${q} (${base.city} Region)`,
      city: base.city,
      pinCode: q,
    };
  }

  return null;
}

export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}
