import { describe, it, expect } from 'vitest';
import { draftProblem } from '../RequestAdvancePage';

// Mirrors the server's create rules (CashAdvanceServiceImpl): needed-by in the future, an amount above zero.
const TODAY = '2026-11-17';
const valid = { amount: '5000', neededByDate: '2026-11-20', settlementDueDate: '2026-11-30' };

describe('draftProblem (same rules as the server on create)', () => {
  it('accepts a complete request with future dates and an amount', () => {
    expect(draftProblem(valid, TODAY)).toBe('');
  });

  it('refuses a needed-by date that is today, the 422 the upload used to show', () => {
    expect(draftProblem({ ...valid, neededByDate: TODAY }, TODAY)).toBe('Needed by date must be a future date.');
  });

  it('asks for the needed-by date when it is missing', () => {
    expect(draftProblem({ ...valid, neededByDate: '' }, TODAY)).toMatch(/Needed by date is required/);
  });

  it('refuses a settlement date that is not in the future', () => {
    expect(draftProblem({ ...valid, settlementDueDate: TODAY }, TODAY)).toBe('Settlement due date must be a future date.');
  });

  it('refuses a settlement date before the needed-by date', () => {
    expect(draftProblem({ ...valid, settlementDueDate: '2026-11-18' }, TODAY))
      .toBe('Settlement expected date cannot be before the needed by date.');
  });

  it('accepts any custom amount, with up to 2 decimals', () => {
    expect(draftProblem({ ...valid, amount: '5050' }, TODAY)).toBe('');
    expect(draftProblem({ ...valid, amount: '1234.5' }, TODAY)).toBe('');
    expect(draftProblem({ ...valid, amount: '1234.56' }, TODAY)).toBe('');
  });

  it('refuses a zero, missing, negative or over-precise amount', () => {
    for (const amount of ['0', '', '-100', '12.345', 'abc']) {
      expect(draftProblem({ ...valid, amount }, TODAY)).toBe('Enter an amount above zero, with at most 2 decimals.');
    }
  });
});
