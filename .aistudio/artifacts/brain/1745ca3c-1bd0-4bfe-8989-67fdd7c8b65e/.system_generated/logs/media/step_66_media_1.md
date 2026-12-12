<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Laboratório de Suprimentos</title>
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
  </style>
</head>
<body class="bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased">
  <div class="min-h-[1024px] flex" data-stitch-vh="min-h-[1024px]===min-h-screen">

    <!-- Collapsible Left Sidebar (App Shell Parity) -->
    <aside id="app-sidebar" class="w-64 shrink-0 min-h-[1024px] bg-light-surface-container-low dark:bg-dark-surface-container-low border-r border-light-outline-variant dark:border-dark-outline-variant flex flex-col justify-between p-gutter-md theme-card transition-all duration-surface-enter" data-stitch-vh="min-h-[1024px]===min-h-screen">
      <div class="flex flex-col gap-gutter-lg">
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

        <nav aria-label="Navegação principal" class="flex flex-col gap-gutter-xs">
          <a href="#inicio" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container font-label transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]">home</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Início</span>
          </a>
          <a href="#suprimentos" aria-current="page" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-label theme-accent-text">
            <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: &#39;FILL&#39; 1;">science</span>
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

      <div class="sidebar-label p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
        <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">Perfil Ativo</span>
        <span id="sidebar-profile-text" data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface mt-gutter-xs block">MS · Tibia Global 100%</span>
      </div>
    </aside>

    <!-- Main Workspace Column -->
    <div class="flex-1 min-w-0 flex flex-col theme-surface">

      <!-- Clean Topbar (App Shell Parity) -->
      <header class="h-16 px-gutter-lg border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-md bg-light-surface dark:bg-dark-surface theme-surface">
        <div class="flex items-center gap-gutter-sm">
          <span data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">Laboratório de Suprimentos</span>
          <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">·</span>
          <span id="header-server-label" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Tibia Global 100%</span>
        </div>

        <div class="flex items-center gap-gutter-md">
          <div class="flex items-center gap-gutter-xs bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded p-gutter-xs theme-card" role="group" aria-label="Seletor de servidor">
            <button type="button" data-server="Tibia Global 100%" class="server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">Tibia Global 100%</button>
            <button type="button" data-server="RubinOT" class="server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">RubinOT</button>
            <button type="button" data-server="Custom" class="server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">Custom</button>
          </div>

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
      <main class="flex-1 w-full max-w-6xl mx-auto p-gutter-xl flex flex-col gap-gutter-lg">

        <!-- Page Heading & Primary Action -->
        <div class="flex flex-wrap items-end justify-between gap-gutter-md">
          <div class="flex flex-col gap-gutter-xs">
            <h1 data-design-text-token="headline-lg" class="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">Suprimentos &amp; Eficiência de Poções</h1>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Compare custo real por ponto de mana ou vida, edite valores do Market e planeje sua capacidade.</p>
          </div>
          <button id="open-new-potion-btn" data-component-id="button-with-icon" data-component-type="button" data-component-variant="with-icon" type="button" class="inline-flex items-center justify-center gap-gutter-sm min-h-[44px] px-gutter-md py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label hover:opacity-90 transition-opacity duration-state-change theme-accent-bg">
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span data-design-text-token="label-lg" class="text-label-lg font-label">+ Nova Poção</span>
          </button>
        </div>

        <!-- 3 Fixed Highlight KPIs -->
        <section aria-label="KPIs em destaque" class="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full flex flex-col gap-gutter-xs p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <div class="flex items-center justify-between">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Menor GP / Mana</span>
              <span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary theme-accent-text">water_drop</span>
            </div>
            <p id="kpi-best-mana" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-primary dark:text-dark-primary theme-accent-text">0,56 gp</p>
            <span data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Strong Mana Potion · 93 gp NPC</span>
          </article>

          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full flex flex-col gap-gutter-xs p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <div class="flex items-center justify-between">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Menor GP / Vida</span>
              <span class="material-symbols-outlined text-[18px] text-success">favorite</span>
            </div>
            <p id="kpi-best-hp" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-on-surface dark:text-dark-on-surface">0,31 gp</p>
            <span data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Great Health Potion · 225 gp NPC</span>
          </article>

          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full flex flex-col gap-gutter-xs p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <div class="flex items-center justify-between">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Melhor Densidade (pts/oz)</span>
              <span class="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary theme-accent-text">weight</span>
            </div>
            <p id="kpi-best-density" data-design-text-token="mono-metric" class="font-mono text-mono-metric tabular-nums text-light-on-surface dark:text-dark-on-surface">225,8 pts/oz</p>
            <span data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Ultimate Mana Potion · 3,10 oz</span>
          </article>
        </section>

        <!-- Clean Sub-Tabs (Progressive Disclosure) -->
        <div data-component-id="tabs-horizontal" data-component-type="tabs" data-component-variant="horizontal" class="flex flex-col gap-gutter-md">
          <div role="tablist" aria-label="Sub-abas do laboratório" class="inline-flex flex-wrap self-start gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <button role="tab" id="tab-calc" aria-selected="true" aria-controls="panel-calc" tabindex="0" class="subtab-btn min-h-[40px] px-gutter-md py-gutter-xs rounded-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg theme-accent-bg">Calculadora Rápida</button>
            <button role="tab" id="tab-table" aria-selected="false" aria-controls="panel-table" tabindex="-1" class="subtab-btn min-h-[40px] px-gutter-md py-gutter-xs rounded-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-lg">Comparativo NPC/Market</button>
            <button role="tab" id="tab-cap" aria-selected="false" aria-controls="panel-cap" tabindex="-1" class="subtab-btn min-h-[40px] px-gutter-md py-gutter-xs rounded-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-lg">Simulador de Carga/Cap</button>
          </div>

          <!-- Panel 1: Calculadora Rápida -->
          <section role="tabpanel" id="panel-calc" aria-labelledby="tab-calc" class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            <div class="lg:col-span-7 p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md theme-card">
              <h2 data-design-text-token="headline-md" class="font-headline text-headline-md">Calculadora Unitária de Lote</h2>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label class="flex flex-col gap-gutter-xs">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Poção</span>
                  <select id="calc-potion-select" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-md px-gutter-sm theme-surface">
                    <option value="ump">Ultimate Mana Potion (500 mana)</option>
                    <option value="gmp" selected>Great Mana Potion (200 mana)</option>
                    <option value="smp">Strong Mana Potion (165 mana)</option>
                    <option value="usp">Ultimate Spirit Potion (190 mana / 520 vida)</option>
                    <option value="shp">Supreme Health Potion (875 vida)</option>
                  </select>
                </label>

                <label class="flex flex-col gap-gutter-xs">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Quantidade na Backpack</span>
                  <input id="calc-qty-input" type="number" min="1" step="50" value="600" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-md tabular-nums px-gutter-sm theme-surface">
                </label>

                <label class="flex flex-col gap-gutter-xs">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Fonte de Preço</span>
                  <select id="calc-source-select" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-md px-gutter-sm theme-surface">
                    <option value="npc">NPC Oficial</option>
                    <option value="market">Market (Editável)</option>
                  </select>
                </label>

                <label class="flex flex-col gap-gutter-xs">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Preço Unitário (gp)</span>
                  <input id="calc-price-input" type="number" min="1" value="144" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-md tabular-nums px-gutter-sm theme-surface">
                </label>
              </div>
            </div>

            <div class="lg:col-span-5 p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md theme-card">
              <h3 data-design-text-token="title-md" class="font-title text-title-md">Resumo do Lote</h3>
              <div class="flex flex-col gap-gutter-sm divide-y divide-light-outline-variant dark:divide-dark-outline-variant tabular-nums">
                <div class="flex items-center justify-between pt-gutter-xs">
                  <span class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Investimento Total</span>
                  <span id="calc-res-total-gp" class="font-mono text-headline-md text-light-primary dark:text-dark-primary theme-accent-text">86.400 gp</span>
                </div>
                <div class="flex items-center justify-between pt-gutter-sm">
                  <span class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Recuperação Total</span>
                  <span id="calc-res-total-pts" class="font-mono text-body-md">120.000 mana</span>
                </div>
                <div class="flex items-center justify-between pt-gutter-sm">
                  <span class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Peso Total (Cap)</span>
                  <span id="calc-res-total-oz" class="font-mono text-body-md">1.860,0 oz</span>
                </div>
                <div class="flex items-center justify-between pt-gutter-sm">
                  <span class="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Custo Efetivo</span>
                  <span id="calc-res-gp-per-pt" class="font-mono text-body-md">0,720 gp/pt</span>
                </div>
              </div>
            </div>
          </section>

          <!-- Panel 2: Comparativo NPC/Market -->
          <section role="tabpanel" id="panel-table" aria-labelledby="tab-table" hidden class="flex flex-col gap-gutter-md">
            <div class="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
              <div class="flex items-center gap-gutter-sm flex-1 min-w-[240px]">
                <span class="material-symbols-outlined text-light-on-surface-variant dark:text-dark-on-surface-variant">search</span>
                <input id="potion-search" type="search" placeholder="Buscar poção (ex: Ultimate Mana)..." class="w-full min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
              </div>

              <div class="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filtrar por vocação">
                <button type="button" data-filter-voc="ALL" class="voc-filter-btn min-h-[36px] px-gutter-sm rounded-sm text-label-sm font-label bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">Todas</button>
                <button type="button" data-filter-voc="MS/ED" class="voc-filter-btn min-h-[36px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">MS · ED</button>
                <button type="button" data-filter-voc="EK" class="voc-filter-btn min-h-[36px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">EK</button>
                <button type="button" data-filter-voc="RP" class="voc-filter-btn min-h-[36px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface">RP</button>
              </div>
            </div>

            <div class="overflow-x-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <th class="py-gutter-sm px-gutter-md">Poção</th>
                    <th class="py-gutter-sm px-gutter-md">Vocação</th>
                    <th class="py-gutter-sm px-gutter-md text-right">NPC (gp)</th>
                    <th class="py-gutter-sm px-gutter-md text-right">Market (gp)</th>
                    <th class="py-gutter-sm px-gutter-md text-right">Média Pts</th>
                    <th class="py-gutter-sm px-gutter-md text-right">Peso (oz)</th>
                    <th class="py-gutter-sm px-gutter-md text-right">GP / Pt</th>
                    <th class="py-gutter-sm px-gutter-md text-right">Pts / oz</th>
                  </tr>
                </thead>
                <tbody id="potion-table-body" class="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-mono text-mono-sm tabular-nums">
                  <!-- Populated by script -->
                </tbody>
              </table>
            </div>
          </section>

          <!-- Panel 3: Simulador de Carga/Cap -->
          <section role="tabpanel" id="panel-cap" aria-labelledby="tab-cap" hidden class="flex flex-col gap-gutter-md">
            <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-gutter-lg theme-card">
              <label class="flex items-center gap-gutter-sm">
                <span class="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">Capacidade livre (oz):</span>
                <input id="cap-oz-input" type="number" min="100" step="100" value="3200" class="w-28 min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
              </label>
              <label class="flex items-center gap-gutter-sm">
                <span class="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">Duração da hunt (h):</span>
                <input id="cap-hours-input" type="number" min="0.5" max="8" step="0.5" value="2" class="w-24 min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
              </label>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
              <article class="p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md theme-card">
                <div class="flex items-center justify-between">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Opção A</span>
                  <select id="cmp-a-select" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
                    <option value="gmp" selected>Great Mana Potion</option>
                    <option value="ump">Ultimate Mana Potion</option>
                    <option value="smp">Strong Mana Potion</option>
                  </select>
                </div>
                <div id="cmp-a-stats" class="flex flex-col gap-gutter-xs font-mono text-mono-sm tabular-nums"></div>
              </article>

              <article class="p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md theme-card">
                <div class="flex items-center justify-between">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Opção B</span>
                  <select id="cmp-b-select" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
                    <option value="ump" selected>Ultimate Mana Potion</option>
                    <option value="gmp">Great Mana Potion</option>
                    <option value="smp">Strong Mana Potion</option>
                  </select>
                </div>
                <div id="cmp-b-stats" class="flex flex-col gap-gutter-xs font-mono text-mono-sm tabular-nums"></div>
              </article>
            </div>
          </section>
        </div>
      </main>
    </div>
  </div>

  <!-- Add New Potion Inline Modal -->
  <div id="new-potion-modal" hidden class="fixed inset-0 z-50 bg-amoled-bg/70 flex items-center justify-center p-gutter-md">
    <div class="w-full max-w-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md theme-card">
      <div class="flex items-center justify-between">
        <h2 data-design-text-token="headline-md" class="font-headline text-headline-md">Adicionar Poção Customizada</h2>
        <button id="close-modal-btn" type="button" aria-label="Fechar" class="w-9 h-9 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
      <div class="flex flex-col gap-gutter-sm">
        <input id="new-pot-name" type="text" placeholder="Nome (ex: Elixir RubinOT)" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
        <div class="grid grid-cols-3 gap-gutter-sm">
          <input id="new-pot-price" type="number" placeholder="Preço gp" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm px-gutter-sm theme-surface">
          <input id="new-pot-pts" type="number" placeholder="Média pts" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm px-gutter-sm theme-surface">
          <input id="new-pot-oz" type="number" step="0.1" placeholder="Peso oz" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm px-gutter-sm theme-surface">
        </div>
      </div>
      <button id="save-new-potion-btn" type="button" class="min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg theme-accent-bg">Salvar na Tabela</button>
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
          if (picked === 'clean-daylight') root.classList.remove('dark');
          else root.classList.add('dark');
          currentThemeLabel.textContent = themeNames[picked];
          themeDropdown.setAttribute('hidden', '');
          themeBtn.setAttribute('aria-expanded', 'false');
        });
      });

      // Server selector
      document.querySelectorAll('.server-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const srv = btn.getAttribute('data-server');
          document.getElementById('header-server-label').textContent = srv;
          document.getElementById('sidebar-profile-text').textContent = 'MS · ' + srv;
          document.querySelectorAll('.server-btn').forEach(function (b) {
            b.className = 'server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface';
          });
          btn.className = 'server-btn min-h-[32px] px-gutter-sm rounded-sm text-label-sm font-label bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
        });
      });

      // Sub-tabs switching
      const tabs = document.querySelectorAll('.subtab-btn');
      tabs.forEach(function (t) {
        t.addEventListener('click', function () {
          tabs.forEach(function (other) {
            other.setAttribute('aria-selected', 'false');
            other.setAttribute('tabindex', '-1');
            other.className = 'subtab-btn min-h-[40px] px-gutter-md py-gutter-xs rounded-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface font-label text-label-lg';
            document.getElementById(other.getAttribute('aria-controls')).setAttribute('hidden', '');
          });
          t.setAttribute('aria-selected', 'true');
          t.setAttribute('tabindex', '0');
          t.className = 'subtab-btn min-h-[40px] px-gutter-md py-gutter-xs rounded-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg theme-accent-bg';
          document.getElementById(t.getAttribute('aria-controls')).removeAttribute('hidden');
        });
      });

      // Potions dataset
      const potions = [
        { id: 'smp', name: 'Strong Mana Potion', voc: 'EK', npc: 93, market: 86, pts: 165, oz: 2.9, type: 'mana' },
        { id: 'gmp', name: 'Great Mana Potion', voc: 'MS/ED', npc: 144, market: 132, pts: 200, oz: 3.1, type: 'mana' },
        { id: 'ump', name: 'Ultimate Mana Potion', voc: 'MS/ED', npc: 438, market: 410, pts: 500, oz: 3.1, type: 'mana' },
        { id: 'usp', name: 'Ultimate Spirit Potion', voc: 'RP', npc: 438, market: 420, pts: 710, oz: 3.1, type: 'hybrid' },
        { id: 'ghp', name: 'Great Health Potion', voc: 'EK', npc: 225, market: 210, pts: 500, oz: 3.1, type: 'hp' },
        { id: 'uhp', name: 'Ultimate Health Potion', voc: 'EK', npc: 379, market: 340, pts: 750, oz: 3.1, type: 'hp' },
        { id: 'shp', name: 'Supreme Health Potion', voc: 'EK', npc: 625, market: 590, pts: 875, oz: 3.1, type: 'hp' }
      ];

      // Unit calculator
      function updateCalc() {
        const id = document.getElementById('calc-potion-select').value;
        const p = potions.find(function (item) { return item.id === id; }) || potions[1];
        const qty = Number(document.getElementById('calc-qty-input').value) || 0;
        const src = document.getElementById('calc-source-select').value;
        const priceInput = document.getElementById('calc-price-input');
        const unitPrice = Number(priceInput.value) || (src === 'npc' ? p.npc : p.market);
        const totalGp = qty * unitPrice;
        const totalPts = qty * p.pts;
        const totalOz = qty * p.oz;
        const gpPerPt = totalPts > 0 ? totalGp / totalPts : 0;

        document.getElementById('calc-res-total-gp').textContent = totalGp.toLocaleString('pt-BR') + ' gp';
        document.getElementById('calc-res-total-pts').textContent = totalPts.toLocaleString('pt-BR') + (p.type === 'hp' ? ' vida' : ' mana');
        document.getElementById('calc-res-total-oz').textContent = totalOz.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' oz';
        document.getElementById('calc-res-gp-per-pt').textContent = gpPerPt.toFixed(3).replace('.', ',') + ' gp/pt';
      }

      document.getElementById('calc-potion-select').addEventListener('change', function () {
        const p = potions.find(function (item) { return item.id === this.value; }.bind(this));
        const src = document.getElementById('calc-source-select').value;
        if (p) document.getElementById('calc-price-input').value = src === 'npc' ? p.npc : p.market;
        updateCalc();
      });
      document.getElementById('calc-source-select').addEventListener('change', function () {
        const id = document.getElementById('calc-potion-select').value;
        const p = potions.find(function (item) { return item.id === id; });
        if (p) document.getElementById('calc-price-input').value = this.value === 'npc' ? p.npc : p.market;
        updateCalc();
      });
      document.getElementById('calc-qty-input').addEventListener('input', updateCalc);
      document.getElementById('calc-price-input').addEventListener('input', updateCalc);
      updateCalc();

      // Table rendering
      let activeFilter = 'ALL';
      function renderTable() {
        const q = document.getElementById('potion-search').value.toLowerCase();
        const tbody = document.getElementById('potion-table-body');
        tbody.innerHTML = '';
        potions
          .filter(function (p) { return activeFilter === 'ALL' || p.voc === activeFilter; })
          .filter(function (p) { return p.name.toLowerCase().includes(q); })
          .forEach(function (p) {
            const gpPt = (p.market / p.pts).toFixed(2).replace('.', ',');
            const ptsOz = (p.pts / p.oz).toFixed(1).replace('.', ',');
            const tr = document.createElement('tr');
            tr.innerHTML =
              '<td class="py-gutter-sm px-gutter-md font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">' + p.name + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-light-on-surface-variant dark:text-dark-on-surface-variant">' + p.voc + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right">' + p.npc + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right text-light-primary dark:text-dark-primary theme-accent-text">' + p.market + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right">' + p.pts + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right">' + p.oz.toFixed(1).replace('.', ',') + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right">' + gpPt + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right">' + ptsOz + '</td>';
            tbody.appendChild(tr);
          });
      }
      renderTable();

      document.getElementById('potion-search').addEventListener('input', renderTable);
      document.querySelectorAll('.voc-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeFilter = btn.getAttribute('data-filter-voc');
          document.querySelectorAll('.voc-filter-btn').forEach(function (b) {
            b.className = 'voc-filter-btn min-h-[36px] px-gutter-sm rounded-sm text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface';
          });
          btn.className = 'voc-filter-btn min-h-[36px] px-gutter-sm rounded-sm text-label-sm font-label bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
          renderTable();
        });
      });

      // Side-by-side Cap Comparator
      function renderCap() {
        const cap = Number(document.getElementById('cap-oz-input').value) || 3200;
        const hrs = Number(document.getElementById('cap-hours-input').value) || 2;
        ['a', 'b'].forEach(function (side) {
          const id = document.getElementById('cmp-' + side + '-select').value;
          const p = potions.find(function (item) { return item.id === id; }) || potions[1];
          const maxQty = Math.floor(cap / p.oz);
          const totalPts = maxQty * p.pts;
          const totalGp = maxQty * p.market;
          const ptsPerHour = Math.round(totalPts / hrs);
          document.getElementById('cmp-' + side + '-stats').innerHTML =
            '<div class="flex justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant"><span class="font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">Máximo na Cap</span><span>' + maxQty.toLocaleString('pt-BR') + ' un</span></div>' +
            '<div class="flex justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant"><span class="font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">Mana Total</span><span>' + totalPts.toLocaleString('pt-BR') + '</span></div>' +
            '<div class="flex justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant"><span class="font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">Sustentação / h</span><span>' + ptsPerHour.toLocaleString('pt-BR') + ' /h</span></div>' +
            '<div class="flex justify-between pt-gutter-xs"><span class="font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">Custo Total</span><span class="text-light-primary dark:text-dark-primary theme-accent-text">' + totalGp.toLocaleString('pt-BR') + ' gp</span></div>';
        });
      }
      ['cap-oz-input', 'cap-hours-input', 'cmp-a-select', 'cmp-b-select'].forEach(function (id) {
        document.getElementById(id).addEventListener('input', renderCap);
        document.getElementById(id).addEventListener('change', renderCap);
      });
      renderCap();

      // Modal
      const modal = document.getElementById('new-potion-modal');
      document.getElementById('open-new-potion-btn').addEventListener('click', function () { modal.removeAttribute('hidden'); });
      document.getElementById('close-modal-btn').addEventListener('click', function () { modal.setAttribute('hidden', ''); });
      document.getElementById('save-new-potion-btn').addEventListener('click', function () {
        const name = document.getElementById('new-pot-name').value.trim();
        const price = Number(document.getElementById('new-pot-price').value) || 200;
        const pts = Number(document.getElementById('new-pot-pts').value) || 300;
        const oz = Number(document.getElementById('new-pot-oz').value) || 3.1;
        if (name) {
          potions.unshift({ id: 'custom-' + Date.now(), name: name, voc: 'Custom', npc: price, market: price, pts: pts, oz: oz, type: 'mana' });
          renderTable();
          modal.setAttribute('hidden', '');
        }
      });

      // Sidebar collapse
      const sidebar = document.getElementById('app-sidebar');
      let collapsed = false;
      document.getElementById('toggle-sidebar-btn').addEventListener('click', function () {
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