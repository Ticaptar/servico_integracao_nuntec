import type { Metadata } from "next";
import { DM_Sans, Playfair_Display } from "next/font/google";
import { SplashScreen } from "@/components/splash-screen";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
});

export const metadata: Metadata = {
  title: "servico_integracao_nuntec",
  description: "Gestao de gastos realizados por departamento",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className={`${dmSans.variable} ${playfair.variable} antialiased`}>
        <SplashScreen />
        {children}
      </body>
    </html>
  );
}
