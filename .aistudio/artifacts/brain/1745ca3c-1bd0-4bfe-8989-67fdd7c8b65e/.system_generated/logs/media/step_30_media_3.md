<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Hub de Decisão (Mobile)</title>
  <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
  <script id="tailwind-config">/** @type {import('tailwindcss').Config} */
globalThis.tailwind = globalThis.tailwind || {};
globalThis.tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'gold-accent': '#D4A24C',
        'slate-bg': '#0F172A',
        'slate-card': '#1E293B',
        'slate-accent': '#38BDF8',
        'amoled-bg': '#000000',
        'amoled-border': '#1F2430',
        'success': '#22C55E',
        'warning': '#F59E0B',
        'error': '#EF4444',
        'info': '#38BDF8',
        'light-primary': '#8A6114',
        'light-on-primary': '#FFFFFF',
        'light-primary-container': '#FBEBD0',
        'light-on-primary-container': '#3D2800',
        'light-secondary': '#475569',
        'light-on-secondary': '#FFFFFF',
        'light-secondary-container': '#E2E8F0',
        'light-on-secondary-container': '#1E293B',
        'light-background': '#F6F7F9',
        'light-on-background': '#111827',
        'light-surface': '#F6F7F9',
        'light-surface-container-low': '#FFFFFF',
        'light-surface-container': '#FFFFFF',
        'light-surface-container-high': '#EEF0F4',
        'light-on-surface': '#111827',
        'light-on-surface-variant': '#4B5563',
        'light-outline': '#6B7280',
        'light-outline-variant': '#E5E7EB',
        'light-error': '#DC2626',
        'light-on-error': '#FFFFFF',
        'dark-primary': '#D4A24C',
        'dark-on-primary': '#1C1302',
        'dark-primary-container': '#3A2B10',
        'dark-on-primary-container': '#F7D794',
        'dark-secondary': '#94A3B8',
        'dark-on-secondary': '#0F172A',
        'dark-secondary-container': '#1E293B',
        'dark-on-secondary-container': '#CBD5E1',
        'dark-background': '#0C0E14',
        'dark-on-background': '#F1F3F9',
        'dark-surface': '#0C0E14',
        'dark-surface-container-low': '#10131B',
        'dark-surface-container': '#131620',
        'dark-surface-container-high': '#1A1E2B',
        'dark-on-surface': '#F1F3F9',
        'dark-on-surface-variant': '#9CA3AF',
        'dark-outline': '#6B7280',
        'dark-outline-variant': '#1F2430',
        'dark-error': '#F87171',
        'dark-on-error': '#450A0A',
      },
      borderRadius: {
        'sm': '4px',
        'DEFAULT': '8px',
        'md': '12px',
        'lg': '16px',
        'full': '9999px',
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        'section': '40px',
        'page-margin': '24px',
      },
      fontFamily: {
        'display': ['"Schibsted Grotesk"', 'sans-serif'],
        'headline': ['"Schibsted Grotesk"', 'sans-serif'],
        'title': ['"Commissioner"', 'sans-serif'],
        'body': ['"Commissioner"', 'sans-serif'],
        'label': ['"Commissioner"', 'sans-serif'],
        'mono': ['"Spline Sans Mono"', 'monospace'],
      },
      fontSize: {
        'display-lg': ['40px', { lineHeight: '46px', letterSpacing: '-0.75px', fontWeight: '700' }],
        'display-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'headline-lg': ['24px', { lineHeight: '30px', letterSpacing: '-0.25px', fontWeight: '600' }],
        'headline-md': ['18px', { lineHeight: '24px', letterSpacing: '-0.15px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '22px', letterSpacing: '0px', fontWeight: '600' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '400' }],
        'body-sm': ['13px', { lineHeight: '18px', letterSpacing: '0px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '500' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.25px', fontWeight: '500' }],
        'mono-metric': ['22px', { lineHeight: '28px', letterSpacing: '-0.25px', fontWeight: '600' }],
        'mono-sm': ['12px', { lineHeight: '16px', letterSpacing: '0px', fontWeight: '500' }],
      },
      transitionDuration: {
        'state-change': '100ms',
        'surface-enter': '220ms',
        'surface-exit': '150ms',
      },
      transitionDelay: {
        'state-change': '0ms',
        'surface-enter': '0ms',
        'surface-exit': '0ms',
      },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
      },
    },
  },
};
if (typeof module !== 'undefined') module.exports = globalThis.tailwind.config;
</script>
  <link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@600;700&amp;family=Commissioner:wght@400;500;600&amp;family=Spline+Sans+Mono:wght@500;600&amp;display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&amp;display=block" rel="stylesheet">
  <style>
    .material-symbols-outlined { display: inline-block; width: 1em; height: 1em; line-height: 1 !important; box-sizing: content-box; overflow: hidden; white-space: nowrap; direction: ltr; vertical-align: middle; }
    [hidden] { display: none !important; }

    html[data-theme="midnight-slate"] body { background-color: #0F172A !important; }
    html[data-theme="midnight-slate"] .theme-surface { background-color: #0F172A !important; }
    html[data-theme="midnight-slate"] .theme-card { background-color: #1E293B !important; border-color: #334155 !important; }
    html[data-theme="midnight-slate"] .theme-accent-text { color: #38BDF8 !important; }
    html[data-theme="midnight-slate"] .theme-accent-bg { background-color: #38BDF8 !important; color: #0F172A !important; }

    html[data-theme="amoled-black"] body { background-color: #000000 !important; }
    html[data-theme="amoled-black"] .theme-surface { background-color: #000000 !important; }
    html[data-theme="amoled-black"] .theme-card { background-color: #090B10 !important; border-color: #1F2430 !important; }

    @keyframes arcaneDrift {
      0% { transform: translate3d(-4%, -2%, 0) scale(1); opacity: 0.22; }
      50% { transform: translate3d(4%, 3%, 0) scale(1.06); opacity: 0.34; }
      100% { transform: translate3d(-4%, -2%, 0) scale(1); opacity: 0.22; }
    }
    .arcane-cover-active .arcane-mist {
      opacity: 1;
      animation: arcaneDrift 14s ease-in-out infinite;
    }
    .arcane-mist {
      opacity: 0;
      transition: opacity 220ms ease-out;
      background: radial-gradient(75% 75% at 85% 15%, rgba(212, 162, 76, 0.22) 0%, rgba(212, 162, 76, 0.04) 55%, transparent 100%);
      pointer-events: none;
    }
    html[data-theme="midnight-slate"] .arcane-mist {
      background: radial-gradient(75% 75% at 85% 15%, rgba(56, 189, 248, 0.20) 0%, rgba(56, 189, 248, 0.04) 55%, transparent 100%);
    }
  </style>
</head>
<body class="bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased">
  <div class="min-h-[884px] flex flex-col pb-24 theme-surface" data-stitch-vh="min-h-[884px]===min-h-screen">

    <!-- Clean Mobile Header -->
    <header class="sticky top-0 z-20 px-gutter-md py-gutter-sm bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm theme-surface">
      <div class="flex items-center gap-gutter-sm">
        <span class="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center theme-accent-bg">
          <span class="material-symbols-outlined text-[18px]">query_stats</span>
        </span>
        <div>
          <span data-design-text-token="title-md" class="font-headline text-title-md block leading-tight">Tibia HuntLab</span>
          <span id="mobile-server-tag" data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">Tibia Global 100%</span>
        </div>
      </div>

      <!-- Compact Appearance Button -->
      <div class="relative">
        <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" id="m-theme-btn" type="button" aria-label="Alterar tema de aparência" aria-expanded="false" class="inline-flex items-center justify-center w-[44px] h-[44px] rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface theme-card">
          <span class="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary theme-accent-text">palette</span>
        </button>
        <div id="m-theme-dropdown" hidden class="absolute right-0 mt-gutter-xs w-52 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xs z-30 theme-card">
          <button type="button" data-theme-pick="obsidian-gold" class="w-full min-h-[44px] flex items-center justify-between px-gutter-sm rounded-sm text-left text-body-sm">
            <span>Obsidian Gold (Padrão)</span>
            <span class="w-3 h-3 rounded-full bg-gold-accent"></span>
          </button>
          <button type="button" data-theme-pick="midnight-slate" class="w-full min-h-[44px] flex items-center justify-between px-gutter-sm rounded-sm text-left text-body-sm">
            <span>Midnight Slate</span>
            <span class="w-3 h-3 rounded-full bg-slate-accent"></span>
          </button>
          <button type="button" data-theme-pick="amoled-black" class="w-full min-h-[44px] flex items-center justify-between px-gutter-sm rounded-sm text-left text-body-sm">
            <span>AMOLED Black</span>
            <span class="w-3 h-3 rounded-full bg-amoled-bg border border-amoled-border"></span>
          </button>
          <button type="button" data-theme-pick="clean-daylight" class="w-full min-h-[44px] flex items-center justify-between px-gutter-sm rounded-sm text-left text-body-sm">
            <span>Clean Daylight</span>
            <span class="w-3 h-3 rounded-full bg-light-surface border border-light-outline"></span>
          </button>
        </div>
      </div>
    </header>

    <!-- Main Content -->
    <main class="flex-1 px-gutter-md py-gutter-md flex flex-col gap-gutter-md">

      <!-- Compact Hero with Optional Animated Cover -->
      <section id="m-hero-section" class="arcane-cover-active relative overflow-hidden rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md theme-card">
        <div class="arcane-mist absolute inset-0"></div>

        <div class="relative z-10 flex flex-col gap-gutter-md">
          <div class="flex items-center justify-between gap-gutter-sm">
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Hub de Decisão</span>
            <button id="m-cover-toggle" type="button" role="switch" aria-checked="true" aria-label="Alternar fundo de capa animado" class="inline-flex items-center gap-gutter-xs min-h-[32px] px-gutter-sm rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant theme-surface">
              <span class="material-symbols-outlined text-[14px] text-light-primary dark:text-dark-primary theme-accent-text">auto_awesome</span>
              <span>Capa Animada</span>
            </button>
          </div>

          <h1 data-component-id="typography-display" data-component-type="typography" data-component-variant="display" data-design-text-token="display-lg-mobile" class="font-display text-display-lg-mobile text-light-on-surface dark:text-dark-on-surface text-balance">
            Decisões de hunt baseadas em custo real e dano por turno
          </h1>

          <!-- Quick Profile Selector: Vocation + Server -->
          <div class="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div class="grid grid-cols-4 gap-gutter-xs" role="tablist" aria-label="Vocação">
              <button type="button" role="tab" aria-selected="true" data-m-voc="MS" class="m-voc-btn min-h-[44px] rounded-sm font-label text-label-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">MS</button>
              <button type="button" role="tab" aria-selected="false" data-m-voc="ED" class="m-voc-btn min-h-[44px] rounded-sm font-label text-label-lg bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface">ED</button>
              <button type="button" role="tab" aria-selected="false" data-m-voc="EK" class="m-voc-btn min-h-[44px] rounded-sm font-label text-label-lg bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface">EK</button>
              <button type="button" role="tab" aria-selected="false" data-m-voc="RP" class="m-voc-btn min-h-[44px] rounded-sm font-label text-label-lg bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface">RP</button>
            </div>

            <div class="grid grid-cols-3 gap-gutter-xs" role="group" aria-label="Servidor">
              <button type="button" data-m-server="Tibia Global 100%" class="m-srv-btn min-h-[44px] px-gutter-xs rounded-sm font-label text-label-sm bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-primary dark:border-dark-primary theme-accent-text">Global 100%</button>
              <button type="button" data-m-server="RubinOT" class="m-srv-btn min-h-[44px] px-gutter-xs rounded-sm font-label text-label-sm bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface">RubinOT</button>
              <button type="button" data-m-server="Custom" class="m-srv-btn min-h-[44px] px-gutter-xs rounded-sm font-label text-label-sm bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface">Custom</button>
            </div>
          </div>
        </div>
      </section>

      <!-- 3 Stackable Touch-Friendly Summary Cards -->
      <section aria-label="Atalhos de decisão" class="flex flex-col gap-gutter-md">

        <!-- Card 1: Eficiência de Suprimentos -->
        <a href="#suprimentos" data-component-id="card-interactive" data-component-type="card" data-component-variant="interactive" class="flex flex-col gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
          <header class="flex items-center justify-between">
            <span data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Eficiência de Suprimentos</span>
            <span class="material-symbols-outlined text-light-primary dark:text-dark-primary theme-accent-text">science</span>
          </header>
          <div class="flex items-baseline justify-between gap-gutter-sm">
            <span id="m-kpi-potion" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-primary dark:text-dark-primary theme-accent-text">0,72 gp/mana</span>
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Poções →</span>
          </div>
          <p id="m-kpi-potion-sub" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Great Mana Potion · 144 gp NPC</p>
        </a>

        <!-- Card 2: Simulador de Combate & RTC -->
        <a href="#dano-rotacao" data-component-id="card-interactive" data-component-type="card" data-component-variant="interactive" class="flex flex-col gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
          <header class="flex items-center justify-between">
            <span data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Simulador de Combate &amp; RTC</span>
            <span class="material-symbols-outlined text-light-primary dark:text-dark-primary theme-accent-text">swords</span>
          </header>
          <div class="flex items-baseline justify-between gap-gutter-sm">
            <span id="m-kpi-dps" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-on-surface dark:text-dark-on-surface">3.480 DPS</span>
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Simular →</span>
          </div>
          <p id="m-kpi-dps-sub" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">Custo estimado · 184.200 gp/h</p>
        </a>

        <!-- Card 3: Avaliador de Hunt (Roadmap) -->
        <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="flex flex-col gap-gutter-sm p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
          <header class="flex items-center justify-between">
            <span data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Avaliador de Hunt</span>
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Em breve</span>
          </header>
          <div class="flex flex-col gap-gutter-xs text-body-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <div class="flex justify-between">
              <span>Cobra Bastion</span>
              <span class="font-mono text-mono-sm">6.2kk XP/h · +420k/h</span>
            </div>
            <div class="flex justify-between">
              <span>Asura Mirror</span>
              <span class="font-mono text-mono-sm">5.4kk XP/h · +580k/h</span>
            </div>
          </div>
        </article>
      </section>

      <!-- Recommended 3-Step Flow -->
      <section aria-label="Fluxo recomendado em 3 passos" class="rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md theme-card">
        <h2 data-design-text-token="headline-md" class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mb-gutter-sm">Fluxo em 3 Passos</h2>
        <ol class="flex flex-col gap-gutter-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          <li class="pt-gutter-xs flex flex-col gap-gutter-xs">
            <span data-design-text-token="mono-sm" class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">1 · Suprimentos</span>
            <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Compare poções no NPC/Market e calcule sua capacidade em oz.</p>
          </li>
          <li class="pt-gutter-sm flex flex-col gap-gutter-xs">
            <span data-design-text-token="mono-sm" class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">2 · Criatura</span>
            <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Defina Level, Skill e matriz elemental para ranquear magias.</p>
          </li>
          <li class="pt-gutter-sm flex flex-col gap-gutter-xs">
            <span data-design-text-token="mono-sm" class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">3 · RTC Caster</span>
            <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Monte os 4 slots de prioridade e valide o gasto total por hora.</p>
          </li>
        </ol>
      </section>

    </main>

    <!-- Fixed Bottom Tab Bar (4 Icons, >= 44px touch targets) -->
    <nav aria-label="Navegação inferior" class="fixed bottom-0 inset-x-0 z-30 bg-light-surface-container-low dark:bg-dark-surface-container-low border-t border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-4 theme-card">
      <a href="#inicio" aria-current="page" class="min-h-[56px] flex flex-col items-center justify-center gap-gutter-xs text-light-primary dark:text-dark-primary theme-accent-text">
        <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: &#39;FILL&#39; 1;">home</span>
        <span data-design-text-token="label-sm" class="font-label text-label-sm">Início</span>
      </a>
      <a href="#suprimentos" class="min-h-[56px] flex flex-col items-center justify-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <span class="material-symbols-outlined text-[20px]">science</span>
        <span data-design-text-token="label-sm" class="font-label text-label-sm">Suprimentos</span>
      </a>
      <a href="#dano-rotacao" class="min-h-[56px] flex flex-col items-center justify-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <span class="material-symbols-outlined text-[20px]">swords</span>
        <span data-design-text-token="label-sm" class="font-label text-label-sm">Dano/Rot.</span>
      </a>
      <a href="#fontes" class="min-h-[56px] flex flex-col items-center justify-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <span class="material-symbols-outlined text-[20px]">menu_book</span>
        <span data-design-text-token="label-sm" class="font-label text-label-sm">Fontes</span>
      </a>
    </nav>
  </div>

  <script>
    (function () {
      const root = document.documentElement;
      const mThemeBtn = document.getElementById('m-theme-btn');
      const mThemeDropdown = document.getElementById('m-theme-dropdown');
      mThemeBtn.addEventListener('click', function () {
        const isOpen = !mThemeDropdown.hasAttribute('hidden');
        if (isOpen) {
          mThemeDropdown.setAttribute('hidden', '');
          mThemeBtn.setAttribute('aria-expanded', 'false');
        } else {
          mThemeDropdown.removeAttribute('hidden');
          mThemeBtn.setAttribute('aria-expanded', 'true');
        }
      });

      document.querySelectorAll('[data-theme-pick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const picked = btn.getAttribute('data-theme-pick');
          root.setAttribute('data-theme', picked);
          if (picked === 'clean-daylight') root.classList.remove('dark');
          else root.classList.add('dark');
          mThemeDropdown.setAttribute('hidden', '');
          mThemeBtn.setAttribute('aria-expanded', 'false');
        });
      });

      const mHero = document.getElementById('m-hero-section');
      const mCoverToggle = document.getElementById('m-cover-toggle');
      mCoverToggle.addEventListener('click', function () {
        const active = mCoverToggle.getAttribute('aria-checked') === 'true';
        const next = !active;
        mCoverToggle.setAttribute('aria-checked', String(next));
        mHero.classList.toggle('arcane-cover-active', next);
      });

      const vocData = {
        MS: { potion: '0,72 gp/mana', sub: 'Great Mana Potion · 144 gp NPC', dps: '3.480 DPS', cost: 'Custo estimado · 184.200 gp/h' },
        ED: { potion: '0,72 gp/mana', sub: 'Great Mana Potion · 144 gp NPC', dps: '3.290 DPS', cost: 'Custo estimado · 196.400 gp/h' },
        EK: { potion: '0,56 gp/mana', sub: 'Strong Mana Potion · 93 gp NPC', dps: '2.940 DPS', cost: 'Custo estimado · 142.800 gp/h' },
        RP: { potion: '0,81 gp/mana', sub: 'Great Spirit Potion · 228 gp NPC', dps: '3.610 DPS', cost: 'Custo estimado · 168.500 gp/h' }
      };

      document.querySelectorAll('.m-voc-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const voc = btn.getAttribute('data-m-voc');
          document.querySelectorAll('.m-voc-btn').forEach(function (b) {
            b.setAttribute('aria-selected', 'false');
            b.className = 'm-voc-btn min-h-[44px] rounded-sm font-label text-label-lg bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface';
          });
          btn.setAttribute('aria-selected', 'true');
          btn.className = 'm-voc-btn min-h-[44px] rounded-sm font-label text-label-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
          const d = vocData[voc];
          document.getElementById('m-kpi-potion').textContent = d.potion;
          document.getElementById('m-kpi-potion-sub').textContent = d.sub;
          document.getElementById('m-kpi-dps').textContent = d.dps;
          document.getElementById('m-kpi-dps-sub').textContent = d.cost;
        });
      });

      document.querySelectorAll('.m-srv-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const srv = btn.getAttribute('data-m-server');
          document.getElementById('mobile-server-tag').textContent = srv;
          document.querySelectorAll('.m-srv-btn').forEach(function (b) {
            b.className = 'm-srv-btn min-h-[44px] px-gutter-xs rounded-sm font-label text-label-sm bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant theme-surface';
          });
          btn.className = 'm-srv-btn min-h-[44px] px-gutter-xs rounded-sm font-label text-label-sm bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-primary dark:border-dark-primary theme-accent-text';
        });
      });
    })();
  </script>


</body></html>