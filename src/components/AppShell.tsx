'use client';

import { AnimatePresence, motion } from 'framer-motion';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import {
  BarChart3,
  Check,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  LogOut,
  Menu,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CalendarJournalDrawer } from '@/components/CalendarJournalDrawer';
import { CommandPalette } from '@/components/CommandPalette';
import { ImportModal } from '@/components/ImportModal';
import { AnalyticsView } from '@/components/views/AnalyticsView';
import { DashboardView } from '@/components/views/DashboardView';
import { ParrotAIView } from '@/components/views/ParrotAIView';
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
  { id: 'parrot', label: 'Parrot AI', icon: Sparkles },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const VIEW_TITLES: Record<ViewName, string> = {
  dashboard: 'Dashboard',
  analytics: 'Analytics Workstation',
  tradelog: 'Trade Log',
  reports: 'Trading Journal Report',
  parrot: 'Parrot AI',
  settings: 'Terminal Settings',
};

export function AppShell() {
  const activeView = useTradeStore((s) => s.activeView);
  const setActiveView = useTradeStore((s) => s.setActiveView);
  const sidebarCollapsed = useTradeStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useTradeStore((s) => s.toggleSidebar);
  const accounts = useTradeStore((s) => s.accounts);
  const selectedAccountIds = useTradeStore((s) => s.selectedAccountIds);
  const toggleAccountFilter = useTradeStore((s) => s.toggleAccountFilter);
  const setSelectedAccountIds = useTradeStore((s) => s.setSelectedAccountIds);
  const dateRange = useTradeStore((s) => s.dateRange);
  const setDateRange = useTradeStore((s) => s.setDateRange);
  const trades = useTradeStore((s) => s.trades);
  const cloudStatus = useTradeStore((s) => s.cloudStatus);
  const user = useTradeStore((s) => s.user);
  const openGatewayHub = useTradeStore((s) => s.openGatewayHub);
  const signOut = useTradeStore((s) => s.signOut);
  const setImportModalOpen = useTradeStore((s) => s.setImportModalOpen);
  const setPendingImportFile = useTradeStore((s) => s.setPendingImportFile);
  const showToast = useTradeStore((s) => s.showToast);
  const setCommandPaletteOpen = useTradeStore((s) => s.setCommandPaletteOpen);
  const clearAllTrades = useTradeStore((s) => s.clearAllTrades);
  const toast = useTradeStore((s) => s.toast);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalDragOver, setGlobalDragOver] = useState(false);
  const dragDepthRef = useRef(0);

  // Global drag-and-drop CSV / XLSX / JSON import anywhere on the app
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types || []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current += 1;
      setGlobalDragOver(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setGlobalDragOver(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepthRef.current = 0;
      setGlobalDragOver(false);

      const files = Array.from(e.dataTransfer?.files || []);
      const valid = files.find((f) =>
        /\.(csv|xlsx|xls|json)$/i.test(f.name)
      );
      if (!valid) {
        showToast('Please drop a .csv, .xlsx, .xls, or .json trade file.', 'error');
        return;
      }
      setPendingImportFile(valid);
      setImportModalOpen(true);
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [setPendingImportFile, setImportModalOpen, showToast]);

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

          <div className="hidden items-center gap-2 border-l border-[var(--border-color)] pl-3 md:flex">
            <h1 className="font-display text-sm font-bold text-[var(--text-main)]">
              {VIEW_TITLES[activeView]}
            </h1>
            <Popover.Root>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  aria-label="Account Filter"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1 text-xs font-semibold text-[var(--text-main)] transition-colors hover:border-[var(--border-strong)]"
                >
                  <span>
                    {selectedAccountIds.length === 0
                      ? 'All Accounts'
                      : selectedAccountIds.length === 1
                        ? accounts.find((a) => a.id === selectedAccountIds[0])?.name || '1 Account'
                        : `${selectedAccountIds.length} Accounts`}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  sideOffset={6}
                  align="start"
                  className="z-50 min-w-[230px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-1.5 shadow-2xl"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedAccountIds([])}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition-colors hover:bg-[var(--bg-card-hover)] ${
                      selectedAccountIds.length === 0 ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    <span>All Accounts</span>
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        selectedAccountIds.length === 0
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {selectedAccountIds.length === 0 && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                  <div className="my-1 border-t border-[var(--border-subtle)]" />
                  <div className="max-h-56 space-y-0.5 overflow-y-auto">
                    {accounts.map((acc) => {
                      const checked = selectedAccountIds.length === 0 || selectedAccountIds.includes(acc.id);
                      return (
                        <div
                          key={acc.id}
                          className="group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-main)] transition-colors hover:bg-[var(--bg-card-hover)]"
                        >
                          <button
                            type="button"
                            onClick={() => toggleAccountFilter(acc.id)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
                          >
                            <div className="min-w-0 flex-1 truncate">
                              <span>{acc.name}</span>{' '}
                              <span className="text-[10px] text-[var(--text-dim)]">({acc.broker})</span>
                            </div>
                            <span
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                checked
                                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                                  : 'border-[var(--border-strong)]'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedAccountIds([acc.id])}
                            className="hidden cursor-pointer rounded border border-[var(--border-color)] px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-[var(--text-muted)] uppercase hover:border-[var(--accent-primary)] hover:text-[var(--text-main)] group-hover:inline-flex"
                          >
                            Only
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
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
            sidebarCollapsed ? 'w-[68px]' : 'w-[240px]'
          }`}
        >
          <div className="px-3 py-4">
            {!sidebarCollapsed && (
              <div className="mb-2.5 px-2.5 font-mono-num text-[10px] font-bold tracking-[0.12em] text-[var(--text-dim)] uppercase">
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
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`relative flex w-full cursor-pointer items-center rounded-lg text-[13px] font-semibold transition-colors ${
                      sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5'
                    } ${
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
                    {!sidebarCollapsed && <span className="relative z-10 leading-none">{item.label}</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2 border-t border-[var(--border-color)] px-2 py-3">
              <button
                type="button"
                title={cloudStatus.isCloudActive ? 'Google Drive Cloud' : 'Local Ledger'}
                onClick={() => setActiveView('settings')}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-strong)]"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--profit)]" />
              </button>
              <button
                type="button"
                title="Import CSV"
                onClick={() => setImportModalOpen(true)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-main)] hover:bg-[var(--bg-card-hover)]"
              >
                <Upload className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 border-t border-[var(--border-color)] p-3">
              <button
                type="button"
                onClick={() => setActiveView('settings')}
                className="w-full cursor-pointer rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-left transition-colors hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--profit)]" />
                    <span className="font-mono-num text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                      {cloudStatus.isCloudActive ? 'GOOGLE DRIVE CLOUD' : 'LOCAL LEDGER'}
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 pl-4 font-mono-num text-xs font-semibold text-[var(--text-main)]">
                  {trades.length.toLocaleString()} trades stored
                </div>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 py-2 text-[11px] font-semibold text-[var(--text-main)] transition-colors hover:bg-[var(--bg-card-hover)]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>Import</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Clear all local trades?')) void clearAllTrades();
                  }}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--loss-border)] bg-[var(--loss-bg)] px-2.5 py-2 text-[11px] font-semibold text-[var(--loss)] transition-colors hover:opacity-90"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Clear</span>
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 pt-0.5 text-[11px] text-[var(--text-dim)]">
                <a
                  href="https://tradesynclabs.vercel.app/privacy-policy"
                  className="transition-colors hover:text-[var(--text-main)]"
                >
                  Privacy Policy
                </a>
                <span aria-hidden="true">&bull;</span>
                <a
                  href="https://tradesynclabs.vercel.app/terms-of-service"
                  className="transition-colors hover:text-[var(--text-main)]"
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
              {activeView === 'parrot' && <ParrotAIView />}
              {activeView === 'settings' && <SettingsView />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="fixed right-0 bottom-0 left-0 z-30 grid grid-cols-5 border-t border-[var(--border-color)] bg-[var(--bg-sidebar)] md:hidden">
        {NAV_ITEMS.slice(0, 5).map((item) => {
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

      {/* Full-Screen Drag & Drop CSV Overlay */}
      <AnimatePresence>
        {globalDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-[9998] flex items-center justify-center bg-[#0B0E14]/80 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--accent-primary)] bg-[var(--bg-card)] px-10 py-8 text-center shadow-2xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-nav-selected)] text-[var(--accent-primary)]">
                <Upload className="h-7 w-7" />
              </div>
              <div className="font-display text-lg font-bold text-[var(--text-main)]">
                Drop CSV file to import trades
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                You&apos;ll confirm the target account right after dropping
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className={`pointer-events-none fixed right-5 bottom-24 z-[9995] rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-xl md:bottom-24 ${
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
