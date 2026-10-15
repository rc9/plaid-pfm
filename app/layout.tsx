import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { PwaRegistration } from "@/components/PwaRegistration";
import { ScrollbarManager } from "@/components/ScrollbarManager";
import { AuthProvider } from "@/context/AuthContext";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ego PFM | Personal Finance & Credit Card Manager",
  description: "Track all your credit cards, spending, and income in one sleek interface.",
  applicationName: "Ego PFM",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ego PFM",
  },
  formatDetection: {
    telephone: false,
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon-1024.png", sizes: "1024x1024", type: "image/png" },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0A0D18",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} dark`} suppressHydrationWarning>
      <body className="min-h-screen bg-[#0A0D18] text-[#F3F4F6] selection:bg-cyan-500/30 selection:text-cyan-200 antialiased font-sans" suppressHydrationWarning>
        <AuthProvider>
          {children}
          <PwaRegistration />
          <ScrollbarManager />
        </AuthProvider>
      </body>
    </html>
  );
}
