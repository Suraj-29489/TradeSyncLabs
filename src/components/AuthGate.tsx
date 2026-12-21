'use client';

import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { useTradeStore } from '@/store/useTradeStore';

export function AuthGate() {
  const signInWithGoogle = useTradeStore((s) => s.signInWithGoogle);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B0E14] px-4 py-12 text-[#F8FAFC]">
      {/* Subtle Obsidian Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(55% 45% at 50% 0%, rgba(59, 130, 246, 0.14) 0%, transparent 70%), radial-gradient(40% 35% at 85% 90%, rgba(16, 185, 129, 0.08) 0%, transparent 70%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[420px] rounded-2xl border border-[#1F2937] bg-[#131922] p-8 shadow-2xl"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#1F2937] bg-[#0B0E14] p-1 shadow-lg">
            <img
              src="/assets/icons/logo.png"
              alt="TradeSync Labs logo"
              className="h-12 w-12 rounded-xl object-contain"
            />
          </div>
          <span className="mb-1 font-mono-num text-[11px] font-semibold tracking-[0.14em] text-[#60A5FA] uppercase">
            TradeSync Labs
          </span>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#F8FAFC]">
            Welcome to TradeSync
          </h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            Sign in once to access TradeSync &amp; Candlebook.
          </p>
        </div>

        <button
          type="button"
          onClick={signInWithGoogle}
          className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-[#334155] bg-[#1A2332] px-4 py-3 text-sm font-semibold text-[#F8FAFC] transition-all hover:border-[#3B82F6] hover:bg-[#1E293B] active:scale-[0.99]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#1F2937] bg-[#0B0E14]/70 p-3.5 text-xs leading-relaxed text-[#94A3B8]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
          <p>
            Your journal syncs privately inside your own Google Drive (
            <code className="rounded bg-[#1A2332] px-1 py-0.5 text-[11px] text-[#E2E8F0]">
              My Drive / TradeSync Labs
            </code>
            ) via <code className="text-[11px]">drive.file</code> scope.
          </p>
        </div>

        <div className="mt-6 flex items-center justify-center gap-3 text-xs text-[#64748B]">
          <a
            href="https://tradesynclabs.vercel.app/privacy-policy"
            className="transition-colors hover:text-[#F8FAFC]"
          >
            Privacy Policy
          </a>
          <span aria-hidden="true">&bull;</span>
          <a
            href="https://tradesynclabs.vercel.app/terms-of-service"
            className="transition-colors hover:text-[#F8FAFC]"
          >
            Terms of Service
          </a>
        </div>
      </motion.div>
    </div>
  );
}
