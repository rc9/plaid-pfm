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

export const metadata: Metadata = {
  title: "Aura PFM | Personal Finance & Credit Card Manager",
  description: "Track all your credit cards, spending, and income in one sleek interface.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} dark`}>
      <body className="min-h-screen bg-[#0A0D18] text-[#F3F4F6] selection:bg-cyan-500/30 selection:text-cyan-200 antialiased font-sans">
        {children}
      </body>
    </html>
  );
}
