import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
export const metadata: Metadata = {
  title: "Underhood — JavaScript, made visible",
  description:
    "An interactive JavaScript and TypeScript execution playground. Follow values through memory, expressions, function calls, and the console, one meaningful step at a time.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
