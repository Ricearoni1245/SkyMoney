import React from "react";

export default function Pagination({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)));
  const prev = () => onPage(Math.max(1, page - 1));
  const next = () => onPage(Math.min(pages, page + 1));

  return (
    <div className="row items-center mt-3">
      <button className="btn" onClick={prev} disabled={page <= 1}>
        ← Prev
      </button>
      <div className="mx-3 text-sm">
        Page <strong>{page}</strong> of <strong>{pages}</strong> • {total} total
      </div>
      <button className="btn" onClick={next} disabled={page >= pages}>
        Next →
      </button>
    </div>
  );
}
