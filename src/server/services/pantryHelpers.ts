import type { ExpirationStatus } from '../../shared/constants.ts';

export function getTodayIso(): string {
  const now = new Date();
  return formatIsoDate(now);
}

export function formatIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(baseDate: string, days: number): string {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatIsoDate(dt);
}

export function getDaysRemaining(expirationDate: string, referenceDate?: string): number {
  const ref = referenceDate ?? getTodayIso();
  const [ry, rm, rd] = ref.split('-').map(Number);
  const [ey, em, ed] = expirationDate.split('-').map(Number);
  const refMs = Date.UTC(ry, (rm || 1) - 1, rd || 1);
  const expMs = Date.UTC(ey, (em || 1) - 1, ed || 1);
  return Math.round((expMs - refMs) / (1000 * 60 * 60 * 24));
}

export function getExpirationStatus(daysRemaining: number): ExpirationStatus {
  if (daysRemaining < 0) return 'expired';
  if (daysRemaining <= 2) return 'urgent';
  if (daysRemaining <= 7) return 'expiring_soon';
  return 'fresh';
}

export function convertToKgEquivalent(quantity: number, unit: string): number {
  const normalized = unit.trim().toLowerCase();
  switch (normalized) {
    case 'kg':
    case 'kilogram':
    case 'kilograms':
    case 'litres':
    case 'litre':
    case 'l':
      return Number(quantity.toFixed(3));
    case 'grams':
    case 'gram':
    case 'g':
    case 'ml':
      return Number((quantity / 1000).toFixed(3));
    case 'pieces':
    case 'piece':
    case 'pcs':
      return Number((quantity * 0.12).toFixed(3));
    case 'bunches':
    case 'bunch':
      return Number((quantity * 0.25).toFixed(3));
    case 'packets':
    case 'packet':
    default:
      return Number((quantity * 0.35).toFixed(3));
  }
}

export function formatInr(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function safeNumber(val: string | number | null | undefined, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : fallback;
}
