export type VerificationStatus = 'verified' | 'pending' | 'rejected';

export type InventorySource = 'connected_live' | 'sample_unverified';

export type MedicineFormulation =
  | 'Tablet'
  | 'Capsule'
  | 'Syrup'
  | 'Injection'
  | 'Inhaler'
  | 'Cream'
  | 'Drops';

export type ScheduleType = 'OTC' | 'Schedule H' | 'Schedule H1';

export interface Pharmacy {
  id: string;
  name: string;
  licenseNumber: string;
  gstin: string;
  pharmacistName: string;
  pharmacistRegNo: string;
  address: string;
  area: string;
  city: string;
  pinCode: string;
  lat: number;
  lng: number;
  phone: string;
  email: string;
  operatingHours: string;
  supportsDelivery: boolean;
  supportsPickup: boolean;
  deliveryFee: number;
  estimatedDeliveryMins: number;
  rating: number | null;
  reviewCount: number;
  verified: boolean;
  verificationStatus: VerificationStatus;
  inventoryConnected: boolean;
  createdAt: string;
}

export interface MedicineItem {
  id: string;
  pharmacyId: string;
  name: string;
  genericComposition: string;
  strength: string;
  formulation: MedicineFormulation;
  manufacturer: string;
  mrp: number;
  price: number;
  stockQty: number;
  requiresPrescription: boolean;
  scheduleType: ScheduleType;
  inventorySource: InventorySource;
  updatedAt: string;
}

export type RecognitionConfidence = 'high' | 'medium' | 'uncertain';

export interface ExtractedMedicine {
  id: string;
  rawText: string;
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: string;
  confidence: RecognitionConfidence;
  uncertainReason?: string;
  requiresPrescription: boolean;
  userConfirmed: boolean;
}

export type PrescriptionValidityStatus = 'valid' | 'needs_review' | 'expired';

export interface PrescriptionRecord {
  id: string;
  customerId: string;
  patientName: string;
  doctorName: string;
  clinicName: string;
  prescriptionDate: string;
  additionalInstructions: string;
  disclaimer: string;
  fileName: string;
  mimeType: string;
  hasDocument: boolean;
  medicines: ExtractedMedicine[];
  userConfirmedList: boolean;
  validityStatus: PrescriptionValidityStatus;
  sharedWithPharmacyIds: string[];
  associatedOrderIds: string[];
  createdAt: string;
}

export type OrderType = 'regular' | 'prescription' | 'replenishment';

export type OrderStatus =
  | 'Order placed'
  | 'Pharmacy confirmation pending'
  | 'Accepted'
  | 'Preparing'
  | 'Out for delivery'
  | 'Delivered'
  | 'Cancelled';

export type FulfillmentMode = 'delivery' | 'pickup';

export type PaymentMethod = 'UPI' | 'Card' | 'NetBanking' | 'COD';

export interface OrderItem {
  medicineId: string;
  name: string;
  genericComposition: string;
  strength: string;
  formulation: MedicineFormulation;
  manufacturer: string;
  quantity: number;
  unitPrice: number;
  requiresPrescription: boolean;
  isAlternative: boolean;
  prescribedForName?: string;
  substitutionApprovedByPharmacist?: boolean;
  inventorySource: InventorySource;
}

export interface OrderClarificationMessage {
  id: string;
  senderRole: 'pharmacy' | 'customer';
  senderName: string;
  message: string;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  customerId: string;
  customerName: string;
  customerPhone: string;
  pharmacyId: string;
  pharmacyName: string;
  supplierName?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  fulfillmentMode: FulfillmentMode;
  deliveryAddress: string;
  pinCode: string;
  estimatedDeliveryText: string;
  paymentMethod: PaymentMethod;
  paymentStatus: 'Simulated Paid' | 'COD Pending';
  paymentReference: string;
  status: OrderStatus;
  prescriptionId?: string;
  prescriptionVerified: boolean;
  pharmacistVerificationNotes?: string;
  clarifications: OrderClarificationMessage[];
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MatchedProductOption {
  medicine: MedicineItem;
  pharmacy: Pharmacy;
  matchType: 'exact' | 'alternative';
  requiresPharmacistApproval: boolean;
}

export interface PrescriptionMatchResult {
  extractedMedicineId: string;
  prescribedName: string;
  prescribedDosage: string;
  prescribedQuantity: string;
  exactMatches: MatchedProductOption[];
  alternatives: MatchedProductOption[];
}

export interface PharmacyFulfillmentCandidate {
  pharmacy: Pharmacy;
  distanceKm: number | null;
  exactMatchCount: number;
  alternativeMatchCount: number;
  missingCount: number;
  estimatedSubtotal: number;
  items: {
    extractedMedicineId: string;
    prescribedName: string;
    matchType: 'exact' | 'alternative' | 'unavailable';
    product: MedicineItem | null;
    requiresPharmacistApproval: boolean;
  }[];
}
