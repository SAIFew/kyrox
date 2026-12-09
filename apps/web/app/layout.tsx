import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Instrument_Sans } from "next/font/google";
import type { ReactNode } from "react";

import { AccountProvider } from "../components/account-provider";
import { AnalyticsBeacon } from "../components/analytics-beacon";
import { FocusStyles } from "../components/focus-styles";
import { SiteFooter } from "../components/site-footer";
import { SiteNav } from "../components/site-nav";
import { appUrl } from "../lib/app-url";

import "./globals.css";

const sans = Instrument_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-sans",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-mono",
});

const TITLE = "KYROX — Reference prices for tokenized equities";
const DESCRIPTION =
  "KYROX is a non-custodial tokenized-equities workflow on Base. Inspect reference prices, source timestamps, quote limits and policy before preparing a wallet transaction. Environment status is visible in the app shell and simulation context appears beside sensitive workflows.";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: {
    default: TITLE,
    template: "%s · KYROX",
  },
  description: DESCRIPTION,
  applicationName: "KYROX",
  icons: {
    icon: [
      {
        url: "/brand/kyrox-logo-gradient-square-1024.png",
        type: "image/png",
        sizes: "1024x1024",
      },
    ],
  },
  openGraph: {
    type: "website",
    siteName: "KYROX",
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
  themeColor: "#0a0b0a",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <FocusStyles />
        <AccountProvider>
          <AnalyticsBeacon />
          <SiteNav />
          <main className="site-main" id="main" tabIndex={-1}>
            {children}
          </main>
          <SiteFooter />
        </AccountProvider>
      </body>
    </html>
  );
}
