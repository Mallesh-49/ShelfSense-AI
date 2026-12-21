import { ArrowRight, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ResilientImage } from '../components/ResilientImage.tsx';

const HERO_IMG = '/src/assets/images/hero_indian_kitchen_pantry_1797673054890.jpg';
const PRODUCE_IMG = '/src/assets/images/fresh_indian_produce_1797673056424.jpg';
const PALAK_IMG = '/src/assets/images/recipe_palak_paneer_1797673056779.jpg';
const PULAO_IMG = '/src/assets/images/recipe_veg_pulao_1797673057809.jpg';

const CUISINES = [
  'South Indian',
  'North Indian',
  'Andhra',
  'Telangana',
  'Tamil',
  'Kerala',
  'Bengali',
];

export function LandingPage() {
  const { signIn, signingIn, authError } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAF9] text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8E5] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Smart Pantry AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#cuisines" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Cuisines
            </a>
            <a href="#impact" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Impact
            </a>
          </nav>

          <button
            type="button"
            onClick={signIn}
            disabled={signingIn}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {signingIn ? 'Signing in…' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      <main id="top">
        {authError && (
          <div className="mx-auto mt-4 max-w-[1200px] px-4 sm:px-6">
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {authError}
            </div>
          </div>
        )}

        {/* Hero Section */}
        <section className="mx-auto max-w-[1200px] px-4 pt-12 pb-16 sm:px-6 lg:pt-16">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-sm font-medium text-emerald-700">
                Built for Indian households
              </p>
              <h1
                className="mt-3 text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-slate-900"
                style={{ textWrap: 'balance' }}
              >
                Track groceries, cook expiring items first, waste less every week.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                Smart Pantry AI organizes your vegetables, lentils, dairy, and spices in one
                PostgreSQL-backed workspace. Get regional Indian recipes before ingredients spoil,
                monitor INR grocery savings, and plan smarter weekly shopping lists.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={signIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                >
                  <span>{signingIn ? 'Signing in…' : 'Open your kitchen dashboard'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="#how-it-works"
                  className="rounded-lg border border-[#E2E8E5] bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                >
                  See how it works
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full overflow-hidden rounded-2xl border border-[#E2E8E5] bg-white">
                <ResilientImage
                  src={HERO_IMG}
                  alt="Modern Indian kitchen counter with fresh tomatoes, spinach, onions, potatoes, dal jars, and spice box"
                  fallbackTitle="Modern Indian pantry essentials"
                  className="aspect-[16/10] w-full object-cover lg:h-full lg:aspect-auto"
                />
              </div>
            </div>
          </div>

          {/* 4-column quantified overview strip */}
          <div
            id="impact"
            className="mt-12 grid grid-cols-2 gap-6 border-t border-[#E2E8E5] pt-8 sm:grid-cols-4"
          >
            <div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">10</p>
              <p className="mt-1 text-sm text-slate-600">Indian grocery categories tracked</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">4 Tiers</p>
              <p className="mt-1 text-sm text-slate-600">Fresh, expiring soon, urgent, expired</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">7</p>
              <p className="mt-1 text-sm text-slate-600">Regional Indian cuisines supported</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">INR</p>
              <p className="mt-1 text-sm text-slate-600">Savings and waste cost accounting</p>
            </div>
          </div>
        </section>

        {/* Capabilities Bento Grid */}
        <section id="features" className="border-t border-[#E2E8E5] bg-white py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                Designed around daily Indian cooking
              </h2>
              <p className="mt-3 text-base text-slate-600">
                Every workflow maps directly from your pantry shelf to affordable meals and clear
                household savings.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-[#F8FAF9] md:col-span-2">
                <div className="grid h-full grid-cols-1 md:grid-cols-2">
                  <div className="flex flex-col justify-between p-6">
                    <div>
                      <p className="text-xs font-medium text-emerald-700">01. Inventory & expiration</p>
                      <h3 className="mt-2 text-xl font-semibold text-slate-900">
                        Spot expiring greens, dairy, and produce early
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        Track quantities in kg, grams, litres, bunches, or packets. Automatic
                        expiration tiers highlight what needs cooking today, with deduplicated
                        notification alerts.
                      </p>
                    </div>
                    <p className="mt-6 text-xs text-slate-500">
                      Refrigerator · Pantry Shelf · Vegetable Basket · Spice Rack
                    </p>
                  </div>
                  <div className="min-h-[220px]">
                    <ResilientImage
                      src={PRODUCE_IMG}
                      alt="Organized Indian groceries including tomatoes, spinach, onions, mangoes, bananas, curd, and dal"
                      fallbackTitle="Fresh Indian groceries"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8E5] bg-[#F8FAF9] p-6">
                <div>
                  <p className="text-xs font-medium text-emerald-700">02. Waste & savings ledger</p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-900">
                    Measure food saved in kilograms and rupees
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Log consumed or wasted portions without double counting. See monthly waste
                    trends, top wasted ingredients, and category spending directly from PostgreSQL.
                  </p>
                </div>
                <p className="mt-6 font-mono text-xs text-slate-500 tabular-nums">
                  Waste % · INR Saved · Monthly Goals
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8E5] bg-[#F8FAF9] p-6">
                <div>
                  <p className="text-xs font-medium text-emerald-700">03. Smart shopping list</p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-900">
                    Avoid duplicate buys before leaving home
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Add missing recipe ingredients in one click or ask AI to suggest weekly staples
                    while flagging items already stocked in your kitchen.
                  </p>
                </div>
                <p className="mt-6 text-xs text-slate-500">
                  Duplicate detection · Estimated INR cost
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#E2E8E5] bg-[#F8FAF9] md:col-span-2">
                <div className="grid h-full grid-cols-1 md:grid-cols-2">
                  <div className="min-h-[220px]">
                    <ResilientImage
                      src={PALAK_IMG}
                      alt="Palak Paneer curry with basmati jeera rice"
                      fallbackTitle="Palak Paneer & Jeera Rice"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-col justify-between p-6">
                    <div>
                      <p className="text-xs font-medium text-emerald-700">04. AI Recipe Studio</p>
                      <h3 className="mt-2 text-xl font-semibold text-slate-900">
                        Cook tonight from what expires first
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        Gemini generates structured Indian recipes tuned to your cuisine, budget,
                        and prep time — with a built-in rule-based fallback. Pantry stock is only
                        deducted when you confirm you cooked the dish.
                      </p>
                    </div>
                    <p className="mt-6 text-xs text-slate-500">
                      Substitutions · Step-by-step instructions · Cost estimate
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                How Smart Pantry AI works
              </h2>
              <p className="mt-3 text-base text-slate-600">
                A simple weekly rhythm keeps your fridge clear and grocery bills predictable.
              </p>
              <div className="mt-8 overflow-hidden rounded-xl border border-[#E2E8E5] bg-white">
                <ResilientImage
                  src={PULAO_IMG}
                  alt="One-pot Indian vegetable pulao served with cucumber raita"
                  fallbackTitle="One-pot Vegetable Pulao"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            </div>

            <div className="flex flex-col justify-center divide-y divide-[#E2E8E5] lg:col-span-7">
              {[
                {
                  step: '01. Stock your pantry',
                  detail:
                    'Add groceries manually or type a natural sentence like "Bought 2 kg onions for ₹90 and 1 litre milk". Starter Indian sample items are loaded automatically on your first sign-in so you can explore right away.',
                },
                {
                  step: '02. Catch upcoming expirations',
                  detail:
                    'Items are grouped automatically into Fresh (over 7 days), Expiring Soon (3–7 days), Urgent (1–2 days), and Expired. Unique expiration alerts notify you once per event without spam.',
                },
                {
                  step: '03. Generate affordable regional meals',
                  detail:
                    'Open Recipe Studio to cook Aloo Palak, Andhra Tomato Dal, Vegetable Pulao, or custom Gemini dishes that prioritize items expiring soon.',
                },
                {
                  step: '04. Confirm usage and earn badges',
                  detail:
                    'Confirm meals cooked or log wasted items to keep inventory accurate, track INR saved, and unlock Waste Warrior, Smart Shopper, and Zero Waste Week achievements.',
                },
              ].map((item) => (
                <div key={item.step} className="py-6 first:pt-0 last:pb-0">
                  <h3 className="text-lg font-semibold text-slate-900">{item.step}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Regional Cuisines */}
        <section id="cuisines" className="border-t border-[#E2E8E5] bg-white py-16">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-xl">
                <h2 className="text-3xl font-bold tracking-tight text-slate-900">
                  Regional Indian cuisine preferences
                </h2>
                <p className="mt-3 text-base text-slate-600">
                  Choose your household cuisine and dietary style once in Settings. Recipes, smart
                  shopping staples, and substitution ideas adapt automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={signIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap self-start md:self-auto"
              >
                <span>{signingIn ? 'Signing in…' : 'Start tracking for free'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-4 border-t border-[#E2E8E5] pt-8 sm:grid-cols-2 lg:grid-cols-4">
              {CUISINES.map((cuisine) => (
                <div key={cuisine} className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                  <Check className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>{cuisine}</span>
                </div>
              ))}
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                <Check className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Veg, Jain &amp; Non-Veg</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E2E8E5] bg-[#F8FAF9] py-8">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p className="font-medium text-slate-700">Smart Pantry AI</p>
          <p>Intelligent food inventory &amp; waste reduction for Indian households</p>
        </div>
      </footer>
    </div>
  );
}
