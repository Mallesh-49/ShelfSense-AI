import type { ExpirationStatus } from '../shared/constants.ts';

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatDateShort(isoDate: string): string {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(y, m - 1, d));
}

export function getStatusLabel(status: ExpirationStatus, daysRemaining: number): string {
  if (status === 'expired') {
    const ago = Math.abs(daysRemaining);
    return `Expired (${ago}d ago)`;
  }
  if (status === 'urgent') {
    if (daysRemaining === 0) return 'Urgent · Today';
    return `Urgent · ${daysRemaining}d left`;
  }
  if (status === 'expiring_soon') {
    return `Expiring soon · ${daysRemaining}d`;
  }
  return `Fresh · ${daysRemaining}d`;
}

export function getStatusTextClass(status: ExpirationStatus): string {
  switch (status) {
    case 'expired':
      return 'text-red-700 font-medium';
    case 'urgent':
      return 'text-red-600 font-medium';
    case 'expiring_soon':
      return 'text-amber-700 font-medium';
    case 'fresh':
    default:
      return 'text-emerald-700 font-medium';
  }
}

export function getTodayInputDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysInputDate(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
