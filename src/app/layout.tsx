import type { Metadata } from "next";
import { AppProviders } from "@/providers/app-providers";
import { themeBootstrapScript } from "@/providers/theme-bootstrap";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zentrix · 产品原型",
  description: "Zentrix 多产品、多标签交互原型。",
  icons: { icon: "/zentrix-workspace/logos/zentrix-brand.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} /></head>
    <body><AppProviders>{children}</AppProviders></body>
  </html>;
}
