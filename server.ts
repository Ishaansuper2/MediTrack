import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import {
  calculateDistanceKm,
  DEFAULT_LOCATION,
  resolveLocationQuery,
} from './server/locationCatalog';
import {
  deletePrivateRxDocument,
  loadStore,
  readPrivateRxDocument,
  savePrivateRxDocument,
  saveStore,
} from './server/store';
import type {
  ExtractedMedicine,
  MatchedProductOption,
  MedicineItem,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  Pharmacy,
  PharmacyFulfillmentCandidate,
  PrescriptionMatchResult,
  PrescriptionRecord,
} from './src/shared/types';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_RX_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/svg+xml',
  'application/pdf',
]);

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(tab|tablet|tablets|cap|capsule|capsules|syp|syrup|inj|drop|drops)\b\.?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function shareKeywords(a: string, b: string): boolean {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const tokensA = na.split(' ').filter((t) => t.length >= 3);
  const tokensB = nb.split(' ').filter((t) => t.length >= 3);
  if (!tokensA.length || !tokensB.length) return false;
  const common = tokensA.filter((t) => tokensB.includes(t));
  return common.length >= Math.min(2, tokensA.length);
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'meditracker-api' });
  });

  // 1. Nearby Pharmacy Discovery
  app.get('/api/pharmacies', (req, res) => {
    const store = loadStore();
    const queryStr = typeof req.query.query === 'string' ? req.query.query : '';
    const latParam = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
    const lngParam = typeof req.query.lng === 'string' ? Number(req.query.lng) : NaN;
    const includePending = req.query.includePending === 'true';

    let resolvedLocation = DEFAULT_LOCATION;
    let locationSource: 'gps' | 'manual' | 'default' = 'default';

    if (queryStr.trim()) {
      const matched = resolveLocationQuery(queryStr);
      if (matched) {
        resolvedLocation = matched;
        locationSource = 'manual';
      }
    } else if (!Number.isNaN(latParam) && !Number.isNaN(lngParam)) {
      resolvedLocation = {
        lat: latParam,
        lng: lngParam,
        label: 'Your Current Location',
        city: 'Detected Area',
        pinCode: '',
      };
      locationSource = 'gps';
    }

    const list = store.pharmacies
      .filter((p) => (includePending ? true : p.verified))
      .map((p) => {
        const distanceKm = calculateDistanceKm(
          resolvedLocation.lat,
          resolvedLocation.lng,
          p.lat,
          p.lng
        );
        return {
          ...p,
          distanceKm,
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);

    res.json({
      location: resolvedLocation,
      locationSource,
      pharmacies: list,
    });
  });

  // Register a new medical shop
  app.post('/api/pharmacies', (req, res) => {
    const body = req.body ?? {};
    const requiredStrings = [
      'name',
      'licenseNumber',
      'gstin',
      'pharmacistName',
      'pharmacistRegNo',
      'address',
      'area',
      'city',
      'pinCode',
      'phone',
      'email',
      'operatingHours',
    ];
    for (const field of requiredStrings) {
      if (typeof body[field] !== 'string' || !body[field].trim()) {
        return res.status(400).json({ error: `Missing or invalid field: ${field}` });
      }
    }
    if (!/^\d{6}$/.test(body.pinCode.trim())) {
      return res.status(400).json({ error: 'PIN code must be a valid 6-digit Indian postal code.' });
    }

    const store = loadStore();
    const resolved = resolveLocationQuery(body.pinCode.trim()) ?? resolveLocationQuery(body.city.trim()) ?? DEFAULT_LOCATION;
    const jitterLat = (Math.random() - 0.5) * 0.014;
    const jitterLng = (Math.random() - 0.5) * 0.014;

    const newPharmacy: Pharmacy = {
      id: `pharm_${crypto.randomBytes(4).toString('hex')}`,
      name: body.name.trim().slice(0, 120),
      licenseNumber: body.licenseNumber.trim().slice(0, 60),
      gstin: body.gstin.trim().toUpperCase().slice(0, 20),
      pharmacistName: body.pharmacistName.trim().slice(0, 80),
      pharmacistRegNo: body.pharmacistRegNo.trim().slice(0, 40),
      address: body.address.trim().slice(0, 220),
      area: body.area.trim().slice(0, 80),
      city: body.city.trim().slice(0, 60),
      pinCode: body.pinCode.trim(),
      lat: typeof body.lat === 'number' ? body.lat : Number((resolved.lat + jitterLat).toFixed(5)),
      lng: typeof body.lng === 'number' ? body.lng : Number((resolved.lng + jitterLng).toFixed(5)),
      phone: body.phone.trim().slice(0, 24),
      email: body.email.trim().slice(0, 100),
      operatingHours: body.operatingHours.trim().slice(0, 60),
      supportsDelivery: Boolean(body.supportsDelivery),
      supportsPickup: body.supportsPickup !== false,
      deliveryFee: Math.max(0, Number(body.deliveryFee) || 0),
      estimatedDeliveryMins: Math.max(10, Number(body.estimatedDeliveryMins) || 30),
      rating: null,
      reviewCount: 0,
      verified: false,
      verificationStatus: 'pending',
      inventoryConnected: Boolean(body.inventoryConnected),
      createdAt: new Date().toISOString(),
    };

    store.pharmacies.unshift(newPharmacy);
    saveStore(store);

    res.status(201).json({ pharmacy: newPharmacy });
  });

  // Update pharmacy settings or regulatory verification status
  app.patch('/api/pharmacies/:id', (req, res) => {
    const store = loadStore();
    const pharmacy = store.pharmacies.find((p) => p.id === req.params.id);
    if (!pharmacy) {
      return res.status(404).json({ error: 'Pharmacy not found.' });
    }

    const body = req.body ?? {};
    if (typeof body.operatingHours === 'string' && body.operatingHours.trim()) {
      pharmacy.operatingHours = body.operatingHours.trim().slice(0, 60);
    }
    if (typeof body.supportsDelivery === 'boolean') {
      pharmacy.supportsDelivery = body.supportsDelivery;
    }
    if (typeof body.supportsPickup === 'boolean') {
      pharmacy.supportsPickup = body.supportsPickup;
    }
    if (typeof body.deliveryFee === 'number' && body.deliveryFee >= 0) {
      pharmacy.deliveryFee = Math.round(body.deliveryFee);
    }
    if (typeof body.estimatedDeliveryMins === 'number' && body.estimatedDeliveryMins >= 10) {
      pharmacy.estimatedDeliveryMins = Math.round(body.estimatedDeliveryMins);
    }
    if (typeof body.inventoryConnected === 'boolean') {
      pharmacy.inventoryConnected = body.inventoryConnected;
      // Sync inventorySource label on this pharmacy's items
      store.medicines.forEach((m) => {
        if (m.pharmacyId === pharmacy.id) {
          m.inventorySource = pharmacy.inventoryConnected ? 'connected_live' : 'sample_unverified';
        }
      });
    }
    if (
      body.verificationStatus === 'verified' ||
      body.verificationStatus === 'pending' ||
      body.verificationStatus === 'rejected'
    ) {
      pharmacy.verificationStatus = body.verificationStatus;
      pharmacy.verified = body.verificationStatus === 'verified';
    }

    saveStore(store);
    res.json({ pharmacy });
  });

  // 2. Medicines Search & Price Comparison
  app.get('/api/medicines', (req, res) => {
    const store = loadStore();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const pharmacyId = typeof req.query.pharmacyId === 'string' ? req.query.pharmacyId : '';
    const includeUnverified = req.query.includeUnverified === 'true';

    const pharmacyMap = new Map(store.pharmacies.map((p) => [p.id, p]));

    const items = store.medicines
      .filter((m) => {
        const pharm = pharmacyMap.get(m.pharmacyId);
        if (!pharm) return false;
        if (!includeUnverified && !pharm.verified) return false;
        if (pharmacyId && m.pharmacyId !== pharmacyId) return false;
        if (!search) return true;
        return (
          m.name.toLowerCase().includes(search) ||
          m.genericComposition.toLowerCase().includes(search) ||
          m.manufacturer.toLowerCase().includes(search)
        );
      })
      .map((m) => ({
        ...m,
        pharmacy: pharmacyMap.get(m.pharmacyId)!,
      }))
      .sort((a, b) => a.price - b.price);

    res.json({ medicines: items });
  });

  // Add inventory item for a pharmacy
  app.post('/api/pharmacies/:id/medicines', (req, res) => {
    const store = loadStore();
    const pharmacy = store.pharmacies.find((p) => p.id === req.params.id);
    if (!pharmacy) {
      return res.status(404).json({ error: 'Pharmacy not found.' });
    }

    const body = req.body ?? {};
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return res.status(400).json({ error: 'Medicine name is required.' });
    }
    if (typeof body.genericComposition !== 'string' || !body.genericComposition.trim()) {
      return res.status(400).json({ error: 'Generic salt/composition is required.' });
    }

    const newItem: MedicineItem = {
      id: `med_${pharmacy.id}_${crypto.randomBytes(4).toString('hex')}`,
      pharmacyId: pharmacy.id,
      name: body.name.trim().slice(0, 100),
      genericComposition: body.genericComposition.trim().slice(0, 140),
      strength: (typeof body.strength === 'string' && body.strength.trim()) || 'Standard Pack',
      formulation: body.formulation || 'Tablet',
      manufacturer: (typeof body.manufacturer === 'string' && body.manufacturer.trim()) || 'Generic Pharma',
      mrp: Math.max(1, Number(body.mrp) || Number(body.price) || 50),
      price: Math.max(1, Number(body.price) || 45),
      stockQty: Math.max(0, Math.floor(Number(body.stockQty) || 0)),
      requiresPrescription: Boolean(body.requiresPrescription),
      scheduleType: body.requiresPrescription ? (body.scheduleType === 'Schedule H1' ? 'Schedule H1' : 'Schedule H') : 'OTC',
      inventorySource: pharmacy.inventoryConnected ? 'connected_live' : 'sample_unverified',
      updatedAt: new Date().toISOString(),
    };

    store.medicines.unshift(newItem);
    saveStore(store);
    res.status(201).json({ medicine: newItem });
  });

  // Update medicine quantity / price / inventory source
  app.patch('/api/medicines/:id', (req, res) => {
    const store = loadStore();
    const med = store.medicines.find((m) => m.id === req.params.id);
    if (!med) {
      return res.status(404).json({ error: 'Medicine record not found.' });
    }
    const body = req.body ?? {};
    if (typeof body.stockQty === 'number' && body.stockQty >= 0) {
      med.stockQty = Math.floor(body.stockQty);
    }
    if (typeof body.price === 'number' && body.price > 0) {
      med.price = Math.round(body.price * 100) / 100;
    }
    if (typeof body.mrp === 'number' && body.mrp > 0) {
      med.mrp = Math.round(body.mrp * 100) / 100;
    }
    if (body.inventorySource === 'connected_live' || body.inventorySource === 'sample_unverified') {
      med.inventorySource = body.inventorySource;
    }
    med.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ medicine: med });
  });

  // 3. AI-Powered Prescription Scanning (Gemini Vision & PDF Document Understanding)
  app.post('/api/prescriptions/scan', async (req, res) => {
    try {
      const body = req.body ?? {};
      const customerId = typeof body.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : 'cust_demo_user';
      const fileName = typeof body.fileName === 'string' && body.fileName.trim()
        ? body.fileName.trim().slice(0, 120)
        : 'prescription_upload.jpg';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
      const base64Data = typeof body.fileData === 'string' ? body.fileData.trim() : '';

      if (!ALLOWED_RX_MIME.has(mimeType)) {
        return res.status(400).json({
          error: 'Unsupported file format. Please upload a clear JPG, PNG, WebP image or PDF prescription.',
        });
      }
      if (!base64Data) {
        return res.status(400).json({ error: 'Prescription file data is empty.' });
      }

      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const fileBuffer = Buffer.from(cleanBase64, 'base64');
      if (fileBuffer.byteLength === 0 || fileBuffer.byteLength > 12 * 1024 * 1024) {
        return res.status(400).json({ error: 'Prescription file size must be between 1 byte and 12 MB.' });
      }

      const ai = getGenAIClient();

      const extractionPrompt = `Analyze this doctor's prescription document carefully.
Extract all visible prescription metadata and the prescribed medicines into structured JSON.
CRITICAL SAFETY RULES:
1. This is an assistive transcription tool only — NOT medical diagnosis or prescribing.
2. NEVER invent, guess, or hallucinate unreadable medicine names or dosage instructions.
3. If handwriting for a medicine name, dosage, frequency, duration, or quantity is smudged, ambiguous, or partially illegible, mark confidence as "uncertain" and clearly describe which part is unclear in uncertainReason so the patient can verify it before ordering.
4. Set requiresPrescription to true for antibiotics, antihypertensives, antidiabetics, PPIs, steroids, and Schedule H/H1 drugs, and false only for standard OTC items like paracetamol or basic vitamins unless unclear (in which case true).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType === 'image/svg+xml' ? 'image/png' : mimeType,
                data: cleanBase64,
              },
            },
            { text: extractionPrompt },
          ],
        },
        config: {
          systemInstruction:
            'You are a careful clinical prescription transcription assistant following Indian pharmacy standards. Output accurate JSON only and never fabricate illegible text.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              patientName: { type: Type.STRING, description: 'Patient name if visible, else empty string.' },
              doctorName: { type: Type.STRING, description: 'Prescribing doctor name and qualification if readable.' },
              clinicName: { type: Type.STRING, description: 'Clinic or hospital name if readable.' },
              prescriptionDate: { type: Type.STRING, description: 'Prescription date in YYYY-MM-DD if readable, else raw date string or empty.' },
              additionalInstructions: { type: Type.STRING, description: 'General medical advice, follow-up instructions, or dietary notes.' },
              medicines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rawText: { type: Type.STRING, description: 'Exact line text read from the prescription.' },
                    name: { type: Type.STRING, description: 'Recognized medicine brand or generic name (or [Unclear - verify] if illegible).' },
                    dosage: { type: Type.STRING, description: 'Strength/dosage such as 500 mg, 625 mg, or Unclear.' },
                    frequency: { type: Type.STRING, description: 'How often to take, e.g. Twice daily (1-0-1) after meals.' },
                    duration: { type: Type.STRING, description: 'Duration such as 5 days, or Not specified.' },
                    quantity: { type: Type.STRING, description: 'Quantity if specified, e.g. 10 tablets, or Not specified.' },
                    confidence: {
                      type: Type.STRING,
                      description: 'Must be one of: high, medium, uncertain',
                    },
                    uncertainReason: {
                      type: Type.STRING,
                      description: 'Explanation if confidence is medium or uncertain.',
                    },
                    requiresPrescription: {
                      type: Type.BOOLEAN,
                      description: 'True if medicine requires a valid prescription.',
                    },
                  },
                  required: ['rawText', 'name', 'dosage', 'frequency', 'duration', 'quantity', 'confidence', 'requiresPrescription'],
                },
              },
            },
            required: ['patientName', 'doctorName', 'clinicName', 'prescriptionDate', 'additionalInstructions', 'medicines'],
          },
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        patientName?: string;
        doctorName?: string;
        clinicName?: string;
        prescriptionDate?: string;
        additionalInstructions?: string;
        medicines?: Array<Partial<ExtractedMedicine>>;
      };

      const rxId = `rx_${crypto.randomBytes(5).toString('hex')}`;
      savePrivateRxDocument(rxId, mimeType, fileBuffer);

      const medicines: ExtractedMedicine[] = (parsed.medicines ?? []).map((m, idx) => {
        const conf =
          m.confidence === 'high' || m.confidence === 'medium' || m.confidence === 'uncertain'
            ? m.confidence
            : 'uncertain';
        return {
          id: `ex_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
          rawText: String(m.rawText ?? '').slice(0, 240),
          name: String(m.name ?? 'Unclear medicine name — please verify').slice(0, 120),
          dosage: String(m.dosage ?? 'Verify dosage').slice(0, 80),
          frequency: String(m.frequency ?? 'Verify frequency').slice(0, 100),
          duration: String(m.duration ?? 'Not specified').slice(0, 80),
          quantity: String(m.quantity ?? 'Not specified').slice(0, 80),
          confidence: conf,
          uncertainReason: m.uncertainReason ? String(m.uncertainReason).slice(0, 200) : undefined,
          requiresPrescription: m.requiresPrescription !== false,
          userConfirmed: false,
        };
      });

      const hasUncertain = medicines.some((m) => m.confidence === 'uncertain');
      const record: PrescriptionRecord = {
        id: rxId,
        customerId,
        patientName: String(parsed.patientName || 'Not clearly listed').slice(0, 100),
        doctorName: String(parsed.doctorName || 'Unreadable / Not specified').slice(0, 120),
        clinicName: String(parsed.clinicName || 'Not specified').slice(0, 140),
        prescriptionDate: String(parsed.prescriptionDate || new Date().toISOString().slice(0, 10)).slice(0, 40),
        additionalInstructions: String(parsed.additionalInstructions || '').slice(0, 400),
        disclaimer:
          'Assistance Notice: AI extraction is a transcription aid only, not medical advice or prescribing. Review every medicine carefully before ordering.',
        fileName,
        mimeType,
        hasDocument: true,
        medicines,
        userConfirmedList: false,
        validityStatus: hasUncertain || !parsed.doctorName ? 'needs_review' : 'valid',
        sharedWithPharmacyIds: [],
        associatedOrderIds: [],
        createdAt: new Date().toISOString(),
      };

      const store = loadStore();
      store.prescriptions.unshift(record);
      saveStore(store);

      res.status(201).json({ prescription: record });
    } catch (error) {
      console.error('Prescription scan failed:', error);
      const message =
        error instanceof Error ? error.message : 'Unable to analyze prescription document.';
      res.status(500).json({ error: message });
    }
  });

  // Prescription History (scoped to customerId)
  app.get('/api/prescriptions', (req, res) => {
    const store = loadStore();
    const customerId =
      typeof req.query.customerId === 'string' && req.query.customerId.trim()
        ? req.query.customerId.trim()
        : 'cust_demo_user';

    const list = store.prescriptions.filter((rx) => rx.customerId === customerId);
    res.json({ prescriptions: list });
  });

  // Private Prescription Document Access (Customer owner or assigned Pharmacy only)
  app.get('/api/prescriptions/:id/document', (req, res) => {
    const store = loadStore();
    const rx = store.prescriptions.find((p) => p.id === req.params.id);
    if (!rx) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }

    const actorId =
      (typeof req.headers['x-meditracker-actor'] === 'string' && req.headers['x-meditracker-actor']) ||
      (typeof req.query.actorId === 'string' ? req.query.actorId : '');

    const isOwner = actorId === rx.customerId;
    const isAuthorizedPharmacy = rx.sharedWithPharmacyIds.includes(actorId);

    if (!isOwner && !isAuthorizedPharmacy) {
      return res.status(403).json({
        error: 'Access denied. Prescription documents are private to the patient and fulfilling pharmacy.',
      });
    }

    try {
      const fileBuffer = readPrivateRxDocument(rx.id, rx.mimeType);
      if (!fileBuffer) {
        return res.status(404).json({ error: 'Prescription document file not found.' });
      }
      res.setHeader('Content-Type', rx.mimeType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Content-Disposition', `inline; filename="${rx.fileName.replace(/"/g, '')}"`);
      res.send(fileBuffer);
    } catch {
      res.status(400).json({ error: 'Invalid prescription file request.' });
    }
  });

  // Confirm / edit extracted prescription medicines
  app.patch('/api/prescriptions/:id/confirm', (req, res) => {
    const store = loadStore();
    const rx = store.prescriptions.find((p) => p.id === req.params.id);
    if (!rx) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }

    const body = req.body ?? {};
    const actorId =
      (typeof req.headers['x-meditracker-actor'] === 'string' && req.headers['x-meditracker-actor']) ||
      (typeof body.customerId === 'string' ? body.customerId : 'cust_demo_user');

    if (rx.customerId !== actorId) {
      return res.status(403).json({ error: 'Only the prescription owner can confirm this list.' });
    }

    if (!Array.isArray(body.medicines) || body.medicines.length === 0) {
      return res.status(400).json({ error: 'Please include at least one medicine to confirm.' });
    }

    const updatedMedicines: ExtractedMedicine[] = body.medicines.map(
      (item: Partial<ExtractedMedicine>, index: number) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `ex_manual_${index + 1}`,
        rawText: String(item.rawText || item.name || '').slice(0, 240),
        name: String(item.name || '').trim().slice(0, 120),
        dosage: String(item.dosage || 'As directed').trim().slice(0, 80),
        frequency: String(item.frequency || 'As directed').trim().slice(0, 100),
        duration: String(item.duration || 'As directed').trim().slice(0, 80),
        quantity: String(item.quantity || '1 pack').trim().slice(0, 80),
        confidence: item.confidence === 'high' || item.confidence === 'medium' ? item.confidence : 'high',
        uncertainReason: undefined,
        requiresPrescription: item.requiresPrescription !== false,
        userConfirmed: true,
      })
    );

    if (updatedMedicines.some((m) => !m.name)) {
      return res.status(400).json({ error: 'Every medicine entry must have a verified name.' });
    }

    if (typeof body.doctorName === 'string' && body.doctorName.trim()) {
      rx.doctorName = body.doctorName.trim().slice(0, 120);
    }
    if (typeof body.prescriptionDate === 'string' && body.prescriptionDate.trim()) {
      rx.prescriptionDate = body.prescriptionDate.trim().slice(0, 40);
    }

    rx.medicines = updatedMedicines;
    rx.userConfirmedList = true;
    rx.validityStatus = 'valid';

    saveStore(store);
    res.json({ prescription: rx });
  });

  // Delete prescription (only when not attached to active orders)
  app.delete('/api/prescriptions/:id', (req, res) => {
    const store = loadStore();
    const index = store.prescriptions.findIndex((p) => p.id === req.params.id);
    if (index === -1) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }
    const rx = store.prescriptions[index];
    const actorId =
      (typeof req.headers['x-meditracker-actor'] === 'string' && req.headers['x-meditracker-actor']) ||
      'cust_demo_user';

    if (rx.customerId !== actorId) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const activeOrders = store.orders.filter(
      (o) =>
        o.prescriptionId === rx.id &&
        o.status !== 'Delivered' &&
        o.status !== 'Cancelled'
    );
    if (activeOrders.length > 0) {
      return res.status(409).json({
        error: 'Cannot delete a prescription linked to an active in-progress pharmacy order.',
      });
    }

    deletePrivateRxDocument(rx.id, rx.mimeType);
    store.prescriptions.splice(index, 1);
    saveStore(store);
    res.json({ deleted: true });
  });

  // 4. Medicine Availability Matching across Verified Pharmacies
  app.post('/api/prescriptions/:id/match', (req, res) => {
    const store = loadStore();
    const rx = store.prescriptions.find((p) => p.id === req.params.id);
    if (!rx) {
      return res.status(404).json({ error: 'Prescription not found.' });
    }
    if (!rx.userConfirmedList) {
      return res.status(400).json({
        error: 'Please review and confirm the extracted medicine list before matching pharmacy stock.',
      });
    }

    const body = req.body ?? {};
    const lat = typeof body.lat === 'number' ? body.lat : DEFAULT_LOCATION.lat;
    const lng = typeof body.lng === 'number' ? body.lng : DEFAULT_LOCATION.lng;

    const verifiedPharmacies = store.pharmacies.filter((p) => p.verified);
    const pharmacyMap = new Map(verifiedPharmacies.map((p) => [p.id, p]));

    const matchesByMedicine: PrescriptionMatchResult[] = rx.medicines.map((med) => {
      const exactMatches: MatchedProductOption[] = [];
      const alternatives: MatchedProductOption[] = [];

      store.medicines.forEach((stockItem) => {
        const pharm = pharmacyMap.get(stockItem.pharmacyId);
        if (!pharm || stockItem.stockQty <= 0) return;

        if (shareKeywords(med.name, stockItem.name)) {
          exactMatches.push({
            medicine: stockItem,
            pharmacy: pharm,
            matchType: 'exact',
            requiresPharmacistApproval: false,
          });
        } else {
          // Check if another medicine in inventory shares the generic composition of a known exact match
          const knownExactCompositions = store.medicines
            .filter((x) => shareKeywords(med.name, x.name))
            .map((x) => normalizeText(x.genericComposition));
          const candidateComp = normalizeText(stockItem.genericComposition);

          const sameSalt =
            (knownExactCompositions.some((c) => c && c === candidateComp) ||
              shareKeywords(med.name, stockItem.genericComposition));

          if (sameSalt) {
            alternatives.push({
              medicine: stockItem,
              pharmacy: pharm,
              matchType: 'alternative',
              requiresPharmacistApproval: true,
            });
          }
        }
      });

      exactMatches.sort((a, b) => a.medicine.price - b.medicine.price);
      alternatives.sort((a, b) => a.medicine.price - b.medicine.price);

      return {
        extractedMedicineId: med.id,
        prescribedName: med.name,
        prescribedDosage: med.dosage,
        prescribedQuantity: med.quantity,
        exactMatches,
        alternatives,
      };
    });

    const pharmacyCandidates: PharmacyFulfillmentCandidate[] = verifiedPharmacies
      .map((pharm) => {
        let exactMatchCount = 0;
        let alternativeMatchCount = 0;
        let missingCount = 0;
        let estimatedSubtotal = 0;

        const items = matchesByMedicine.map((m) => {
          const exact = m.exactMatches.find((opt) => opt.pharmacy.id === pharm.id);
          if (exact) {
            exactMatchCount += 1;
            estimatedSubtotal += exact.medicine.price;
            return {
              extractedMedicineId: m.extractedMedicineId,
              prescribedName: m.prescribedName,
              matchType: 'exact' as const,
              product: exact.medicine,
              requiresPharmacistApproval: false,
            };
          }
          const alt = m.alternatives.find((opt) => opt.pharmacy.id === pharm.id);
          if (alt) {
            alternativeMatchCount += 1;
            estimatedSubtotal += alt.medicine.price;
            return {
              extractedMedicineId: m.extractedMedicineId,
              prescribedName: m.prescribedName,
              matchType: 'alternative' as const,
              product: alt.medicine,
              requiresPharmacistApproval: true,
            };
          }
          missingCount += 1;
          return {
            extractedMedicineId: m.extractedMedicineId,
            prescribedName: m.prescribedName,
            matchType: 'unavailable' as const,
            product: null,
            requiresPharmacistApproval: false,
          };
        });

        return {
          pharmacy: pharm,
          distanceKm: calculateDistanceKm(lat, lng, pharm.lat, pharm.lng),
          exactMatchCount,
          alternativeMatchCount,
          missingCount,
          estimatedSubtotal,
          items,
        };
      })
      .filter((c) => c.exactMatchCount + c.alternativeMatchCount > 0)
      .sort((a, b) => {
        if (b.exactMatchCount !== a.exactMatchCount) return b.exactMatchCount - a.exactMatchCount;
        if (b.alternativeMatchCount !== a.alternativeMatchCount) return b.alternativeMatchCount - a.alternativeMatchCount;
        return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
      });

    res.json({
      matchesByMedicine,
      pharmacyCandidates,
    });
  });

  // 5. Orders Management (Regular, Prescription-based, Replenishment)
  app.get('/api/orders', (req, res) => {
    const store = loadStore();
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    const pharmacyId = typeof req.query.pharmacyId === 'string' ? req.query.pharmacyId : '';
    const orderType = typeof req.query.orderType === 'string' ? req.query.orderType : '';

    const list = store.orders.filter((o) => {
      if (customerId && o.customerId !== customerId) return false;
      if (pharmacyId && o.pharmacyId !== pharmacyId) return false;
      if (orderType && o.orderType !== orderType) return false;
      return true;
    });

    res.json({ orders: list });
  });

  app.post('/api/orders', (req, res) => {
    const store = loadStore();
    const body = req.body ?? {};

    const pharmacy = store.pharmacies.find((p) => p.id === body.pharmacyId);
    if (!pharmacy) {
      return res.status(404).json({ error: 'Selected pharmacy not found.' });
    }
    if (!pharmacy.verified) {
      return res.status(403).json({
        error: 'Orders can only be placed with verified pharmacies after regulatory licensing approval.',
      });
    }

    const orderType: OrderType =
      body.orderType === 'prescription' || body.orderType === 'replenishment'
        ? body.orderType
        : 'regular';

    const fulfillmentMode = body.fulfillmentMode === 'pickup' ? 'pickup' : 'delivery';
    if (orderType !== 'replenishment') {
      if (fulfillmentMode === 'delivery' && !pharmacy.supportsDelivery) {
        return res.status(400).json({ error: 'This pharmacy supports store pickup only.' });
      }
      if (fulfillmentMode === 'pickup' && !pharmacy.supportsPickup) {
        return res.status(400).json({ error: 'This pharmacy supports home delivery only.' });
      }
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty.' });
    }

    const resolvedItems: OrderItem[] = [];
    for (const rawItem of body.items) {
      const qty = Math.floor(Number(rawItem.quantity) || 0);
      if (qty <= 0) {
        return res.status(400).json({ error: 'Invalid item quantity.' });
      }
      const stockMed = store.medicines.find(
        (m) => m.id === rawItem.medicineId && m.pharmacyId === pharmacy.id
      );
      if (!stockMed) {
        return res.status(400).json({ error: `Medicine ${rawItem.name || ''} is not in this pharmacy's inventory.` });
      }
      if (orderType !== 'replenishment' && stockMed.stockQty < qty) {
        return res.status(409).json({
          error: `Insufficient stock for ${stockMed.name}. Available: ${stockMed.stockQty}.`,
        });
      }

      resolvedItems.push({
        medicineId: stockMed.id,
        name: stockMed.name,
        genericComposition: stockMed.genericComposition,
        strength: stockMed.strength,
        formulation: stockMed.formulation,
        manufacturer: stockMed.manufacturer,
        quantity: qty,
        unitPrice: orderType === 'replenishment' ? Math.round(stockMed.price * 0.8) : stockMed.price,
        requiresPrescription: stockMed.requiresPrescription,
        isAlternative: Boolean(rawItem.isAlternative),
        prescribedForName: typeof rawItem.prescribedForName === 'string' ? rawItem.prescribedForName : undefined,
        substitutionApprovedByPharmacist: false,
        inventorySource: stockMed.inventorySource,
      });
    }

    const containsRxMedicine = resolvedItems.some((item) => item.requiresPrescription);
    let prescription: PrescriptionRecord | undefined;

    if (orderType === 'prescription' || (orderType === 'regular' && containsRxMedicine)) {
      if (typeof body.prescriptionId !== 'string' || !body.prescriptionId.trim()) {
        return res.status(400).json({
          error: 'A confirmed valid prescription is required for Schedule H / prescription-only medicines.',
        });
      }
      prescription = store.prescriptions.find((p) => p.id === body.prescriptionId);
      if (!prescription) {
        return res.status(404).json({ error: 'Attached prescription not found.' });
      }
      if (!prescription.userConfirmedList) {
        return res.status(400).json({
          error: 'Please review and confirm your prescription medicine list before ordering.',
        });
      }
    }

    const subtotal = resolvedItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const deliveryFee =
      orderType === 'replenishment' || fulfillmentMode === 'pickup' ? 0 : pharmacy.deliveryFee;
    const total = subtotal + deliveryFee;

    const paymentMethod =
      body.paymentMethod === 'Card' ||
      body.paymentMethod === 'NetBanking' ||
      body.paymentMethod === 'COD'
        ? body.paymentMethod
        : 'UPI';

    const orderId = `ord_${crypto.randomBytes(5).toString('hex')}`;
    const orderNumber =
      orderType === 'replenishment'
        ? `MT-REP-${Math.floor(1000 + Math.random() * 9000)}`
        : `MT-2026-${Math.floor(1000 + Math.random() * 9000)}`;

    const now = new Date().toISOString();
    const initialStatus: OrderStatus =
      orderType === 'prescription' || containsRxMedicine
        ? 'Pharmacy confirmation pending'
        : 'Order placed';

    const newOrder: Order = {
      id: orderId,
      orderNumber,
      orderType: containsRxMedicine && orderType === 'regular' ? 'prescription' : orderType,
      customerId:
        orderType === 'replenishment'
          ? pharmacy.id
          : (typeof body.customerId === 'string' && body.customerId.trim()) || 'cust_demo_user',
      customerName:
        orderType === 'replenishment'
          ? `${pharmacy.name} (Scheduled Replenishment)`
          : (typeof body.customerName === 'string' && body.customerName.trim()) || 'Aarav Nair',
      customerPhone:
        orderType === 'replenishment'
          ? pharmacy.phone
          : (typeof body.customerPhone === 'string' && body.customerPhone.trim()) || '+91 98450 31209',
      pharmacyId: pharmacy.id,
      pharmacyName: pharmacy.name,
      supplierName:
        orderType === 'replenishment'
          ? (typeof body.supplierName === 'string' && body.supplierName.trim()) || 'Keimed Pharma Distributors'
          : undefined,
      items: resolvedItems,
      subtotal,
      deliveryFee,
      total,
      fulfillmentMode,
      deliveryAddress:
        fulfillmentMode === 'pickup'
          ? `Store Pickup: ${pharmacy.address}, ${pharmacy.city}`
          : (typeof body.deliveryAddress === 'string' && body.deliveryAddress.trim()) ||
            'Indiranagar, Bengaluru',
      pinCode: (typeof body.pinCode === 'string' && body.pinCode.trim()) || pharmacy.pinCode,
      estimatedDeliveryText:
        orderType === 'replenishment'
          ? 'Scheduled Replenishment · Next Business Morning 07:00 AM'
          : fulfillmentMode === 'pickup'
          ? `Ready for pickup in ~${Math.max(15, pharmacy.estimatedDeliveryMins - 10)} mins`
          : `Estimated delivery in ${pharmacy.estimatedDeliveryMins} mins`,
      paymentMethod,
      paymentStatus: paymentMethod === 'COD' ? 'COD Pending' : 'Simulated Paid',
      paymentReference: `${paymentMethod.toUpperCase()}-SIM-${Math.floor(100000 + Math.random() * 900000)}`,
      status: initialStatus,
      prescriptionId: prescription?.id,
      prescriptionVerified: orderType !== 'prescription' && !containsRxMedicine,
      clarifications: [],
      createdAt: now,
      updatedAt: now,
    };

    // Reserve stock for non-replenishment orders
    if (orderType !== 'replenishment') {
      resolvedItems.forEach((item) => {
        const med = store.medicines.find((m) => m.id === item.medicineId);
        if (med) {
          med.stockQty = Math.max(0, med.stockQty - item.quantity);
          med.updatedAt = now;
        }
      });
    }

    if (prescription) {
      if (!prescription.sharedWithPharmacyIds.includes(pharmacy.id)) {
        prescription.sharedWithPharmacyIds.push(pharmacy.id);
      }
      prescription.associatedOrderIds.push(newOrder.id);
    }

    store.orders.unshift(newOrder);
    saveStore(store);

    res.status(201).json({ order: newOrder });
  });

  // Pharmacy verifies prescription & approves substitutions before dispensing
  app.patch('/api/orders/:id/verify-prescription', (req, res) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const pharmacy = store.pharmacies.find((p) => p.id === order.pharmacyId);
    if (!pharmacy || !pharmacy.verified) {
      return res.status(403).json({ error: 'Only verified pharmacies can verify prescriptions.' });
    }

    const body = req.body ?? {};
    const approveSubstitutions = Boolean(body.approveSubstitutions);
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '';

    const hasAlternatives = order.items.some((i) => i.isAlternative);
    if (hasAlternatives && !approveSubstitutions) {
      return res.status(400).json({
        error: 'This order contains an alternative salt brand. Pharmacist approval for substitution is required.',
      });
    }

    order.prescriptionVerified = true;
    order.pharmacistVerificationNotes = notes || `Verified by ${pharmacy.pharmacistName} (${pharmacy.pharmacistRegNo})`;
    if (hasAlternatives && approveSubstitutions) {
      order.items.forEach((item) => {
        if (item.isAlternative) {
          item.substitutionApprovedByPharmacist = true;
        }
      });
    }
    order.updatedAt = new Date().toISOString();
    saveStore(store);

    res.json({ order });
  });

  // Pharmacy accepts, rejects, or updates order status
  app.patch('/api/orders/:id/status', (req, res) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const pharmacy = store.pharmacies.find((p) => p.id === order.pharmacyId);
    if (!pharmacy || !pharmacy.verified) {
      return res.status(403).json({ error: 'Only verified pharmacies can fulfil or update orders.' });
    }

    const body = req.body ?? {};
    const nextStatus = body.status as OrderStatus;
    const validStatuses: OrderStatus[] = [
      'Order placed',
      'Pharmacy confirmation pending',
      'Accepted',
      'Preparing',
      'Out for delivery',
      'Delivered',
      'Cancelled',
    ];
    if (!validStatuses.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }

    const requiresRxCheck =
      order.orderType === 'prescription' || order.items.some((i) => i.requiresPrescription);
    if (
      requiresRxCheck &&
      !order.prescriptionVerified &&
      ['Accepted', 'Preparing', 'Out for delivery', 'Delivered'].includes(nextStatus)
    ) {
      return res.status(400).json({
        error: 'Prescription verification is mandatory before accepting or dispensing prescription-only medicines.',
      });
    }

    // Restore stock if cancelling a regular/prescription order
    if (nextStatus === 'Cancelled' && order.status !== 'Cancelled' && order.orderType !== 'replenishment') {
      order.items.forEach((item) => {
        const med = store.medicines.find((m) => m.id === item.medicineId);
        if (med) {
          med.stockQty += item.quantity;
        }
      });
      if (typeof body.rejectionReason === 'string' && body.rejectionReason.trim()) {
        order.rejectionReason = body.rejectionReason.trim().slice(0, 240);
      }
    }

    // If a replenishment order is Delivered, add received quantities into pharmacy stock
    if (nextStatus === 'Delivered' && order.status !== 'Delivered' && order.orderType === 'replenishment') {
      order.items.forEach((item) => {
        const med = store.medicines.find((m) => m.id === item.medicineId);
        if (med) {
          med.stockQty += item.quantity;
          med.updatedAt = new Date().toISOString();
        }
      });
    }

    order.status = nextStatus;
    order.updatedAt = new Date().toISOString();
    saveStore(store);

    res.json({ order });
  });

  // Pharmacy <-> Customer clarification messaging on an order
  app.post('/api/orders/:id/clarifications', (req, res) => {
    const store = loadStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const body = req.body ?? {};
    const senderRole = body.senderRole === 'pharmacy' ? 'pharmacy' : 'customer';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    if (!message) {
      return res.status(400).json({ error: 'Clarification message cannot be empty.' });
    }
    const senderName =
      typeof body.senderName === 'string' && body.senderName.trim()
        ? body.senderName.trim().slice(0, 80)
        : senderRole === 'pharmacy'
        ? `${order.pharmacyName} Staff`
        : order.customerName;

    order.clarifications.push({
      id: `clar_${crypto.randomBytes(4).toString('hex')}`,
      senderRole,
      senderName,
      message,
      createdAt: new Date().toISOString(),
    });
    order.updatedAt = new Date().toISOString();
    saveStore(store);

    res.status(201).json({ order });
  });

  // Vite middleware in dev; static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediTracker server running at http://localhost:${PORT}`);
  });
}

startServer();
