import { setUserId, getUserId } from "../api/client";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

export default function UserSwitcher() {
  const qc = useQueryClient();
  const [val, setVal] = useState(getUserId());
  const apply = () => {
    setUserId(val);
    qc.invalidateQueries(); // why: reload all data for new tenant
  };
  return (
    <div className="row">
      <input
        className="input w-20"
        type="number"
        min={1}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        title="Dev User Id"
      />
      <button className="btn" type="button" onClick={apply}>Use</button>
    </div>
  );
}