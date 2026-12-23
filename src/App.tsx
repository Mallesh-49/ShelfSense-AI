import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AppLayout } from './components/AppLayout.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { PantryPage } from './pages/PantryPage.tsx';
import { RecipeStudioPage } from './pages/RecipeStudioPage.tsx';
import { ShoppingListPage } from './pages/ShoppingListPage.tsx';
import { WasteTrackerPage } from './pages/WasteTrackerPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { BudgetPage } from './pages/BudgetPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { HouseholdPage } from './pages/HouseholdPage.tsx';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAF9]">
        <div className="text-center">
          <p className="text-lg font-semibold text-slate-900">Smart Pantry AI</p>
          <p className="mt-1 text-xs text-slate-500">Loading your kitchen workspace…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <AppLayout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/pantry" element={<PantryPage />} />
        <Route path="/recipes" element={<RecipeStudioPage />} />
        <Route path="/shopping-list" element={<ShoppingListPage />} />
        <Route path="/waste-tracker" element={<WasteTrackerPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/budget" element={<BudgetPage />} />
        <Route path="/household" element={<HouseholdPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AppLayout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
