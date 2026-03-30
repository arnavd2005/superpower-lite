import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BillTracker — Electric & Gas Analysis",
  description: "Analyze your utility bills with AI",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
