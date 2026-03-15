export type PercentCategory = {
  id: string;
  percent: number;
  balanceCents: bigint | number | null;
};

type ShareRow = {
  id: string;
  share: number;
};

type ShareResult =
  | { ok: true; shares: ShareRow[] }
  | { ok: false; reason: "no_percent" | "insufficient_balances" };

function toWholeCents(value: bigint | number | null | undefined): number {
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  return 0;
}

function normalizedAmountCents(amountCents: number): number {
  if (!Number.isFinite(amountCents)) return 0;
  return Math.max(0, Math.trunc(amountCents));
}

export function computePercentShares(
  categories: PercentCategory[],
  amountCents: number
): ShareResult {
  const percentTotal = categories.reduce((sum, cat) => sum + cat.percent, 0);
  if (percentTotal <= 0) return { ok: false, reason: "no_percent" };

  const shares = categories.map((cat) => {
    const raw = (normalizedAmountCents(amountCents) * cat.percent) / percentTotal;
    const floored = Math.floor(raw);
    return {
      id: cat.id,
      balanceCents: toWholeCents(cat.balanceCents),
      share: floored,
      frac: raw - floored,
    };
  });

  let remainder =
    normalizedAmountCents(amountCents) - shares.reduce((sum, s) => sum + s.share, 0);
  shares
    .slice()
    .sort((a, b) => b.frac - a.frac)
    .forEach((s) => {
      if (remainder > 0) {
        s.share += 1;
        remainder -= 1;
      }
    });

  if (shares.some((s) => s.share > s.balanceCents)) {
    return { ok: false, reason: "insufficient_balances" };
  }

  return { ok: true, shares: shares.map(({ id, share }) => ({ id, share })) };
}

export function computeWithdrawShares(
  categories: PercentCategory[],
  amountCents: number
): ShareResult {
  const percentTotal = categories.reduce((sum, cat) => sum + cat.percent, 0);
  if (percentTotal <= 0) return { ok: false, reason: "no_percent" };

  const working = categories.map((cat) => ({
    id: cat.id,
    percent: cat.percent,
    balanceCents: toWholeCents(cat.balanceCents),
    share: 0,
  }));

  let remaining = normalizedAmountCents(amountCents);
  let safety = 0;

  while (remaining > 0 && safety < 1000) {
    safety += 1;
    const eligible = working.filter((c) => c.balanceCents > 0 && c.percent > 0);
    if (eligible.length === 0) break;

    const totalPercent = eligible.reduce((sum, cat) => sum + cat.percent, 0);
    if (totalPercent <= 0) break;

    const provisional = eligible.map((cat) => {
      const raw = (remaining * cat.percent) / totalPercent;
      const floored = Math.floor(raw);
      return {
        id: cat.id,
        raw,
        floored,
        remainder: raw - floored,
      };
    });

    let sumBase = provisional.reduce((sum, p) => sum + p.floored, 0);
    let leftovers = remaining - sumBase;
    provisional
      .slice()
      .sort((a, b) => b.remainder - a.remainder)
      .forEach((p) => {
        if (leftovers > 0) {
          p.floored += 1;
          leftovers -= 1;
        }
      });

    let allocatedThisRound = 0;
    for (const p of provisional) {
      const entry = working.find((w) => w.id === p.id);
      if (!entry) continue;
      const take = Math.min(p.floored, entry.balanceCents);
      if (take > 0) {
        entry.balanceCents -= take;
        entry.share += take;
        allocatedThisRound += take;
      }
    }

    remaining -= allocatedThisRound;
    if (allocatedThisRound === 0) break;
  }

  if (remaining > 0) {
    return { ok: false, reason: "insufficient_balances" };
  }

  return {
    ok: true,
    shares: working.map((c) => ({ id: c.id, share: c.share })),
  };
}

export function computeOverdraftShares(
  categories: PercentCategory[],
  amountCents: number
): ShareResult {
  const percentTotal = categories.reduce((sum, cat) => sum + cat.percent, 0);
  if (percentTotal <= 0) return { ok: false, reason: "no_percent" };

  const shares = categories.map((cat) => {
    const raw = (normalizedAmountCents(amountCents) * cat.percent) / percentTotal;
    const floored = Math.floor(raw);
    return {
      id: cat.id,
      share: floored,
      frac: raw - floored,
    };
  });

  let remainder =
    normalizedAmountCents(amountCents) - shares.reduce((sum, s) => sum + s.share, 0);
  shares
    .slice()
    .sort((a, b) => b.frac - a.frac)
    .forEach((s) => {
      if (remainder > 0) {
        s.share += 1;
        remainder -= 1;
      }
    });

  return { ok: true, shares: shares.map(({ id, share }) => ({ id, share })) };
}

export function computeDepositShares(
  categories: PercentCategory[],
  amountCents: number
): ShareResult {
  const percentTotal = categories.reduce((sum, cat) => sum + cat.percent, 0);
  if (percentTotal <= 0) return { ok: false, reason: "no_percent" };

  const shares = categories.map((cat) => {
    const raw = (normalizedAmountCents(amountCents) * cat.percent) / percentTotal;
    const floored = Math.floor(raw);
    return {
      id: cat.id,
      share: floored,
      frac: raw - floored,
    };
  });

  let remainder =
    normalizedAmountCents(amountCents) - shares.reduce((sum, s) => sum + s.share, 0);
  shares
    .slice()
    .sort((a, b) => b.frac - a.frac)
    .forEach((s) => {
      if (remainder > 0) {
        s.share += 1;
        remainder -= 1;
      }
    });

  return { ok: true, shares: shares.map(({ id, share }) => ({ id, share })) };
}
