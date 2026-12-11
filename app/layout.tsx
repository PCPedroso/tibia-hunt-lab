import type { Metadata } from 'next';
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-outfit',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Tibia HuntLab — Eficiência de Hunt, Rotações e Suprimentos',
  description:
    'Ferramenta de análise e otimização de hunts para Tibia e servidores alternativos: compare poções por custo e peso (oz), simule rotações de magias, avalie fraquezas elementais e calcule o gasto real por hora.',
  openGraph: {
    title: 'Tibia HuntLab — Eficiência de Hunt, Rotações e Suprimentos',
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
      className={`${outfit.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#0C0E14] text-[#ECEEF4] font-sans antialiased selection:bg-[#D4A24C]/25 selection:text-[#F6D38A]"
      >
        {children}
      </body>
    </html>
  );
}
