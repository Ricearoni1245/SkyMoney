import React, { type PropsWithChildren } from "react";
import { fmtMoney } from "../utils/money";

export function Money({ cents }: { cents: number }) {
  return <span className="font-mono">{fmtMoney(cents)}</span>;
}

export function Field({
  label,
  children,
}: PropsWithChildren<{ label: string }>) {
  return (
    <label className="stack">
      <span className="text-sm muted">{label}</span>
      {children}
    </label>
  );
}

export function Button({
  children,
  disabled,
  onClick,
  type = "submit",
}: PropsWithChildren<{ disabled?: boolean; onClick?: () => void; type?: "button" | "submit" }>) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="btn"
    >
      {children}
    </button>
  );
}
