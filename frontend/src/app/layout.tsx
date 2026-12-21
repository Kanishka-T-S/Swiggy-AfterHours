import type { Metadata } from "next";
import { AuthProvider } from "@/features/auth/auth-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "Swiggy Campus Food Wallet",
  description:
    "Prepaid campus meal subscriptions, absence credits, QR meal collection, and food tracking.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-background text-foreground flex flex-col">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
