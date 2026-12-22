import type { Metadata } from 'next';
import './globals.css';
import { I18nProvider } from '@/lib/i18n/context';
import { AuthProvider } from '@/lib/firebase/auth-context';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Commissioner:wght@400;500;600;700&family=Schibsted+Grotesk:wght@600;700&family=Spline+Sans+Mono:wght@400;500;600&display=swap';

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || 'https://tibiahuntlab.ai.studio';
const SITE_TITLE = 'Tibia HuntLab — Hub de Decisão e Eficiência de Hunt';
const SITE_DESCRIPTION =
  'Ferramenta tática de análise e otimização de hunts para Tibia e RubinOT: compare poções por custo e peso (oz), simule rotações no RTC Caster, avalie fraquezas elementais e calcule o gasto real por hora.';
const OG_IMAGE_PATH = '/og-image-v2.jpg';

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Tibia HuntLab',
  url: SITE_URL,
  applicationCategory: 'GameApplication',
  operatingSystem: 'All',
  inLanguage: 'pt-BR',
  description: SITE_DESCRIPTION,
  image: `${SITE_URL}${OG_IMAGE_PATH}`,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'BRL',
  },
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: SITE_TITLE,
    description:
      'Analise custo por ponto de mana e vida, simule rotações de dano e descubra quais hunts e suprimentos entregam mais eficiência no Tibia ou OTServer.',
    url: SITE_URL,
    siteName: 'Tibia HuntLab',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: OG_IMAGE_PATH,
        secureUrl: `${SITE_URL}${OG_IMAGE_PATH}`,
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
        type: 'image/jpeg',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description:
      'Otimizador de hunts, suprimentos e rotações de dano para jogadores de Tibia e servidores alternativos.',
    images: [
      {
        url: OG_IMAGE_PATH,
        alt: SITE_TITLE,
      },
    ],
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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(STRUCTURED_DATA).replace(/</g, '\\u003c'),
          }}
        />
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
