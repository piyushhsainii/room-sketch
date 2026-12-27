import { inter } from './fonts/inter';
import { GalleryProvider } from '@/components/dashboard/GalleryProvider';
import type { Metadata } from "next";
// @ts-ignore
import "./globals.css"
import { APP } from "@/constants/content";
import { Analytics } from "@vercel/analytics/next";
import ProductAnalytics from "@/components/ProductAnalytics";
import { posthogConfig } from "@/lib/posthog-config";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://roomsketch.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: APP.name,
    template: `%s · ${APP.name}`,
  },
  description: APP.description,
  keywords: [
    "floor plan software",
    "3D floor plan",
    "room sketch",
    "home design tool",
    "walkthrough 3D",
    "interior design planner",
    "floor plan to 3D",
  ],
  authors: [{ name: APP.name }],
  creator: APP.name,
  publisher: APP.name,
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: APP.name,
    title: APP.name,
    description: APP.description,
    locale: "en_US",
    images: [
      {
        url: "/brand/roomsketch-plan-3d-preview.png",
        width: 1582,
        height: 970,
        alt: `${APP.name} — Draw your plan. Walk it in 3D.`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: APP.name,
    description: APP.description,
    images: ["/brand/roomsketch-plan-3d-preview.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: APP.name,
    description: APP.description,
    url: siteUrl,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
  };

  return (
    <html lang="en" className={inter.variable}>
      <body
        className={`${inter.className} antialiased`}
      >
        <script
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <GalleryProvider>{children}</GalleryProvider>
        {posthogConfig() && <ProductAnalytics />}
        <Analytics />
      </body>
    </html>
  );
}
