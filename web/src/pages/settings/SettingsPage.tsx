// web/src/pages/settings/SettingsPage.tsx
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useBlocker } from "react-router";

import CategoriesSettings, {
  type CategoriesSettingsHandle,
} from "./CategoriesSettings";
import PlansSettings, { type PlansSettingsHandle } from "./PlansSettings";
import AccountSettings from "./AccountSettings";
import ThemeSettings from "./ThemeSettings";
import ReconcileSettings from "./ReconcileSettings";
import RebalancePage from "./RebalancePage";

type Tab = "categories" | "rebalance" | "plans" | "account" | "theme" | "reconcile";

export default function SettingsPage() {
  const location = useLocation();

  const getActiveTab = (): Tab => {
    if (location.pathname.includes("/settings/plans")) return "plans";
    if (location.pathname.includes("/settings/account")) return "account";
    if (location.pathname.includes("/settings/theme")) return "theme";
    if (location.pathname.includes("/settings/reconcile")) return "reconcile";
    if (location.pathname.includes("/settings/rebalance")) return "rebalance";
    return "categories";
  };

  const [activeTab, setActiveTab] = useState<Tab>(getActiveTab());

  // Dirty / confirm state
  const [isDirty, setIsDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<Tab | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  // ref so the modal can "Save" for the current tab
  const categoriesRef = useRef<CategoriesSettingsHandle>(null);
  const plansRef = useRef<PlansSettingsHandle>(null);

  // Block leaving /settings when dirty (Navbar links, back button, etc.)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const leavingSettings =
      currentLocation.pathname.startsWith("/settings") &&
      nextLocation.pathname !== currentLocation.pathname;
    return isDirty && leavingSettings;
  });

  // If router blocks, show modal
  useEffect(() => {
    if (blocker.state === "blocked") setShowConfirm(true);
  }, [blocker.state]);

  // Sync tab with URL changes (e.g., direct navigation)
  useEffect(() => {
    setActiveTab(getActiveTab());
  }, [location.pathname]);

  // Blocks refresh/close tab when dirty
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const tabs = [
    { id: "categories" as const, label: "Expenses" },
    { id: "rebalance" as const, label: "Rebalance" },
    { id: "plans" as const, label: "Fixed Expenses" },
    { id: "account" as const, label: "Account" },
    { id: "theme" as const, label: "Theme" },
    { id: "reconcile" as const, label: "Reconcile" },
  ];

  function requestTabChange(next: Tab) {
    if (next === activeTab) return;
    if (isDirty) {
      setPendingTab(next);
      setShowConfirm(true);
      return;
    }
    setActiveTab(next);
  }

  function stayHere() {
    setPendingTab(null);
    setShowConfirm(false);
    if (blocker.state === "blocked") blocker.reset();
  }

  function discardAndLeave() {
    setIsDirty(false);
    setShowConfirm(false);

    if (pendingTab) {
      setActiveTab(pendingTab);
      setPendingTab(null);
      return;
    }

    if (blocker.state === "blocked") blocker.proceed();
  }

  async function saveAndLeave() {
    let ok = true;

    if (activeTab === "categories") {
      ok = (await categoriesRef.current?.save()) ?? false;
    } else if (activeTab === "plans") {
      ok = (await plansRef.current?.save()) ?? false;
    } else {
      ok = false;
    }

    if (!ok) return;

    setIsDirty(false);
    setShowConfirm(false);

    if (pendingTab) {
      setActiveTab(pendingTab);
      setPendingTab(null);
      return;
    }

    if (blocker.state === "blocked") blocker.proceed();
  }

  const renderTabContent = () => {
    switch (activeTab) {
      case "categories":
        return (
          <CategoriesSettings
            ref={categoriesRef}
            onDirtyChange={setIsDirty}
          />
        );
      case "rebalance":
        return <RebalancePage />;
      case "plans":
        return (
          <PlansSettings ref={plansRef} onDirtyChange={setIsDirty} />
        );
      case "account":
        return <AccountSettings />;
      case "theme":
        return <ThemeSettings />;
      case "reconcile":
        return <ReconcileSettings />;
      default:
        return (
          <CategoriesSettings
            ref={categoriesRef}
            onDirtyChange={setIsDirty}
          />
        );
    }
  };

  return (
    <div className="fade-in container max-w-4xl mx-auto py-6">
      <header className="settings-header">
        <h1>Settings</h1>
      </header>

      <div className="settings-tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => requestTabChange(tab.id)}
            className={`settings-tab ${activeTab === tab.id ? "active" : ""}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="min-h-[400px]">{renderTabContent()}</div>

      {showConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="card p-6 max-w-md space-y-4">
            <h3 className="text-lg font-semibold">Unsaved Changes</h3>
            <p className="text-sm muted">
              You have unsaved changes. Do you want to save them before leaving, discard them, or stay here?
            </p>

            <div className="flex gap-3 justify-end">
              <button className="btn" onClick={stayHere}>
                Stay
              </button>

              <button className="btn" onClick={discardAndLeave}>
                Discard
              </button>

              <button
                className="btn btn-primary"
                onClick={saveAndLeave}
                disabled={activeTab !== "categories" && activeTab !== "plans"}
                title={
                  activeTab !== "categories" && activeTab !== "plans"
                    ? "Save-from-modal is wired for Expenses and Fixed Expenses right now."
                    : ""
                }
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
