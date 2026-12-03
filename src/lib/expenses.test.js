import { expect, test } from "bun:test";
import { categoryTotals, expenseSummary, isPersonalCategory, kindOf, splitKinds } from "./expenses";
import { profitAndLoss, projectProfitability } from "./reports";

test("studio revenue minus business expenses never deducts personal groceries", () => {
  const summary = expenseSummary(10000, [
    { amount: 2000, expense_kind: "studio", category: "Fuel / Petrol" },
    { amount: 500, expense_kind: "personal", category: "Groceries & Vegetables" },
  ]);
  expect(summary.netProfit).toBe(8000);
  expect(summary.personalSpend).toBe(500);
  expect(summary.totalExpenses).toBe(2500);
});

test("accounting P&L and project profitability exclude personal costs", () => {
  const input = { income: [{ transaction_date: "2026-11-04", amount: 10000, project_id: "p" }],
    expenses: [
      { transaction_date: "2026-11-04", amount: 2000, project_id: "p", expense_kind: "studio" },
      { transaction_date: "2026-11-04", amount: 500, project_id: "p", expense_kind: "personal" },
    ], projects: [{ id: "p", project_name: "Shoot" }], journals: [], accounts: [], assets: [], liabilities: [], equity: [] };
  expect(profitAndLoss(input, { from: "2026-11-01", to: "2026-11-30" }, "cash").netProfit).toBe(8000);
  expect(projectProfitability(input)[0].profit).toBe(8000);
});

test("personal sub-categories are recognised", () => {
  expect(isPersonalCategory("Groceries & Vegetables")).toBe(true);
  expect(isPersonalCategory("Food & Dining / Snacks")).toBe(true);
  expect(isPersonalCategory("Album Cost & Printing")).toBe(false);
});

test("kindOf: explicit column wins, legacy categories fall back", () => {
  expect(kindOf({ expense_kind: "personal", category: "Fuel / Petrol" })).toBe("personal");
  expect(kindOf({ expense_kind: "studio", category: "Groceries & Vegetables" })).toBe("studio");
  expect(kindOf({ category: "Medical & Healthcare" })).toBe("personal");
  expect(kindOf({ category: "Fuel / Petrol" })).toBe("studio");
  expect(kindOf(null)).toBe("studio");
});

test("splitKinds separates studio profit costs from living expenses", () => {
  const rows = [
    { amount: 5000, category: "Fuel / Petrol", expense_kind: "studio" },
    { amount: 800, category: "Groceries & Vegetables", expense_kind: "personal" },
    { amount: 300, category: "Others / Miscellaneous" },
  ];
  expect(splitKinds(rows)).toEqual({ studio: 5000, personal: 1100 });
});

test("categoryTotals sums per category, highest first", () => {
  const rows = [
    { amount: 1000, category: "Fuel / Petrol" },
    { amount: 400, category: "Food & Dining / Snacks" },
    { amount: 600, category: "Fuel / Petrol" },
  ];
  expect(categoryTotals(rows)[0]).toEqual({ category: "Fuel / Petrol", amount: 1600 });
});
