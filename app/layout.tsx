import type { Metadata } from "next";
import { Shell } from "@/src/components/shell";
import { themeScript } from "@/src/features/vocabulary/theme-script";
import "@fontsource-variable/inter";
import "@fontsource-variable/lora";
import "@fontsource-variable/lora/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Wordme", template: "%s · Wordme" },
  description: "Discover English words and learn how to use them.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
    <body><Shell>{children}</Shell></body>
  </html>;
}
