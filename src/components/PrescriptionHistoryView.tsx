import { useState } from 'react';
import { FileText, Eye, Trash2, Plus, ArrowRight, Lock, X } from 'lucide-react';
import type { Order, PrescriptionRecord } from '../shared/types';
import {
  deletePrescription,
  DEMO_CUSTOMER_ID,
  formatDateTime,
  getPrivateDocumentUrl,
} from '../lib/api';

interface PrescriptionHistoryViewProps {
  prescriptions: PrescriptionRecord[];
  orders: Order[];
  onUploadNew: () => void;
  onOrderFromPrescription: (rx: PrescriptionRecord) => void;
  onDeleted: (rxId: string) => void;
}

export function PrescriptionHistoryView({
  prescriptions,
  orders,
  onUploadNew,
  onOrderFromPrescription,
  onDeleted,
}: PrescriptionHistoryViewProps) {
  const [previewRx, setPreviewRx] = useState<PrescriptionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(rxId: string) {
    setError(null);
    setDeletingId(rxId);
    try {
      await deletePrescription(rxId, DEMO_CUSTOMER_ID);
      onDeleted(rxId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete prescription.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Prescription History
          </h1>
          <p className="text-sm text-slate-600 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-teal-700" />
            Documents remain private and are shared only with the pharmacy fulfilling your order.
          </p>
        </div>

        <button
          type="button"
          onClick={onUploadNew}
          className="px-4 py-2.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start"
        >
          <Plus className="w-4 h-4" />
          Upload New Prescription
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-xs text-red-800">
          {error}
        </div>
      )}

      {prescriptions.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <FileText className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-900">No prescriptions uploaded yet</p>
          <p className="text-xs text-slate-500">
            Scan a prescription via camera, gallery image, or PDF to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {prescriptions.map((rx) => {
            const linkedOrders = orders.filter((o) => o.prescriptionId === rx.id);
            const hasActiveOrder = linkedOrders.some(
              (o) => o.status !== 'Delivered' && o.status !== 'Cancelled'
            );

            return (
              <article
                key={rx.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-slate-700">{rx.id}</span>
                      <span aria-hidden="true">·</span>
                      <span>Dated {rx.prescriptionDate}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          rx.userConfirmedList
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {rx.userConfirmedList ? 'Patient Confirmed' : 'Awaiting Confirmation'}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {rx.doctorName} — {rx.clinicName}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Patient: {rx.patientName} · Uploaded {formatDateTime(rx.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {rx.hasDocument && (
                      <button
                        type="button"
                        onClick={() => setPreviewRx(rx)}
                        className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Document
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOrderFromPrescription(rx)}
                      className="px-3 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5"
                    >
                      {rx.userConfirmedList ? 'Match & Order' : 'Review & Confirm'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={hasActiveOrder || deletingId === rx.id}
                      onClick={() => void handleDelete(rx.id)}
                      title={
                        hasActiveOrder
                          ? 'Cannot delete while linked to an active order'
                          : 'Delete prescription'
                      }
                      className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 disabled:opacity-40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Extracted Medicines */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-slate-500">
                        <th className="py-2 pr-4 font-medium">Medicine</th>
                        <th className="py-2 px-4 font-medium">Dosage</th>
                        <th className="py-2 px-4 font-medium">Frequency</th>
                        <th className="py-2 px-4 font-medium">Duration</th>
                        <th className="py-2 pl-4 font-medium">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rx.medicines.map((m) => (
                        <tr key={m.id}>
                          <td className="py-2 pr-4 font-medium text-slate-900">{m.name}</td>
                          <td className="py-2 px-4 text-slate-600">{m.dosage}</td>
                          <td className="py-2 px-4 text-slate-600">{m.frequency}</td>
                          <td className="py-2 px-4 text-slate-600">{m.duration}</td>
                          <td className="py-2 pl-4 font-mono text-slate-700">{m.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {linkedOrders.length > 0 && (
                  <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                    Associated Orders:{' '}
                    {linkedOrders.map((o) => (
                      <span key={o.id} className="font-mono font-medium text-slate-900 mr-3">
                        {o.orderNumber} ({o.status})
                      </span>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Private Prescription Document Viewer Modal */}
      {previewRx && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{previewRx.fileName}</h3>
                <p className="text-xs text-slate-500">Private encrypted-access preview</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewRx(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-slate-50 flex justify-center">
              {previewRx.mimeType === 'application/pdf' ? (
                <iframe
                  src={getPrivateDocumentUrl(previewRx.id, DEMO_CUSTOMER_ID)}
                  title="Prescription PDF"
                  className="w-full h-[500px] rounded-lg border border-slate-200 bg-white"
                />
              ) : (
                <img
                  src={getPrivateDocumentUrl(previewRx.id, DEMO_CUSTOMER_ID)}
                  alt="Prescription Document"
                  className="max-h-[520px] rounded-lg border border-slate-200 bg-white object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
