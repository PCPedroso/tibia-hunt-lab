import type { Metadata } from 'next';
import {
  Schibsted_Grotesk,
  Commissioner,
  Spline_Sans_Mono,
} from 'next/font/google';
import './globals.css';
import { I18nProvider } from '@/lib/i18n/context';
import { AuthProvider } from '@/lib/firebase/auth-context';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';

const schibstedGrotesk = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-schibsted',
  display: 'swap',
});

const commissioner = Commissioner({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-commissioner',
  display: 'swap',
});

const splineSansMono = Spline_Sans_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-spline-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Tibia HuntLab — Hub de Decisão e Eficiência de Hunt',
  description:
    'Ferramenta tática de análise e otimização de hunts para Tibia e RubinOT: compare poções por custo e peso (oz), simule rotações no RTC Caster, avalie fraquezas elementais e calcule o gasto real por hora.',
  openGraph: {
    title: 'Tibia HuntLab — Hub de Decisão e Eficiência de Hunt',
    description:
      'Analise custo por ponto de mana e vida, simule rotações de dano e descubra quais hunts e suprimentos entregam mais eficiência no Tibia ou OTServer.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tibia HuntLab',
    description:
      'Otimizador de hunts, suprimentos e rotações de dano para jogadores de Tibia e servidores alternativos.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      data-theme="obsidian-gold"
      suppressHydrationWarning
      className={`${schibstedGrotesk.variable} ${commissioner.variable} ${splineSansMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[var(--thl-bg)] text-[var(--thl-text)] font-sans antialiased selection:bg-[var(--thl-accent)]/25"
      >
        <AppErrorBoundary>
          <I18nProvider>
            <AuthProvider>{children}</AuthProvider>
          </I18nProvider>
        </AppErrorBoundary>
      </body>
    </html>
  );
}
