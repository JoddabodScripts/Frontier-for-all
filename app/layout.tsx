import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    // What someone would type into a search box, then the name. The old title
    // was the name alone, which only helps people who already knew it.
    default: "Frontier for All - free OpenAI-compatible API for your users' own keys",
    template: "%s / Frontier for All",
  },
  description:
    "An OpenAI-compatible endpoint backed by your users' own free provider keys. Change one URL, ship AI without an API key or an inference bill. BYOK over standard OAuth, with Groq, Cerebras, Mistral and OpenRouter.",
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
