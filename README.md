<div align="center">

<img src="public/assets/icons/logo.png" alt="TradeSync Logo" width="84" height="84" />

# TradeSync

**A clean, fast trading journal and performance dashboard built by TradeSync Labs.**

Track every trade, spot what works, talk to **Parrot AI**, and back up everything safely to your own Google Drive.

[![Live App](https://img.shields.io/badge/Live%20App-tradesynclabs.vercel.app-3B82F6?style=for-the-badge)](https://tradesynclabs.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

</div>

---

## What TradeSync Does

TradeSync helps you turn raw broker statements into clear numbers you can actually learn from. Instead of digging through messy spreadsheets, you get a single place to review your accounts, your daily habits, and your real P&L.

### Key Features

- **Multi-Account Dashboard**
  - Create and manage multiple trading accounts (e.g., Exness Standard, Exness Cents, Demo accounts) with their own currency and starting balance.
  - Switch between individual accounts or view everything together — duplicate trades across accounts are automatically skipped in combined totals.
- **Easy CSV & Excel Import**
  - Drag and drop your `.csv`, `.xlsx`, `.xls`, or `.json` broker export anywhere on the screen.
  - Pick the account you want to import into, and TradeSync handles the rest.
- **Clear Charts & Monthly Calendar**
  - Equity curve with **Cumulative, Daily, Weekly, and Monthly** views (green above zero, red below zero).
  - Monthly heatmap calendar with **Weekly P&L totals** and both currency (`₹`/`$`) and `%` views.
  - Click any day on the calendar to inspect trades and write daily journal notes.
- **Analytics Workstation**
  - Breakdown of **Hold Time**, **Position Size (Lots)**, **Pair Win Rates**, and **Exit Reasons** (`TP`, `SL`, `Manual`, `Stop Out`).
- **Searchable Trade Log**
  - Filter thousands of trades by account, symbol, buy/sell side, win/loss outcome, exit reason, or search by ticket number.
- **Monthly Trading Report (PDF / Print)**
  - Clean statement-style report with date and instrument filters, ready to print or save as a PDF.
- **Parrot AI (Sidebar Assistant)**
  - Built right into the sidebar to scan your uploaded trades, compare accounts for duplicate/colliding trades, answer questions in your language (English, Hindi, Hinglish, and more), and support real-time voice calls.
- **Google Drive Cloud Sync**
  - Sign in with Google to save your trades, accounts, and settings inside your own `My Drive / TradeSync Labs` folder, plus create and restore snapshots anytime.
- **4 Custom Themes**
  - Switch between **Obsidian** (default dark terminal), **Midnight**, **Light**, and **Teddy** (warm parchment & espresso).

---

## Built With

| Layer | Tools |
| :--- | :--- |
| **Framework** | Next.js (App Router), React, TypeScript |
| **Styling & Motion** | Tailwind CSS, Framer Motion, Radix UI |
| **Charts & Tables** | Recharts, TanStack Table |
| **State & Storage** | Zustand, LocalStorage, Google Drive API |
| **AI & Voice** | Gemini API (Chat & Live Audio) |

---

## Run Locally on Your Computer

### 1. Clone the repository

```bash
git clone https://github.com/Suraj-29489/TradeSyncLabs.git
cd TradeSyncLabs
```

### 2. Install dependencies

```bash
npm install
```

### 3. Add your environment variables

Create a `.env.local` file in the root folder:

```env
GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret
NEXT_PUBLIC_APP_URL=http://localhost:3000
GEMINI_API_KEY=your_gemini_api_key
```

### 4. Start the development server

```bash
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## Project Structure

```text
src/
├── app/                 # Next.js pages, legal pages, and API routes (auth, AI)
├── components/          # UI shell, modals, drawers, and views
│   └── views/           # Dashboard, Analytics, Trade Log, Reports, Parrot AI, Settings
├── lib/                 # CSV parser, P&L math, Google Drive sync, trade scanner
├── store/               # Zustand global state (useTradeStore)
└── types/               # TypeScript types
```

---

## Privacy & Data

Your trading data stays in your browser and your personal **Google Drive** (`My Drive / TradeSync Labs`). TradeSync does not sell or share your trade history.

- [Privacy Policy](https://tradesynclabs.vercel.app/privacy-policy)
- [Terms of Service](https://tradesynclabs.vercel.app/terms-of-service)

---

<div align="center">
Made with care by <strong>TradeSync Labs</strong>
</div>
