import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  ShieldCheck,
  Truck,
  Store,
  CreditCard,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import type {
  ExtractedMedicine,
  FulfillmentMode,
  Order,
  PaymentMethod,
  PharmacyFulfillmentCandidate,
  PrescriptionMatchResult,
  PrescriptionRecord,
} from '../shared/types';
import {
  confirmPrescription,
  DEMO_CUSTOMER_ID,
  formatINR,
  getPrivateDocumentUrl,
  matchPrescriptionToPharmacies,
  placeOrder,
  ResolvedLocation,
  scanPrescriptionFile,
} from '../lib/api';

interface PrescriptionScannerViewProps {
  location: ResolvedLocation;
  initialPrescription?: PrescriptionRecord | null;
  onPrescriptionSaved: (rx: PrescriptionRecord) => void;
  onOrderCreated: (order: Order) => void;
}

type ScannerStep = 'upload' | 'review' | 'match' | 'checkout';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read prescription file.'));
    reader.readAsDataURL(file);
  });
}

function createSamplePrescriptionPng(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1100;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 900, 1100);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 36, 828, 1028);

  ctx.fillStyle = '#0f766e';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('BENGALURU FAMILY CLINIC & DIAGNOSTICS', 76, 105);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText('80 Feet Road, Indiranagar, Bengaluru 560038 | Reg: KMC-61209', 76, 140);

  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(76, 165);
  ctx.lineTo(824, 165);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '20px sans-serif';
  ctx.fillText('Patient: Aarav Nair (34 yrs / M)', 76, 210);
  ctx.fillText('Date: 2026-12-14', 620, 210);
  ctx.fillText('Dr. Meera Subramanian, MBBS, MD', 76, 245);

  ctx.font = 'bold 42px serif';
  ctx.fillText('Rx', 76, 325);

  ctx.font = 'bold 23px sans-serif';
  ctx.fillText('1. Tab. Augmentin 625 Duo', 92, 390);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('1 tab twice daily (1-0-1) after food x 5 days  [Qty: 10 tablets]', 120, 425);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText('2. Tab. Azithral 500', 92, 495);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('1 tab once daily before lunch x 3 days  [Qty: 3 tablets]', 120, 530);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText('3. Cap. Pan-D', 92, 600);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('1 cap once daily before breakfast x 7 days  [Qty: 7 capsules]', 120, 635);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText('4. Tab. Dolo 650', 92, 705);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('1 tab SOS for fever > 100 F  [Qty: 15 tablets]', 120, 740);

  ctx.fillStyle = '#475569';
  ctx.font = '18px sans-serif';
  ctx.fillText('Instructions: Drink warm fluids. Follow up after 5 days.', 76, 835);

  ctx.strokeStyle = '#64748b';
  ctx.beginPath();
  ctx.moveTo(560, 940);
  ctx.lineTo(800, 940);
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('Dr. Meera Subramanian', 565, 972);

  return canvas.toDataURL('image/png');
}

