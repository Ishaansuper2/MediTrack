import { useMemo, useState } from 'react';
import { MapPin, Navigation, Phone, Clock, Truck, Store, Star, CheckCircle2 } from 'lucide-react';
import type { PharmacyWithDistance, ResolvedLocation } from '../lib/api';

interface PharmacyMapViewProps {
  location: ResolvedLocation;
  pharmacies: PharmacyWithDistance[];
  selectedPharmacyId: string | null;
  onSelectPharmacy: (pharmacy: PharmacyWithDistance) => void;
}

export function PharmacyMapView({
  location,
  pharmacies,
  selectedPharmacyId,
  onSelectPharmacy,
}: PharmacyMapViewProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [focusedId, setFocusedId] = useState<string | null>(selectedPharmacyId ?? pharmacies[0]?.id ?? null);

  const projectedPins = useMemo(() => {
    const visible = pharmacies.slice(0, 10);
    if (visible.length === 0) return [];

    // Compute bounds centered around user location and nearby pharmacies
    const lats = [location.lat, ...visible.map((p) => p.lat)];
    const lngs = [location.lng, ...visible.map((p) => p.lng)];
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const latSpan = Math.max(0.025, (maxLat - minLat) * 1.45) / zoom;
    const lngSpan = Math.max(0.035, (maxLng - minLng) * 1.45) / zoom;

    const toX = (lng: number) => 50 + ((lng - location.lng) / lngSpan) * 76;
    const toY = (lat: number) => 50 - ((lat - location.lat) / latSpan) * 72;

    return visible.map((pharmacy) => ({
      pharmacy,
      x: Math.min(90, Math.max(10, toX(pharmacy.lng))),
      y: Math.min(86, Math.max(14, toY(pharmacy.lat))),
    }));
  }, [location, pharmacies, zoom]);

  const focusedPharmacy =
    pharmacies.find((p) => p.id === (focusedId ?? selectedPharmacyId)) ?? pharmacies[0] ?? null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      <div className="lg:col-span-8 relative rounded-xl border border-slate-200 bg-slate-100 overflow-hidden min-h-[420px]">
        {/* Crisp Architectural Street Grid SVG Backdrop */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 800 500"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <rect width="800" height="500" fill="#eef2f6" />
          {/* Parks / Green Zones */}
          <rect x="60" y="55" width="140" height="95" rx="10" fill="#dcfce7" opacity="0.7" />
          <rect x="570" y="310" width="160" height="110" rx="12" fill="#dcfce7" opacity="0.65" />
          {/* Secondary Streets */}
          <g stroke="#ffffff" strokeWidth="5" fill="none">
            <line x1="0" y1="110" x2="800" y2="125" />
            <line x1="0" y1="245" x2="800" y2="235" />
            <line x1="0" y1="375" x2="800" y2="390" />
            <line x1="160" y1="0" x2="150" y2="500" />
            <line x1="395" y1="0" x2="405" y2="500" />
            <line x1="620" y1="0" x2="605" y2="500" />
          </g>
          {/* Major Arterial Roads */}
          <g stroke="#cbd5e1" strokeWidth="9" fill="none">
            <path d="M 0 185 Q 380 165 800 205" />
            <path d="M 275 0 Q 290 250 265 500" />
            <path d="M 510 0 Q 490 260 535 500" />
          </g>
          <g stroke="#f8fafc" strokeWidth="5" fill="none">
            <path d="M 0 185 Q 380 165 800 205" />
            <path d="M 275 0 Q 290 250 265 500" />
            <path d="M 510 0 Q 490 260 535 500" />
          </g>
          {/* Proximity Rings around user center */}
          <circle cx="400" cy="250" r="78" fill="none" stroke="#0f766e" strokeOpacity="0.18" strokeDasharray="5 5" />
          <circle cx="400" cy="250" r="158" fill="none" stroke="#0f766e" strokeOpacity="0.12" strokeDasharray="5 5" />
        </svg>

        {/* Top Map Controls */}
        <div className="relative z-10 flex items-center justify-between p-4 pointer-events-none">
          <div className="bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 pointer-events-auto shadow-xs">
            <span className="font-medium text-slate-900">{location.label}</span>
            <span className="mx-1.5 text-slate-400">·</span>
            <span className="font-mono tabular-nums text-slate-500">
              {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
            </span>
          </div>
          <div className="flex items-center gap-1 bg-white/95 border border-slate-200 rounded-lg p-1 pointer-events-auto shadow-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.3).toFixed(1))))}
              className="w-8 h-8 flex items-center justify-center text-sm font-semibold text-slate-700 hover:bg-slate-100 rounded transition-colors"
              aria-label="Zoom in map"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.3).toFixed(1))))}
              className="w-8 h-8 flex items-center justify-center text-sm font-semibold text-slate-700 hover:bg-slate-100 rounded transition-colors"
              aria-label="Zoom out map"
            >
              −
            </button>
          </div>
        </div>

        {/* User Origin Marker */}
        <div
          className="absolute z-10 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{ left: '50%', top: '50%' }}
        >
          <div className="flex flex-col items-center">
            <div className="w-4 h-4 rounded-full bg-slate-900 border-2 border-white shadow-md" />
            <span className="mt-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap">
              Your Location
            </span>
          </div>
        </div>

        {/* Pharmacy Markers */}
        {projectedPins.map(({ pharmacy, x, y }) => {
          const isSelected = pharmacy.id === selectedPharmacyId;
          const isFocused = pharmacy.id === (focusedPharmacy?.id ?? null);
          return (
            <button
              key={pharmacy.id}
              type="button"
              onClick={() => {
                setFocusedId(pharmacy.id);
              }}
              style={{ left: `${x}%`, top: `${y}%` }}
              className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                isFocused || isSelected ? 'scale-110 z-30' : 'hover:scale-105'
              }`}
            >
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium shadow-sm whitespace-nowrap ${
                  isSelected
                    ? 'bg-teal-700 text-white border-teal-800'
                    : isFocused
                    ? 'bg-slate-900 text-white border-slate-950'
                    : 'bg-white text-slate-900 border-slate-300 hover:border-teal-700'
                }`}
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[130px] truncate">{pharmacy.name.split('–')[0].trim()}</span>
                <span className="font-mono tabular-nums opacity-80">{pharmacy.distanceKm} km</span>
              </div>
            </button>
          );
        })}

        {projectedPins.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-600">
              No verified pharmacies found near this location.
            </div>
          </div>
        )}
      </div>

      {/* Selected Map Pin Details Panel */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        {focusedPharmacy ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-medium text-teal-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verified Pharmacy
                </span>
                <span className="font-mono tabular-nums">{focusedPharmacy.distanceKm} km away</span>
              </div>
              <h3 className="text-lg font-semibold text-slate-900 leading-snug">
                {focusedPharmacy.name}
              </h3>
              <p className="text-sm text-slate-600">
                {focusedPharmacy.address}, {focusedPharmacy.area}, {focusedPharmacy.city} –{' '}
                <span className="font-mono tabular-nums">{focusedPharmacy.pinCode}</span>
              </p>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2.5 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{focusedPharmacy.operatingHours}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="font-mono tabular-nums">{focusedPharmacy.phone}</span>
              </div>
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  {focusedPharmacy.supportsDelivery
                    ? `Home Delivery (${focusedPharmacy.estimatedDeliveryMins} mins · ₹${focusedPharmacy.deliveryFee})`
                    : 'Delivery unavailable'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{focusedPharmacy.supportsPickup ? 'Store Pickup Available' : 'Pickup unavailable'}</span>
              </div>
              {focusedPharmacy.rating !== null && (
                <div className="flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="font-mono tabular-nums font-medium">{focusedPharmacy.rating.toFixed(1)}</span>
                  <span className="text-slate-500 text-xs">
                    ({focusedPharmacy.reviewCount} verified ratings)
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 text-xs text-slate-600 space-y-1">
              <div>
                Inventory feed:{' '}
                <span className="font-medium text-slate-900">
                  {focusedPharmacy.inventoryConnected
                    ? 'Connected Live Pharmacy Stock'
                    : 'Sample / Unverified Stock'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                Drug License: {focusedPharmacy.licenseNumber}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectPharmacy(focusedPharmacy)}
              className={`w-full py-2.5 px-4 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                selectedPharmacyId === focusedPharmacy.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              <Navigation className="w-4 h-4" />
              {selectedPharmacyId === focusedPharmacy.id
                ? 'Preferred Pharmacy Selected'
                : 'Select This Pharmacy'}
            </button>
          </div>
        ) : (
          <div className="text-sm text-slate-500">Select a medical shop marker on the map to inspect details.</div>
        )}
      </div>
    </div>
  );
}
