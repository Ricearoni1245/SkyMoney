import { useEffect, useState } from "react";
import { http } from "../api/http";
import { useAuthSession } from "../hooks/useAuthSession";
import { useDashboard } from "../hooks/useDashboard";
import { useQueryClient } from "@tanstack/react-query";
import { dateStringToUTCMidnight, formatDateInTimezone, getBrowserTimezone } from "../utils/timezone";
import CurrencyInput from "./CurrencyInput";

type PaydayStatus = {
  shouldShowOverlay: boolean;
  pendingScheduledIncome: boolean;
  nextPayday: string | null;
};

export default function PaydayOverlay() {
  const session = useAuthSession();
  const { data: dashboard } = useDashboard();
  const queryClient = useQueryClient();
  const [paydayStatus, setPaydayStatus] = useState<PaydayStatus | null>(null);
  const [showPopup, setShowPopup] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [incomeCents, setIncomeCents] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userTimezone = dashboard?.user?.timezone || getBrowserTimezone();
  const debugNow = new URLSearchParams(window.location.search).get("debugNow");
  const debugNowISO = debugNow ? dateStringToUTCMidnight(debugNow, userTimezone) : null;
  const debugNowDate = debugNowISO ? new Date(debugNowISO) : null;

  useEffect(() => {
    if (!session.data?.userId) return;

    const checkPaydayStatus = async () => {
      try {
        const status = await http<PaydayStatus>("/payday/status", {
          query: debugNow ? { debugNow } : undefined,
        });
        setPaydayStatus(status);
        if (status.shouldShowOverlay) {
          setShowPopup(true);
        }
      } catch (error) {
        console.error("Failed to check payday status:", error);
      } finally {
        setIsLoading(false);
      }
    };

    checkPaydayStatus();
  }, [session.data?.userId]);

  const handleDismiss = async () => {
    try {
      await http("/payday/dismiss", { method: "POST" });
      setShowPopup(false);
    } catch (error) {
      console.error("Failed to dismiss payday overlay:", error);
    }
  };

  const handleAddIncome = async () => {
    if (!incomeCents || incomeCents <= 0) {
      setError("Please enter a valid amount");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await http("/income", {
        method: "POST",
        body: {
          amountCents: incomeCents,
          isScheduledIncome: true,
          occurredAtISO: debugNowISO ?? new Date().toISOString(),
        },
      });

      // Refresh dashboard data
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      
      // Dismiss overlay
      await http("/payday/dismiss", { method: "POST" });
      setShowPopup(false);
    } catch (err: any) {
      console.error("Failed to add income:", err);
      setError(err.message || "Failed to add income. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading || !showPopup || !paydayStatus) {
    return null;
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-40 animate-fade-in"
        onClick={handleDismiss}
      />

      {/* Popup */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div
          className="bg-white dark:bg-gray-800 rounded-lg shadow-2xl max-w-md w-full p-6 pointer-events-auto animate-scale-in"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center gap-3 mb-4">
            <div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                It's Payday!
              </h2>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {formatDateInTimezone((debugNowDate ?? new Date()).toISOString(), userTimezone, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
            </div>
          </div>

          {/* Message */}
          <div className="mb-4">
            <p className="text-gray-700 dark:text-gray-300 mb-3">
              Ready to add your paycheck? Recording your scheduled income helps us:
            </p>
            <ul className="space-y-2 text-sm text-gray-600 dark:text-gray-400">
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">OK</span>
                <span>Fund your payment plans automatically</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">OK</span>
                <span>Track your regular income vs bonuses</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">OK</span>
                <span>Keep your budget on schedule</span>
              </li>
            </ul>
          </div>

          {/* Income Input */}
          <div className="mb-6">
            <label htmlFor="income-amount" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Paycheck Amount
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 pointer-events-none">
                $
              </span>
              <CurrencyInput
                id="income-amount"
                valueCents={incomeCents}
                onChange={(cents) => {
                  setIncomeCents(cents);
                  setError(null);
                }}
                placeholder="0.00"
                className="w-full !pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-400 focus:ring-2 focus:ring-green-500 focus:border-transparent"
                disabled={isSubmitting}
                autoFocus
              />
            </div>
            {error && (
              <p className="mt-2 text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={handleDismiss}
              className="flex-1 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={isSubmitting}
            >
              Maybe Later
            </button>
            <button
              onClick={handleAddIncome}
              className="flex-1 px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={isSubmitting || !incomeCents}
            >
              {isSubmitting ? "Adding..." : "Add Income"}
            </button>
          </div>

          {/* Next payday info */}
          {paydayStatus.nextPayday && (
            <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700">
              <p className="text-xs text-gray-500 dark:text-gray-400 text-center">
                Next expected payday:{" "}
                {formatDateInTimezone(paydayStatus.nextPayday, userTimezone, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
