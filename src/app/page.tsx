'use client';

import { useEffect } from 'react';
import { AppShell } from '@/components/AppShell';
import { AuthGate } from '@/components/AuthGate';
import { GatewayHub } from '@/components/GatewayHub';
import { useTradeStore } from '@/store/useTradeStore';

export default function HomePage() {
  const boot = useTradeStore((s) => s.boot);
  const authLoading = useTradeStore((s) => s.authLoading);
  const isAuthenticated = useTradeStore((s) => s.isAuthenticated);
  const gatewayOpen = useTradeStore((s) => s.gatewayOpen);

  useEffect(() => {
    void boot();
  }, [boot]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0E14] text-[#F8FAFC]">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/assets/icons/logo.png"
            alt="TradeSync logo"
            className="h-12 w-12 animate-pulse rounded-xl object-contain"
          />
          <span className="font-mono-num text-xs text-[#94A3B8]">Initializing TradeSync...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthGate />;
  }

  if (gatewayOpen) {
    return <GatewayHub />;
  }

  return <AppShell />;
}
