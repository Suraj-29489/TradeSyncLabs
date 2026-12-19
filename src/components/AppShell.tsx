'use client';

import { AnimatePresence, motion } from 'framer-motion';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  BarChart3,
  BookOpen,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  LogOut,
  Menu,
  Search,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { CalendarJournalDrawer } from '@/components/CalendarJournalDrawer';
import { CommandPalette } from '@/components/CommandPalette';
import { ImportModal } from '@/components/ImportModal';
import { AnalyticsView } from '@/components/views/AnalyticsView';
import { DashboardView } from '@/components/views/DashboardView';
import { ReportsView } from '@/components/views/ReportsView';
import { SettingsView } from '@/components/views/SettingsView';
import { TradeLogView } from '@/components/views/TradeLogView';
import { useTradeStore } from '@/store/useTradeStore';
import type { ViewName } from '@/types/trade';

const NAV_ITEMS: Array<{ id: ViewName; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'tradelog', label: 'Trade Log', icon: ListOrdered },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const VIEW_TITLES: Record<ViewName, string> = {
  dashboard: 'Dashboard',
  analytics: 'Analytics Workstation',
  tradelog: 'Trade Log',
  reports: 'Trading Journal Report',
  settings: 'Terminal Settings',
};

export function AppShell() {
  const activeView = useTradeStore((s) => s.activeView);
  const setActiveView = useTradeStore((s) => s.setActiveView);
  const sidebarCollapsed = useTradeStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useTradeStore((s) => s.toggleSidebar);
  const selectedAccount = useTradeStore((s) => s.selectedAccount);
  const setSelectedAccount = useTradeStore((s) => s.setSelectedAccount);
  const dateRange = useTradeStore((s) => s.dateRange);
  const setDateRange = useTradeStore((s) => s.setDateRange);
  const trades = useTradeStore((s) => s.trades);
  const cloudStatus = useTradeStore((s) => s.cloudStatus);
  const user = useTradeStore((s) => s.user);
  const openGatewayHub = useTradeStore((s) => s.openGatewayHub);
  const signOut = useTradeStore((s) => s.signOut);
  const setImportModalOpen = useTradeStore((s) => s.setImportModalOpen);
  const setCommandPaletteOpen = useTradeStore((s) => s.setCommandPaletteOpen);
  const clearAllTrades = useTradeStore((s) => s.clearAllTrades);
  const toast = useTradeStore((s) => s.toast);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const initial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-main)]">
      {/* Top Header */}
      <header className="z-30 flex h-[60px] shrink-0 items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-sidebar)] px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileMenuOpen(!mobileMenuOpen);
              } else {
                toggleSidebar();
              }
            }}
            className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
            aria-label="Toggle Navigation"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="flex cursor-pointer items-center gap-2.5"
          >
            <img
              src="/assets/icons/logo.png"
              alt="TradeSync logo"
              className="h-8 w-8 rounded-lg object-contain"
            />
            <span className="font-display text-sm font-extrabold tracking-wider text-[var(--text-main)]">
              TRADE<span className="text-[var(--accent-primary)]">SYNC</span>
            </span>
          </button>

          {/* All Apps Switcher */}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="ml-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-main)]"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">All Apps</span>
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                sideOffset={6}
                align="start"
                className="z-50 min-w-[210px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-1.5 shadow-xl"
              >
                <DropdownMenu.Item
                  onSelect={openGatewayHub}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-[var(--text-main)] outline-none hover:bg-[var(--bg-card-hover)]"
                >
                  <span>Gateway Hub</span>
                  <span className="text-[10px] text-[var(--text-muted)]">2-Card Launcher</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  asChild
                  className="flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold text-[var(--text-main)] outline-none hover:bg-[var(--bg-card-hover)]"
                >
                  <a
                    href="https://candlebook-rho.vercel.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span className="flex items-center gap-1.5">
                      <BookOpen className="h-3.5 w-3.5 text-[var(--profit)]" />
                      Candlebook ↗
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">Journal</span>
                  </a>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>

          <div className="hidden items-center gap-2 border-l border-[var(--border-color)] pl-3 md:flex">
            <h1 className="font-display text-sm font-bold text-[var(--text-main)]">
              {VIEW_TITLES[activeView]}
            </h1>
            <select
              value={selectedAccount}
              onChange={(e) => setSelectedAccount(e.target.value)}
              aria-label="Account Filter"
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1 text-xs font-semibold text-[var(--text-main)] outline-none"
            >
              <option value="all">All Accounts</option>
              <option value="exness_standard">Exness Account</option>
              <option value="exness_cents">Cents Account</option>
            </select>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="hidden cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-main)] sm:inline-flex"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search</span>
            <kbd className="rounded border border-[var(--border-color)] px-1 font-mono-num text-[10px]">
              ⌘K
            </kbd>
          </button>

          <select
            value={dateRange.mode}
            onChange={(e) => setDateRange({ mode: e.target.value as 'all' | 'last30' | 'custom' })}
            aria-label="Date Range Filter"
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1 text-xs font-semibold text-[var(--text-main)] outline-none"
          >
            <option value="all">All Time</option>
            <option value="last30">Last 30 Days</option>
          </select>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] p-0.5 pr-2.5 transition-colors hover:border-[var(--border-strong)]"
              >
                {user?.picture ? (
                  <img src={user.picture} alt="" className="h-7 w-7 rounded-full object-cover" />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-primary)]/20 text-xs font-bold text-[var(--accent-primary)]">
                    {initial}
                  </span>
                )}
                <span className="hidden max-w-[110px] truncate text-xs font-medium text-[var(--text-main)] lg:inline">
                  {user?.name || 'Trader'}
                </span>
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                sideOffset={6}
                align="end"
                className="z-50 min-w-[200px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-1.5 shadow-xl"
              >
                <div className="border-b border-[var(--border-color)] px-3 py-2">
                  <div className="text-xs font-bold text-[var(--text-main)]">{user?.name || 'Account'}</div>
                  <div className="truncate text-[11px] text-[var(--text-muted)]">{user?.email || 'Local Session'}</div>
                </div>
                <DropdownMenu.Item
                  onSelect={openGatewayHub}
                  className="mt-1 flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-main)] outline-none hover:bg-[var(--bg-card-hover)]"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Gateway Hub</span>
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  onSelect={() => void signOut()}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[var(--loss)] outline-none hover:bg-[var(--loss-bg)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </header>

      {/* Body Layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden md:flex'
          } shrink-0 flex-col justify-between border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] transition-all duration-200 ${
            sidebarCollapsed ? 'w-[72px]' : 'w-[244px]'
          }`}
        >
          <div className="p-3">
            {!sidebarCollapsed && (
              <div className="mb-2 px-2.5 font-mono-num text-[10px] font-bold tracking-[0.12em] text-[var(--text-dim)] uppercase">
                Terminal Workspace
              </div>
            )}
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`relative flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'text-[var(--text-main)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebarActivePill"
                        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                        className="absolute inset-0 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--bg-nav-selected)]"
                      />
                    )}
                    <Icon className="relative z-10 h-4 w-4 shrink-0" />
                    {!sidebarCollapsed && <span className="relative z-10">{item.label}</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          {!sidebarCollapsed && (
            <div className="space-y-2.5 border-t border-[var(--border-color)] p-3">
              <div
                onClick={() => setActiveView('settings')}
                className="cursor-pointer rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3 transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-[var(--profit)]" />
                  <span className="font-mono-num text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                    {cloudStatus.isCloudActive ? 'GOOGLE DRIVE CLOUD' : 'LOCAL LEDGER'}
                  </span>
                </div>
                <div className="mt-1 font-mono-num text-xs font-semibold text-[var(--text-main)]">
                  {trades.length.toLocaleString()} trades stored
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-1.5 text-[11px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-card-hover)]"
                >
                  <Upload className="h-3 w-3" /> Import
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Clear all local trades?')) void clearAllTrades();
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--loss-border)] bg-[var(--loss-bg)] px-2 py-1.5 text-[11px] font-semibold text-[var(--loss)]"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 pt-1 text-[11px] text-[var(--text-dim)]">
                <a
                  href="https://tradesynclabs.vercel.app/privacy-policy"
                  className="hover:text-[var(--text-main)]"
                >
                  Privacy Policy
                </a>
                <span>&bull;</span>
                <a
                  href="https://tradesynclabs.vercel.app/terms-of-service"
                  className="hover:text-[var(--text-main)]"
                >
                  Terms of Service
                </a>
              </div>
            </div>
          )}
        </aside>

        {/* Main Content Viewport with Framer Motion View Transitions */}
        <main className="flex-1 overflow-y-auto p-4 pb-20 sm:p-6 md:pb-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="mx-auto max-w-[1440px]"
            >
              {activeView === 'dashboard' && <DashboardView />}
              {activeView === 'analytics' && <AnalyticsView />}
              {activeView === 'tradelog' && <TradeLogView />}
              {activeView === 'reports' && <ReportsView />}
              {activeView === 'settings' && <SettingsView />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed right-0 bottom-0 left-0 z-30 grid grid-cols-4 border-t border-[var(--border-color)] bg-[var(--bg-sidebar)] md:hidden">
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold ${
                active ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals, Drawers & Toast */}
      <CalendarJournalDrawer />
      <CommandPalette />
      <ImportModal />

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className={`fixed right-5 bottom-16 z-50 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-xl md:bottom-6 ${
              toast.type === 'error'
                ? 'border-[var(--loss-border)] bg-[var(--loss-bg)] text-[var(--loss)]'
                : toast.type === 'success'
                  ? 'border-[var(--profit-border)] bg-[var(--profit-bg)] text-[var(--profit)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-card)] text-[var(--text-main)]'
            }`}
          >
            {toast.message}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
