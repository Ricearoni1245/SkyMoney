import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import { SessionTimeoutWarning } from "./components/SessionTimeoutWarning";
import NavBar from "./components/NavBar";

export default function App() {
  return (
    <>
      <SessionTimeoutWarning />
      <NavBar />
      <main className="container py-6 h-full">
        <Suspense fallback={<div className="muted text-sm">Loading…</div>}>
          <Outlet />
        </Suspense>
      </main>
    </>
  );
}
