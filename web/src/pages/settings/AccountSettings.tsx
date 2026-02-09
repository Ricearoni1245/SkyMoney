// web/src/pages/settings/AccountSettings.tsx
import { useState, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "../../components/Toast";
import { useAuthSession } from "../../hooks/useAuthSession";
import { useDashboard } from "../../hooks/useDashboard";
import { http } from "../../api/http";
import {
  addDaysToDate,
  dateStringToUTCMidnight,
  getBrowserTimezone,
  getTodayInTimezone,
  isoToDateString,
} from "../../utils/timezone";

export default function AccountSettings() {
  const qc = useQueryClient();
  const { data: session, refetch: refetchSession } = useAuthSession();
  const { data: dashboard } = useDashboard();
  const { push } = useToast();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [timezone, setTimezone] = useState(getBrowserTimezone());
  const [isUpdatingTimezone, setIsUpdatingTimezone] = useState(false);
  const [incomeFrequency, setIncomeFrequency] = useState<
    "weekly" | "biweekly" | "monthly"
  >("weekly");
  const [nextPayDate, setNextPayDate] = useState("");
  const [isUpdatingSchedule, setIsUpdatingSchedule] = useState(false);
  const [fixedExpensePercentage, setFixedExpensePercentage] = useState(40);
  const [isUpdatingConservatism, setIsUpdatingConservatism] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteCode, setDeleteCode] = useState("");
  const [isDeleteRequesting, setIsDeleteRequesting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const browserTimezone = useMemo(() => getBrowserTimezone(), []);
  const timezoneOptions = useMemo(() => {
    const supported =
      typeof Intl !== "undefined" && "supportedValuesOf" in Intl
        ? (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone")
        : [];
    const list = supported.length ? supported : [browserTimezone];
    const withBrowser = list.includes(browserTimezone) ? list : [browserTimezone, ...list];
    return Array.from(new Set(withBrowser)).sort();
  }, [browserTimezone]);

  // Load session data when available
  useEffect(() => {
    if (session) {
      setDisplayName(session.displayName || "");
      setEmail(session.email || "");
    }
  }, [session]);

  useEffect(() => {
    if (dashboard?.user?.timezone) {
      setTimezone(dashboard.user.timezone);
    }
  }, [dashboard?.user?.timezone]);

  useEffect(() => {
    if (dashboard?.user?.incomeType !== "regular") return;
    if (dashboard.user.incomeFrequency) {
      setIncomeFrequency(dashboard.user.incomeFrequency);
    }
    if (dashboard.user.firstIncomeDate && dashboard.user.timezone) {
      setNextPayDate(
        isoToDateString(dashboard.user.firstIncomeDate, dashboard.user.timezone)
      );
    } else if (dashboard?.user?.timezone) {
      setNextPayDate(getTodayInTimezone(dashboard.user.timezone));
    }
  }, [
    dashboard?.user?.incomeType,
    dashboard?.user?.incomeFrequency,
    dashboard?.user?.firstIncomeDate,
    dashboard?.user?.timezone,
  ]);

  useEffect(() => {
    if (dashboard?.user?.incomeType !== "irregular") return;
    setFixedExpensePercentage(dashboard.user.fixedExpensePercentage ?? 40);
  }, [dashboard?.user?.incomeType, dashboard?.user?.fixedExpensePercentage]);

  const scheduleError = useMemo(() => {
    if (dashboard?.user?.incomeType !== "regular") return null;
    if (!nextPayDate) return "Next payday is required.";
    const todayStr = getTodayInTimezone(timezone);
    if (nextPayDate < todayStr) {
      return "Next payday must be today or in the future.";
    }
    const maxDays =
      incomeFrequency === "weekly"
        ? 7
        : incomeFrequency === "biweekly"
        ? 14
        : 31;
    const maxDateStr = addDaysToDate(todayStr, maxDays, timezone);
    if (nextPayDate > maxDateStr) {
      return `For ${incomeFrequency} income, next payday should be within ${maxDays} days.`;
    }
    return null;
  }, [dashboard?.user?.incomeType, incomeFrequency, nextPayDate, timezone]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdating(true);
    
    try {
      await http("/me", {
        method: "PATCH",
        body: {
          displayName: displayName.trim(),
        },
      });
      
      // Refetch session to update displayed data
      await refetchSession();
      push("ok", "Profile updated successfully");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to update profile");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (newPassword !== confirmPassword) {
      push("err", "New passwords don't match");
      return;
    }
    
    if (newPassword.length < 8) {
      push("err", "New password must be at least 8 characters");
      return;
    }

    setIsUpdating(true);
    
    try {
      await http("/me/password", {
        method: "PATCH",
        body: {
          currentPassword,
          newPassword,
        },
      });
      
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      push("ok", "Password changed successfully");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to change password");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleUpdateTimezone = async () => {
    if (!timezone) return;
    setIsUpdatingTimezone(true);
    try {
      await http("/user/config", {
        method: "PATCH",
        body: { timezone },
      });
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
      push("ok", "Timezone updated");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to update timezone");
    } finally {
      setIsUpdatingTimezone(false);
    }
  };

  const handleUpdateSchedule = async () => {
    if (dashboard?.user?.incomeType !== "regular") return;
    if (scheduleError) {
      push("err", scheduleError);
      return;
    }
    if (!nextPayDate) {
      push("err", "Next payday is required.");
      return;
    }
    setIsUpdatingSchedule(true);
    try {
      await http("/user/config", {
        method: "PATCH",
        body: {
          incomeFrequency,
          budgetPeriod: incomeFrequency,
          firstIncomeDate: dateStringToUTCMidnight(nextPayDate, timezone),
        },
      });
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
      push("ok", "Income schedule updated");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to update schedule");
    } finally {
      setIsUpdatingSchedule(false);
    }
  };

  const handleLogout = async () => {
    try {
      await http("/auth/logout", {
        method: "POST",
        body: {},
        skipAuthRedirect: true,
      });
    } finally {
      qc.clear();
      window.location.replace("/login");
    }
  };

  const handleUpdateConservatism = async () => {
    if (dashboard?.user?.incomeType !== "irregular") return;
    const clamped = Math.max(0, Math.min(100, Math.round(fixedExpensePercentage)));
    setIsUpdatingConservatism(true);
    try {
      await http("/user/config", {
        method: "PATCH",
        body: { fixedExpensePercentage: clamped },
      });
      await qc.invalidateQueries({ queryKey: ["dashboard"] });
      push("ok", "Auto-fund percentage updated");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to update auto-fund percentage");
    } finally {
      setIsUpdatingConservatism(false);
    }
  };

  const handleRequestDelete = async () => {
    if (!deletePassword.trim()) {
      push("err", "Enter your password to request a deletion code.");
      return;
    }
    setIsDeleteRequesting(true);
    try {
      await http("/account/delete-request", {
        method: "POST",
        body: { password: deletePassword },
      });
      push("ok", "Delete confirmation code sent to your email.");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to send delete code");
    } finally {
      setIsDeleteRequesting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteCode.trim()) {
      push("err", "Enter the delete confirmation code.");
      return;
    }
    setIsDeleting(true);
    try {
      await http("/account/confirm-delete", {
        method: "POST",
        body: { email: email.trim(), code: deleteCode.trim(), password: deletePassword },
        skipAuthRedirect: true,
      });
      qc.clear();
      window.location.replace("/login");
    } catch (error: any) {
      push("err", error?.message ?? "Failed to delete account");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile Information */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Profile Information</h3>
          <p className="settings-section-desc">Update your display name and view your account details.</p>
        </div>
        <form onSubmit={handleUpdateProfile} className="space-y-4">
          <div className="settings-field">
            <label className="settings-label">Display Name</label>
            <input
              type="text"
              className="input settings-input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your display name"
            />
          </div>
          
          <div className="settings-field">
            <label className="settings-label">Email Address</label>
            <div className="font-medium">{email || "Not set"}</div>
            <p className="settings-help">
              Email address cannot be changed at this time.
            </p>
          </div>

          <button
            type="submit"
            className="btn"
            disabled={isUpdating || !displayName.trim()}
          >
            {isUpdating ? "Updating..." : "Update Profile"}
          </button>
        </form>
      </section>

      {/* Timezone */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Timezone</h3>
          <p className="settings-section-desc">Used for income dates and due dates. Update this if you travel or want a different reference timezone.</p>
        </div>
        <div className="space-y-4">
          <div className="settings-field">
            <label className="settings-label">Timezone</label>
            <select
              className="input settings-input"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
            <p className="settings-help">Current: {dashboard?.user?.timezone ?? "Not set"}</p>
          </div>
          <div className="settings-actions" style={{ borderTop: "none", paddingTop: 0, marginTop: 0 }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setTimezone(browserTimezone)}
              disabled={timezone === browserTimezone}
            >
              Use browser timezone
            </button>
            <button
              type="button"
              className="btn"
              onClick={handleUpdateTimezone}
              disabled={isUpdatingTimezone || !timezone}
            >
              {isUpdatingTimezone ? "Saving..." : "Save Timezone"}
            </button>
          </div>
        </div>
      </section>

      {/* Income Schedule */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Income Schedule</h3>
          <p className="settings-section-desc">
            {dashboard?.user?.incomeType !== "regular"
              ? "Income schedule changes are available for regular income users only."
              : "Update your pay frequency and next payday. This recalculates payment plan timelines without changing current funding."}
          </p>
        </div>
        {dashboard?.user?.incomeType === "regular" && (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="settings-field">
                <label className="settings-label">Pay frequency</label>
                <select
                  className="input settings-input"
                  value={incomeFrequency}
                  onChange={(e) =>
                    setIncomeFrequency(e.target.value as typeof incomeFrequency)
                  }
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div className="settings-field">
                <label className="settings-label">Next payday</label>
                <input
                  type="date"
                  className="input settings-input"
                  value={nextPayDate}
                  onChange={(e) => setNextPayDate(e.target.value)}
                />
              </div>
            </div>
            {scheduleError && (
              <div className="text-sm text-red-400">{scheduleError}</div>
            )}
            <div className="settings-actions" style={{ borderTop: "none", paddingTop: 0, marginTop: 0 }}>
              <button
                type="button"
                className="btn"
                onClick={handleUpdateSchedule}
                disabled={isUpdatingSchedule || !!scheduleError}
              >
                {isUpdatingSchedule ? "Saving..." : "Save Schedule"}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Irregular Income Auto-Fund */}
      {dashboard?.user?.incomeType === "irregular" && (
        <section className="settings-section">
          <div className="settings-section-header">
            <h3 className="settings-section-title">Irregular Income Auto-Fund</h3>
            <p className="settings-section-desc">Choose how much of each income deposit is reserved to auto-fund fixed expenses.</p>
          </div>
          <div className="space-y-4">
            <div className="settings-field">
              <label className="settings-label">Auto-fund percentage: {fixedExpensePercentage}%</label>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                className="w-full max-w-md"
                value={fixedExpensePercentage}
                onChange={(e) => {
                  const nextValue = Number(e.target.value);
                  setFixedExpensePercentage(Number.isFinite(nextValue) ? nextValue : 0);
                }}
              />
            </div>
            <div className="settings-actions" style={{ borderTop: "none", paddingTop: 0, marginTop: 0 }}>
              <button
                type="button"
                className="btn"
                onClick={handleUpdateConservatism}
                disabled={isUpdatingConservatism}
              >
                {isUpdatingConservatism ? "Saving..." : "Save Auto-Fund"}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Change Password */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Change Password</h3>
          <p className="settings-section-desc">Update your account password for security.</p>
        </div>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div className="settings-field">
            <label className="settings-label">Current Password</label>
            <input
              type="password"
              className="input settings-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
            />
          </div>
          
          <div className="settings-field">
            <label className="settings-label">New Password</label>
            <input
              type="password"
              className="input settings-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password"
            />
            <p className="settings-help">Must be at least 8 characters long.</p>
          </div>
          
          <div className="settings-field">
            <label className="settings-label">Confirm New Password</label>
            <input
              type="password"
              className="input settings-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
            />
          </div>

          <button
            type="submit"
            className="btn"
            disabled={
              isUpdating || 
              !currentPassword || 
              !newPassword || 
              !confirmPassword ||
              newPassword !== confirmPassword
            }
          >
            {isUpdating ? "Changing..." : "Change Password"}
          </button>
        </form>
      </section>

      {/* Account Actions */}
      <section className="settings-section">
        <div className="settings-section-header">
          <h3 className="settings-section-title">Account Actions</h3>
        </div>
        <div className="space-y-4">
          <div className="settings-option-card" style={{ cursor: "default" }}>
            <div className="option-label">Sign out</div>
            <p className="option-desc mb-3">Log out of SkyMoney on this device.</p>
            <button type="button" className="btn" onClick={handleLogout}>
              Log out
            </button>
          </div>
          <div className="settings-option-card" style={{ cursor: "default", borderLeftColor: "var(--color-warning, #f59e0b)", borderLeftWidth: "3px" }}>
            <div className="option-label">Export Data</div>
            <p className="option-desc mb-3">Download a copy of all your financial data including transactions, expenses, and fixed expenses.</p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                push("ok", "Data export feature coming soon");
              }}
            >
              Export My Data
            </button>
          </div>
          <div className="settings-section settings-danger-section" style={{ marginBottom: 0 }}>
            <div className="settings-section-header" style={{ borderBottom: "none", paddingBottom: 0, marginBottom: "0.5rem" }}>
              <h3 className="settings-section-title">Delete Account</h3>
              <p className="settings-section-desc">
                Permanently delete your account and all associated data. This action cannot be undone.
              </p>
            </div>
            <div className="stack gap-3">
              <label className="stack gap-1">
                <span className="text-sm font-medium">Confirm password</span>
                <input
                  className="input"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your password"
                />
              </label>
              <button
                type="button"
                className="btn btn-outline"
                style={{ borderColor: "var(--color-danger, #ef4444)", color: "var(--color-danger, #ef4444)" }}
                onClick={handleRequestDelete}
                disabled={isDeleteRequesting}
              >
                {isDeleteRequesting ? "Sending code..." : "Send delete code"}
              </button>
              <label className="stack gap-1">
                <span className="text-sm font-medium">Delete confirmation code</span>
                <input
                  className="input"
                  type="text"
                  value={deleteCode}
                  onChange={(e) => setDeleteCode(e.target.value)}
                  placeholder="Enter the code from your email"
                />
              </label>
              <button
                type="button"
                className="btn btn-outline"
                style={{ borderColor: "var(--color-danger, #ef4444)", color: "var(--color-danger, #ef4444)" }}
                onClick={handleConfirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? "Deleting..." : "Delete Account"}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
