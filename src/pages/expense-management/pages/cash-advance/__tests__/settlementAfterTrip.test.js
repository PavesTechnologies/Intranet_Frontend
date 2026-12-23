import { describe, it, expect } from 'vitest';
import { draftProblem, getSettlementDateRange, settlementAfterTripError } from '../RequestAdvancePage';

const TODAY = '2026-12-01';
const base = { amount: '1500', neededByDate: '2026-12-05', expectedTripStartDate: '2026-12-12', expectedTripEndDate: '2026-12-30' };

describe('settlement date must be after the trip ends', () => {
  it('refuses a settlement date before or on the trip end day', () => {
    expect(settlementAfterTripError('2026-12-13', '2026-12-30')).toMatch(/after the trip ends \(30-12-2026\)/);
    expect(settlementAfterTripError('2026-12-30', '2026-12-30')).toMatch(/after the trip ends/);
    expect(draftProblem({ ...base, settlementDueDate: '2026-12-13' }, TODAY)).toMatch(/after the trip ends/);
  });

  it('accepts a settlement date after the trip, and skips the check without a trip end', () => {
    expect(settlementAfterTripError('2026-12-31', '2026-12-30')).toBeNull();
    expect(draftProblem({ ...base, settlementDueDate: '2026-12-31' }, TODAY)).toBe('');
    expect(settlementAfterTripError('2026-12-13', '')).toBeNull();
  });

  it('starts the date picker the day after the trip ends, with the window counted from the trip end', () => {
    expect(getSettlementDateRange('2026-12-05', '2026-12-30')).toEqual({ min: '2026-12-31', max: '2027-01-29' });
    // Without a trip, or a trip that ends before the needed-by date, the window is from the needed-by date as before.
    expect(getSettlementDateRange('2026-12-05')).toEqual({ min: '2026-12-05', max: '2027-01-04' });
    expect(getSettlementDateRange('2026-12-05', '2026-12-02')).toEqual({ min: '2026-12-05', max: '2027-01-04' });
  });
});
