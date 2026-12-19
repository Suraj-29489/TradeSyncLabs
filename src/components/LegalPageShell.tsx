'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { loadThemePreference, saveThemePreference } from '@/lib/storage';
import type { ThemeId } from '@/types/trade';

const THEMES: Array<{ id: ThemeId; label: string }> = [
  { id: 'classic', label: 'Obsidian' },
  { id: 'midnight', label: 'Midnight' },
  { id: 'light', label: 'Light' },
  { id: 'teddy', label: 'Teddy' },
];

export function LegalPageShell({
  eyebrow,
  title,
  subtitle,
  sections,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  sections: Array<{ id: string; label: string }>;
  children: React.ReactNode;
}) {
  const [theme, setTheme] = useState<ThemeId>('classic');

  useEffect(() => {
    const t = loadThemePreference();
    setTheme(t);
    document.documentElement.setAttribute('data-theme', t);
  }, []);

  const handleTheme = (next: ThemeId) => {
    setTheme(next);
    saveThemePreference(next);
    document.documentElement.setAttribute('data-theme', next);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-main)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--bg-sidebar)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <img
              src="/assets/icons/logo.png"
              alt="TradeSync logo"
              className="h-8 w-8 rounded-lg object-contain"
            />
            <span className="font-display text-sm font-extrabold tracking-wider">
              TRADE<span className="text-[var(--accent-primary)]">SYNC</span>
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-lowest)] p-0.5 text-xs">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTheme(t.id)}
                  className={`cursor-pointer rounded px-2.5 py-1 font-semibold transition-colors ${
                    theme === t.id
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-main)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bg-card-hover)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to TradeSync</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10">
        <div className="mb-8 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 sm:p-8">
          <div className="font-mono-num text-[11px] font-bold tracking-[0.14em] text-[var(--accent-primary)] uppercase">
            {eyebrow}
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">{title}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--text-muted)]">{subtitle}</p>
          <div className="mt-4 flex flex-wrap gap-4 border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--text-muted)]">
            <span>
              Last Updated: <strong className="text-[var(--text-main)]">December 19, 2026</strong>
            </span>
            <span>
              Effective Date: <strong className="text-[var(--text-main)]">December 19, 2026</strong>
            </span>
            <span>
              Operator: <strong className="text-[var(--text-main)]">TSL (TradeSync Labs)</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          <aside className="hidden lg:block">
            <div className="sticky top-20 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
              <div className="mb-3 font-display text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
                On This Page
              </div>
              <ul className="space-y-1.5 text-xs">
                {sections.map((s) => (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className="block rounded px-2 py-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-main)]"
                    >
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <article className="space-y-6 lg:col-span-3">{children}</article>
        </div>
      </main>

      <footer className="border-t border-[var(--border-color)] py-6 text-center text-xs text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center justify-center gap-4">
          <span>TradeSync by TSL (TradeSync Labs)</span>
          <a href="https://tradesynclabs.vercel.app/privacy-policy" className="hover:text-[var(--text-main)]">
            Privacy Policy
          </a>
          <a href="https://tradesynclabs.vercel.app/terms-of-service" className="hover:text-[var(--text-main)]">
            Terms of Service
          </a>
        </div>
      </footer>
    </div>
  );
}
