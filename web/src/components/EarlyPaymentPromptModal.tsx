import { useState } from "react";
import { apiPatch } from "../api/http";
import { formatDateInTimezone } from "../utils/timezone";

type EarlyPaymentPromptModalProps = {
  planId: string;
  planName: string;
  dueOn: string;
  timezone: string;
  onClose: () => void;
  onConfirmed: () => void;
};

export default function EarlyPaymentPromptModal({
  planId,
  planName,
  dueOn,
  timezone,
  onClose,
  onConfirmed,
}: EarlyPaymentPromptModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const dueLabel = formatDateInTimezone(dueOn, timezone, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const handleConfirm = async (paidEarly: boolean) => {
    setIsSubmitting(true);
    try {
      if (paidEarly) {
        await apiPatch(`/fixed-plans/${planId}/early-funding`, {
          enableEarlyFunding: true,
        });
        onConfirmed();
      }
    } catch (error) {
      console.error("Failed to mark paid early:", error);
    } finally {
      setIsSubmitting(false);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 bg-[color:var(--color-bg)]/80 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-[--color-bg] border rounded-xl p-6 max-w-md mx-4 space-y-4 shadow-2xl">
        <div className="space-y-1">
          <h3 className="font-semibold text-lg">Paid early?</h3>
          <p className="text-sm muted">
            {planName} is fully funded for the due date on {dueLabel}.
          </p>
        </div>

        <div className="text-sm text-[color:var(--color-muted)]">
          Did you actually pay this expense early in real life? If yes, we will
          move it to the next cycle so your budget stays accurate.
        </div>

        <div className="flex gap-3 pt-2">
          <button
            type="button"
            className="btn bg-gray-600 hover:bg-gray-500"
            onClick={() => handleConfirm(false)}
            disabled={isSubmitting}
          >
            No, keep it
          </button>
          <button
            type="button"
            className="btn ml-auto"
            onClick={() => handleConfirm(true)}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Updating..." : "Yes, paid early"}
          </button>
        </div>
      </div>
    </div>
  );
}
