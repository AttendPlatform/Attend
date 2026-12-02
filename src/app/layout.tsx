import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/navigation/app-shell";
import { AuthProvider, NotificationProvider } from "@/components/providers";
import "./globals.css";
import GoogleAnalytics from "@/components/analytics/google-analytics";
import { Toaster } from "@/components/ui/toast";

export const metadata: Metadata = {
  metadataBase: new URL("https://eventsocial.co"),
  title: "EventSocial | Discover. Create. Connect.",
  description:
    "Discover events, connect with communities, create experiences, and share what matters.",
  applicationName: "EventSocial",
  openGraph: {
    type: "website",
    siteName: "EventSocial",
    title: "EventSocial | Discover. Create. Connect.",
    description:
      "Discover events, connect with communities, create experiences, and share what matters.",
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: "EventSocial" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "EventSocial | Discover. Create. Connect.",
    description:
      "Discover events, connect with communities, create experiences, and share what matters.",
    images: ["/icons/icon-512.png"],
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/favicon.png", type: "image/png", sizes: "32x32" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#7C3AED",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <GoogleAnalytics />
        <AuthProvider>
          <NotificationProvider>
            <AppShell>{children}</AppShell>
          </NotificationProvider>
        </AuthProvider>
        <Toaster />
      </body>
    </html>
  );
}
