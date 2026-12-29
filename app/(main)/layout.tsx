import type { Metadata } from "next";
import "../globals.css";
import Sidebar from "../components/Sidebar";
import {  Carattere, Lato } from "next/font/google";
import { cn } from "@/lib/utils";
import { Providers } from "../stores/providers";
import { BOOT_SCRIPT } from "../stores/boot-script";
import SidebarLayout from "../components/SidebarLayout";

const lato = Lato({subsets:['latin'],weight:['400'], variable: "--font-lato"});
const carattere = Carattere({subsets:['latin'],weight:['400'], variable: "--font-carattere"})
export const metadata: Metadata = {
  title: "SailorAI",
  description: "A high-fidelity AI chatbot powered by Gemini",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("font-carattere", carattere.variable,"font-lato", lato.variable)}>
      <body className="antialiased">
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
        <Providers>
          <SidebarLayout sidebar={<Sidebar />}>
            {children}
          </SidebarLayout>
        </Providers>
      </body>
    </html>
  );
}
