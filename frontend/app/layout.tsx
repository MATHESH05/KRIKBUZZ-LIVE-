
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Krikbuzz Live | Every Ball Matters",
  description:
    "Real-time cricket match centre with live scores, predictions, AI commentary and fan chat.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
