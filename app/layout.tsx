import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Frontier for All",
    template: "%s / Frontier for All",
  },
  description:
    "One button, any site, any coding agent. Connect one free AI provider key once, then sign in with Frontier everywhere.",
  // icon.svg, favicon.ico and apple-icon.png sit next to this file, and Next
  // links them itself. public/mark.svg stays where it is: it is the mark the
  // sign-in button draws, not the tab icon.
};

export const viewport: Viewport = {
  themeColor: "#f7f4ee",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
