import { useCallback, useEffect, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import type { Order, Pharmacy, PrescriptionRecord } from './shared/types';
import {
  DEMO_CUSTOMER_ID,
  fetchMedicines,
  fetchOrders,
  fetchPharmacies,
  fetchPrescriptions,
  type MedicineWithPharmacy,
  type PharmacyWithDistance,
  type ResolvedLocation,
} from './lib/api';
import { MarketplaceView } from './components/MarketplaceView';
import { CartDrawer, type CartItemEntry } from './components/CartDrawer';
import { PrescriptionScannerView } from './components/PrescriptionScannerView';
import { OrdersView } from './components/OrdersView';
import { PrescriptionHistoryView } from './components/PrescriptionHistoryView';
import { PharmacyPortalView } from './components/PharmacyPortalView';

type AppPage = 'marketplace' | 'scanner' | 'orders' | 'prescriptions' | 'pharmacy';

const DEFAULT_LOC: ResolvedLocation = {
  lat: 12.9784,
  lng: 77.6408,
  label: 'Indiranagar, Bengaluru',
  city: 'Bengaluru',
  pinCode: '560038',
};

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('marketplace');
  const [location, setLocation] = useState<ResolvedLocation>(DEFAULT_LOC);
  const [locationSource, setLocationSource] = useState<'gps' | 'manual' | 'default'>('default');
  const [locationMessage, setLocationMessage] = useState<string | null>(null);

  const [verifiedPharmacies, setVerifiedPharmacies] = useState<PharmacyWithDistance[]>([]);
  const [allPharmacies, setAllPharmacies] = useState<PharmacyWithDistance[]>([]);
  const [selectedPharmacy, setSelectedPharmacy] = useState<Pharmacy | null>(null);

  const [medicines, setMedicines] = useState<MedicineWithPharmacy[]>([]);
  const [allMedicines, setAllMedicines] = useState<MedicineWithPharmacy[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [scannerTargetRx, setScannerTargetRx] = useState<PrescriptionRecord | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartItemEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const loadData = useCallback(
    async (locParams?: { query?: string; lat?: number; lng?: number }, medSearch?: string) => {
      try {
        const [verifiedResp, allPharmResp, medsResp, allMedsResp, rxResp, ordResp] =
          await Promise.all([
            fetchPharmacies({ ...locParams, includePending: false }),
            fetchPharmacies({ ...locParams, includePending: true }),
            fetchMedicines({ search: medSearch }),
            fetchMedicines({ includeUnverified: true }),
            fetchPrescriptions(DEMO_CUSTOMER_ID),
            fetchOrders(),
          ]);

        setLocation(verifiedResp.location);
        setLocationSource(verifiedResp.locationSource);
        setVerifiedPharmacies(verifiedResp.pharmacies);
        setAllPharmacies(allPharmResp.pharmacies);
        setMedicines(medsResp.medicines);
        setAllMedicines(allMedsResp.medicines);
        setPrescriptions(rxResp.prescriptions);
        setOrders(ordResp.orders);

        setSelectedPharmacy((prev) => {
          if (prev && verifiedResp.pharmacies.some((p) => p.id === prev.id)) {
            return prev;
          }
          return verifiedResp.pharmacies[0] ?? null;
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to sync pharmacy data.');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadData({ query: '560038' });
  }, [loadData]);

  function handleRequestGeolocation() {
    if (!navigator.geolocation) {
      setLocationMessage('Geolocation is not supported by your browser. Enter a PIN code or city instead.');
      return;
    }
    setLocationMessage('Requesting browser location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationMessage('Detected your current coordinates. Nearest pharmacies sorted by distance.');
        void loadData({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setLocationMessage(
          'Location access declined. Enter your city, area, or 6-digit PIN code manually.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  function handleSearchLocation(query: string) {
    setLocationMessage(null);
    void loadData({ query });
  }

  function handleSearchMedicines(query: string) {
    void fetchMedicines({ search: query }).then((res) => setMedicines(res.medicines));
  }

  function handleAddToCart(item: MedicineWithPharmacy) {
    setCartItems((prev) => {
      if (prev.length > 0 && prev[0].pharmacyId !== item.pharmacyId) {
        setSelectedPharmacy(item.pharmacy);
        showToast(
          `Cart switched to ${item.pharmacy.name} (orders are fulfilled by one pharmacy per checkout).`
        );
        return [
          {
            medicineId: item.id,
            pharmacyId: item.pharmacyId,
            name: item.name,
            genericComposition: item.genericComposition,
            strength: item.strength,
            formulation: item.formulation,
            manufacturer: item.manufacturer,
            unitPrice: item.price,
            quantity: 1,
            requiresPrescription: item.requiresPrescription,
            inventorySource: item.inventorySource,
          },
        ];
      }

      setSelectedPharmacy(item.pharmacy);
      const existing = prev.find((c) => c.medicineId === item.id);
      if (existing) {
        return prev.map((c) =>
          c.medicineId === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          medicineId: item.id,
          pharmacyId: item.pharmacyId,
          name: item.name,
          genericComposition: item.genericComposition,
          strength: item.strength,
          formulation: item.formulation,
          manufacturer: item.manufacturer,
          unitPrice: item.price,
          quantity: 1,
          requiresPrescription: item.requiresPrescription,
          inventorySource: item.inventorySource,
        },
      ];
    });
    showToast(`Added ${item.name} to cart.`);
  }

  function handleUpdateCartQty(medicineId: string, delta: number) {
    setCartItems((prev) =>
      prev
        .map((c) => (c.medicineId === medicineId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }

  function handleRemoveCartItem(medicineId: string) {
    setCartItems((prev) => prev.filter((c) => c.medicineId !== medicineId));
  }

  const cartPharmacy =
    cartItems.length > 0
      ? verifiedPharmacies.find((p) => p.id === cartItems[0].pharmacyId) ?? selectedPharmacy
      : selectedPharmacy;

  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const confirmedPrescriptions = prescriptions.filter((p) => p.userConfirmedList);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActivePage('marketplace')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
          >
            MediTracker
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 overflow-x-auto"
          >
            {[
              { id: 'marketplace', label: 'Marketplace' },
              { id: 'scanner', label: 'Scan Rx' },
              { id: 'orders', label: 'My Orders' },
              { id: 'prescriptions', label: 'Prescriptions' },
              { id: 'pharmacy', label: 'Pharmacy Portal' },
            ].map((nav) => {
              const isActive = activePage === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    if (nav.id === 'scanner') setScannerTargetRx(null);
                    setActivePage(nav.id as AppPage);
                  }}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-teal-800 border-teal-700 font-semibold'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="font-mono tabular-nums">Cart ({cartCount})</span>
            </button>
          </div>
        </div>

        {/* Mobile Navigation Strip */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600">
          {[
            { id: 'marketplace', label: 'Marketplace' },
            { id: 'scanner', label: 'Scan Rx' },
            { id: 'orders', label: 'My Orders' },
            { id: 'prescriptions', label: 'Prescriptions' },
            { id: 'pharmacy', label: 'Pharmacy Portal' },
          ].map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setActivePage(nav.id as AppPage)}
              className={`whitespace-nowrap shrink-0 py-1 ${
                activePage === nav.id ? 'text-teal-800 font-semibold' : ''
              }`}
            >
              {nav.label}
            </button>
          ))}
        </div>
      </header>

      {/* Notification Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg max-w-sm">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="space-y-6">
            <div className="h-44 rounded-2xl bg-slate-200/70 animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-52 rounded-xl bg-slate-200/70 animate-pulse" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {activePage === 'marketplace' && (
              <MarketplaceView
                location={location}
                locationSource={locationSource}
                locationMessage={locationMessage}
                pharmacies={verifiedPharmacies}
                medicines={medicines}
                selectedPharmacy={selectedPharmacy}
                onSelectPharmacy={(pharm) => {
                  setSelectedPharmacy(pharm);
                  showToast(`Preferred pharmacy set to ${pharm.name}.`);
                }}
                onRequestGeolocation={handleRequestGeolocation}
                onSearchLocation={handleSearchLocation}
                onSearchMedicines={handleSearchMedicines}
                onAddToCart={handleAddToCart}
                onNavigateScanner={() => {
                  setScannerTargetRx(null);
                  setActivePage('scanner');
                }}
              />
            )}

            {activePage === 'scanner' && (
              <PrescriptionScannerView
                location={location}
                initialPrescription={scannerTargetRx}
                onPrescriptionSaved={(rx) => {
                  setPrescriptions((prev) => {
                    const exists = prev.some((p) => p.id === rx.id);
                    return exists ? prev.map((p) => (p.id === rx.id ? rx : p)) : [rx, ...prev];
                  });
                }}
                onOrderCreated={(order) => {
                  setOrders((prev) => [order, ...prev]);
                  void loadData();
                  setActivePage('orders');
                  showToast(`Prescription order ${order.orderNumber} submitted for pharmacist verification.`);
                }}
              />
            )}

            {activePage === 'orders' && (
              <OrdersView
                orders={orders.filter((o) => o.customerId === DEMO_CUSTOMER_ID)}
                onRefresh={() => void loadData()}
                onOrderUpdated={(updated) => {
                  setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
                }}
                onNavigateMarketplace={() => setActivePage('marketplace')}
              />
            )}

            {activePage === 'prescriptions' && (
              <PrescriptionHistoryView
                prescriptions={prescriptions}
                orders={orders}
                onUploadNew={() => {
                  setScannerTargetRx(null);
                  setActivePage('scanner');
                }}
                onOrderFromPrescription={(rx) => {
                  setScannerTargetRx(rx);
                  setActivePage('scanner');
                }}
                onDeleted={(rxId) => {
                  setPrescriptions((prev) => prev.filter((p) => p.id !== rxId));
                  showToast('Prescription deleted.');
                }}
              />
            )}

            {activePage === 'pharmacy' && (
              <PharmacyPortalView
                pharmacies={allPharmacies}
                medicines={allMedicines}
                orders={orders}
                onRefreshAll={() => void loadData()}
              />
            )}
          </>
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-slate-200 bg-white mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            MediTracker Healthcare Platform · Simulated Pharmacy Network Prototype
          </div>
          <div>
            AI prescription extraction is assistive only. Schedule H dispensing requires licensed pharmacist verification.
          </div>
        </div>
      </footer>

      {/* Cart & Checkout Drawer */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        pharmacy={cartPharmacy}
        confirmedPrescriptions={confirmedPrescriptions}
        defaultAddress=""
        defaultPinCode={location.pinCode || '560038'}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCartItems([])}
        onOrderCreated={(order) => {
          setOrders((prev) => [order, ...prev]);
          setCartOpen(false);
          void loadData();
          setActivePage('orders');
          showToast(`Order ${order.orderNumber} placed with ${order.pharmacyName}.`);
        }}
        onGoToScanner={() => {
          setScannerTargetRx(null);
          setActivePage('scanner');
        }}
      />
    </div>
  );
}
