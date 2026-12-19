'use client';

import { motion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, BookOpen, LogOut } from 'lucide-react';
import { useTradeStore } from '@/store/useTradeStore';

export function GatewayHub() {
  const user = useTradeStore((s) => s.user);
  const trades = useTradeStore((s) => s.trades);
  const enterTradeSync = useTradeStore((s) => s.enterTradeSync);
  const signOut = useTradeStore((s) => s.signOut);

  const firstName = user?.name ? user.name.trim().split(/\s+/)[0] : '';
  const initial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="relative flex min-h-screen flex-col bg-[#0B0E14] text-[#F8FAFC]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(60% 45% at 50% 0%, rgba(59, 130, 246, 0.12) 0%, transparent 70%), radial-gradient(45% 40% at 85% 85%, rgba(16, 185, 129, 0.07) 0%, transparent 70%)',
        }}
      />

      {/* Topbar */}
      <header className="relative z-10 mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <img
            src="/assets/icons/logo.png"
            alt="TradeSync Labs logo"
            className="h-7 w-7 rounded-lg object-contain"
          />
          <span className="font-display text-sm font-bold tracking-wide text-[#F8FAFC]">
            TradeSync Labs
          </span>
          <span className="rounded-full border border-[#1F2937] bg-[#131922] px-2.5 py-0.5 font-mono-num text-[10px] font-semibold tracking-wider text-[#94A3B8] uppercase">
            Workspace Hub
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-[#1F2937] bg-[#131922] py-1 pr-3 pl-1.5">
            {user?.picture ? (
              <img src={user.picture} alt="" className="h-6 w-6 rounded-full object-cover" />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-500/20 text-xs font-bold text-[#60A5FA]">
                {initial}
              </span>
            )}
            <span className="hidden max-w-[190px] truncate text-xs text-[#CBD5E1] sm:inline">
              {user?.email || 'Signed in'}
            </span>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#1F2937] bg-transparent px-3 py-1.5 text-xs font-semibold text-[#94A3B8] transition-colors hover:border-[#334155] hover:bg-[#131922] hover:text-[#F8FAFC]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Center 2-Card Launcher */}
      <main className="relative z-10 mx-auto flex w-full max-w-[880px] flex-1 flex-col justify-center px-6 pt-4 pb-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="mb-9 text-center"
        >
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
            {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
          </h1>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Select an app to launch from your TradeSync Labs account.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Card 1: TradeSync */}
          <motion.button
            type="button"
            onClick={enterTradeSync}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.99 }}
            className="group flex cursor-pointer flex-col justify-between gap-6 rounded-2xl border border-[#1F2937] bg-[#131922] p-6 text-left shadow-xl transition-colors hover:border-blue-500/50 hover:bg-[#171F2B]"
          >
            <div>
              <div className="flex items-start justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#1F2937] bg-[#0B0E14] p-1">
                  <img
                    src="/assets/icons/logo.png"
                    alt="TradeSync logo"
                    className="h-10 w-10 rounded-lg object-contain"
                  />
                </div>
                <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 font-mono-num text-[10px] font-bold tracking-wider text-[#60A5FA] uppercase">
                  Terminal
                </span>
              </div>
              <h2 className="mt-5 font-display text-xl font-bold text-[#F8FAFC]">TradeSync</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
                Analytics, Trade Log, Reports &amp; Performance Telemetry
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-[#1F2937] pt-4">
              <span className="font-mono-num text-xs text-[#10B981]">
                {trades.length > 0
                  ? `${trades.length.toLocaleString()} trade${trades.length === 1 ? '' : 's'} synced`
                  : 'Ready'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F8FAFC] transition-transform group-hover:translate-x-0.5">
                <span>Open TradeSync</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#3B82F6]" />
              </span>
            </div>
          </motion.button>

          {/* Card 2: Candlebook */}
          <motion.a
            href="https://candlebook-rho.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.1 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.99 }}
            className="group flex cursor-pointer flex-col justify-between gap-6 rounded-2xl border border-[#1F2937] bg-[#131922] p-6 text-left shadow-xl transition-colors hover:border-emerald-500/50 hover:bg-[#171F2B]"
          >
            <div>
              <div className="flex items-start justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[#10B981]">
                  <BookOpen className="h-6 w-6" />
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono-num text-[10px] font-bold tracking-wider text-[#34D399] uppercase">
                  Journal
                </span>
              </div>
              <h2 className="mt-5 font-display text-xl font-bold text-[#F8FAFC]">Candlebook</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
                Quiet pages for deliberate reflection &amp; daily trading journal
              </p>
            </div>
            <div className="flex items-center justify-between border-t border-[#1F2937] pt-4">
              <span className="font-mono-num text-xs text-[#94A3B8]">
                candlebook-rho.vercel.app
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F8FAFC] transition-transform group-hover:translate-x-0.5">
                <span>Open Candlebook</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-[#10B981]" />
              </span>
            </div>
          </motion.a>
        </div>
      </main>

      <footer className="relative z-10 py-5 text-center text-xs text-[#64748B]">
        <span>TradeSync Labs</span>
        <span className="mx-2">&bull;</span>
        <a
          href="https://tradesynclabs.vercel.app/privacy-policy"
          className="transition-colors hover:text-[#F8FAFC]"
        >
          Privacy Policy
        </a>
        <span className="mx-2">&bull;</span>
        <a
          href="https://tradesynclabs.vercel.app/terms-of-service"
          className="transition-colors hover:text-[#F8FAFC]"
        >
          Terms of Service
        </a>
      </footer>
    </div>
  );
}
