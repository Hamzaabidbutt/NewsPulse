import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/** Google Search Console site verification (Phase 7): when
 * GOOGLE_SITE_VERIFICATION is set, Next.js renders
 * <meta name="google-site-verification" content="...">. The token comes
 * from Search Console; the HTML-file alternative is documented in
 * docs/DELIVERY.md (DNS verification is not possible on a vercel.app
 * subdomain). */
const googleSiteVerification = process.env.GOOGLE_SITE_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  ...(googleSiteVerification ? { verification: { google: googleSiteVerification } } : {}),
  title: {
    default: "NewsPulse — Latest News, Breaking Stories & Analysis",
    template: "%s | NewsPulse",
  },
  description:
    "NewsPulse brings you the latest breaking news, in-depth analysis and verified stories across technology, business, world news, sports and more.",
  openGraph: {
    type: "website",
    siteName: "NewsPulse",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    site: "@newspulse",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-full antialiased`}>
        {children}
      </body>
    </html>
  );
}
