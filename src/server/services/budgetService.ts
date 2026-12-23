import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { consumptionRecords, pantryItems } from '../../db/schema.ts';

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function safeNum(value: string | number | null | undefined): number {
  const n = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function isValidMonthKey(value: unknown): value is string {
  return typeof value === 'string' && MONTH_KEY_RE.test(value);
}

export function getCurrentMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) {
    return monthKey;
  }
  return `${MONTH_NAMES[monthIdx]} ${year}`;
}

export function getShortMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const monthIdx = Number(mStr) - 1;
  if (monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${MONTH_NAMES[monthIdx]} ${yStr.slice(2)}`;
}

function getPreviousMonthKey(monthKey: string, offset = 1): string {
  const [yStr, mStr] = monthKey.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 - offset, 1));
  return dt.toISOString().slice(0, 7);
}

function getDaysInMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  return new Date(Date.UTC(Number(yStr), Number(mStr), 0)).getUTCDate();
}

export interface BudgetCategoryRow {
  category: string;
  spendInr: number;
  wastedInr: number;
  consumedValueInr: number;
  purchaseCount: number;
  shareOfSpendPct: number;
}

export interface TopWasteCostItem {
  itemName: string;
  category: string;
  wastedKg: number;
  wastedInr: number;
  events: number;
  shareOfWastePct: number;
  topReason: string;
}

export interface MonthlyPurchaseRow {
  id: number;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchasePriceInr: number;
  purchaseDate: string;
  expirationDate: string;
  storageLocation: string;
}

export interface MonthlyHistoryPoint {
  monthKey: string;
  monthLabel: string;
  spendInr: number;
  wastedInr: number;
  budgetInr: number;
  overBudget: boolean;
}

export interface BudgetInsightsDTO {
  monthKey: string;
  monthLabel: string;
  availableMonths: Array<{ key: string; label: string }>;
  budgetInr: number;
  spendInr: number;
  remainingInr: number;
  utilizationPct: number;
  projectedMonthEndInr: number;
  isCurrentMonth: boolean;
  daysElapsed: number;
  daysInMonth: number;
  status: 'on_track' | 'approaching' | 'over_budget';
  wastedInr: number;
  wastedKg: number;
  consumedValueInr: number;
  wasteShareOfSpendPct: number;
  avgPurchaseInr: number;
  purchaseCount: number;
  prevMonthSpendInr: number;
  prevMonthDeltaPct: number | null;
  categoryBreakdown: BudgetCategoryRow[];
  topWasteCostItems: TopWasteCostItem[];
  purchases: MonthlyPurchaseRow[];
  monthlyHistory: MonthlyHistoryPoint[];
}

export async function getBudgetInsights(
  householdId: number,
  monthlyBudgetInr: number,
  requestedMonth?: string,
): Promise<BudgetInsightsDTO> {
  const currentMonthKey = getCurrentMonthKey();
  const monthKey = isValidMonthKey(requestedMonth) ? requestedMonth : currentMonthKey;
  const budgetInr = Math.max(0, Math.round(safeNum(monthlyBudgetInr) * 100) / 100);

  const [allPurchases, allRecords] = await Promise.all([
    db.select().from(pantryItems).where(eq(pantryItems.householdId, householdId)),
    db.select().from(consumptionRecords).where(eq(consumptionRecords.householdId, householdId)),
  ]);

  const monthSet = new Set<string>();
  for (let i = 0; i < 6; i += 1) {
    monthSet.add(getPreviousMonthKey(currentMonthKey, i));
  }
  monthSet.add(monthKey);
  for (const p of allPurchases) {
    const mk = p.purchaseDate?.slice(0, 7);
    if (isValidMonthKey(mk)) monthSet.add(mk);
  }
  for (const r of allRecords) {
    const mk = r.recordDate?.slice(0, 7);
    if (isValidMonthKey(mk)) monthSet.add(mk);
  }
  const availableMonths = Array.from(monthSet)
    .sort((a, b) => b.localeCompare(a))
    .map((key) => ({ key, label: formatMonthLabel(key) }));

  // Aggregate 6-month history anchored at selected month (or current month if selected is latest)
  const historyAnchor = monthKey > currentMonthKey ? monthKey : currentMonthKey;
  const historyKeys: string[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    historyKeys.push(getPreviousMonthKey(historyAnchor, i));
  }
  const spendByMonth = new Map<string, number>();
  const wastedByMonth = new Map<string, number>();

  for (const p of allPurchases) {
    const mk = p.purchaseDate?.slice(0, 7);
    if (!mk) continue;
    spendByMonth.set(mk, (spendByMonth.get(mk) ?? 0) + safeNum(p.purchasePriceInr));
  }
  for (const r of allRecords) {
    if (r.recordType !== 'wasted') continue;
    const mk = r.recordDate?.slice(0, 7);
    if (!mk) continue;
    wastedByMonth.set(mk, (wastedByMonth.get(mk) ?? 0) + safeNum(r.estimatedValueInr));
  }

  const monthlyHistory: MonthlyHistoryPoint[] = historyKeys.map((mk) => {
    const s = Math.round((spendByMonth.get(mk) ?? 0) * 100) / 100;
    const w = Math.round((wastedByMonth.get(mk) ?? 0) * 100) / 100;
    return {
      monthKey: mk,
      monthLabel: getShortMonthLabel(mk),
      spendInr: s,
      wastedInr: w,
      budgetInr,
      overBudget: budgetInr > 0 && s > budgetInr,
    };
  });

  // Selected month purchases
  const monthPurchases: MonthlyPurchaseRow[] = allPurchases
    .filter((p) => p.purchaseDate?.slice(0, 7) === monthKey)
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      quantity: safeNum(p.quantity),
      unit: p.unit,
      purchasePriceInr: Math.round(safeNum(p.purchasePriceInr) * 100) / 100,
      purchaseDate: p.purchaseDate,
      expirationDate: p.expirationDate,
      storageLocation: p.storageLocation,
    }))
    .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate) || b.purchasePriceInr - a.purchasePriceInr);

  const monthRecords = allRecords.filter((r) => r.recordDate?.slice(0, 7) === monthKey);

  const spendInr = Math.round(monthPurchases.reduce((sum, p) => sum + p.purchasePriceInr, 0) * 100) / 100;
  let wastedInr = 0;
  let wastedKg = 0;
  let consumedValueInr = 0;

  const catMap = new Map<
    string,
    { category: string; spendInr: number; wastedInr: number; consumedValueInr: number; purchaseCount: number }
  >();

  for (const p of monthPurchases) {
    const row = catMap.get(p.category) ?? {
      category: p.category,
      spendInr: 0,
      wastedInr: 0,
      consumedValueInr: 0,
      purchaseCount: 0,
    };
    row.spendInr += p.purchasePriceInr;
    row.purchaseCount += 1;
    catMap.set(p.category, row);
  }

  const wasteItemMap = new Map<
    string,
    {
      itemName: string;
      category: string;
      wastedKg: number;
      wastedInr: number;
      events: number;
      reasons: Map<string, number>;
    }
  >();

  for (const r of monthRecords) {
    const val = safeNum(r.estimatedValueInr);
    const kg = safeNum(r.weightKgEquivalent);
    const catRow = catMap.get(r.category) ?? {
      category: r.category,
      spendInr: 0,
      wastedInr: 0,
      consumedValueInr: 0,
      purchaseCount: 0,
    };

    if (r.recordType === 'wasted') {
      wastedInr += val;
      wastedKg += kg;
      catRow.wastedInr += val;

      const key = r.itemName.trim().toLowerCase();
      const entry = wasteItemMap.get(key) ?? {
        itemName: r.itemName,
        category: r.category,
        wastedKg: 0,
        wastedInr: 0,
        events: 0,
        reasons: new Map<string, number>(),
      };
      entry.wastedKg += kg;
      entry.wastedInr += val;
      entry.events += 1;
      const reasonLabel = (r.reason ?? '').trim() || 'Expired';
      entry.reasons.set(reasonLabel, (entry.reasons.get(reasonLabel) ?? 0) + 1);
      wasteItemMap.set(key, entry);
    } else {
      consumedValueInr += val;
      catRow.consumedValueInr += val;
    }

    catMap.set(r.category, catRow);
  }

  wastedInr = Math.round(wastedInr * 100) / 100;
  wastedKg = Math.round(wastedKg * 100) / 100;
  consumedValueInr = Math.round(consumedValueInr * 100) / 100;

  const categoryBreakdown: BudgetCategoryRow[] = Array.from(catMap.values())
    .map((c) => ({
      category: c.category,
      spendInr: Math.round(c.spendInr * 100) / 100,
      wastedInr: Math.round(c.wastedInr * 100) / 100,
      consumedValueInr: Math.round(c.consumedValueInr * 100) / 100,
      purchaseCount: c.purchaseCount,
      shareOfSpendPct: spendInr > 0 ? Math.round((c.spendInr / spendInr) * 100) : 0,
    }))
    .sort((a, b) => b.spendInr - a.spendInr || b.wastedInr - a.wastedInr);

  const topWasteCostItems: TopWasteCostItem[] = Array.from(wasteItemMap.values())
    .map((item) => {
      let topReason = 'Expired';
      let maxCount = 0;
      for (const [reason, count] of item.reasons.entries()) {
        if (count > maxCount) {
          maxCount = count;
          topReason = reason;
        }
      }
      const roundedInr = Math.round(item.wastedInr * 100) / 100;
      return {
        itemName: item.itemName,
        category: item.category,
        wastedKg: Math.round(item.wastedKg * 100) / 100,
        wastedInr: roundedInr,
        events: item.events,
        shareOfWastePct: wastedInr > 0 ? Math.round((roundedInr / wastedInr) * 100) : 0,
        topReason,
      };
    })
    .sort((a, b) => b.wastedInr - a.wastedInr || b.wastedKg - a.wastedKg)
    .slice(0, 8);

  const remainingInr = Math.round((budgetInr - spendInr) * 100) / 100;
  const utilizationPct = budgetInr > 0 ? Math.round((spendInr / budgetInr) * 1000) / 10 : 0;
  const isCurrentMonth = monthKey === currentMonthKey;
  const daysInMonth = getDaysInMonth(monthKey);
  const daysElapsed = isCurrentMonth ? Math.max(1, new Date().getUTCDate()) : daysInMonth;
  const projectedMonthEndInr = isCurrentMonth
    ? Math.round(((spendInr / daysElapsed) * daysInMonth) * 100) / 100
    : spendInr;

  const status: BudgetInsightsDTO['status'] =
    budgetInr > 0 && spendInr > budgetInr
      ? 'over_budget'
      : budgetInr > 0 && utilizationPct >= 80
        ? 'approaching'
        : 'on_track';

  const prevMonthKey = getPreviousMonthKey(monthKey, 1);
  const prevMonthSpendInr = Math.round((spendByMonth.get(prevMonthKey) ?? 0) * 100) / 100;
  const prevMonthDeltaPct =
    prevMonthSpendInr > 0 ? Math.round(((spendInr - prevMonthSpendInr) / prevMonthSpendInr) * 100) : null;

  const wasteShareOfSpendPct = spendInr > 0 ? Math.round((wastedInr / spendInr) * 1000) / 10 : 0;
  const avgPurchaseInr =
    monthPurchases.length > 0 ? Math.round((spendInr / monthPurchases.length) * 100) / 100 : 0;

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    availableMonths,
    budgetInr,
    spendInr,
    remainingInr,
    utilizationPct,
    projectedMonthEndInr,
    isCurrentMonth,
    daysElapsed,
    daysInMonth,
    status,
    wastedInr,
    wastedKg,
    consumedValueInr,
    wasteShareOfSpendPct,
    avgPurchaseInr,
    purchaseCount: monthPurchases.length,
    prevMonthSpendInr,
    prevMonthDeltaPct,
    categoryBreakdown,
    topWasteCostItems,
    purchases: monthPurchases,
    monthlyHistory,
  };
}

export function csvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Mitigate spreadsheet formula injection (CWE-1236)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

export function formatBudgetCsv(insights: BudgetInsightsDTO): string {
  const lines: string[] = [];
  const pushRow = (cols: Array<string | number | boolean | null | undefined>) => {
    lines.push(cols.map(csvCell).join(','));
  };

  pushRow(['Smart Pantry AI — Monthly Budget & Spending Summary', insights.monthLabel]);
  pushRow([]);
  pushRow(['SUMMARY']);
  pushRow(['Metric', 'Value']);
  pushRow(['Month', insights.monthKey]);
  pushRow(['Monthly Budget (INR)', insights.budgetInr.toFixed(2)]);
  pushRow(['Actual Spend (INR)', insights.spendInr.toFixed(2)]);
  pushRow(['Remaining / Variance (INR)', insights.remainingInr.toFixed(2)]);
  pushRow(['Budget Used (%)', insights.utilizationPct.toFixed(1)]);
  pushRow(['Projected Month-End Spend (INR)', insights.projectedMonthEndInr.toFixed(2)]);
  pushRow(['Waste Cost (INR)', insights.wastedInr.toFixed(2)]);
  pushRow(['Waste Weight (kg)', insights.wastedKg.toFixed(2)]);
  pushRow(['Waste Share of Spend (%)', insights.wasteShareOfSpendPct.toFixed(1)]);
  pushRow(['Consumed Value (INR)', insights.consumedValueInr.toFixed(2)]);
  pushRow(['Purchases Logged', insights.purchaseCount]);
  pushRow([]);

  pushRow(['CATEGORY BREAKDOWN']);
  pushRow(['Category', 'Purchases', 'Spend (INR)', 'Share of Spend (%)', 'Consumed Value (INR)', 'Waste Cost (INR)']);
  for (const row of insights.categoryBreakdown) {
    pushRow([
      row.category,
      row.purchaseCount,
      row.spendInr.toFixed(2),
      row.shareOfSpendPct,
      row.consumedValueInr.toFixed(2),
      row.wastedInr.toFixed(2),
    ]);
  }
  pushRow([]);

  pushRow(['TOP WASTE-COST ITEMS']);
  pushRow(['Item', 'Category', 'Top Reason', 'Events', 'Wasted (kg)', 'Waste Cost (INR)', 'Share of Waste (%)']);
  for (const item of insights.topWasteCostItems) {
    pushRow([
      item.itemName,
      item.category,
      item.topReason,
      item.events,
      item.wastedKg.toFixed(2),
      item.wastedInr.toFixed(2),
      item.shareOfWastePct,
    ]);
  }
  pushRow([]);

  pushRow(['PURCHASES & RECEIPT ITEMS']);
  pushRow(['Purchase Date', 'Item', 'Category', 'Quantity', 'Unit', 'Storage Location', 'Expiry Date', 'Price (INR)']);
  for (const p of insights.purchases) {
    pushRow([
      p.purchaseDate,
      p.name,
      p.category,
      p.quantity,
      p.unit,
      p.storageLocation,
      p.expirationDate,
      p.purchasePriceInr.toFixed(2),
    ]);
  }

  return `${lines.join('\r\n')}\r\n`;
}
