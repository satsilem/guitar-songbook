import type { Metadata, Viewport } from "next";
import { Commissioner } from "next/font/google";
import "./globals.css";

// Commissioner covers Greek as well as Latin, so Greek songs do not fall back to another font.
const commissioner = Commissioner({
  variable: "--font-commissioner",
  subsets: ["latin", "greek"],
});

export const metadata: Metadata = {
  title: { default: "Guitar Songs", template: "%s · Guitar Songs" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#14110f",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${commissioner.variable} antialiased`}>
      <body>{children}</body>
    </html>
  );
}
