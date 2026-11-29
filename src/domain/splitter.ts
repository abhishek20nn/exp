import type { UtilitySplitAllocation } from '../types/domain';

export interface UtilitySplitInputItem {
  unitId: string;
  unitLabel?: string;
  weight: number;
}

/**
 * Allocates an integer rupee utility pool across units using largest-remainder
 * apportionment so SUM(amount) === Math.max(0, Math.round(utilityTotal)).
 * Falls back to equal shares when all unit weights are <= 0.
 */
export function allocateUtilitySplit(
  utilityTotal: number,
  items: UtilitySplitInputItem[],
): UtilitySplitAllocation[] {
  if (items.length === 0) {
    return [];
  }

  const safeTotal = Number.isFinite(utilityTotal)
    ? Math.max(0, Math.round(utilityTotal))
    : 0;

  const sanitizedWeights = items.map((item) =>
    Number.isFinite(item.weight) ? Math.max(0, item.weight) : 0,
  );
  let workingWeights = sanitizedWeights;
  let rawTotalWeight = workingWeights.reduce((sum, w) => sum + w, 0);
  if (!Number.isFinite(rawTotalWeight)) {
    const maxWeight = workingWeights.reduce((max, w) => (w > max ? w : max), 0);
    if (maxWeight > 0) {
      workingWeights = workingWeights.map((w) => w / maxWeight);
      rawTotalWeight = workingWeights.reduce((sum, w) => sum + w, 0);
    }
  }
  const useEqualFallback =
    !Number.isFinite(rawTotalWeight) || rawTotalWeight <= 0;

  const effectiveWeights = useEqualFallback
    ? items.map(() => 1)
    : workingWeights;
  const effectiveTotalWeight = useEqualFallback ? items.length : rawTotalWeight;

  const baseEntries = items.map((item, index) => {
    const effectiveWeight = effectiveWeights[index];
    const ratio = effectiveWeight / effectiveTotalWeight;
    const exact = ratio * safeTotal;
    const floorAmount = Math.floor(exact);
    return {
      index,
      unitId: item.unitId,
      unitLabel: item.unitLabel,
      originalWeight: sanitizedWeights[index],
      effectiveWeight,
      sharePct: Math.round(ratio * 100),
      amount: floorAmount,
      remainder: exact - floorAmount,
    };
  });

  const allocatedFloorSum = baseEntries.reduce((sum, e) => sum + e.amount, 0);
  const remainderUnits = safeTotal - allocatedFloorSum;

  if (remainderUnits > 0 && baseEntries.length > 0) {
    const ranked = [...baseEntries].sort((a, b) => {
      if (b.remainder !== a.remainder) {
        return b.remainder - a.remainder;
      }
      if (b.effectiveWeight !== a.effectiveWeight) {
        return b.effectiveWeight - a.effectiveWeight;
      }
      return a.index - b.index;
    });

    for (let i = 0; i < remainderUnits; i += 1) {
      ranked[i % ranked.length].amount += 1;
    }
  } else if (remainderUnits < 0 && baseEntries.length > 0) {
    const ranked = [...baseEntries]
      .filter((e) => e.amount > 0)
      .sort((a, b) => {
        if (a.remainder !== b.remainder) {
          return a.remainder - b.remainder;
        }
        return b.index - a.index;
      });

    let excess = -remainderUnits;
    let idx = 0;
    while (excess > 0 && ranked.length > 0) {
      const target = ranked[idx % ranked.length];
      if (target.amount > 0) {
        target.amount -= 1;
        excess -= 1;
      }
      idx += 1;
      if (idx > ranked.length * 4 && ranked.every((e) => e.amount <= 0)) {
        break;
      }
    }
  }

  return baseEntries.map((entry) => ({
    unitId: entry.unitId,
    ...(entry.unitLabel !== undefined ? { unitLabel: entry.unitLabel } : {}),
    weight: entry.originalWeight,
    sharePct: entry.sharePct,
    amount: entry.amount,
  }));
}
