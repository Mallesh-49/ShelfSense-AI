import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  ChefHat,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Settings,
  ShoppingBasket,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { authFetch } from '../lib/firebase.ts';
import { OfflineIndicator } from './OfflineIndicator.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface NotificationRow {
  id: number;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'urgent' | 'expired';
  isRead: boolean;
  createdAt: string;
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/pantry', label: 'My Pantry', icon: Package },
  { to: '/recipes', label: 'Recipe Studio', icon: ChefHat },
  { to: '/shopping-list', label: 'Shopping List', icon: ShoppingBasket },
  { to: '/waste-tracker', label: 'Waste Tracker', icon: Trash2 },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/budget', label: 'Budget', icon: Wallet },
  { to: '/household', label: 'Household', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const { profile, user, signOutUser } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [checkingAlerts, setCheckingAlerts] = useState(false);

  const loadNotifications = async () => {
    try {
      const res = await authFetch('/api/notifications');
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    }
  };

  useEffect(() => {
    if (user) {
      loadNotifications();
    }
  }, [user, location.pathname]);

  const handleMarkRead = async (id: number) => {
    const res = await authFetch(`/api/notifications/${id}/read`, { method: 'PUT' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  };

  const handleMarkAllRead = async () => {
    const res = await authFetch('/api/notifications/read-all', { method: 'PUT' });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
  };

  const handleRefreshAlerts = async () => {
    try {
      setCheckingAlerts(true);
      await authFetch('/api/notifications/run-check', { method: 'POST' });
      await loadNotifications();
    } finally {
      setCheckingAlerts(false);
    }
  };

  const currentNav = NAV_ITEMS.find((n) => location.pathname.startsWith(n.to));

  return (
    <div className="flex min-h-screen bg-[#F8FAF9] text-slate-900 print:bg-white">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/25 lg:hidden print:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-[#E2E8E5] bg-white transition-transform duration-200 lg:static lg:translate-x-0 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#E2E8E5] px-5">
          <NavLink
            to="/dashboard"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Smart Pantry AI
          </NavLink>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Primary workspace navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[#E2E8E5] p-4">
          <div className="mb-3 min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {profile?.displayName || user?.displayName || 'Household Member'}
            </p>
            <p className="truncate text-xs text-slate-500">
              {profile?.preferredCuisine || 'South Indian'} · {profile?.dietaryPreference || 'Vegetarian'}
            </p>
          </div>
          <div className="mb-2">
            <PWAInstallButton compact />
          </div>
          <button
            type="button"
            onClick={signOutUser}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E2E8E5] bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:px-8 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 min-w-0">
              <span className="hidden sm:inline whitespace-nowrap">Workspace</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="truncate font-semibold text-slate-900">
                {currentNav?.label || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(true);
                loadNotifications();
              }}
              className="relative inline-flex items-center gap-2 rounded-lg border border-[#E2E8E5] bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              aria-label="Open expiration notifications"
            >
              <Bell className="h-4 w-4 text-slate-600" aria-hidden="true" />
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span className="font-mono text-xs font-semibold text-red-700 tabular-nums">
                  ({unreadCount})
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Notification Slide-over Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/25"
            onClick={() => setNotifOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#E2E8E5] bg-white">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Expiration alerts</h2>
                <p className="text-xs text-slate-500">
                  {unreadCount} unread notice{unreadCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRefreshAlerts()}
                  disabled={checkingAlerts}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                  aria-label="Check for new expiration alerts"
                >
                  <RefreshCw className={`h-4 w-4 ${checkingAlerts ? 'animate-spin' : ''}`} />
                </button>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 whitespace-nowrap"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  aria-label="Close alerts"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#E2E8E5]">
              {notifications.length === 0 ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-medium text-slate-700">No expiration alerts</p>
                  <p className="mt-1 text-xs text-slate-500">
                    All tracked pantry items are fresh beyond your alert window.
                  </p>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`px-5 py-4 transition-colors ${n.isRead ? 'bg-white' : 'bg-emerald-50/40'}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-500">
                          {n.severity === 'expired' ? (
                            <span className="text-red-700">Expired</span>
                          ) : n.severity === 'urgent' ? (
                            <span className="text-red-600">Urgent</span>
                          ) : (
                            <span className="text-amber-700">Expiring soon</span>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>{new Date(n.createdAt).toLocaleDateString('en-IN')}</span>
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{n.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{n.message}</p>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
