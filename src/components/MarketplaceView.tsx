import { useMemo, useState } from 'react';
import {
  MapPin,
  Search,
  Navigation,
  Clock,
  Phone,
  Truck,
  Store,
  Star,
  CheckCircle2,
  List,
  Map as MapIcon,
  Plus,
  ArrowUpDown,
  ScanLine,
} from 'lucide-react';
import type { Pharmacy } from '../shared/types';
import type {
  MedicineWithPharmacy,
  PharmacyWithDistance,
  ResolvedLocation,
} from '../lib/api';
import { formatINR } from '../lib/api';
import { PharmacyMapView } from './PharmacyMapView';

interface MarketplaceViewProps {
  location: ResolvedLocation;
  locationSource: 'gps' | 'manual' | 'default';
  locationMessage: string | null;
  pharmacies: PharmacyWithDistance[];
  medicines: MedicineWithPharmacy[];
  selectedPharmacy: Pharmacy | null;
  onSelectPharmacy: (pharmacy: Pharmacy) => void;
  onRequestGeolocation: () => void;
  onSearchLocation: (query: string) => void;
  onSearchMedicines: (query: string) => void;
  onAddToCart: (item: MedicineWithPharmacy) => void;
  onNavigateScanner: () => void;
}

export function MarketplaceView({
  location,
  locationSource,
  locationMessage,
  pharmacies,
  medicines,
  selectedPharmacy,
  onSelectPharmacy,
  onRequestGeolocation,
  onSearchLocation,
  onSearchMedicines,
  onAddToCart,
  onNavigateScanner,
}: MarketplaceViewProps) {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [locationInput, setLocationInput] = useState('');
  const [medicineQuery, setMedicineQuery] = useState('');
  const [filterRx, setFilterRx] = useState<'all' | 'otc' | 'rx'>('all');
  const [compareMedicineName, setCompareMedicineName] = useState<string | null>(null);
  const [onlySelectedPharmacy, setOnlySelectedPharmacy] = useState(false);

  const pharmacyDistanceMap = useMemo(() => {
    const map = new Map<string, number>();
    pharmacies.forEach((p) => map.set(p.id, p.distanceKm));
    return map;
  }, [pharmacies]);

  const filteredMedicines = useMemo(() => {
    return medicines.filter((m) => {
      if (onlySelectedPharmacy && selectedPharmacy && m.pharmacyId !== selectedPharmacy.id) {
        return false;
      }
      if (filterRx === 'otc' && m.requiresPrescription) return false;
      if (filterRx === 'rx' && !m.requiresPrescription) return false;
      return true;
    });
  }, [medicines, onlySelectedPharmacy, selectedPharmacy, filterRx]);

  // Group medicines by product name for side-by-side price comparison
  const comparisonOffers = useMemo(() => {
    if (!compareMedicineName) return [];
    return medicines
      .filter((m) => m.name.toLowerCase() === compareMedicineName.toLowerCase())
      .map((m) => ({
        ...m,
        distanceKm: pharmacyDistanceMap.get(m.pharmacyId) ?? null,
      }))
      .sort((a, b) => a.price - b.price);
  }, [compareMedicineName, medicines, pharmacyDistanceMap]);

  function handleLocationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (locationInput.trim()) {
      onSearchLocation(locationInput.trim());
    }
  }

  function handleMedicineInput(val: string) {
    setMedicineQuery(val);
    onSearchMedicines(val);
  }

  return (
    <div className="space-y-12">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Verified Indian Pharmacy Network</span>
              <span aria-hidden="true">·</span>
              <span>AI Prescription Transcription</span>
            </div>
            <h1
              className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15]"
              style={{ textWrap: 'balance' }}
            >
              Order medicines from verified neighborhood pharmacies near you
            </h1>
            <p className="text-base text-slate-600 max-w-xl leading-relaxed">
              Locate licensed medical shops by GPS or PIN code, compare prices across stores, and upload a doctor&apos;s prescription for pharmacist-verified fulfillment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onNavigateScanner}
              className="px-5 py-3 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <ScanLine className="w-4 h-4" />
              Scan Doctor Prescription
            </button>
            <a
              href="#nearby-pharmacies"
              className="px-5 py-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Browse Nearby Shops
            </a>
          </div>
        </div>

        <div className="lg:col-span-5 relative rounded-2xl border border-slate-200 overflow-hidden bg-slate-100 min-h-[260px]">
          <img
            src="/src/assets/images/hero_pharmacy_counter_1797236499527.jpg"
            alt="Verified neighborhood pharmacy dispensing counter"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:absolute lg:inset-0"
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent p-5 text-white">
            <p className="text-xs font-medium text-teal-200">Licensed Form 20/21 Dispensaries</p>
            <p className="text-sm font-semibold mt-0.5">
              Pharmacist verification required before Schedule H dispensing
            </p>
          </div>
        </div>
      </section>

      {/* Nearby Pharmacy Discovery */}
      <section id="nearby-pharmacies" className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              01. Nearby Verified Medical Shops
            </h2>
            <p className="text-sm text-slate-600">
              Showing pharmacies near{' '}
              <span className="font-medium text-slate-900">{location.label}</span>
              {locationSource === 'gps' && ' (via device location)'}
              {locationSource === 'manual' && ' (via manual search)'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'map'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Map View
            </button>
          </div>
        </div>

        {/* Location Controls */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <form onSubmit={handleLocationSubmit} className="flex flex-1 flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                placeholder="Enter city, area, or 6-digit PIN code (e.g. 560038, Mumbai, Delhi)"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Find Area
            </button>
            <button
              type="button"
              onClick={onRequestGeolocation}
              className="px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Navigation className="w-3.5 h-3.5 text-teal-700" />
              Use My Location
            </button>
          </form>

          <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            <span>Quick PINs:</span>
            {[
              { label: '560038 Indiranagar', q: '560038' },
              { label: '560034 Koramangala', q: '560034' },
              { label: '400001 Mumbai', q: '400001' },
              { label: '110001 Delhi', q: '110001' },
            ].map((preset) => (
              <button
                key={preset.q}
                type="button"
                onClick={() => {
                  setLocationInput(preset.q);
                  onSearchLocation(preset.q);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:border-teal-700 hover:text-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {locationMessage && (
          <p className="text-xs text-slate-600">{locationMessage}</p>
        )}

        {viewMode === 'map' ? (
          <PharmacyMapView
            location={location}
            pharmacies={pharmacies}
            selectedPharmacyId={selectedPharmacy?.id ?? null}
            onSelectPharmacy={onSelectPharmacy}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {pharmacies.map((pharmacy) => {
              const isSelected = selectedPharmacy?.id === pharmacy.id;
              return (
                <article
                  key={pharmacy.id}
                  className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                    isSelected ? 'border-teal-700 ring-1 ring-teal-700/20' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-teal-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified Store
                      </span>
                      <span className="font-mono tabular-nums text-slate-700 font-medium">
                        {pharmacy.distanceKm} km
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-semibold text-slate-900 leading-snug">
                        {pharmacy.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {pharmacy.address}, {pharmacy.area}, {pharmacy.city} –{' '}
                        <span className="font-mono tabular-nums">{pharmacy.pinCode}</span>
                      </p>
                    </div>

                    <div className="border-t border-slate-100 pt-3 space-y-1.5 text-xs text-slate-600">
                      <div className="flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{pharmacy.operatingHours}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono tabular-nums">{pharmacy.phone}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {pharmacy.supportsDelivery
                            ? `Delivery ~${pharmacy.estimatedDeliveryMins} mins · ${formatINR(pharmacy.deliveryFee)}`
                            : 'Delivery unavailable'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{pharmacy.supportsPickup ? 'Pickup' : 'No pickup'}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <div className="flex items-center gap-1.5 text-slate-700">
                        {pharmacy.rating !== null ? (
                          <>
                            <Star className="w-3.5 h-3.5 text-amber-500" />
                            <span className="font-mono tabular-nums font-medium">
                              {pharmacy.rating.toFixed(1)}
                            </span>
                            <span className="text-slate-400">({pharmacy.reviewCount})</span>
                          </>
                        ) : (
                          <span className="text-slate-400">No ratings yet</span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-medium ${
                          pharmacy.inventoryConnected ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {pharmacy.inventoryConnected ? 'Live Connected Stock' : 'Sample / Unverified Stock'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectPharmacy(pharmacy)}
                    className={`w-full py-2 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-900 hover:bg-teal-700 hover:text-white'
                    }`}
                  >
                    {isSelected ? 'Selected Preferred Pharmacy' : 'Select Pharmacy'}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Medicine Search & Cross-Pharmacy Price Comparison */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
              02. Medicine Catalog &amp; Price Comparison
            </h2>
            <p className="text-sm text-slate-600">
              Compare prices across nearby pharmacies and verify real-time vs. sample stock availability before ordering.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {selectedPharmacy && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer mr-2">
                <input
                  type="checkbox"
                  checked={onlySelectedPharmacy}
                  onChange={(e) => setOnlySelectedPharmacy(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Only {selectedPharmacy.name.split('–')[0].trim()}</span>
              </label>
            )}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'otc', 'rx'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterRx(tab)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filterRx === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? 'All Medicines' : tab === 'otc' ? 'OTC Only' : 'Rx Required'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={medicineQuery}
            onChange={(e) => handleMedicineInput(e.target.value)}
            placeholder="Search by medicine name, generic salt, or manufacturer (e.g. Dolo 650, Amoxicillin, Pan-D, Azithromycin)..."
            className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
          />
        </div>

        {/* Comparison Drawer / Panel if user selected a medicine to compare */}
        {compareMedicineName && (
          <div className="bg-white border border-teal-700/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Price Comparison: {compareMedicineName}
                </h3>
                <p className="text-xs text-slate-500">
                  Sorted by lowest price across verified pharmacies
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompareMedicineName(null)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
              >
                Close comparison
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2 pr-4 font-medium">Pharmacy</th>
                    <th className="py-2 px-4 font-medium">Distance</th>
                    <th className="py-2 px-4 font-medium">Inventory Source</th>
                    <th className="py-2 px-4 font-medium">Stock</th>
                    <th className="py-2 px-4 font-medium text-right">Price</th>
                    <th className="py-2 pl-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {comparisonOffers.map((offer) => (
                    <tr key={offer.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-slate-900">{offer.pharmacy.name}</div>
                        <div className="text-xs text-slate-500">{offer.pharmacy.area}, {offer.pharmacy.city}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-600">
                        {offer.distanceKm !== null ? `${offer.distanceKm} km` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-xs">
                        <span
                          className={
                            offer.inventorySource === 'connected_live'
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {offer.inventorySource === 'connected_live'
                            ? 'Connected Live Stock'
                            : 'Sample / Unverified'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-xs">
                        {offer.stockQty > 0 ? `${offer.stockQty} packs` : 'Out of stock'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatINR(offer.price)}
                      </td>
                      <td className="py-2.5 pl-4 text-right">
                        <button
                          type="button"
                          disabled={offer.stockQty <= 0}
                          onClick={() => onAddToCart(offer)}
                          className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-40 whitespace-nowrap"
                        >
                          Add to Cart
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Medicine Results Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredMedicines.slice(0, 24).map((item) => {
            const dist = pharmacyDistanceMap.get(item.pharmacyId);
            return (
              <article
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>{item.formulation} · {item.manufacturer}</span>
                    <span className={item.requiresPrescription ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
                      {item.scheduleType}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-slate-900 leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {item.genericComposition} · {item.strength}
                    </p>
                  </div>

                  <div className="border-t border-slate-100 pt-2.5 text-xs text-slate-600 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 truncate">{item.pharmacy.name}</span>
                      {dist !== undefined && (
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">{dist} km</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={
                          item.inventorySource === 'connected_live'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }
                      >
                        {item.inventorySource === 'connected_live'
                          ? 'Connected Stock'
                          : 'Sample / Unverified Stock'}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600">
                        {item.stockQty > 0 ? `${item.stockQty} available` : 'Out of stock'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div>
                    <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                      {formatINR(item.price)}
                    </div>
                    {item.mrp > item.price && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-400 line-through">
                        MRP {formatINR(item.mrp)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareMedicineName(item.name)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      Compare
                    </button>
                    <button
                      type="button"
                      disabled={item.stockQty <= 0}
                      onClick={() => onAddToCart(item)}
                      className="px-3 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {filteredMedicines.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900">No matching medicines found</p>
            <p className="text-xs text-slate-500">
              Try clearing your pharmacy filter or searching by generic salt name.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
