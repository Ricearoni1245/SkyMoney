import { NavLink } from "react-router-dom";
export default function SettingsNav() {
  const link = (to: string, label: string) =>
    <NavLink to={to} className={({isActive}) => `link ${isActive ? "link-active" : ""}`}>{label}</NavLink>;
  return (
    <div className="row mb-3">
      <h2 className="section-title m-0">Settings</h2>
      <div className="ml-auto flex gap-1">
        {link("/settings/categories", "Categories")}
        {link("/settings/plans", "Fixed Plans")}
      </div>
    </div>
  );
}