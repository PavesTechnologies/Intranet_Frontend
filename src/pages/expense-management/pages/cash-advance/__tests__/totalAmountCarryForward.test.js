import { describe, it, expect } from 'vitest';
import { newCashFromTotal, carryCoversTotalError } from '../RequestAdvancePage';

describe('Cash Advance + Carry Forward: the employee enters the total needed', () => {
  it('takes the carried-forward balance off the total to get the new cash', () => {
    expect(newCashFromTotal('3000', 1200)).toBe(1800);
    expect(newCashFromTotal('2500.50', 1200.25)).toBe(1300.25);
    expect(newCashFromTotal('3000', 0)).toBe(3000);
  });

  it('says no new advance is needed when the carry forward covers the total', () => {
    expect(carryCoversTotalError('1000', 1200)).toMatch(/already covers this/);
    expect(carryCoversTotalError('1200', 1200)).toMatch(/enter a total above/);
  });

  it('has no problem when the total is above the carry forward, or nothing is carried', () => {
    expect(carryCoversTotalError('3000', 1200)).toBeNull();
    expect(carryCoversTotalError('500', 0)).toBeNull();
    expect(carryCoversTotalError('', 1200)).toBeNull();
  });
});
