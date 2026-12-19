import type { Metadata } from 'next';
import { LegalPageShell } from '@/components/LegalPageShell';

export const metadata: Metadata = {
  title: 'Terms of Service — TradeSync',
  description:
    "Read TradeSync's Terms of Service covering account security, acceptable use, broker data imports, Google Drive integration, financial disclaimer, and trading risk disclosure.",
};

const SECTIONS = [
  { id: 'section-1', label: '1. Acceptance of Terms' },
  { id: 'section-2', label: '2. Description of TradeSync' },
  { id: 'section-3', label: '3. Financial Disclaimer' },
  { id: 'section-4', label: '4. Trading Risk Disclosure' },
  { id: 'section-5', label: '5. Data Accuracy & Ownership' },
  { id: 'section-6', label: '6. Limitation of Liability' },
  { id: 'section-7', label: '7. Contact Information' },
];

export default function TermsOfServicePage() {
  return (
    <LegalPageShell
      eyebrow="PUBLIC LEGAL NOTICE • TERMS OF SERVICE"
      title="TradeSync Terms of Service"
      subtitle="Please read these Terms of Service carefully before using TradeSync. They govern access to the trading journal, analytics engine, and Google Drive cloud synchronization."
      sections={SECTIONS}
    >
      <section id="section-1" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">1. Acceptance of Terms</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          By accessing or using TradeSync (operated by <strong>TSL (TradeSync Labs)</strong>), you agree
          to be bound by these Terms of Service and our Privacy Policy.
        </p>
      </section>

      <section id="section-2" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">2. Description of TradeSync</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          TradeSync is a personal trading journal, portfolio telemetry, CSV/MT5 statement importer, and
          optional Google Drive sync workspace.
        </p>
      </section>

      <section id="section-3" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">3. Financial Disclaimer</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          TradeSync is strictly a personal trading journal and performance analytics software tool. Nothing
          displayed within dashboards, reports, calendars, or charts constitutes financial, investment,
          legal, or tax advice.
        </p>
      </section>

      <section id="section-4" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">4. Trading Risk Disclosure</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          Trading leveraged forex, CFDs, futures, options, equities, commodities, and cryptocurrencies
          carries substantial risk of financial loss. Past performance tracked in your journal does not
          predict future results.
        </p>
      </section>

      <section id="section-5" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">5. Data Accuracy and Ownership</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          You retain full ownership over all trade histories, reflections, and backups. Always cross-check
          imported broker statements against official broker records.
        </p>
      </section>

      <section id="section-6" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">6. Limitation of Liability</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          TradeSync is provided strictly &ldquo;AS IS&rdquo; and &ldquo;AS AVAILABLE&rdquo; without warranties
          of any kind. TSL (TradeSync Labs) shall not be liable for any trading losses, data loss, or
          service interruptions.
        </p>
      </section>

      <section id="section-7" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">7. Contact Information</h2>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Application: <strong>TradeSync</strong> &bull; Operator: <strong>TSL (TradeSync Labs)</strong>
        </p>
      </section>
    </LegalPageShell>
  );
}
