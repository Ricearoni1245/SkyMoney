import { useState } from "react";
import { fixedPlansApi } from "../api/fixedPlans";
import { createTransaction } from "../api/transactions";

type PaymentReconciliationModalProps = {
  planId: string;
  planName: string;
  totalCents: number;
  fundedCents: number;
  isOverdue: boolean;
  overdueAmount?: number;
  message: string;
  nextDueDate: string;
  onClose: () => void;
  onSuccess: () => void;
};

export default function PaymentReconciliationModal({
  planId,
  planName,
  totalCents,
  fundedCents,
  isOverdue,
  overdueAmount,
  message,
  nextDueDate,
  onClose,
  onSuccess,
}: PaymentReconciliationModalProps) {
  const [paymentType, setPaymentType] = useState<"full" | "partial" | "none">("full");
  const [partialAmount, setPartialAmount] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const formatMoney = (cents: number) => {
    return `$${(cents / 100).toFixed(2)}`;
  };

  const handleRemindLater = () => {
    // Store dismissal timestamp in localStorage (4 hours from now)
    const dismissedUntil = Date.now() + (4 * 60 * 60 * 1000); // 4 hours
    localStorage.setItem(`overdue-dismissed-${planId}`, dismissedUntil.toString());
    onClose();
  };

  const handleSubmit = async () => {
    setError("");
    setIsSubmitting(true);

    try {
      if (paymentType === "full") {
        // Full payment
        await createTransaction({
          kind: "fixed_payment",
          amountCents: totalCents,
          planId: planId,
          occurredAtISO: new Date().toISOString(),
          note: `Payment for ${planName}`,
          isReconciled: true,
        });
        onSuccess();
      } else if (paymentType === "partial") {
        // Partial payment
        const partialCents = Math.round(parseFloat(partialAmount) * 100);
        if (isNaN(partialCents) || partialCents <= 0) {
          setError("Please enter a valid amount");
          setIsSubmitting(false);
          return;
        }
        if (partialCents >= totalCents) {
          setError("Partial amount must be less than total");
          setIsSubmitting(false);
          return;
        }
        
        await createTransaction({
          kind: "fixed_payment",
          amountCents: partialCents,
          planId: planId,
          occurredAtISO: new Date().toISOString(),
          note: `Partial payment for ${planName}`,
          isReconciled: true,
        });
        onSuccess();
      } else {
        // No payment - mark as unpaid
        await fixedPlansApi.markUnpaid(planId);
        onSuccess();
      }
    } catch (err: any) {
      setError(err?.message || "Failed to process payment");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[color:var(--color-bg)]/80 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-[--color-bg] border rounded-xl p-6 max-w-md mx-4 space-y-4 shadow-2xl">
        {/* Header */}
        <div className="space-y-1">
          <h3 className="font-semibold text-lg">{planName} is due</h3>
          <p className="text-sm muted">
            {isOverdue 
              ? `Warning: ${message}` 
              : "Was the full amount paid?"}
          </p>
        </div>

        {/* Plan Details */}
        <div className="space-y-2 p-3 bg-gray-800/30 rounded-lg">
          <div className="flex justify-between text-sm">
            <span className="muted">Total amount:</span>
            <span className="font-mono">{formatMoney(totalCents)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="muted">Currently funded:</span>
            <span className="font-mono">{formatMoney(fundedCents)}</span>
          </div>
          {isOverdue && overdueAmount && overdueAmount > 0 && (
            <div className="flex justify-between text-sm text-red-400">
              <span>Overdue amount:</span>
              <span className="font-mono">{formatMoney(overdueAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="muted">Next due date:</span>
            <span className="font-mono">{nextDueDate}</span>
          </div>
        </div>

        {/* Payment Options */}
        <div className="space-y-3">
          <div className="text-sm font-medium">How much was paid?</div>
          
          {/* Full Payment */}
          <button
            type="button"
            className={`w-full p-3 rounded-lg border-2 text-left transition-colors ${
              paymentType === "full"
                ? "border-blue-500 bg-blue-500/10"
                : "border-gray-700 hover:border-gray-600"
            }`}
            onClick={() => setPaymentType("full")}
            disabled={isSubmitting}
          >
            <div className="font-medium">Full amount ({formatMoney(totalCents)})</div>
            <div className="text-xs muted">I paid the complete bill</div>
          </button>

          {/* Partial Payment */}
          <div
            className={`p-3 rounded-lg border-2 transition-colors ${
              paymentType === "partial"
                ? "border-yellow-500 bg-yellow-500/10"
                : "border-gray-700"
            }`}
          >
            <button
              type="button"
              className="w-full text-left"
              onClick={() => setPaymentType("partial")}
              disabled={isSubmitting}
            >
              <div className="font-medium">Partial payment</div>
              <div className="text-xs muted">I paid some of the bill</div>
            </button>
            {paymentType === "partial" && (
              <div className="mt-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={(totalCents / 100).toFixed(2)}
                  placeholder="0.00"
                  className="input w-full"
                  value={partialAmount}
                  onChange={(e) => setPartialAmount(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            )}
          </div>

          {/* No Payment */}
          <button
            type="button"
            className={`w-full p-3 rounded-lg border-2 text-left transition-colors ${
              paymentType === "none"
                ? "border-red-500 bg-red-500/10"
                : "border-gray-700 hover:border-gray-600"
            }`}
            onClick={() => setPaymentType("none")}
            disabled={isSubmitting}
          >
            <div className="font-medium">Not paid yet</div>
            <div className="text-xs muted">Mark as overdue, fund on next income</div>
          </button>
        </div>

        {/* Error */}
        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500 rounded-lg text-sm text-red-400">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          {isOverdue && (
            <button
              type="button"
              className="btn bg-yellow-600 hover:bg-yellow-500"
              onClick={handleRemindLater}
              disabled={isSubmitting}
            >
              Remind Later
            </button>
          )}
          <button
            type="button"
            className="btn bg-gray-600 hover:bg-gray-500"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn ml-auto"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Processing..." : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
