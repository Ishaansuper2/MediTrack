import { useState } from 'react';
import {
  X,
  Plus,
  Minus,
  Trash2,
  ShieldAlert,
  CreditCard,
  Truck,
  Store,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import type {
  FulfillmentMode,
  Order,
  PaymentMethod,
  Pharmacy,
  PrescriptionRecord,
} from '../shared/types';
import { DEMO_CUSTOMER_ID, formatINR, placeOrder } from '../lib/api';

export interface CartItemEntry {
  medicineId: string;
  pharmacyId: string;
  name: string;
  genericComposition: string;
  strength: string;
  formulation: string;
  manufacturer: string;
  unitPrice: number;
  quantity: number;
  requiresPrescription: boolean;
  inventorySource: 'connected_live' | 'sample_unverified';
}

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItemEntry[];
  pharmacy: Pharmacy | null;
  confirmedPrescriptions: PrescriptionRecord[];
  defaultAddress: string;
  defaultPinCode: string;
  onUpdateQty: (medicineId: string, delta: number) => void;
  onRemoveItem: (medicineId: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: Order) => void;
  onGoToScanner: () => void;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  pharmacy,
  confirmedPrescriptions,
  defaultAddress,
  defaultPinCode,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
  onGoToScanner,
}: CartDrawerProps) {
  const [fulfillmentMode, setFulfillmentMode] = useState<FulfillmentMode>('delivery');
  const [customerName, setCustomerName] = useState('Aarav Nair');
  const [customerPhone, setCustomerPhone] = useState('+91 98450 31209');
  const [deliveryAddress, setDeliveryAddress] = useState(
    defaultAddress || 'Flat 302, Palm Grove Residency, 10th Main, Indiranagar, Bengaluru'
  );
  const [pinCode, setPinCode] = useState(defaultPinCode || '560038');
  const [selectedRxId, setSelectedRxId] = useState<string>(confirmedPrescriptions[0]?.id ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [confirmedReview, setConfirmedReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const effectiveMode: FulfillmentMode =
    pharmacy && !pharmacy.supportsDelivery ? 'pickup' : fulfillmentMode;

  const requiresRx = items.some((i) => i.requiresPrescription);
  const hasUnverifiedStock = items.some((i) => i.inventorySource === 'sample_unverified');
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const deliveryFee =
    effectiveMode === 'pickup' || !pharmacy ? 0 : pharmacy.deliveryFee;
  const total = subtotal + deliveryFee;

  async function handleCheckout() {
    if (!pharmacy) return;
    setError(null);

    if (requiresRx && !selectedRxId) {
      setError('Attach a confirmed doctor prescription before ordering Schedule H medicines.');
      return;
    }
    if (!confirmedReview) {
      setError('Please confirm your order summary and medicine list before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const { order } = await placeOrder({
        orderType: requiresRx ? 'prescription' : 'regular',
        customerId: DEMO_CUSTOMER_ID,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        pharmacyId: pharmacy.id,
        items: items.map((i) => ({
          medicineId: i.medicineId,
          name: i.name,
          quantity: i.quantity,
        })),
        fulfillmentMode: effectiveMode,
        deliveryAddress: deliveryAddress.trim(),
        pinCode: pinCode.trim(),
        paymentMethod,
        prescriptionId: requiresRx ? selectedRxId : undefined,
      });
      onClearCart();
      setConfirmedReview(false);
      onOrderCreated(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]">
      <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Your Medicine Cart</h2>
            <p className="text-xs text-slate-500">
              {pharmacy ? `${pharmacy.name} · ${pharmacy.area}` : 'No pharmacy selected'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {items.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-slate-600">Your medicine cart is empty.</p>
              <p className="text-xs text-slate-500">
                Add medicines from the nearby pharmacy marketplace or scan a doctor prescription.
              </p>
            </div>
          ) : (
            <>
              {hasUnverifiedStock && (
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900">
                  One or more items come from a pharmacy with Sample / Unverified stock. Final stock confirmation is subject to pharmacy acceptance.
                </div>
              )}

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {items.map((item) => (
                  <div key={item.medicineId} className="p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                        <span className="truncate">{item.name}</span>
                        {item.requiresPrescription && (
                          <span className="text-[11px] font-medium text-amber-700 shrink-0">
                            Rx Required
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {item.strength} · {item.formulation} · {item.manufacturer}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-700">
                        {formatINR(item.unitPrice)} each ·{' '}
                        {item.inventorySource === 'connected_live'
                          ? 'Live Connected Stock'
                          : 'Sample / Unverified'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center border border-slate-200 rounded-lg">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.medicineId, -1)}
                          className="w-7 h-7 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                          aria-label={`Decrease quantity for ${item.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-mono tabular-nums font-medium">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.medicineId, 1)}
                          className="w-7 h-7 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                          aria-label={`Increase quantity for ${item.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.medicineId)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {requiresRx && (
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                    <div className="text-xs text-amber-950 space-y-1">
                      <p className="font-semibold">Valid Prescription Required for Dispensing</p>
                      <p>
                        Schedule H items cannot be dispatched until the pharmacy&apos;s licensed pharmacist verifies your uploaded prescription.
                      </p>
                    </div>
                  </div>
                  {confirmedPrescriptions.length > 0 ? (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        Select Confirmed Prescription
                      </label>
                      <select
                        value={selectedRxId}
                        onChange={(e) => setSelectedRxId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      >
                        <option value="">Choose a prescription...</option>
                        {confirmedPrescriptions.map((rx) => (
                          <option key={rx.id} value={rx.id}>
                            {rx.doctorName} · {rx.prescriptionDate} ({rx.medicines.length} medicines)
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onGoToScanner();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800 underline"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Scan or Upload Prescription Now
                    </button>
                  )}
                </div>
              )}

              {/* Fulfillment Mode */}
              {pharmacy && (
                <div className="space-y-3">
                  <span className="block text-xs font-medium text-slate-700">
                    Fulfillment Option
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!pharmacy.supportsDelivery}
                      onClick={() => setFulfillmentMode('delivery')}
                      className={`p-3 rounded-lg border text-left text-xs transition-colors ${
                        effectiveMode === 'delivery'
                          ? 'border-teal-700 bg-teal-50/50 text-slate-900'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      } disabled:opacity-45 disabled:cursor-not-allowed`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Truck className="w-3.5 h-3.5 text-teal-700" />
                        Home Delivery
                      </div>
                      <div className="mt-1 text-slate-500 font-mono tabular-nums">
                        {pharmacy.supportsDelivery
                          ? `~${pharmacy.estimatedDeliveryMins} mins · ${formatINR(pharmacy.deliveryFee)}`
                          : 'Not supported'}
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={!pharmacy.supportsPickup}
                      onClick={() => setFulfillmentMode('pickup')}
                      className={`p-3 rounded-lg border text-left text-xs transition-colors ${
                        effectiveMode === 'pickup'
                          ? 'border-teal-700 bg-teal-50/50 text-slate-900'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      } disabled:opacity-45 disabled:cursor-not-allowed`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <Store className="w-3.5 h-3.5 text-teal-700" />
                        Store Pickup
                      </div>
                      <div className="mt-1 text-slate-500 font-mono tabular-nums">
                        Free · Ready ~{Math.max(15, pharmacy.estimatedDeliveryMins - 10)} mins
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* Patient & Delivery Details */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Patient / Recipient
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Contact Phone
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>

                {effectiveMode === 'delivery' && (
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Delivery Address
                      </label>
                      <input
                        type="text"
                        value={deliveryAddress}
                        onChange={(e) => setDeliveryAddress(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        PIN Code
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={pinCode}
                        onChange={(e) => setPinCode(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Simulated Payment Gateway */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                    Simulated Payment Gateway
                  </span>
                  <span className="text-[11px] text-slate-500">Prototype Checkout</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(['UPI', 'Card', 'NetBanking', 'COD'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors ${
                        paymentMethod === method
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </div>

              {/* Summary & Confirmation */}
              <div className="border-t border-slate-200 pt-4 space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Medicines Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{effectiveMode === 'pickup' ? 'Store Pickup' : 'Delivery Fee'}</span>
                  <span className="font-mono tabular-nums">
                    {deliveryFee === 0 ? 'Free' : formatINR(deliveryFee)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-slate-900 pt-2 border-t border-slate-100">
                  <span>Total Payable</span>
                  <span className="font-mono tabular-nums text-base">{formatINR(total)}</span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmedReview}
                  onChange={(e) => setConfirmedReview(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>
                  I confirm the medicines, quantities, and delivery details above are accurate and authorize this order.
                </span>
              </label>

              {error && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
                  {error}
                </div>
              )}
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50">
            <button
              type="button"
              disabled={submitting}
              onClick={handleCheckout}
              className="w-full py-3 px-4 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting
                ? 'Processing Simulated Payment...'
                : `${paymentMethod === 'COD' ? 'Confirm & Place Order' : 'Pay & Place Order'} · ${formatINR(total)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
