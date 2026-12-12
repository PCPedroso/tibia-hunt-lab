<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Hub de Decisão</title>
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

    /* Theme overrides for Midnight Slate & AMOLED Black while keeping Obsidian Gold & Clean Daylight as Tailwind dark/light */
    html[data-theme="midnight-slate"] body { background-color: #0F172A !important; }
    html[data-theme="midnight-slate"] .theme-surface { background-color: #0F172A !important; }
    html[data-theme="midnight-slate"] .theme-card { background-color: #1E293B !important; border-color: #334155 !important; }
    html[data-theme="midnight-slate"] .theme-accent-text { color: #38BDF8 !important; }
    html[data-theme="midnight-slate"] .theme-accent-bg { background-color: #38BDF8 !important; color: #0F172A !important; }

    html[data-theme="amoled-black"] body { background-color: #000000 !important; }
    html[data-theme="amoled-black"] .theme-surface { background-color: #000000 !important; }
    html[data-theme="amoled-black"] .theme-card { background-color: #090B10 !important; border-color: #1F2430 !important; }

    /* Subtle Arcane Cover Background */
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
      background: radial-gradient(60% 80% at 85% 20%, rgba(212, 162, 76, 0.22) 0%, rgba(212, 162, 76, 0.04) 55%, transparent 100%);
      pointer-events: none;
    }
    html[data-theme="midnight-slate"] .arcane-mist {
      background: radial-gradient(60% 80% at 85% 20%, rgba(56, 189, 248, 0.20) 0%, rgba(56, 189, 248, 0.04) 55%, transparent 100%);
    }
  </style>
</head>
<body class="bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased">
  <div class="min-h-[1024px] flex" data-stitch-vh="min-h-[1024px]===min-h-screen">

    <!-- Collapsible Left Sidebar (App Shell) -->
    <aside id="app-sidebar" class="w-64 shrink-0 min-h-[1024px] bg-light-surface-container-low dark:bg-dark-surface-container-low border-r border-light-outline-variant dark:border-dark-outline-variant flex flex-col justify-between p-gutter-md theme-card transition-all duration-surface-enter" data-stitch-vh="min-h-[1024px]===min-h-screen">
      <div class="flex flex-col gap-gutter-lg">
        <!-- Brand Mark -->
        <div class="flex items-center justify-between px-gutter-sm pt-gutter-xs">
          <div class="flex items-center gap-gutter-sm">
            <span class="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center theme-accent-bg">
              <span class="material-symbols-outlined text-[20px]">query_stats</span>
            </span>
            <div class="sidebar-label">
              <span data-design-text-token="title-md" class="font-headline text-title-md block leading-none">Tibia HuntLab</span>
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Analytics Tático</span>
            </div>
          </div>
          <button id="toggle-sidebar-btn" type="button" aria-label="Recolher menu lateral" class="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">
            <span class="material-symbols-outlined text-[18px]">dock_to_left</span>
          </button>
        </div>

        <!-- Primary Navigation (4 Destinations) -->
        <nav aria-label="Navegação principal" class="flex flex-col gap-gutter-xs">
          <a href="#inicio" aria-current="page" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-label theme-accent-text">
            <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: &#39;FILL&#39; 1;">home</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Início</span>
          </a>
          <a href="#suprimentos" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container font-label transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]">science</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Suprimentos</span>
          </a>
          <a href="#dano-rotacao" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container font-label transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]">swords</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Dano &amp; Rotação</span>
          </a>
          <a href="#fontes" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container font-label transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]">menu_book</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Fontes</span>
          </a>
        </nav>
      </div>

      <!-- Active Profile Summary in Sidebar Footer -->
      <div class="sidebar-label p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
        <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">Perfil Ativo</span>
        <span id="sidebar-profile-text" data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface mt-gutter-xs block">MS · Tibia Global 100%</span>
      </div>
    </aside>

    <!-- Main Workspace Column -->
    <div class="flex-1 min-w-0 flex flex-col theme-surface">

      <!-- Clean Topbar -->
      <header class="h-16 px-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-md bg-light-surface dark:bg-dark-surface theme-surface">
        <div class="flex items-center gap-gutter-sm">
          <span data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">Hub de Decisão</span>
          <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">·</span>
          <span id="header-server-label" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Tibia Global 100%</span>
        </div>

        <div class="flex items-center gap-gutter-md">
          <!-- Server Quick Selector -->
          <div class="flex items-center gap-gutter-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded p-gutter-xs theme-card" role="group" aria-label="Seletor de servidor">
            <button type="button" data-server="Tibia Global 100%" class="server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">Tibia Global 100%</button>
            <button type="button" data-server="RubinOT" class="server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">RubinOT</button>
            <button type="button" data-server="Custom" class="server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">Custom</button>
          </div>

          <!-- Compact Appearance Control (4 Themes) -->
          <div class="relative">
            <button id="theme-menu-btn" type="button" aria-expanded="false" aria-controls="theme-dropdown" class="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary theme-card transition-colors duration-state-change">
              <span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary theme-accent-text">palette</span>
              <span id="current-theme-label" data-design-text-token="label-sm" class="font-label text-label-sm">Obsidian Gold</span>
              <span class="material-symbols-outlined text-[16px]">expand_more</span>
            </button>
            <div id="theme-dropdown" hidden class="absolute right-0 mt-gutter-xs w-52 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xs z-30 theme-card">
              <button type="button" data-theme-pick="obsidian-gold" class="w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded-sm text-left text-body-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
                <span>Obsidian Gold (Padrão)</span>
                <span class="w-3 h-3 rounded-full bg-gold-accent"></span>
              </button>
              <button type="button" data-theme-pick="midnight-slate" class="w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded-sm text-left text-body-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
                <span>Midnight Slate</span>
                <span class="w-3 h-3 rounded-full bg-slate-accent"></span>
              </button>
              <button type="button" data-theme-pick="amoled-black" class="w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded-sm text-left text-body-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
                <span>AMOLED Black</span>
                <span class="w-3 h-3 rounded-full bg-amoled-bg border border-amoled-border"></span>
              </button>
              <button type="button" data-theme-pick="clean-daylight" class="w-full flex items-center justify-between px-gutter-sm py-gutter-sm rounded-sm text-left text-body-sm hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high">
                <span>Clean Daylight</span>
                <span class="w-3 h-3 rounded-full bg-light-surface border border-light-outline"></span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Content -->
      <main class="flex-1 w-full max-w-6xl mx-auto p-gutter-xl flex flex-col gap-gutter-xl">

        <!-- Compact Hero with Optional Animated Cover Background -->
        <section id="hero-section" class="arcane-cover-active relative overflow-hidden rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl theme-card">
          <div class="arcane-mist absolute inset-0"></div>

          <div class="relative z-10 flex flex-col gap-gutter-lg">
            <div class="flex flex-wrap items-center justify-between gap-gutter-md">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">
                Plataforma Tática · Eficiência de Hunt
              </span>

              <!-- Optional Animated Cover Toggle -->
              <label class="inline-flex items-center gap-gutter-sm cursor-pointer select-none">
                <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Fundo de Capa Animado</span>
                <button id="cover-toggle-btn" type="button" role="switch" aria-checked="true" class="relative inline-flex h-6 w-11 items-center rounded-full bg-light-primary dark:bg-dark-primary transition-colors duration-state-change theme-accent-bg">
                  <span id="cover-toggle-thumb" class="inline-block h-4 w-4 transform rounded-full bg-light-on-primary dark:bg-dark-on-primary translate-x-6 transition-transform duration-state-change"></span>
                </button>
              </label>
            </div>

            <div class="max-w-3xl flex flex-col gap-gutter-sm">
              <h1 data-component-id="typography-display" data-component-type="typography" data-component-variant="display" data-design-text-token="display-lg" class="font-display text-display-lg text-light-on-surface dark:text-dark-on-surface text-balance">
                Decisões de hunt baseadas em custo real e dano por turno
              </h1>
              <p data-component-id="typography-body" data-component-type="typography" data-component-variant="body" data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty max-w-prose">
                Calcule o custo real por ponto de mana, monte rotações sem conflito de cooldown e compare resultados reais para Tibia Global e RubinOT.
              </p>
            </div>

            <!-- Quick Profile Selector (Vocation + Server) -->
            <div class="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
              <div class="flex flex-wrap items-center gap-gutter-md">
                <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Vocação:</span>
                <div role="tablist" aria-label="Selecionar vocação" class="inline-flex gap-gutter-xs p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                  <button type="button" role="tab" aria-selected="true" data-voc="MS" class="voc-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">MS</button>
                  <button type="button" role="tab" aria-selected="false" data-voc="ED" class="voc-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">ED</button>
                  <button type="button" role="tab" aria-selected="false" data-voc="EK" class="voc-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">EK</button>
                  <button type="button" role="tab" aria-selected="false" data-voc="RP" class="voc-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">RP</button>
                </div>
              </div>

              <div class="flex items-center gap-gutter-sm">
                <button data-component-id="button-with-icon" data-component-type="button" data-component-variant="with-icon" type="button" class="inline-flex items-center justify-center gap-gutter-sm min-h-[44px] px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label hover:opacity-90 transition-opacity duration-state-change theme-accent-bg">
                  <span class="material-symbols-outlined text-[18px]" aria-hidden="true">bolt</span>
                  <span data-design-text-token="label-lg" class="text-label-lg font-label">Simular Rotação</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- 3 Real-Time Summary / Action Shortcut Cards -->
        <section aria-label="Resumos em tempo real" class="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch">

          <!-- Card 1: Eficiência de Suprimentos -->
          <article data-component-id="card-action" data-component-type="card" data-component-variant="action" class="h-full flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <header class="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Eficiência de Suprimentos</h2>
                <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Melhor GP / Mana atual</p>
              </div>
              <span class="material-symbols-outlined text-light-primary dark:text-dark-primary theme-accent-text">science</span>
            </header>

            <div class="flex flex-col gap-gutter-xs py-gutter-sm">
              <p id="kpi-potion-value" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-primary dark:text-dark-primary theme-accent-text">0,72 gp/mana</p>
              <p id="kpi-potion-sub" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Great Mana Potion · 144 gp NPC · 200 mana</p>
            </div>

            <footer class="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Poções &amp; Cap</span>
              <a href="#suprimentos" class="inline-flex items-center gap-gutter-xs min-h-[36px] text-label-lg font-label text-light-primary dark:text-dark-primary hover:underline theme-accent-text">
                <span data-design-text-token="label-lg">Abrir Poções</span>
                <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
              </a>
            </footer>
          </article>

          <!-- Card 2: Simulador de Combate & RTC Caster -->
          <article data-component-id="card-action" data-component-type="card" data-component-variant="action" class="h-full flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <header class="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Simulador de Combate &amp; RTC</h2>
                <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Maior DPS na box (8 alvos)</p>
              </div>
              <span class="material-symbols-outlined text-light-primary dark:text-dark-primary theme-accent-text">swords</span>
            </header>

            <div class="flex flex-col gap-gutter-xs py-gutter-sm">
              <p id="kpi-dps-value" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-on-surface dark:text-dark-on-surface">3.480 DPS</p>
              <p id="kpi-dps-sub" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">Custo estimado · 184.200 gp/h</p>
            </div>

            <footer class="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">RTC Caster 0ms</span>
              <a href="#dano-rotacao" class="inline-flex items-center gap-gutter-xs min-h-[36px] text-label-lg font-label text-light-primary dark:text-dark-primary hover:underline theme-accent-text">
                <span data-design-text-token="label-lg">Simular Dano</span>
                <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
              </a>
            </footer>
          </article>

          <!-- Card 3: Avaliador de Hunt (Roadmap) -->
          <article data-component-id="card-action" data-component-type="card" data-component-variant="action" class="h-full flex flex-col justify-between gap-gutter-md p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <header class="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Avaliador de Hunt</h2>
                <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Comparativo XP/h vs Profit/h</p>
              </div>
              <span class="material-symbols-outlined text-light-on-surface-variant dark:text-dark-on-surface-variant">map</span>
            </header>

            <!-- Clean visual preview of XP/h vs Profit/h -->
            <div class="flex flex-col gap-gutter-xs py-gutter-xs border-y border-light-outline-variant dark:border-dark-outline-variant">
              <div class="flex items-center justify-between text-body-sm tabular-nums">
                <span class="text-light-on-surface dark:text-dark-on-surface">Cobra Bastion</span>
                <span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">6.2kk XP/h · +420k/h</span>
              </div>
              <div class="flex items-center justify-between text-body-sm tabular-nums">
                <span class="text-light-on-surface dark:text-dark-on-surface">Asura Mirror</span>
                <span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">5.4kk XP/h · +580k/h</span>
              </div>
            </div>

            <footer class="flex items-center justify-between">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Em breve · Roadmap</span>
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">v2.1</span>
            </footer>
          </article>
        </section>

        <!-- Recommended 3-Step Flow -->
        <section aria-label="Fluxo recomendado em 3 passos" class="rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg theme-card">
          <div class="flex items-center justify-between mb-gutter-md">
            <h2 data-design-text-token="headline-md" class="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">Fluxo Recomendado em 3 Passos</h2>
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Para decisões rápidas de hunt</span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg divide-y md:divide-y-0 md:divide-x divide-light-outline-variant dark:divide-dark-outline-variant">
            <div class="pt-gutter-sm md:pt-0 md:pr-gutter-md flex flex-col gap-gutter-xs">
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">Passo 1 · Suprimentos</span>
              <h3 data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Valide o custo de mana</h3>
              <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Compare preços de NPC e Market para definir o menor GP/Mana e sua capacidade em oz.</p>
            </div>

            <div class="pt-gutter-md md:pt-0 md:px-gutter-md flex flex-col gap-gutter-xs">
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">Passo 2 · Criatura</span>
              <h3 data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Aplique a matriz elemental</h3>
              <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Ajuste Level, ML/Skill e sensibilidades da criatura para ranquear magias e runas.</p>
            </div>

            <div class="pt-gutter-md md:pt-0 md:pl-gutter-md flex flex-col gap-gutter-xs">
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">Passo 3 · Rotação</span>
              <h3 data-design-text-token="title-md" class="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">Feche o ciclo no RTC Caster</h3>
              <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Monte até 4 slots de prioridade, evite conflitos de cooldown e veja o gasto total por hora.</p>
            </div>
          </div>
        </section>

      </main>
    </div>
  </div>

  <script>
    (function () {
      const root = document.documentElement;
      const themeBtn = document.getElementById('theme-menu-btn');
      const themeDropdown = document.getElementById('theme-dropdown');
      const currentThemeLabel = document.getElementById('current-theme-label');
      const themeNames = {
        'obsidian-gold': 'Obsidian Gold',
        'midnight-slate': 'Midnight Slate',
        'amoled-black': 'AMOLED Black',
        'clean-daylight': 'Clean Daylight'
      };

      themeBtn.addEventListener('click', function () {
        const isOpen = !themeDropdown.hasAttribute('hidden');
        if (isOpen) {
          themeDropdown.setAttribute('hidden', '');
          themeBtn.setAttribute('aria-expanded', 'false');
        } else {
          themeDropdown.removeAttribute('hidden');
          themeBtn.setAttribute('aria-expanded', 'true');
        }
      });

      document.querySelectorAll('[data-theme-pick]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const picked = btn.getAttribute('data-theme-pick');
          root.setAttribute('data-theme', picked);
          if (picked === 'clean-daylight') {
            root.classList.remove('dark');
          } else {
            root.classList.add('dark');
          }
          currentThemeLabel.textContent = themeNames[picked];
          themeDropdown.setAttribute('hidden', '');
          themeBtn.setAttribute('aria-expanded', 'false');
        });
      });

      // Animated cover toggle
      const heroSection = document.getElementById('hero-section');
      const coverToggleBtn = document.getElementById('cover-toggle-btn');
      const coverToggleThumb = document.getElementById('cover-toggle-thumb');
      coverToggleBtn.addEventListener('click', function () {
        const active = coverToggleBtn.getAttribute('aria-checked') === 'true';
        const next = !active;
        coverToggleBtn.setAttribute('aria-checked', String(next));
        if (next) {
          heroSection.classList.add('arcane-cover-active');
          coverToggleThumb.classList.add('translate-x-6');
          coverToggleThumb.classList.remove('translate-x-1');
        } else {
          heroSection.classList.remove('arcane-cover-active');
          coverToggleThumb.classList.remove('translate-x-6');
          coverToggleThumb.classList.add('translate-x-1');
        }
      });

      // Vocation & Server live summary updates
      const vocData = {
        MS: { potion: '0,72 gp/mana', potionSub: 'Great Mana Potion · 144 gp NPC · 200 mana', dps: '3.480 DPS', cost: 'Custo estimado · 184.200 gp/h' },
        ED: { potion: '0,72 gp/mana', potionSub: 'Great Mana Potion · 144 gp NPC · 200 mana', dps: '3.290 DPS', cost: 'Custo estimado · 196.400 gp/h' },
        EK: { potion: '0,56 gp/mana', potionSub: 'Strong Mana Potion · 93 gp NPC · 165 mana', dps: '2.940 DPS', cost: 'Custo estimado · 142.800 gp/h' },
        RP: { potion: '0,81 gp/mana', potionSub: 'Great Spirit Potion · 228 gp NPC · 190 mana', dps: '3.610 DPS', cost: 'Custo estimado · 168.500 gp/h' }
      };
      let activeVoc = 'MS';
      let activeServer = 'Tibia Global 100%';

      function syncProfile() {
        document.getElementById('sidebar-profile-text').textContent = activeVoc + ' · ' + activeServer;
        document.getElementById('header-server-label').textContent = activeServer;
        const d = vocData[activeVoc];
        document.getElementById('kpi-potion-value').textContent = d.potion;
        document.getElementById('kpi-potion-sub').textContent = d.potionSub;
        document.getElementById('kpi-dps-value').textContent = d.dps;
        document.getElementById('kpi-dps-sub').textContent = d.cost;
      }

      document.querySelectorAll('.voc-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeVoc = btn.getAttribute('data-voc');
          document.querySelectorAll('.voc-btn').forEach(function (b) {
            b.setAttribute('aria-selected', 'false');
            b.className = 'voc-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface';
          });
          btn.setAttribute('aria-selected', 'true');
          btn.className = 'voc-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
          syncProfile();
        });
      });

      document.querySelectorAll('.server-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeServer = btn.getAttribute('data-server');
          document.querySelectorAll('.server-btn').forEach(function (b) {
            b.className = 'server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface';
          });
          btn.className = 'server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
          syncProfile();
        });
      });

      // Sidebar collapse
      const sidebar = document.getElementById('app-sidebar');
      const toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
      let collapsed = false;
      toggleSidebarBtn.addEventListener('click', function () {
        collapsed = !collapsed;
        sidebar.classList.toggle('w-64', !collapsed);
        sidebar.classList.toggle('w-20', collapsed);
        document.querySelectorAll('.sidebar-label').forEach(function (el) {
          if (collapsed) el.setAttribute('hidden', '');
          else el.removeAttribute('hidden');
        });
      });
    })();
  </script>


</body></html>