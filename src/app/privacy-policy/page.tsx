import type { Metadata } from 'next';
import { LegalPageShell } from '@/components/LegalPageShell';

export const metadata: Metadata = {
  title: 'Privacy Policy — TradeSync',
  description:
    "Read TradeSync's Privacy Policy detailing Google OAuth 2.0 authentication, drive.file Google Drive synchronization, browser storage, security controls, and user rights.",
};

const SECTIONS = [
  { id: 'section-1', label: '1. Information We Collect & Process' },
  { id: 'section-2', label: '2. Google Sign-In & OAuth 2.0' },
  { id: 'section-3', label: '3. Google Drive Integration' },
  { id: 'section-4', label: '4. Google API Scopes & Limited Use' },
  { id: 'section-5', label: '5. Browser Storage & Cloud Sync' },
  { id: 'section-6', label: '6. Security & Access Controls' },
  { id: 'section-7', label: '7. Retention & Deletion' },
  { id: 'section-8', label: '8. Contact Information' },
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      eyebrow="PUBLIC LEGAL NOTICE • PRIVACY POLICY"
      title="TradeSync Privacy Policy"
      subtitle="This Privacy Policy explains transparently what information TradeSync collects, how Google Sign-In, Google Drive (drive.file), and local browser storage operate in practice, and how you control or revoke access."
      sections={SECTIONS}
    >
      <section id="section-1" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">1. Information We Collect and Process</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          TradeSync (operated by <strong>TSL (TradeSync Labs)</strong>) is a personal trading journal and
          performance analytics dashboard. Unlike traditional cloud SaaS platforms, TradeSync does not
          operate a central user trade database—your trading records live in your browser&apos;s storage
          and, when you connect Google Sign-In, in your own Google Drive.
        </p>
      </section>

      <section id="section-2" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">2. Google Sign-In and OAuth 2.0 Authentication</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          Signing in initiates a server-side OAuth 2.0 Authorization Code flow with PKCE (S256) via{' '}
          <code>/api/auth/google</code> and <code>/api/auth/callback</code>. OAuth access and refresh
          tokens remain strictly on the server inside encrypted <code>HttpOnly</code> session cookies
          (<code>tf_sess</code>) and are never exposed to browser JavaScript or localStorage.
        </p>
      </section>

      <section id="section-3" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">3. Google Drive Integration</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          When authenticated, TradeSync stores your ledger JSON files, backups, and exports strictly
          inside your own Google Drive under <code>My Drive / TradeFourge /</code> (User Data, Backups,
          Exports).
        </p>
      </section>

      <section id="section-4" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">4. Google API Permissions and OAuth Scopes</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[var(--text-muted)]">
          <li><code>openid</code> — Verifies identity via OpenID Connect subject ID.</li>
          <li><code>email</code> — Displays your connected email address in your account menu.</li>
          <li><code>profile</code> — Displays your name and avatar in the header and Settings.</li>
          <li>
            <code>https://www.googleapis.com/auth/drive.file</code> — Grants per-file access only to
            folders and JSON files created or opened by TradeSync inside <code>My Drive / TradeFourge</code>.
          </li>
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-[var(--text-muted)]">
          TradeSync&apos;s use and transfer of information received from Google APIs adheres to the Google API
          Services User Data Policy, including the Limited Use requirements.
        </p>
      </section>

      <section id="section-5" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">5. Browser Storage and Cloud Sync</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          Journal data, UI preferences (theme, currency, starting capital), and day reflection notes are
          cached locally under account-isolated keys in <code>localStorage</code>.
        </p>
      </section>

      <section id="section-6" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">6. Security and Access Controls</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          Session cookies are encrypted with AES-256-GCM using a server-side <code>SESSION_SECRET</code>{' '}
          with <code>HttpOnly</code>, <code>SameSite=Lax</code>, and <code>Secure</code> flags over HTTPS.
        </p>
      </section>

      <section id="section-7" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">7. Data Retention, Backups, and Deletion</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          You can clear all locally stored trades anytime from the sidebar or Settings (&ldquo;Purge Data&rdquo;),
          and revoke Google Drive access anytime via Sign Out or Google Account permissions.
        </p>
      </section>

      <section id="section-8" className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
        <h2 className="font-display text-lg font-bold">8. Contact Information</h2>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Application: <strong>TradeSync</strong> &bull; Operator: <strong>TSL (TradeSync Labs)</strong>
        </p>
      </section>
    </LegalPageShell>
  );
}
