import { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Eye,
  Plus,
  CheckCircle2,
  XCircle,
  MessageSquare,
  Package,
  Store,
  ClipboardList,
  X,
} from 'lucide-react';
import type {
  MedicineFormulation,
  MedicineItem,
  Order,
  OrderStatus,
  OrderType,
  Pharmacy,
} from '../shared/types';
import {
  addPharmacyMedicine,
  formatDateTime,
  formatINR,
  getPrivateDocumentUrl,
  placeOrder,
  registerPharmacy,
  sendOrderClarification,
  updateMedicineStock,
  updateOrderStatus,
  updatePharmacy,
  verifyOrderPrescription,
} from '../lib/api';

interface PharmacyPortalViewProps {
  pharmacies: Pharmacy[];
  medicines: MedicineItem[];
  orders: Order[];
  onRefreshAll: () => void;
}

type PortalTab = 'orders' | 'inventory' | 'settings' | 'register';

export function PharmacyPortalView({
  pharmacies,
  medicines,
  orders,
  onRefreshAll,
}: PharmacyPortalViewProps) {
  const [selectedPharmacyId, setSelectedPharmacyId] = useState<string>(
    pharmacies[0]?.id ?? ''
  );
  const [tab, setTab] = useState<PortalTab>('orders');
  const [orderTypeFilter, setOrderTypeFilter] = useState<'all' | OrderType>('all');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Private Rx document viewer for pharmacy
  const [rxModalOrder, setRxModalOrder] = useState<Order | null>(null);
  const [clarifyText, setClarifyText] = useState<Record<string, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});

  // Add Medicine Form
  const [newMedName, setNewMedName] = useState('');
  const [newMedSalt, setNewMedSalt] = useState('');
  const [newMedStrength, setNewMedStrength] = useState('500 mg (Strip of 10)');
  const [newMedFormulation, setNewMedFormulation] = useState<MedicineFormulation>('Tablet');
  const [newMedManufacturer, setNewMedManufacturer] = useState('');
  const [newMedPrice, setNewMedPrice] = useState('120');
  const [newMedStock, setNewMedStock] = useState('30');
  const [newMedRx, setNewMedRx] = useState(true);

  // Replenishment Order Form
  const [repSupplier, setRepSupplier] = useState('Keimed Pharma Distributors');
  const [repMedId, setRepMedId] = useState('');
  const [repQty, setRepQty] = useState('25');

  // Register New Pharmacy Form
  const [regForm, setRegForm] = useState({
    name: '',
    licenseNumber: '',
    gstin: '',
    pharmacistName: '',
    pharmacistRegNo: '',
    address: '',
    area: '',
    city: 'Bengaluru',
    pinCode: '560038',
    phone: '',
    email: '',
    operatingHours: '08:00 AM – 10:00 PM',
    supportsDelivery: true,
    supportsPickup: true,
    deliveryFee: 25,
    estimatedDeliveryMins: 30,
    inventoryConnected: true,
  });

  const activePharmacy =
    pharmacies.find((p) => p.id === selectedPharmacyId) ?? pharmacies[0] ?? null;

  const pharmacyOrders = orders.filter((o) => {
    if (!activePharmacy || o.pharmacyId !== activePharmacy.id) return false;
    if (orderTypeFilter === 'all') return true;
    return o.orderType === orderTypeFilter;
  });

  const pharmacyMedicines = medicines.filter(
    (m) => activePharmacy && m.pharmacyId === activePharmacy.id
  );

  const totalSales = orders
    .filter(
      (o) =>
        activePharmacy &&
        o.pharmacyId === activePharmacy.id &&
        o.orderType !== 'replenishment' &&
        o.status !== 'Cancelled'
    )
    .reduce((sum, o) => sum + o.total, 0);

  const pendingRxCount = orders.filter(
    (o) =>
      activePharmacy &&
      o.pharmacyId === activePharmacy.id &&
      o.orderType === 'prescription' &&
      !o.prescriptionVerified &&
      o.status !== 'Cancelled'
  ).length;

  function clearAlerts() {
    setStatusMessage(null);
    setErrorMessage(null);
  }

  async function handleVerifyPharmacy() {
    if (!activePharmacy) return;
    clearAlerts();
    try {
      await updatePharmacy(activePharmacy.id, { verificationStatus: 'verified' });
      setStatusMessage(`${activePharmacy.name} is now verified and enabled to fulfil orders.`);
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Verification update failed.');
    }
  }

  async function handleVerifyOrderRx(order: Order) {
    clearAlerts();
    const hasAlt = order.items.some((i) => i.isAlternative);
    try {
      await verifyOrderPrescription(order.id, {
        approveSubstitutions: hasAlt,
      });
      setStatusMessage(`Prescription verified for order ${order.orderNumber}.`);
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to verify prescription.');
    }
  }

  async function handleStatusTransition(order: Order, nextStatus: OrderStatus) {
    clearAlerts();
    try {
      await updateOrderStatus(order.id, {
        status: nextStatus,
        rejectionReason: nextStatus === 'Cancelled' ? rejectReason[order.id] : undefined,
      });
      setStatusMessage(`Order ${order.orderNumber} updated to "${nextStatus}".`);
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Status update blocked.');
    }
  }

  async function handleSendClarification(order: Order) {
    if (!activePharmacy) return;
    const msg = (clarifyText[order.id] ?? '').trim();
    if (!msg) return;
    clearAlerts();
    try {
      await sendOrderClarification(order.id, {
        senderRole: 'pharmacy',
        senderName: `${activePharmacy.pharmacistName} (${activePharmacy.name})`,
        message: msg,
      });
      setClarifyText((prev) => ({ ...prev, [order.id]: '' }));
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to send clarification.');
    }
  }

  async function handleAddMedicine(e: React.FormEvent) {
    e.preventDefault();
    if (!activePharmacy) return;
    clearAlerts();
    try {
      await addPharmacyMedicine(activePharmacy.id, {
        name: newMedName,
        genericComposition: newMedSalt,
        strength: newMedStrength,
        formulation: newMedFormulation,
        manufacturer: newMedManufacturer || 'Indian Pharma Co.',
        mrp: Number(newMedPrice) * 1.1,
        price: Number(newMedPrice),
        stockQty: Number(newMedStock),
        requiresPrescription: newMedRx,
      });
      setNewMedName('');
      setNewMedSalt('');
      setNewMedManufacturer('');
      setStatusMessage('Medicine added to pharmacy inventory.');
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to add medicine.');
    }
  }

  async function handleQuickStockUpdate(med: MedicineItem, stockDelta: number, newPrice?: number) {
    clearAlerts();
    try {
      await updateMedicineStock(med.id, {
        stockQty: Math.max(0, med.stockQty + stockDelta),
        price: newPrice ?? med.price,
      });
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Stock update failed.');
    }
  }

  async function handleCreateReplenishment(e: React.FormEvent) {
    e.preventDefault();
    if (!activePharmacy) return;
    const targetMed = pharmacyMedicines.find((m) => m.id === (repMedId || pharmacyMedicines[0]?.id));
    if (!targetMed) {
      setErrorMessage('Add at least one medicine to inventory before scheduling replenishment.');
      return;
    }
    clearAlerts();
    try {
      await placeOrder({
        orderType: 'replenishment',
        customerId: activePharmacy.id,
        customerName: `${activePharmacy.name} Restock`,
        customerPhone: activePharmacy.phone,
        pharmacyId: activePharmacy.id,
        supplierName: repSupplier,
        items: [
          {
            medicineId: targetMed.id,
            name: targetMed.name,
            quantity: Math.max(5, Number(repQty) || 20),
          },
        ],
        fulfillmentMode: 'delivery',
        deliveryAddress: activePharmacy.address,
        pinCode: activePharmacy.pinCode,
        paymentMethod: 'NetBanking',
      });
      setStatusMessage(`Scheduled inventory replenishment order created for ${targetMed.name}.`);
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Replenishment creation failed.');
    }
  }

  async function handleRegisterPharmacy(e: React.FormEvent) {
    e.preventDefault();
    clearAlerts();
    try {
      const { pharmacy } = await registerPharmacy(regForm);
      setSelectedPharmacyId(pharmacy.id);
      setTab('settings');
      setStatusMessage(
        `${pharmacy.name} registered and submitted for drug license verification. Only verified pharmacies can fulfil customer orders.`
      );
      onRefreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Registration failed.');
    }
  }

  return (
    <div className="space-y-8">
      {/* Pharmacy Selector & Workspace Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1">
          <div className="text-xs text-slate-500">Medical Shop Partner Portal</div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Pharmacy Registration &amp; Order Management
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activePharmacy?.id ?? ''}
            onChange={(e) => setSelectedPharmacyId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 min-w-[260px]"
          >
            {pharmacies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.verified ? 'Verified' : 'Pending Verification'})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setTab('register')}
            className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Register Medical Shop
          </button>
        </div>
      </div>

      {/* Verification Gate Alert */}
      {activePharmacy && !activePharmacy.verified && tab !== 'register' && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-950 space-y-1">
              <p className="font-semibold text-sm">
                Verification Pending — Order Fulfilment Disabled
              </p>
              <p>
                Only appropriately verified pharmacies (Form 20/21 Drug License &amp; Registered Pharmacist) may receive or fulfil customer orders. License submitted:{' '}
                <span className="font-mono font-semibold">{activePharmacy.licenseNumber}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleVerifyPharmacy()}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Approve License Verification
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      {activePharmacy && tab !== 'register' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Verified Sales Total</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatINR(totalSales)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Total Shop Orders</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {pharmacyOrders.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Pending Rx Verifications</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {pendingRxCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Catalog SKUs Managed</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {pharmacyMedicines.length}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Navigation */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit flex-wrap">
        {[
          { id: 'orders', label: 'Order Management', icon: ClipboardList },
          { id: 'inventory', label: 'Inventory & Prices', icon: Package },
          { id: 'settings', label: 'Shop & Licensing', icon: Store },
          { id: 'register', label: 'Register Medical Shop', icon: Plus },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as PortalTab)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="p-3.5 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800">
          {errorMessage}
        </div>
      )}

      {/* TAB 1: ORDER MANAGEMENT (Regular, Prescription, Replenishment) */}
      {tab === 'orders' && activePharmacy && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'all', label: 'All Types' },
                { id: 'regular', label: 'Regular Orders' },
                { id: 'prescription', label: 'Prescription Orders' },
                { id: 'replenishment', label: 'Replenishment Orders' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setOrderTypeFilter(t.id as 'all' | OrderType)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    orderTypeFilter === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scheduled Replenishment Creator */}
          {activePharmacy.verified && (
            <form
              onSubmit={(e) => void handleCreateReplenishment(e)}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3"
            >
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Schedule Replenishment Supplier
                </label>
                <input
                  type="text"
                  value={repSupplier}
                  onChange={(e) => setRepSupplier(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Medicine SKU
                </label>
                <select
                  value={repMedId || pharmacyMedicines[0]?.id || ''}
                  onChange={(e) => setRepMedId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
                >
                  {pharmacyMedicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Stock: {m.stockQty})
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-28">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Restock Qty
                </label>
                <input
                  type="number"
                  min={5}
                  value={repQty}
                  onChange={(e) => setRepQty(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
              >
                Schedule Replenishment Order
              </button>
            </form>
          )}

          {pharmacyOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
              No orders in this category for {activePharmacy.name}.
            </div>
          ) : (
            <div className="space-y-4">
              {pharmacyOrders.map((order) => {
                const isRxOrder =
                  order.orderType === 'prescription' ||
                  order.items.some((i) => i.requiresPrescription);
                const needsRxApproval = isRxOrder && !order.prescriptionVerified;
                const isTerminal =
                  order.status === 'Delivered' || order.status === 'Cancelled';

                return (
                  <article
                    key={order.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-900">
                            {order.orderNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-700 capitalize">
                            {order.orderType} Order
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateTime(order.createdAt)}</span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {order.customerName}{' '}
                          <span className="font-mono text-xs font-normal text-slate-500">
                            ({order.customerPhone})
                          </span>
                        </h3>
                        <p className="text-xs text-slate-600">
                          {order.fulfillmentMode === 'pickup' ? 'Store Pickup' : 'Delivery'}:{' '}
                          {order.deliveryAddress}
                        </p>
                      </div>

                      <div className="text-right space-y-1">
                        <div className="text-xs font-semibold text-teal-700">{order.status}</div>
                        <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                          {formatINR(order.total)}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {order.paymentMethod} · {order.paymentStatus}
                        </div>
                      </div>
                    </div>

                    {/* Items */}
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {order.items.map((item) => (
                        <div
                          key={`${order.id}_${item.medicineId}`}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-900">{item.name}</span> ·{' '}
                            <span className="text-slate-600">{item.strength}</span>
                            {item.requiresPrescription && (
                              <span className="ml-2 text-amber-700 font-medium">Schedule H Rx</span>
                            )}
                            {item.isAlternative && (
                              <span className="ml-2 text-amber-800 font-medium">
                                Substitution requested for {item.prescribedForName}
                              </span>
                            )}
                          </div>
                          <div className="font-mono tabular-nums">
                            {item.quantity} × {formatINR(item.unitPrice)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Prescription Review & Security Controls */}
                    {isRxOrder && order.prescriptionId && (
                      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs space-y-1">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-teal-700" />
                            Prescription Verification Gate
                          </div>
                          <div className="text-slate-600">
                            {order.prescriptionVerified
                              ? order.pharmacistVerificationNotes || 'Verified for dispensing'
                              : 'Review uploaded prescription and confirm legal validity before accepting.'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setRxModalOrder(order)}
                            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Open Uploaded Prescription
                          </button>
                          {!order.prescriptionVerified && !isTerminal && (
                            <button
                              type="button"
                              disabled={!activePharmacy.verified}
                              onClick={() => void handleVerifyOrderRx(order)}
                              className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-40"
                            >
                              Verify Prescription &amp; Approve
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Action Controls */}
                    {!isTerminal && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {(order.status === 'Order placed' ||
                            order.status === 'Pharmacy confirmation pending') && (
                            <button
                              type="button"
                              disabled={!activePharmacy.verified || needsRxApproval}
                              onClick={() => void handleStatusTransition(order, 'Accepted')}
                              className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-40 inline-flex items-center gap-1.5"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Accept Order
                            </button>
                          )}
                          {order.status === 'Accepted' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusTransition(order, 'Preparing')}
                              className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                            >
                              Mark Preparing
                            </button>
                          )}
                          {order.status === 'Preparing' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusTransition(order, 'Out for delivery')}
                              className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                            >
                              Mark Out for Delivery
                            </button>
                          )}
                          {order.status === 'Out for delivery' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusTransition(order, 'Delivered')}
                              className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                            >
                              Mark Delivered
                            </button>
                          )}
                          {order.orderType === 'replenishment' && order.status === 'Accepted' && (
                            <button
                              type="button"
                              onClick={() => void handleStatusTransition(order, 'Delivered')}
                              className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                            >
                              Receive Restock into Inventory
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={rejectReason[order.id] ?? ''}
                            onChange={(e) =>
                              setRejectReason((prev) => ({ ...prev, [order.id]: e.target.value }))
                            }
                            placeholder="Rejection reason (optional)"
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs w-48"
                          />
                          <button
                            type="button"
                            disabled={!activePharmacy.verified}
                            onClick={() => void handleStatusTransition(order, 'Cancelled')}
                            className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Contact Customer / Clarifications */}
                    <div className="border-t border-slate-100 pt-3 space-y-2">
                      {order.clarifications.map((c) => (
                        <div key={c.id} className="text-xs bg-slate-50 rounded-lg px-3 py-2">
                          <span className="font-semibold text-slate-800">{c.senderName}: </span>
                          <span className="text-slate-700">{c.message}</span>
                        </div>
                      ))}
                      {!isTerminal && (
                        <div className="flex items-center gap-2">
                          <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <input
                            type="text"
                            value={clarifyText[order.id] ?? ''}
                            onChange={(e) =>
                              setClarifyText((prev) => ({ ...prev, [order.id]: e.target.value }))
                            }
                            placeholder="Contact customer for clarification (dosage, pack size, address)..."
                            className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSendClarification(order)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50"
                          >
                            Message Customer
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INVENTORY & PRICING */}
      {tab === 'inventory' && activePharmacy && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleAddMedicine(e)}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">Add Medicine to Inventory</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Medicine Brand Name"
                value={newMedName}
                onChange={(e) => setNewMedName(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Generic Salt Composition"
                value={newMedSalt}
                onChange={(e) => setNewMedSalt(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Strength / Pack Size"
                value={newMedStrength}
                onChange={(e) => setNewMedStrength(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <select
                value={newMedFormulation}
                onChange={(e) => setNewMedFormulation(e.target.value as MedicineFormulation)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs bg-white"
              >
                {['Tablet', 'Capsule', 'Syrup', 'Injection', 'Inhaler', 'Cream', 'Drops'].map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Manufacturer"
                value={newMedManufacturer}
                onChange={(e) => setNewMedManufacturer(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                placeholder="Selling Price (INR)"
                value={newMedPrice}
                onChange={(e) => setNewMedPrice(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
              />
              <input
                type="number"
                min={0}
                placeholder="Stock Quantity"
                value={newMedStock}
                onChange={(e) => setNewMedStock(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={newMedRx}
                    onChange={(e) => setNewMedRx(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  <span>Rx Required</span>
                </label>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 whitespace-nowrap"
                >
                  Add SKU
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-3 px-4 font-medium">Medicine</th>
                    <th className="py-3 px-4 font-medium">Salt / Strength</th>
                    <th className="py-3 px-4 font-medium">Schedule</th>
                    <th className="py-3 px-4 font-medium">Stock Source</th>
                    <th className="py-3 px-4 font-medium text-right">Price</th>
                    <th className="py-3 px-4 font-medium text-right">Stock Qty</th>
                    <th className="py-3 px-4 font-medium text-right">Quick Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pharmacyMedicines.map((med) => (
                    <tr key={med.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{med.name}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {med.genericComposition} · {med.strength}
                      </td>
                      <td className="py-3 px-4">{med.scheduleType}</td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            med.inventorySource === 'connected_live'
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {med.inventorySource === 'connected_live'
                            ? 'Connected Live'
                            : 'Sample / Unverified'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatINR(med.price)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {med.stockQty}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleQuickStockUpdate(med, -1)}
                          className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-100"
                        >
                          −1
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleQuickStockUpdate(med, 10)}
                          className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-100"
                        >
                          +10
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SHOP SETTINGS & LICENSING */}
      {tab === 'settings' && activePharmacy && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{activePharmacy.name}</h2>
              <p className="text-xs text-slate-500">
                {activePharmacy.address}, {activePharmacy.area}, {activePharmacy.city} –{' '}
                {activePharmacy.pinCode}
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                activePharmacy.verified ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {activePharmacy.verified ? 'Verified Pharmacy' : 'Pending Regulatory Verification'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-slate-900 text-sm">Licensing &amp; Pharmacist</div>
              <div>Drug License (Form 20/21): <span className="font-mono">{activePharmacy.licenseNumber}</span></div>
              <div>GSTIN: <span className="font-mono">{activePharmacy.gstin}</span></div>
              <div>Pharmacist-in-Charge: {activePharmacy.pharmacistName}</div>
              <div>State Council Reg: <span className="font-mono">{activePharmacy.pharmacistRegNo}</span></div>
            </div>

            <div className="space-y-3">
              <div className="font-semibold text-slate-900 text-sm">Fulfillment &amp; Inventory Sync</div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activePharmacy.supportsDelivery}
                  onChange={(e) =>
                    void updatePharmacy(activePharmacy.id, { supportsDelivery: e.target.checked }).then(onRefreshAll)
                  }
                  className="rounded border-slate-300 text-teal-700"
                />
                <span>Home Delivery Enabled ({formatINR(activePharmacy.deliveryFee)} fee)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activePharmacy.supportsPickup}
                  onChange={(e) =>
                    void updatePharmacy(activePharmacy.id, { supportsPickup: e.target.checked }).then(onRefreshAll)
                  }
                  className="rounded border-slate-300 text-teal-700"
                />
                <span>Store Pickup Enabled</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activePharmacy.inventoryConnected}
                  onChange={(e) =>
                    void updatePharmacy(activePharmacy.id, { inventoryConnected: e.target.checked }).then(onRefreshAll)
                  }
                  className="rounded border-slate-300 text-teal-700"
                />
                <span>Connected Live POS / ERP Inventory Feed</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: REGISTER MEDICAL SHOP */}
      {tab === 'register' && (
        <form
          onSubmit={(e) => void handleRegisterPharmacy(e)}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <h2 className="text-xl font-bold text-slate-900">Register Your Medical Shop</h2>
            <p className="text-xs text-slate-500">
              Submit valid Form 20/21 Drug License and Registered Pharmacist credentials. New shops require verification before fulfilling orders.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Medical Shop Name *</label>
              <input
                required
                value={regForm.name}
                onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                placeholder="e.g. Wellness Medicos"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Drug License Number *</label>
              <input
                required
                value={regForm.licenseNumber}
                onChange={(e) => setRegForm({ ...regForm, licenseNumber: e.target.value })}
                placeholder="KA-BLR-20/21-901234"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN *</label>
              <input
                required
                value={regForm.gstin}
                onChange={(e) => setRegForm({ ...regForm, gstin: e.target.value })}
                placeholder="29AABCU9603R1ZM"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Pharmacist-in-Charge *</label>
              <input
                required
                value={regForm.pharmacistName}
                onChange={(e) => setRegForm({ ...regForm, pharmacistName: e.target.value })}
                placeholder="e.g. Priya Nair (B.Pharm)"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Pharmacist Reg No. *</label>
              <input
                required
                value={regForm.pharmacistRegNo}
                onChange={(e) => setRegForm({ ...regForm, pharmacistRegNo: e.target.value })}
                placeholder="KSPC-45102"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                required
                value={regForm.phone}
                onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                placeholder="+91 80 4123 0099"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Contact Email *</label>
              <input
                type="email"
                required
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                placeholder="pharmacy@domain.in"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Street Address *</label>
              <input
                required
                value={regForm.address}
                onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                placeholder="Shop 4, 100 Feet Road"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Area / Locality *</label>
              <input
                required
                value={regForm.area}
                onChange={(e) => setRegForm({ ...regForm, area: e.target.value })}
                placeholder="Indiranagar"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">City *</label>
              <input
                required
                value={regForm.city}
                onChange={(e) => setRegForm({ ...regForm, city: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">PIN Code (6 digits) *</label>
              <input
                required
                maxLength={6}
                value={regForm.pinCode}
                onChange={(e) => setRegForm({ ...regForm, pinCode: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Operating Hours *</label>
              <input
                required
                value={regForm.operatingHours}
                onChange={(e) => setRegForm({ ...regForm, operatingHours: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={regForm.supportsDelivery}
                onChange={(e) => setRegForm({ ...regForm, supportsDelivery: e.target.checked })}
                className="rounded border-slate-300 text-teal-700"
              />
              <span>Offer Home Delivery</span>
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={regForm.supportsPickup}
                onChange={(e) => setRegForm({ ...regForm, supportsPickup: e.target.checked })}
                className="rounded border-slate-300 text-teal-700"
              />
              <span>Offer Store Pickup</span>
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={regForm.inventoryConnected}
                onChange={(e) => setRegForm({ ...regForm, inventoryConnected: e.target.checked })}
                className="rounded border-slate-300 text-teal-700"
              />
              <span>Connect POS / Live Inventory Sync</span>
            </label>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
          >
            Submit Medical Shop for Verification
          </button>
        </form>
      )}

      {/* Secure Prescription Viewer Modal for Pharmacy */}
      {rxModalOrder && rxModalOrder.prescriptionId && activePharmacy && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Secure Prescription Review — {rxModalOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  Authorized view for {activePharmacy.name} ({activePharmacy.licenseNumber})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRxModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-slate-50 flex justify-center">
              <img
                src={getPrivateDocumentUrl(rxModalOrder.prescriptionId, activePharmacy.id)}
                alt="Customer prescription document"
                className="max-h-[520px] rounded-lg border border-slate-200 bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
