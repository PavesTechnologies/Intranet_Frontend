import { describe, it, expect, vi, beforeEach } from "vitest";

import { createDailyRatesBatch, normalizeExchangeRate } from "../services/currencyExchangeRateService";
import api from "../../../api/axiosInstance";

vi.mock("../../../api/axiosInstance", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

describe("Currency Exchange Rate Management — Service Layer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("1. normalizes exchange rate DTOs correctly", () => {
    const raw = {
      exchangeRateId: "fx-999",
      fromCurrency: "inr",
      toCurrency: "usd",
      rate: "0.01205",
      rateDate: "2026-10-01",
      source: "RBI Benchmark",
      status: "APPROVED",
      notes: "Audited rate",
    };

    const normalized = normalizeExchangeRate(raw);
    expect(normalized.id).toBe("fx-999");
    expect(normalized.sourceCurrency).toBe("INR");
    expect(normalized.targetCurrency).toBe("USD");
    expect(normalized.exchangeRate).toBe(0.01205);
    expect(normalized.effectiveDate).toBe("2026-10-01");
    expect(normalized.rateSource).toBe("RBI Benchmark");
    expect(normalized.status).toBe("APPROVED");
    expect(normalized.isActive).toBe(true);
  });

  it("2. sends batch exchange rates payload to POST /api/v1/exchange-rates/batch", async () => {
    const batchPayload = {
      sourceCurrency: "INR",
      effectiveFrom: "2026-10-01",
      effectiveTo: "2026-10-31",
      rateSource: "MANUAL",
      rates: [
        { targetCurrency: "USD", exchangeRate: 0.0125 },
        { targetCurrency: "EUR", exchangeRate: 0.0115 },
      ],
    };

    api.post.mockResolvedValueOnce({
      data: {
        success: true,
        data: [
          { id: "r1", sourceCurrency: "INR", targetCurrency: "USD", exchangeRate: 0.0125, effectiveDate: "2026-10-13" },
          { id: "r2", sourceCurrency: "INR", targetCurrency: "EUR", exchangeRate: 0.0115, effectiveDate: "2026-10-13" },
        ],
      },
    });

    const result = await createDailyRatesBatch(batchPayload);
    expect(api.post).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/exchange-rates/batch"),
      batchPayload
    );
    expect(result).toHaveLength(2);
    expect(result[0].targetCurrency).toBe("USD");
    expect(result[1].targetCurrency).toBe("EUR");
  });
});

// The page's UI (maker-checker workflow, batch entry, lookup) is covered in exchangeRateManagement.test.jsx.
