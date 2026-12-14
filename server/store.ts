import fs from 'fs';
import path from 'path';
import type { MedicineItem, Order, Pharmacy, PrescriptionRecord } from '../src/shared/types';
import { createInitialSeedData, SAMPLE_PRESCRIPTION_SVG } from './seedData';

export interface MediTrackerStore {
  pharmacies: Pharmacy[];
  medicines: MedicineItem[];
  prescriptions: PrescriptionRecord[];
  orders: Order[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.resolve(DATA_DIR, 'meditracker-db.json');
const RX_DOCS_DIR = path.resolve(DATA_DIR, 'rx-documents');

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(RX_DOCS_DIR)) {
    fs.mkdirSync(RX_DOCS_DIR, { recursive: true });
  }
}

export function resolveSafeRxPath(rxId: string, ext: string): string {
  const safeId = rxId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, '');
  if (!safeId) {
    throw new Error('Invalid prescription identifier');
  }
  const target = path.resolve(RX_DOCS_DIR, `${safeId}${safeExt}`);
  if (!target.startsWith(RX_DOCS_DIR + path.sep)) {
    throw new Error('Invalid prescription document path');
  }
  return target;
}

export function getExtensionFromMime(mimeType: string): string {
  switch (mimeType) {
    case 'application/pdf':
      return '.pdf';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/svg+xml':
      return '.svg';
    case 'image/jpeg':
    case 'image/jpg':
    default:
      return '.jpg';
  }
}

export function loadStore(): MediTrackerStore {
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    const seed = createInitialSeedData();
    // Write sample prescription SVG securely into private rx-documents folder
    const samplePath = resolveSafeRxPath('rx_seed_1001', '.svg');
    fs.writeFileSync(samplePath, SAMPLE_PRESCRIPTION_SVG, 'utf-8');
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf-8');
    return seed;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf-8');
  return JSON.parse(raw) as MediTrackerStore;
}

export function saveStore(store: MediTrackerStore): void {
  ensureDirs();
  fs.writeFileSync(DB_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

export function savePrivateRxDocument(rxId: string, mimeType: string, buffer: Buffer): void {
  ensureDirs();
  const ext = getExtensionFromMime(mimeType);
  const filePath = resolveSafeRxPath(rxId, ext);
  fs.writeFileSync(filePath, buffer);
}

export function readPrivateRxDocument(rxId: string, mimeType: string): Buffer | null {
  const ext = getExtensionFromMime(mimeType);
  const filePath = resolveSafeRxPath(rxId, ext);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath);
}

export function deletePrivateRxDocument(rxId: string, mimeType: string): void {
  const ext = getExtensionFromMime(mimeType);
  const filePath = resolveSafeRxPath(rxId, ext);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}