export function PrescriptionScannerView({
  location,
  initialPrescription,
  onPrescriptionSaved,
  onOrderCreated,
}: PrescriptionScannerViewProps) {
  const [step, setStep] = useState<ScannerStep>(
    initialPrescription ? (initialPrescription.userConfirmedList ? 'match' : 'review') : 'upload'
  );
  const [activeRx, setActiveRx] = useState<PrescriptionRecord | null>(initialPrescription ?? null);
  const [editableMedicines, setEditableMedicines] = useState<ExtractedMedicine[]>(
    initialPrescription?.medicines ?? []
  );
  const [doctorName, setDoctorName] = useState(initialPrescription?.doctorName ?? '');
  const [prescriptionDate, setPrescriptionDate] = useState(
    initialPrescription?.prescriptionDate ?? ''
  );
  const [scanning, setScanning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Camera capture modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Matching & ordering state
  const [matchesByMedicine, setMatchesByMedicine] = useState<PrescriptionMatchResult[]>([]);
  const [pharmacyCandidates, setPharmacyCandidates] = useState<PharmacyFulfillmentCandidate[]>([]);
  const [selectedPharmacyId, setSelectedPharmacyId] = useState<string>('');
  const [itemSelections, setItemSelections] = useState<
    Record<
      string,
      {
        medicineId: string;
        name: string;
        unitPrice: number;
        quantity: number;
        isAlternative: boolean;
        prescribedForName: string;
        requiresPrescription: boolean;
      }
    >
  >({});

  // Final checkout state
  const [fulfillmentMode, setFulfillmentMode] = useState<FulfillmentMode>('delivery');
  const [customerName, setCustomerName] = useState('Aarav Nair');
  const [customerPhone, setCustomerPhone] = useState('+91 98450 31209');
  const [deliveryAddress, setDeliveryAddress] = useState(
    'Flat 302, Palm Grove Residency, 10th Main, Indiranagar, Bengaluru'
  );
  const [pinCode, setPinCode] = useState(location.pinCode || '560038');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [finalConfirmChecked, setFinalConfirmChecked] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialPrescription) {
      setActiveRx(initialPrescription);
      setEditableMedicines(initialPrescription.medicines);
      setDoctorName(initialPrescription.doctorName);
      setPrescriptionDate(initialPrescription.prescriptionDate);
      if (initialPrescription.userConfirmedList) {
        void runMatching(initialPrescription.id);
      } else {
        setStep('review');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrescription?.id]);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function openLiveCamera() {
    setCameraError(null);
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError(
        'Camera permission denied or unavailable. You can still use the mobile camera upload button or upload a gallery image.'
      );
    }
  }

  async function captureCameraFrame() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCameraStream();
    setCameraOpen(false);
    await handleScanData(`camera_rx_${Date.now()}.jpg`, 'image/jpeg', dataUrl);
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    const base64 = await fileToBase64(file);
    await handleScanData(file.name, file.type || 'image/jpeg', base64);
  }

  async function handleScanSample() {
    const sampleUrl = createSamplePrescriptionPng();
    if (!sampleUrl) return;
    await handleScanData('sample_bengaluru_clinic_rx.png', 'image/png', sampleUrl);
  }

  async function handleScanData(fileName: string, mimeType: string, fileData: string) {
    setError(null);
    setScanning(true);
    try {
      const { prescription } = await scanPrescriptionFile({
        customerId: DEMO_CUSTOMER_ID,
        fileName,
        mimeType,
        fileData,
      });
      setActiveRx(prescription);
      setEditableMedicines(prescription.medicines);
      setDoctorName(prescription.doctorName);
      setPrescriptionDate(prescription.prescriptionDate);
      onPrescriptionSaved(prescription);
      setStep('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan prescription.');
    } finally {
      setScanning(false);
    }
  }

  function updateMedicineField(id: string, field: keyof ExtractedMedicine, value: string | boolean) {
    setEditableMedicines((prev) =>
      prev.map((m) => (m.id === id ? { ...m, [field]: value } : m))
    );
  }

  function addEmptyMedicine() {
    setEditableMedicines((prev) => [
      ...prev,
      {
        id: `ex_manual_${Date.now()}`,
        rawText: 'Added manually by patient',
        name: '',
        dosage: '',
        frequency: 'Once daily',
        duration: '5 days',
        quantity: '1 strip',
        confidence: 'high',
        requiresPrescription: true,
        userConfirmed: true,
      },
    ]);
  }

  function removeMedicine(id: string) {
    setEditableMedicines((prev) => prev.filter((m) => m.id !== id));
  }

  async function handleConfirmList() {
    if (!activeRx) return;
    setError(null);
    if (editableMedicines.length === 0) {
      setError('Add at least one medicine before confirming.');
      return;
    }
    if (editableMedicines.some((m) => !m.name.trim())) {
      setError('Every medicine row must have a medicine name before confirming.');
      return;
    }

    setConfirming(true);
    try {
      const { prescription } = await confirmPrescription(activeRx.id, {
        customerId: DEMO_CUSTOMER_ID,
        doctorName,
        prescriptionDate,
        medicines: editableMedicines,
      });
      setActiveRx(prescription);
      onPrescriptionSaved(prescription);
      await runMatching(prescription.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm prescription list.');
    } finally {
      setConfirming(false);
    }
  }

  async function runMatching(rxId: string) {
    setMatching(true);
    setError(null);
    try {
      const result = await matchPrescriptionToPharmacies(rxId, {
        lat: location.lat,
        lng: location.lng,
      });
      setMatchesByMedicine(result.matchesByMedicine);
      setPharmacyCandidates(result.pharmacyCandidates);
      if (result.pharmacyCandidates.length > 0) {
        selectCandidatePharmacy(result.pharmacyCandidates[0]);
      }
      setStep('match');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to match pharmacy inventory.');
    } finally {
      setMatching(false);
    }
  }

  function selectCandidatePharmacy(candidate: PharmacyFulfillmentCandidate) {
    setSelectedPharmacyId(candidate.pharmacy.id);
    if (!candidate.pharmacy.supportsDelivery) {
      setFulfillmentMode('pickup');
    }
    const nextSelections: typeof itemSelections = {};
    candidate.items.forEach((entry) => {
      if (entry.product) {
        // Only auto-select exact matches; never silently auto-select an alternative without user action
        if (entry.matchType === 'exact') {
          nextSelections[entry.extractedMedicineId] = {
            medicineId: entry.product.id,
            name: entry.product.name,
            unitPrice: entry.product.price,
            quantity: 1,
            isAlternative: false,
            prescribedForName: entry.prescribedName,
            requiresPrescription: entry.product.requiresPrescription,
          };
        }
      }
    });
    setItemSelections(nextSelections);
  }

  function chooseProductForMedicine(
    extractedMedicineId: string,
    prescribedName: string,
    product: PharmacyFulfillmentCandidate['items'][number]['product'],
    isAlternative: boolean
  ) {
    if (!product) return;
    setItemSelections((prev) => ({
      ...prev,
      [extractedMedicineId]: {
        medicineId: product.id,
        name: product.name,
        unitPrice: product.price,
        quantity: prev[extractedMedicineId]?.quantity ?? 1,
        isAlternative,
        prescribedForName: prescribedName,
        requiresPrescription: product.requiresPrescription,
      },
    }));
  }

  const selectedCandidate =
    pharmacyCandidates.find((c) => c.pharmacy.id === selectedPharmacyId) ?? null;
  const selectedOrderItems = Object.values(itemSelections);
  const subtotal = selectedOrderItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const effectiveMode =
    selectedCandidate && !selectedCandidate.pharmacy.supportsDelivery ? 'pickup' : fulfillmentMode;
  const deliveryFee =
    !selectedCandidate || effectiveMode === 'pickup' ? 0 : selectedCandidate.pharmacy.deliveryFee;
  const total = subtotal + deliveryFee;
  const hasAnySubstitution = selectedOrderItems.some((i) => i.isAlternative);

  async function handlePlacePrescriptionOrder() {
    if (!activeRx || !selectedCandidate) return;
    setError(null);
    if (selectedOrderItems.length === 0) {
      setError('Select at least one available medicine from this pharmacy to order.');
      return;
    }
    if (!finalConfirmChecked) {
      setError('Please provide final confirmation before submitting your prescription order.');
      return;
    }

    setPlacingOrder(true);
    try {
      const { order } = await placeOrder({
        orderType: 'prescription',
        customerId: DEMO_CUSTOMER_ID,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        pharmacyId: selectedCandidate.pharmacy.id,
        items: selectedOrderItems.map((i) => ({
          medicineId: i.medicineId,
          name: i.name,
          quantity: i.quantity,
          isAlternative: i.isAlternative,
          prescribedForName: i.prescribedForName,
        })),
        fulfillmentMode: effectiveMode,
        deliveryAddress: deliveryAddress.trim(),
        pinCode: pinCode.trim(),
        paymentMethod,
        prescriptionId: activeRx.id,
      });
      setFinalConfirmChecked(false);
      onOrderCreated(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order placement failed.');
    } finally {
      setPlacingOrder(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Progress Stepper */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 sm:gap-6 flex-wrap text-xs">
          {[
            { id: 'upload', label: '1. Upload or Scan Rx' },
            { id: 'review', label: '2. Review & Confirm List' },
            { id: 'match', label: '3. Match Pharmacy Stock' },
            { id: 'checkout', label: '4. Verify & Place Order' },
          ].map((s) => {
            const active = step === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={
                  (s.id === 'review' && !activeRx) ||
                  (s.id === 'match' && (!activeRx || !activeRx.userConfirmedList)) ||
                  (s.id === 'checkout' && (!activeRx || !selectedCandidate))
                }
                onClick={() => setStep(s.id as ScannerStep)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {activeRx && (
          <button
            type="button"
            onClick={() => {
              setActiveRx(null);
              setEditableMedicines([]);
              setStep('upload');
              setError(null);
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Scan Another Prescription
          </button>
        )}
      </div>

      {/* Clinical Assistance Notice */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 text-xs text-slate-600 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
        <p>
          <span className="font-semibold text-slate-900">Safety &amp; Clinical Assistance Notice:</span>{' '}
          Prescription recognition is an assistive transcription tool, not medical diagnosis or prescribing. MediTracker never places an order automatically after scanning, and Schedule H medicines are dispensed only after pharmacist verification.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* STEP 1: UPLOAD / CAMERA / PDF */}
      {step === 'upload' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-8 space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                AI-Powered Prescription Scanner
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Upload a clear photo of a handwritten or printed prescription, scan directly with your camera, or attach a PDF document. Unclear handwriting will be flagged for your confirmation rather than guessed.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Option 1: Mobile / Live Camera */}
              <button
                type="button"
                disabled={scanning}
                onClick={openLiveCamera}
                className="p-5 rounded-xl border border-slate-200 hover:border-teal-700 hover:bg-teal-50/30 text-left space-y-3 transition-colors"
              >
                <Camera className="w-6 h-6 text-teal-700" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">Camera Scan</div>
                  <p className="text-xs text-slate-500 mt-1">
                    Capture live via device camera
                  </p>
                </div>
              </button>

              {/* Option 2: Gallery Image */}
              <button
                type="button"
                disabled={scanning}
                onClick={() => galleryInputRef.current?.click()}
                className="p-5 rounded-xl border border-slate-200 hover:border-teal-700 hover:bg-teal-50/30 text-left space-y-3 transition-colors"
              >
                <Upload className="w-6 h-6 text-teal-700" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">Upload Image</div>
                  <p className="text-xs text-slate-500 mt-1">
                    JPG, PNG, WebP from gallery
                  </p>
                </div>
              </button>

              {/* Option 3: PDF Upload */}
              <button
                type="button"
                disabled={scanning}
                onClick={() => pdfInputRef.current?.click()}
                className="p-5 rounded-xl border border-slate-200 hover:border-teal-700 hover:bg-teal-50/30 text-left space-y-3 transition-colors"
              >
                <FileText className="w-6 h-6 text-teal-700" />
                <div>
                  <div className="text-sm font-semibold text-slate-900">Upload PDF</div>
                  <p className="text-xs text-slate-500 mt-1">
                    Digital or scanned clinic PDF
                  </p>
                </div>
              </button>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            />

            <div className="border-t border-slate-100 pt-5 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-500">
                Testing without a paper prescription? Scan a sample outpatient clinic Rx through Gemini Vision.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => cameraInputRef.current?.click()}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:hidden"
                >
                  Native Camera File
                </button>
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => void handleScanSample()}
                  className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  {scanning ? 'Extracting Medicines...' : 'Try Sample Prescription Scan'}
                </button>
              </div>
            </div>

            {scanning && (
              <div className="p-4 rounded-xl border border-teal-200 bg-teal-50 text-sm text-teal-900">
                Reading prescription document with AI OCR and checking medicine clarity...
              </div>
            )}
          </div>

          <div className="lg:col-span-5 relative rounded-2xl border border-slate-200 overflow-hidden bg-slate-100 min-h-[280px]">
            <img
              src="/src/assets/images/scanner_prescription_desk_1797236499373.jpg"
              alt="Doctor prescription sheet and medication pack"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
          </div>
        </div>
      )}

      {/* Live Camera Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Scan Prescription Camera</h3>
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  setCameraOpen(false);
                }}
                className="text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <div className="p-5 space-y-4">
              {cameraError ? (
                <div className="space-y-3">
                  <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    {cameraError}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCameraOpen(false);
                      cameraInputRef.current?.click();
                    }}
                    className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
                  >
                    Open Device Camera Upload
                  </button>
                </div>
              ) : (
                <>
                  <div className="rounded-xl overflow-hidden bg-slate-900 aspect-[4/3]">
                    <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                  </div>
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        stopCameraStream();
                        setCameraOpen(false);
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void captureCameraFrame()}
                      className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                    >
                      Capture &amp; Extract
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: REVIEW & CONFIRMATION */}
      {step === 'review' && activeRx && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Private Uploaded Document Preview */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-semibold text-slate-900">Uploaded Prescription</span>
              <span>Private Document</span>
            </div>
            {activeRx.mimeType === 'application/pdf' ? (
              <iframe
                src={getPrivateDocumentUrl(activeRx.id, DEMO_CUSTOMER_ID)}
                title="Uploaded Prescription PDF"
                className="w-full h-[380px] rounded-lg border border-slate-200"
              />
            ) : (
              <img
                src={getPrivateDocumentUrl(activeRx.id, DEMO_CUSTOMER_ID)}
                alt="Uploaded doctor prescription"
                className="w-full rounded-lg border border-slate-200 object-contain max-h-[420px] bg-slate-50"
              />
            )}
            <div className="text-xs text-slate-500 space-y-1">
              <div>Clinic: {activeRx.clinicName}</div>
              <div>Patient: {activeRx.patientName}</div>
              {activeRx.additionalInstructions && (
                <div>Notes: {activeRx.additionalInstructions}</div>
              )}
            </div>
          </div>

          {/* Editable Medicine List */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Review &amp; Confirm Extracted Medicines
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Verify every medicine name, dosage, and quantity against your prescription before checking pharmacy stock.
                </p>
              </div>
              <button
                type="button"
                onClick={addEmptyMedicine}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Missing Medicine
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Doctor&apos;s Name
                </label>
                <input
                  type="text"
                  value={doctorName}
                  onChange={(e) => setDoctorName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Prescription Date
                </label>
                <input
                  type="text"
                  value={prescriptionDate}
                  onChange={(e) => setPrescriptionDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-4">
              {editableMedicines.map((med, idx) => (
                <div
                  key={med.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    med.confidence === 'uncertain'
                      ? 'border-amber-300 bg-amber-50/50'
                      : 'border-slate-200 bg-slate-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-500">#{idx + 1}</span>
                      {med.confidence === 'uncertain' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Uncertain Handwriting — Please Verify
                        </span>
                      ) : med.confidence === 'medium' ? (
                        <span className="font-medium text-amber-700">Medium Confidence — Check Spelling</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          High Recognition Confidence
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={med.requiresPrescription}
                          onChange={(e) =>
                            updateMedicineField(med.id, 'requiresPrescription', e.target.checked)
                          }
                          className="rounded border-slate-300 text-teal-700"
                        />
                        <span>Rx Required</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => removeMedicine(med.id)}
                        className="text-slate-400 hover:text-red-600 p-1"
                        aria-label="Remove medicine"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {med.uncertainReason && (
                    <p className="text-xs text-amber-900 bg-amber-100/70 rounded-lg px-3 py-2">
                      AI Note: {med.uncertainReason}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Medicine Name
                      </label>
                      <input
                        type="text"
                        value={med.name}
                        onChange={(e) => updateMedicineField(med.id, 'name', e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Dosage / Strength
                      </label>
                      <input
                        type="text"
                        value={med.dosage}
                        onChange={(e) => updateMedicineField(med.id, 'dosage', e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Duration
                      </label>
                      <input
                        type="text"
                        value={med.duration}
                        onChange={(e) => updateMedicineField(med.id, 'duration', e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Quantity
                      </label>
                      <input
                        type="text"
                        value={med.quantity}
                        onChange={(e) => updateMedicineField(med.id, 'quantity', e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Frequency &amp; Instructions
                    </label>
                    <input
                      type="text"
                      value={med.frequency}
                      onChange={(e) => updateMedicineField(med.id, 'frequency', e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500">
                Confirming saves this list and checks nearby verified pharmacy stock.
              </p>
              <button
                type="button"
                disabled={confirming || matching}
                onClick={() => void handleConfirmList()}
                className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
              >
                {confirming || matching ? 'Matching Pharmacy Stock...' : 'Confirm List & Match Pharmacies'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: PHARMACY & MEDICINE AVAILABILITY MATCHING */}
      {step === 'match' && activeRx && (
        <div className="space-y-8">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold text-slate-900">
              Select Pharmacy &amp; Review Matched Medicines
            </h2>
            <p className="text-sm text-slate-600">
              Exact prescribed brands are matched first. Same-salt alternatives are listed separately and require explicit pharmacist approval before dispensing.
            </p>
          </div>

          {/* Nearby Pharmacies Capable of Fulfilling */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pharmacyCandidates.map((cand) => {
              const isSelected = cand.pharmacy.id === selectedPharmacyId;
              return (
                <button
                  key={cand.pharmacy.id}
                  type="button"
                  onClick={() => selectCandidatePharmacy(cand)}
                  className={`text-left rounded-xl border p-5 space-y-3 transition-colors ${
                    isSelected
                      ? 'border-teal-700 bg-teal-50/40 ring-1 ring-teal-700/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-teal-700">
                      {cand.exactMatchCount} Exact · {cand.alternativeMatchCount} Alt
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {cand.distanceKm ?? '—'} km
                    </span>
                  </div>
                  <div>
                    <div className="text-base font-semibold text-slate-900">{cand.pharmacy.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {cand.pharmacy.area}, {cand.pharmacy.city} ·{' '}
                      {cand.pharmacy.inventoryConnected ? 'Connected Live Stock' : 'Sample / Unverified'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="text-slate-600">
                      {cand.pharmacy.supportsDelivery ? `Delivery ~${cand.pharmacy.estimatedDeliveryMins}m` : 'Store Pickup Only'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      Est. {formatINR(cand.estimatedSubtotal)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Per-Medicine Exact vs Alternative Selection for Selected Pharmacy */}
          {selectedCandidate && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    Inventory Match at {selectedCandidate.pharmacy.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedCandidate.pharmacy.inventoryConnected
                      ? 'Connected live inventory verification'
                      : 'Sample / Unverified inventory — pharmacy will re-confirm stock'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={selectedOrderItems.length === 0}
                  onClick={() => setStep('checkout')}
                  className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  Proceed to Verification &amp; Summary ({selectedOrderItems.length} items)
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                {matchesByMedicine.map((matchGroup) => {
                  const pharmExacts = matchGroup.exactMatches.filter(
                    (m) => m.pharmacy.id === selectedCandidate.pharmacy.id
                  );
                  const pharmAlts = matchGroup.alternatives.filter(
                    (m) => m.pharmacy.id === selectedCandidate.pharmacy.id
                  );
                  const currentChoice = itemSelections[matchGroup.extractedMedicineId];

                  return (
                    <div
                      key={matchGroup.extractedMedicineId}
                      className="border border-slate-200 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            Prescribed: {matchGroup.prescribedName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {matchGroup.prescribedDosage} · Qty: {matchGroup.prescribedQuantity}
                          </div>
                        </div>
                        {currentChoice && (
                          <div className="text-xs font-medium text-teal-800">
                            Selected: {currentChoice.name} ({formatINR(currentChoice.unitPrice)})
                          </div>
                        )}
                      </div>

                      {/* Exact Matches */}
                      {pharmExacts.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-emerald-700">
                            Exact Matches
                          </div>
                          {pharmExacts.map((opt) => {
                            const active = currentChoice?.medicineId === opt.medicine.id;
                            return (
                              <div
                                key={opt.medicine.id}
                                className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border ${
                                  active ? 'border-teal-700 bg-teal-50/40' : 'border-slate-200'
                                }`}
                              >
                                <div className="text-xs space-y-0.5">
                                  <div className="font-semibold text-slate-900">{opt.medicine.name}</div>
                                  <div className="text-slate-600">
                                    {opt.medicine.strength} · {opt.medicine.formulation} · {opt.medicine.manufacturer}
                                  </div>
                                  <div className="text-slate-500 font-mono tabular-nums">
                                    Stock: {opt.medicine.stockQty} · {opt.medicine.scheduleType}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="font-mono tabular-nums font-semibold text-sm text-slate-900">
                                    {formatINR(opt.medicine.price)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      chooseProductForMedicine(
                                        matchGroup.extractedMedicineId,
                                        matchGroup.prescribedName,
                                        opt.medicine,
                                        false
                                      )
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                                      active
                                        ? 'bg-slate-900 text-white'
                                        : 'bg-teal-700 text-white hover:bg-teal-800'
                                    }`}
                                  >
                                    {active ? 'Selected' : 'Select Exact'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Possible Alternatives (Same Salt) */}
                      {pharmAlts.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-amber-800">
                            Possible Same-Salt Alternatives (Requires Pharmacist / Prescriber Approval — Never Auto-Substituted)
                          </div>
                          {pharmAlts.map((opt) => {
                            const active = currentChoice?.medicineId === opt.medicine.id;
                            return (
                              <div
                                key={opt.medicine.id}
                                className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border ${
                                  active ? 'border-amber-600 bg-amber-50/60' : 'border-slate-200'
                                }`}
                              >
                                <div className="text-xs space-y-0.5">
                                  <div className="font-semibold text-slate-900">
                                    {opt.medicine.name}{' '}
                                    <span className="text-amber-700 font-normal">(Same salt: {opt.medicine.genericComposition})</span>
                                  </div>
                                  <div className="text-slate-600">
                                    {opt.medicine.strength} · {opt.medicine.formulation} · {opt.medicine.manufacturer}
                                  </div>
                                </div>
                                <div className="flex items-center gap-3">
                                  <span className="font-mono tabular-nums font-semibold text-sm text-slate-900">
                                    {formatINR(opt.medicine.price)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      chooseProductForMedicine(
                                        matchGroup.extractedMedicineId,
                                        matchGroup.prescribedName,
                                        opt.medicine,
                                        true
                                      )
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                                      active
                                        ? 'bg-amber-800 text-white'
                                        : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                    }`}
                                  >
                                    {active ? 'Requested (Pending Approval)' : 'Request Alternative'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {pharmExacts.length === 0 && pharmAlts.length === 0 && (
                        <p className="text-xs text-slate-500">
                          Not currently stocked at {selectedCandidate.pharmacy.name}. Try another nearby pharmacy above.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 4: PRESCRIPTION VALIDITY, VERIFICATION & FINAL CHECKOUT */}
      {step === 'checkout' && activeRx && selectedCandidate && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="space-y-1 border-b border-slate-100 pb-4">
              <h2 className="text-xl font-bold text-slate-900">
                Prescription Validity &amp; Fulfillment Details
              </h2>
              <p className="text-xs text-slate-500">
                Your prescription will be shared securely only with {selectedCandidate.pharmacy.name} for pharmacist verification.
              </p>
            </div>

            {/* Legal & Verification Gate Info */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs text-slate-700">
              <div className="font-semibold text-slate-900">Legal &amp; Pharmacist Verification Checks</div>
              <div>
                Doctor: <span className="font-medium">{activeRx.doctorName}</span> · Date:{' '}
                <span className="font-mono">{activeRx.prescriptionDate}</span>
              </div>
              <div>
                Pharmacist in charge at {selectedCandidate.pharmacy.name}:{' '}
                <span className="font-medium">{selectedCandidate.pharmacy.pharmacistName}</span> (Reg:{' '}
                <span className="font-mono">{selectedCandidate.pharmacy.pharmacistRegNo}</span>)
              </div>
              {hasAnySubstitution && (
                <div className="text-amber-800 font-medium">
                  Substitution notice: Your selection includes a same-salt alternative. The pharmacist must explicitly approve this substitution before dispensing.
                </div>
              )}
            </div>

            {/* Fulfillment */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Fulfillment Option</span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!selectedCandidate.pharmacy.supportsDelivery}
                  onClick={() => setFulfillmentMode('delivery')}
                  className={`p-3 rounded-lg border text-left text-xs ${
                    effectiveMode === 'delivery'
                      ? 'border-teal-700 bg-teal-50/40'
                      : 'border-slate-200'
                  } disabled:opacity-40`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Truck className="w-4 h-4 text-teal-700" />
                    Home Delivery
                  </div>
                  <div className="text-slate-500 mt-1 font-mono tabular-nums">
                    {selectedCandidate.pharmacy.supportsDelivery
                      ? `~${selectedCandidate.pharmacy.estimatedDeliveryMins} mins · ${formatINR(selectedCandidate.pharmacy.deliveryFee)}`
                      : 'Not supported'}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!selectedCandidate.pharmacy.supportsPickup}
                  onClick={() => setFulfillmentMode('pickup')}
                  className={`p-3 rounded-lg border text-left text-xs ${
                    effectiveMode === 'pickup'
                      ? 'border-teal-700 bg-teal-50/40'
                      : 'border-slate-200'
                  } disabled:opacity-40`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Store className="w-4 h-4 text-teal-700" />
                    Store Pickup
                  </div>
                  <div className="text-slate-500 mt-1 font-mono tabular-nums">
                    Free · After pharmacist verification
                  </div>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Patient / Recipient Name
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
                  Mobile Number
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
              <div className="grid grid-cols-3 gap-4">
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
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

            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                Simulated Payment Gateway
              </span>
              <div className="grid grid-cols-4 gap-2">
                {(['UPI', 'Card', 'NetBanking', 'COD'] as PaymentMethod[]).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`py-2 rounded-lg border text-xs font-medium ${
                      paymentMethod === method
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Final Order Summary */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h3 className="text-lg font-semibold text-slate-900">Final Order Summary</h3>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {selectedOrderItems.map((item) => (
                <div key={item.medicineId} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    {item.isAlternative && (
                      <div className="text-amber-700">
                        Alternative for {item.prescribedForName} (needs pharmacist approval)
                      </div>
                    )}
                  </div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900">
                    {item.quantity} × {formatINR(item.unitPrice)}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-sm border-t border-slate-100 pt-4">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{effectiveMode === 'pickup' ? 'Store Pickup' : 'Delivery Fee'}</span>
                <span className="font-mono tabular-nums">
                  {deliveryFee === 0 ? 'Free' : formatINR(deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-slate-900 text-base pt-2 border-t border-slate-100">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatINR(total)}</span>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={finalConfirmChecked}
                onChange={(e) => setFinalConfirmChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700"
              />
              <span>
                I confirm my prescription medicine list, selected pharmacy, and consent to securely share this prescription with {selectedCandidate.pharmacy.name} for dispensing verification.
              </span>
            </label>

            <button
              type="button"
              disabled={placingOrder}
              onClick={() => void handlePlacePrescriptionOrder()}
              className="w-full py-3 px-4 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              {placingOrder
                ? 'Submitting Prescription Order...'
                : `Confirm & Submit Prescription Order · ${formatINR(total)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
