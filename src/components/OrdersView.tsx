import { useState } from 'react';
import { PackageCheck, MessageSquare, ShieldCheck, Clock, RefreshCw } from 'lucide-react';
import type { Order, OrderStatus } from '../shared/types';
import { formatDateTime, formatINR, sendOrderClarification } from '../lib/api';

interface OrdersViewProps {
  orders: Order[];
  onRefresh: () => void;
  onOrderUpdated: (order: Order) => void;
  onNavigateMarketplace: () => void;
}

const STATUS_FLOW: OrderStatus[] = [
  'Order placed',
  'Pharmacy confirmation pending',
  'Accepted',
  'Preparing',
  'Out for delivery',
  'Delivered',
];

export function OrdersView({
  orders,
  onRefresh,
  onOrderUpdated,
  onNavigateMarketplace,
}: OrdersViewProps) {
  const [filterType, setFilterType] = useState<'all' | 'regular' | 'prescription'>('all');
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);

  const customerOrders = orders.filter((o) => {
    if (o.orderType === 'replenishment') return false;
    if (filterType === 'all') return true;
    return o.orderType === filterType;
  });

  async function handleSendReply(order: Order) {
    const msg = (replyText[order.id] ?? '').trim();
    if (!msg) return;
    setSendingId(order.id);
    try {
      const { order: updated } = await sendOrderClarification(order.id, {
        senderRole: 'customer',
        senderName: order.customerName,
        message: msg,
      });
      setReplyText((prev) => ({ ...prev, [order.id]: '' }));
      onOrderUpdated(updated);
    } finally {
      setSendingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Your Medicine Orders
          </h1>
          <p className="text-sm text-slate-600">
            Track real-time pharmacy confirmation, prescription verification, and delivery progress.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'regular', 'prescription'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterType(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  filterType === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Orders' : tab === 'regular' ? 'Regular' : 'Prescription'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {customerOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <PackageCheck className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-900">No medicine orders found</p>
          <p className="text-xs text-slate-500">
            Browse nearby pharmacies or scan a doctor&apos;s prescription to place your first order.
          </p>
          <button
            type="button"
            onClick={onNavigateMarketplace}
            className="mt-2 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
          >
            Explore Nearby Pharmacies
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {customerOrders.map((order) => {
            const currentStepIdx = STATUS_FLOW.indexOf(order.status);
            const isCancelled = order.status === 'Cancelled';

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">
                        {order.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {order.orderType === 'prescription'
                          ? 'Prescription-Based Order'
                          : 'Regular Medicine Order'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(order.createdAt)}</span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {order.pharmacyName}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {order.fulfillmentMode === 'pickup' ? 'Store Pickup' : 'Home Delivery'} ·{' '}
                      {order.deliveryAddress}
                    </p>
                  </div>

                  <div className="text-right space-y-1">
                    <div
                      className={`text-xs font-semibold ${
                        isCancelled
                          ? 'text-red-700'
                          : order.status === 'Delivered'
                          ? 'text-emerald-700'
                          : 'text-teal-700'
                      }`}
                    >
                      {order.status}
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                      {formatINR(order.total)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {order.paymentMethod} · {order.paymentStatus} ({order.paymentReference})
                    </div>
                  </div>
                </div>

                {/* Order Status Progress */}
                {isCancelled ? (
                  <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
                    Order Cancelled{order.rejectionReason ? `: ${order.rejectionReason}` : '.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px]">
                    {STATUS_FLOW.map((st, idx) => {
                      const reached = currentStepIdx >= idx;
                      return (
                        <div
                          key={st}
                          className={`px-2.5 py-2 rounded-lg border ${
                            reached
                              ? 'border-teal-700/40 bg-teal-50/60 text-teal-900 font-medium'
                              : 'border-slate-200 text-slate-400'
                          }`}
                        >
                          {st}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Prescription Verification Callout */}
                {order.orderType === 'prescription' && (
                  <div
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                      order.prescriptionVerified
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {order.prescriptionVerified ? (
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {order.prescriptionVerified
                          ? order.pharmacistVerificationNotes ||
                            'Prescription verified by licensed pharmacist'
                          : 'Awaiting licensed pharmacist verification before dispensing'}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] shrink-0">
                      Rx: {order.prescriptionId}
                    </span>
                  </div>
                )}

                {/* Itemized List */}
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {order.items.map((item) => (
                    <div
                      key={`${order.id}_${item.medicineId}`}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span className="font-medium text-slate-900">{item.name}</span>{' '}
                        <span className="text-slate-500">
                          · {item.strength} · {item.manufacturer}
                        </span>
                        {item.isAlternative && (
                          <span className="ml-2 text-amber-700 font-medium">
                            (Alternative for {item.prescribedForName} ·{' '}
                            {item.substitutionApprovedByPharmacist
                              ? 'Pharmacist Approved'
                              : 'Pending Pharmacist Approval'}
                            )
                          </span>
                        )}
                      </div>
                      <div className="font-mono tabular-nums text-slate-800 shrink-0">
                        {item.quantity} × {formatINR(item.unitPrice)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Clarification Messages Thread */}
                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <div className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
                    Pharmacy Clarifications &amp; Updates
                  </div>
                  {order.clarifications.length > 0 && (
                    <div className="space-y-2">
                      {order.clarifications.map((c) => (
                        <div
                          key={c.id}
                          className={`p-3 rounded-lg text-xs ${
                            c.senderRole === 'pharmacy'
                              ? 'bg-slate-100 text-slate-800'
                              : 'bg-teal-50 text-teal-950'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                            <span className="font-semibold text-slate-700">{c.senderName}</span>
                            <span>{formatDateTime(c.createdAt)}</span>
                          </div>
                          <p>{c.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={replyText[order.id] ?? ''}
                        onChange={(e) =>
                          setReplyText((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder="Reply to pharmacy clarification or delivery note..."
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={sendingId === order.id}
                        onClick={() => void handleSendReply(order)}
                        className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                      >
                        Send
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
  );
}
