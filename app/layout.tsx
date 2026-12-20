import type { Metadata } from 'next';
import './globals.css';
import { I18nProvider } from '@/lib/i18n/context';
import { AuthProvider } from '@/lib/firebase/auth-context';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Commissioner:wght@400;500;600;700&family=Schibsted+Grotesk:wght@600;700&family=Spline+Sans+Mono:wght@400;500;600&display=swap';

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
      className="dark"
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      </head>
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
