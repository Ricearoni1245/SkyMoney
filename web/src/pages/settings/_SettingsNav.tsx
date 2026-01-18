import { NavLink } from "react-router-dom";
export default function SettingsNav() {
  const link = (to: string, label: string) =>
    <NavLink to={to} className={({isActive}) => `link ${isActive ? "link-active" : ""}`}>{label}</NavLink>;
  return (
    <div className="flex flex-col gap-2 mb-3 sm:flex-row sm:items-center">
      <h2 className="section-title m-0">Settings</h2>
      <div className="flex flex-wrap gap-1 sm:ml-auto">
        {link("/settings/categories", "Expenses")}
        {link("/settings/plans", "Fixed Expenses")}
      </div>
    </div>
  );
}
