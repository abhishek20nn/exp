import { allocateUtilitySplit } from '../splitter';

describe('utility splitter engine', () => {
  it('conserves exact rupee total on odd pool using largest-remainder apportionment', () => {
    const result = allocateUtilitySplit(6401, [
      { unitId: 'u1', weight: 30 },
      { unitId: 'u2', weight: 25 },
      { unitId: 'u3', weight: 25 },
      { unitId: 'u4', weight: 20 },
    ]);

    expect(result.map((r) => r.amount)).toEqual([1921, 1600, 1600, 1280]);
    expect(result.reduce((sum, r) => sum + r.amount, 0)).toBe(6401);
    expect(result.map((r) => r.sharePct)).toEqual([30, 25, 25, 20]);
  });

  it('distributes remainder across prime/repeating fractions without drift', () => {
    const result = allocateUtilitySplit(100, [
      { unitId: 'u1', weight: 1 },
      { unitId: 'u2', weight: 1 },
      { unitId: 'u3', weight: 1 },
    ]);

    expect(result.map((r) => r.amount)).toEqual([34, 33, 33]);
    expect(result.reduce((sum, r) => sum + r.amount, 0)).toBe(100);
  });

  it('falls back to equal split when all unit weights are zero while preserving weight 0', () => {
    const result = allocateUtilitySplit(6400, [
      { unitId: 'u1', weight: 0 },
      { unitId: 'u2', weight: 0 },
      { unitId: 'u3', weight: 0 },
      { unitId: 'u4', weight: 0 },
    ]);

    expect(result.map((r) => r.amount)).toEqual([1600, 1600, 1600, 1600]);
    expect(result.map((r) => r.weight)).toEqual([0, 0, 0, 0]);
    expect(result.reduce((sum, r) => sum + r.amount, 0)).toBe(6400);
  });

  it('gives zero share to zero-weight units when at least one unit has positive weight', () => {
    const result = allocateUtilitySplit(1001, [
      { unitId: 'u1', weight: 0 },
      { unitId: 'u2', weight: 50 },
      { unitId: 'u3', weight: 50 },
    ]);

    expect(result.map((r) => r.amount)).toEqual([0, 501, 500]);
    expect(result.reduce((sum, r) => sum + r.amount, 0)).toBe(1001);
  });

  it('handles empty units, negative pool, and NaN weights safely', () => {
    expect(allocateUtilitySplit(5000, [])).toEqual([]);

    const negPool = allocateUtilitySplit(-500, [
      { unitId: 'u1', weight: 50 },
      { unitId: 'u2', weight: 50 },
    ]);
    expect(negPool.map((r) => r.amount)).toEqual([0, 0]);

    const nanWeights = allocateUtilitySplit(300, [
      { unitId: 'u1', weight: Number.NaN },
      { unitId: 'u2', weight: -10 },
      { unitId: 'u3', weight: 100 },
    ]);
    expect(nanWeights.map((r) => r.amount)).toEqual([0, 0, 300]);
    expect(nanWeights[0].weight).toBe(0);
    expect(nanWeights[1].weight).toBe(0);
  });

  it('rescales huge finite weights that sum to Infinity without overflowing or out-of-bounds indexing', () => {
    const hugeEqual = allocateUtilitySplit(100, [
      { unitId: 'u1', weight: 1e308 },
      { unitId: 'u2', weight: 1e308 },
    ]);
    expect(hugeEqual.map((r) => r.amount)).toEqual([50, 50]);
    expect(hugeEqual.map((r) => r.sharePct)).toEqual([50, 50]);
    expect(hugeEqual.reduce((sum, r) => sum + r.amount, 0)).toBe(100);

    const hugeSkewed = allocateUtilitySplit(101, [
      { unitId: 'u1', weight: Number.MAX_VALUE },
      { unitId: 'u2', weight: 1e308 },
      { unitId: 'u3', weight: 1 },
    ]);
    expect(hugeSkewed.reduce((sum, r) => sum + r.amount, 0)).toBe(101);
    expect(hugeSkewed.every((r) => Number.isFinite(r.amount) && r.amount >= 0)).toBe(true);
  });
});
