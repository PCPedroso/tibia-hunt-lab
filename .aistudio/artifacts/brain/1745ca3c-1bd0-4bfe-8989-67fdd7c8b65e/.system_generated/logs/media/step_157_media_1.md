<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Simulador de Dano &amp; Rotação</title>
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
          <a href="#suprimentos" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container font-label transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]">science</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Suprimentos</span>
          </a>
          <a href="#dano-rotacao" aria-current="page" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-label theme-accent-text">
            <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: &#39;FILL&#39; 1;">swords</span>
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
          <span data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">Simulador de Dano &amp; Rotação</span>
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

      <!-- Main 2-Column Content -->
      <main class="flex-1 w-full max-w-6xl mx-auto p-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">

        <!-- Left Column (8 cols): Bloco A + Bloco B -->
        <div class="lg:col-span-8 flex flex-col gap-gutter-lg">

          <!-- Bloco A — Personagem & Criatura -->
          <details open class="rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg theme-card">
            <summary class="flex items-center justify-between cursor-pointer list-none">
              <div>
                <h1 data-design-text-token="headline-md" class="font-headline text-headline-md">Bloco A · Personagem &amp; Criatura</h1>
                <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Escala 500+, Wheel of Destiny, mitigação e matriz elemental</p>
              </div>
              <span class="material-symbols-outlined text-light-on-surface-variant dark:text-dark-on-surface-variant">expand_more</span>
            </summary>

            <div class="mt-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md">
              <!-- Numeric Inputs -->
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Level (500+)</span>
                  <input id="in-level" type="number" value="540" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">ML / Skill</span>
                  <input id="in-skill" type="number" value="118" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Crítico (%)</span>
                  <input id="in-crit" type="number" value="10" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Alvos na Box</span>
                  <input id="in-targets" type="number" min="1" max="12" value="8" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Wheel (%)</span>
                  <input id="in-wheel" type="number" value="12" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
                <label class="flex flex-col gap-gutter-xs">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Mitigação (%)</span>
                  <input id="in-mit" type="number" value="8" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
                <label class="flex flex-col gap-gutter-xs col-span-2">
                  <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Escala do Servidor (%)</span>
                  <input id="in-srv-scale" type="number" value="100" class="min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm tabular-nums px-gutter-sm theme-surface">
                </label>
              </div>

              <!-- 4x2 Elemental Sensitivity Matrix -->
              <div class="flex flex-col gap-gutter-xs">
                <div class="flex items-center justify-between">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Matriz Elemental da Criatura</span>
                  <span class="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">&lt;100% resistência · &gt;100% fraqueza</span>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs" id="element-matrix">
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Physical</span>
                    <input type="number" value="100" data-el="Physical" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Earth</span>
                    <input type="number" value="90" data-el="Earth" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums text-error focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Fire</span>
                    <input type="number" value="115" data-el="Fire" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums text-success focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Death</span>
                    <input type="number" value="85" data-el="Death" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums text-error focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Energy</span>
                    <input type="number" value="100" data-el="Energy" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Holy</span>
                    <input type="number" value="110" data-el="Holy" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums text-success focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Ice</span>
                    <input type="number" value="120" data-el="Ice" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums text-success focus:ring-0">
                  </label>
                  <label class="flex items-center justify-between p-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant theme-surface">
                    <span class="text-label-sm font-label">Healing</span>
                    <input type="number" value="100" data-el="Healing" class="el-input w-16 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
                  </label>
                </div>
              </div>
            </div>
          </details>

          <!-- Bloco B — Tabela de Magias e Runas -->
          <details open class="rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg theme-card">
            <summary class="flex items-center justify-between cursor-pointer list-none">
              <div>
                <h2 data-design-text-token="headline-md" class="font-headline text-headline-md">Bloco B · Magias e Runas</h2>
                <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Ordenado por DPS na box com Base Power oficial</p>
              </div>
              <span class="material-symbols-outlined text-light-on-surface-variant dark:text-dark-on-surface-variant">expand_more</span>
            </summary>

            <div class="mt-gutter-md overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <th class="py-gutter-sm pr-gutter-sm">Magia / Runa</th>
                    <th class="py-gutter-sm px-gutter-sm text-right">Mín ~ Máx</th>
                    <th class="py-gutter-sm px-gutter-sm text-right">Média Crit</th>
                    <th class="py-gutter-sm px-gutter-sm text-right">DPS Box</th>
                    <th class="py-gutter-sm px-gutter-sm text-right">Dano/Mana</th>
                    <th class="py-gutter-sm px-gutter-sm text-right">GP/1k</th>
                    <th class="py-gutter-sm pl-gutter-sm text-right">Base · Fonte</th>
                  </tr>
                </thead>
                <tbody id="spell-table-body" class="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-mono text-mono-sm tabular-nums">
                  <!-- Populated by JS -->
                </tbody>
              </table>
            </div>
          </details>
        </div>

        <!-- Right Column (4 cols, Sticky): Bloco C — Simulador de Rotação (RTC Caster 0ms) -->
        <aside class="lg:col-span-4 lg:sticky lg:top-6 flex flex-col gap-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg theme-card">
          <div class="flex items-center justify-between">
            <div>
              <h2 data-design-text-token="headline-md" class="font-headline text-headline-md">RTC Caster 0ms</h2>
              <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Ciclo Fixo · 4 Slots de Prioridade</p>
            </div>
            <span class="material-symbols-outlined text-light-primary dark:text-dark-primary theme-accent-text">timer</span>
          </div>

          <!-- 4 Priority Slots -->
          <div class="flex flex-col gap-gutter-xs">
            <label class="flex items-center justify-between gap-gutter-sm">
              <span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">1º</span>
              <select id="slot-1" class="slot-select flex-1 min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
                <option value="ue_ice" selected>Rage of the Skies / UE (4s CD)</option>
                <option value="vis_hur">Energy Wave (4s CD)</option>
                <option value="ava">Avalanche Rune (2s CD)</option>
                <option value="gfb">GFB Rune (2s CD)</option>
              </select>
            </label>
            <label class="flex items-center justify-between gap-gutter-sm">
              <span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">2º</span>
              <select id="slot-2" class="slot-select flex-1 min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
                <option value="vis_hur" selected>Energy Wave (4s CD)</option>
                <option value="ava">Avalanche Rune (2s CD)</option>
                <option value="gfb">GFB Rune (2s CD)</option>
                <option value="none">— Opcional (Vazio) —</option>
              </select>
            </label>
            <label class="flex items-center justify-between gap-gutter-sm">
              <span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">3º</span>
              <select id="slot-3" class="slot-select flex-1 min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
                <option value="ava" selected>Avalanche Rune (2s CD)</option>
                <option value="gfb">GFB Rune (2s CD)</option>
                <option value="stone">Stone Shower (2s CD)</option>
                <option value="none">— Opcional (Vazio) —</option>
              </select>
            </label>
            <label class="flex items-center justify-between gap-gutter-sm">
              <span class="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">4º</span>
              <select id="slot-4" class="slot-select flex-1 min-h-[40px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-surface">
                <option value="none" selected>— Opcional (Vazio) —</option>
                <option value="gfb">GFB Rune (2s CD)</option>
                <option value="sd">Sudden Death (2s CD)</option>
              </select>
            </label>
          </div>

          <!-- Cooldown / Efficiency Alert Banner -->
          <div id="cooldown-alert" hidden class="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-warning text-body-sm flex items-start gap-gutter-xs theme-surface">
            <span class="material-symbols-outlined text-[18px] text-warning shrink-0">warning</span>
            <span id="cooldown-alert-msg">Conflito de grupo detectado: duas runas de área seguidas reduzem o DPS efetivo.</span>
          </div>

          <!-- Editable Rune Prices -->
          <div class="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs">
            <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Preço das Runas (gp)</span>
            <div class="grid grid-cols-2 gap-gutter-xs">
              <label class="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm theme-surface">
                <span>Ava</span>
                <input id="price-ava" type="number" value="57" class="w-12 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
              </label>
              <label class="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm theme-surface">
                <span>GFB</span>
                <input id="price-gfb" type="number" value="57" class="w-12 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
              </label>
              <label class="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm theme-surface">
                <span>Stone</span>
                <input id="price-stone" type="number" value="41" class="w-12 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
              </label>
              <label class="flex items-center justify-between px-gutter-sm py-gutter-xs rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-label-sm theme-surface">
                <span>SD</span>
                <input id="price-sd" type="number" value="135" class="w-12 text-right bg-transparent border-0 p-0 font-mono text-mono-sm tabular-nums focus:ring-0">
              </label>
            </div>
          </div>

          <!-- Result Panel -->
          <div class="pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs tabular-nums">
            <div class="flex items-baseline justify-between">
              <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">DPS Real</span>
              <span id="rtc-dps" class="font-mono text-mono-metric text-light-primary dark:text-dark-primary theme-accent-text">3.480 DPS</span>
            </div>
            <div class="flex justify-between text-body-sm">
              <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Mana / hora</span>
              <span id="rtc-mana-h" class="font-mono">142.000</span>
            </div>
            <div class="flex justify-between text-body-sm">
              <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Gasto Mana / h</span>
              <span id="rtc-cost-mana" class="font-mono">102.240 gp</span>
            </div>
            <div class="flex justify-between text-body-sm">
              <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">Gasto Runas / h</span>
              <span id="rtc-cost-runes" class="font-mono">81.960 gp</span>
            </div>
            <div class="flex justify-between pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant font-title text-title-md">
              <span>Gasto Total / h</span>
              <span id="rtc-cost-total" class="font-mono text-light-primary dark:text-dark-primary theme-accent-text">184.200 gp</span>
            </div>
          </div>
        </aside>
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
        if (isOpen) { themeDropdown.setAttribute('hidden', ''); themeBtn.setAttribute('aria-expanded', 'false'); }
        else { themeDropdown.removeAttribute('hidden'); themeBtn.setAttribute('aria-expanded', 'true'); }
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

      const spells = [
        { name: 'Rage of the Skies', el: 'Energy', min: 520, max: 890, mana: 600, base: 145, cd: 4, rune: false },
        { name: 'Energy Wave', el: 'Energy', min: 390, max: 640, mana: 170, base: 110, cd: 4, rune: false },
        { name: 'Avalanche Rune', el: 'Ice', min: 230, max: 350, mana: 0, base: 65, cd: 2, rune: true },
        { name: 'Great Fireball Rune', el: 'Fire', min: 230, max: 350, mana: 0, base: 65, cd: 2, rune: true },
        { name: 'Stone Shower Rune', el: 'Earth', min: 195, max: 295, mana: 0, base: 56, cd: 2, rune: true }
      ];

      function renderSpells() {
        const targets = Number(document.getElementById('in-targets').value) || 8;
        const critPct = Number(document.getElementById('in-crit').value) || 10;
        const wheelPct = Number(document.getElementById('in-wheel').value) || 12;
        const tbody = document.getElementById('spell-table-body');
        tbody.innerHTML = '';

        spells.forEach(function (s) {
          const mult = (1 + wheelPct / 100) * (1 + (critPct / 100) * 0.5);
          const avg = Math.round(((s.min + s.max) / 2) * mult);
          const dpsBox = Math.round((avg * targets) / s.cd);
          const dmgMana = s.mana > 0 ? (avg / s.mana).toFixed(1) : '—';
          const gp1k = s.mana > 0 ? Math.round((s.mana * 0.72 / (avg * targets)) * 1000) : Math.round((57 / (avg * targets)) * 1000);
          const tr = document.createElement('tr');
          tr.innerHTML =
            '<td class="py-gutter-sm pr-gutter-sm font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">' + s.name + '</td>' +
            '<td class="py-gutter-sm px-gutter-sm text-right">' + s.min + '~' + s.max + '</td>' +
            '<td class="py-gutter-sm px-gutter-sm text-right">' + avg + '</td>' +
            '<td class="py-gutter-sm px-gutter-sm text-right text-light-primary dark:text-dark-primary theme-accent-text">' + dpsBox.toLocaleString('pt-BR') + '</td>' +
            '<td class="py-gutter-sm px-gutter-sm text-right">' + dmgMana + '</td>' +
            '<td class="py-gutter-sm px-gutter-sm text-right">' + gp1k + ' gp</td>' +
            '<td class="py-gutter-sm pl-gutter-sm text-right">' + s.base + ' · <a href="#fontes" class="text-light-primary dark:text-dark-primary underline theme-accent-text">Fonte</a></td>';
          tbody.appendChild(tr);
        });
      }
      renderSpells();

      ['in-level', 'in-skill', 'in-crit', 'in-targets', 'in-wheel', 'in-mit', 'in-srv-scale'].forEach(function (id) {
        document.getElementById(id).addEventListener('input', renderSpells);
      });

      function updateRtc() {
        const s1 = document.getElementById('slot-1').value;
        const s2 = document.getElementById('slot-2').value;
        const s3 = document.getElementById('slot-3').value;
        const s4 = document.getElementById('slot-4').value;
        const slots = [s1, s2, s3, s4];
        const runesUsed = slots.filter(function (v) { return ['ava', 'gfb', 'stone', 'sd'].indexOf(v) >= 0; });
        const alertBox = document.getElementById('cooldown-alert');
        if (runesUsed.length >= 2) {
          alertBox.removeAttribute('hidden');
        } else {
          alertBox.setAttribute('hidden', '');
        }
      }
      document.querySelectorAll('.slot-select').forEach(function (sel) {
        sel.addEventListener('change', updateRtc);
      });
      updateRtc();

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