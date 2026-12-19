import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Manrope, Space_Grotesk } from 'next/font/google';
import './globals.css';

const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-display' });
const manrope = Manrope({ subsets: ['latin'], variable: '--font-sans' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'TradeSync — Trading Journal & Performance Analytics',
  description: 'Professional trading journal, performance telemetry, and cloud synchronization by TradeSync Labs.',
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/assets/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/assets/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'TradeSync — Trading Journal & Performance Analytics',
    description: 'Professional trading journal and performance analytics by TradeSync Labs.',
    images: ['/assets/icons/logo.png'],
  },
};

export const viewport: Viewport = {
  themeColor: '#0B0E14',
  width: 'device-width',
  initialScale: 1,
};

const PRE_PAINT_THEME_SCRIPT = `
(function () {
  var VALID = { classic: '#0B0E14', midnight: '#0B1218', light: '#F1F5F9', teddy: '#E6D5C1' };
  var theme = 'classic';
  try {
    var raw = localStorage.getItem('tradefourge_theme');
    if (!raw) {
      var s = localStorage.getItem('tradefourge_settings');
      if (s) {
        var parsed = JSON.parse(s);
        if (parsed && parsed.theme) raw = parsed.theme;
      }
    }
    var norm = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (norm === 'candlebook') norm = 'teddy';
    if (VALID[norm]) theme = norm;
  } catch (e) {}
  document.documentElement.setAttribute('data-theme', theme);
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="classic"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${manrope.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT_THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased selection:bg-blue-500/30">{children}</body>
    </html>
  );
}
