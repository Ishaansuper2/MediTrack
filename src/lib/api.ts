import type {
  ExtractedMedicine,
  FulfillmentMode,
  MedicineFormulation,
  MedicineItem,
  Order,
  OrderStatus,
  OrderType,
  PaymentMethod,
  Pharmacy,
  PharmacyFulfillmentCandidate,
  PrescriptionMatchResult,
  PrescriptionRecord,
  VerificationStatus,
} from '../shared/types';

export const DEMO_CUSTOMER_ID = 'cust_demo_user';

export interface PharmacyWithDistance extends Pharmacy {
  distanceKm: number;
}

export interface MedicineWithPharmacy extends MedicineItem {
  pharmacy: Pharmacy;
}

export interface ResolvedLocation {
  lat: number;
  lng: number;
  label: string;
  city: string;
  pinCode: string;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data as T;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function getPrivateDocumentUrl(rxId: string, actorId: string): string {
  return `/api/prescriptions/${encodeURIComponent(rxId)}/document?actorId=${encodeURIComponent(actorId)}`;
}

export async function fetchPharmacies(params: {
  query?: string;
  lat?: number;
  lng?: number;
  includePending?: boolean;
}): Promise<{
  location: ResolvedLocation;
  locationSource: 'gps' | 'manual' | 'default';
  pharmacies: PharmacyWithDistance[];
}> {
  const qs = new URLSearchParams();
  if (params.query) qs.set('query', params.query);
  if (typeof params.lat === 'number') qs.set('lat', String(params.lat));
  if (typeof params.lng === 'number') qs.set('lng', String(params.lng));
  if (params.includePending) qs.set('includePending', 'true');
  return requestJson(`/api/pharmacies?${qs.toString()}`);
}

export async function registerPharmacy(payload: {
  name: string;
  licenseNumber: string;
  gstin: string;
  pharmacistName: string;
  pharmacistRegNo: string;
  address: string;
  area: string;
  city: string;
  pinCode: string;
  phone: string;
  email: string;
  operatingHours: string;
  supportsDelivery: boolean;
  supportsPickup: boolean;
  deliveryFee: number;
  estimatedDeliveryMins: number;
  inventoryConnected: boolean;
}): Promise<{ pharmacy: Pharmacy }> {
  return requestJson('/api/pharmacies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updatePharmacy(
  pharmacyId: string,
  updates: Partial<{
    operatingHours: string;
    supportsDelivery: boolean;
    supportsPickup: boolean;
    deliveryFee: number;
    estimatedDeliveryMins: number;
    inventoryConnected: boolean;
    verificationStatus: VerificationStatus;
  }>
): Promise<{ pharmacy: Pharmacy }> {
  return requestJson(`/api/pharmacies/${encodeURIComponent(pharmacyId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function fetchMedicines(params?: {
  search?: string;
  pharmacyId?: string;
  includeUnverified?: boolean;
}): Promise<{ medicines: MedicineWithPharmacy[] }> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.pharmacyId) qs.set('pharmacyId', params.pharmacyId);
  if (params?.includeUnverified) qs.set('includeUnverified', 'true');
  return requestJson(`/api/medicines?${qs.toString()}`);
}

export async function addPharmacyMedicine(
  pharmacyId: string,
  payload: {
    name: string;
    genericComposition: string;
    strength: string;
    formulation: MedicineFormulation;
    manufacturer: string;
    mrp: number;
    price: number;
    stockQty: number;
    requiresPrescription: boolean;
    scheduleType?: 'OTC' | 'Schedule H' | 'Schedule H1';
  }
): Promise<{ medicine: MedicineItem }> {
  return requestJson(`/api/pharmacies/${encodeURIComponent(pharmacyId)}/medicines`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateMedicineStock(
  medicineId: string,
  updates: Partial<{
    stockQty: number;
    price: number;
    mrp: number;
    inventorySource: 'connected_live' | 'sample_unverified';
  }>
): Promise<{ medicine: MedicineItem }> {
  return requestJson(`/api/medicines/${encodeURIComponent(medicineId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function scanPrescriptionFile(payload: {
  customerId?: string;
  fileName: string;
  mimeType: string;
  fileData: string;
}): Promise<{ prescription: PrescriptionRecord }> {
  return requestJson('/api/prescriptions/scan', {
    method: 'POST',
    body: JSON.stringify({
      customerId: payload.customerId ?? DEMO_CUSTOMER_ID,
      fileName: payload.fileName,
      mimeType: payload.mimeType,
      fileData: payload.fileData,
    }),
  });
}

export async function fetchPrescriptions(
  customerId = DEMO_CUSTOMER_ID
): Promise<{ prescriptions: PrescriptionRecord[] }> {
  return requestJson(`/api/prescriptions?customerId=${encodeURIComponent(customerId)}`);
}

export async function confirmPrescription(
  rxId: string,
  payload: {
    customerId?: string;
    doctorName?: string;
    prescriptionDate?: string;
    medicines: ExtractedMedicine[];
  }
): Promise<{ prescription: PrescriptionRecord }> {
  return requestJson(`/api/prescriptions/${encodeURIComponent(rxId)}/confirm`, {
    method: 'PATCH',
    headers: {
      'x-meditracker-actor': payload.customerId ?? DEMO_CUSTOMER_ID,
    },
    body: JSON.stringify(payload),
  });
}

export async function deletePrescription(
  rxId: string,
  actorId = DEMO_CUSTOMER_ID
): Promise<{ deleted: boolean }> {
  return requestJson(`/api/prescriptions/${encodeURIComponent(rxId)}`, {
    method: 'DELETE',
    headers: {
      'x-meditracker-actor': actorId,
    },
  });
}

export async function matchPrescriptionToPharmacies(
  rxId: string,
  coords?: { lat?: number; lng?: number }
): Promise<{
  matchesByMedicine: PrescriptionMatchResult[];
  pharmacyCandidates: PharmacyFulfillmentCandidate[];
}> {
  return requestJson(`/api/prescriptions/${encodeURIComponent(rxId)}/match`, {
    method: 'POST',
    body: JSON.stringify(coords ?? {}),
  });
}

export async function fetchOrders(params?: {
  customerId?: string;
  pharmacyId?: string;
  orderType?: OrderType | '';
}): Promise<{ orders: Order[] }> {
  const qs = new URLSearchParams();
  if (params?.customerId) qs.set('customerId', params.customerId);
  if (params?.pharmacyId) qs.set('pharmacyId', params.pharmacyId);
  if (params?.orderType) qs.set('orderType', params.orderType);
  return requestJson(`/api/orders?${qs.toString()}`);
}

export async function placeOrder(payload: {
  orderType: OrderType;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  pharmacyId: string;
  supplierName?: string;
  items: Array<{
    medicineId: string;
    name: string;
    quantity: number;
    isAlternative?: boolean;
    prescribedForName?: string;
  }>;
  fulfillmentMode: FulfillmentMode;
  deliveryAddress: string;
  pinCode: string;
  paymentMethod: PaymentMethod;
  prescriptionId?: string;
}): Promise<{ order: Order }> {
  return requestJson('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function verifyOrderPrescription(
  orderId: string,
  payload: { approveSubstitutions: boolean; notes?: string }
): Promise<{ order: Order }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/verify-prescription`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function updateOrderStatus(
  orderId: string,
  payload: { status: OrderStatus; rejectionReason?: string }
): Promise<{ order: Order }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function sendOrderClarification(
  orderId: string,
  payload: {
    senderRole: 'pharmacy' | 'customer';
    senderName: string;
    message: string;
  }
): Promise<{ order: Order }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/clarifications`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
