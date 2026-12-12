<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Suprimentos (Mobile)</title>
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
  <div class="min-h-[884px] flex flex-col pb-24 theme-surface" data-stitch-vh="min-h-[884px]===min-h-screen">

    <!-- Clean Mobile Header (Shell Parity) -->
    <header class="sticky top-0 z-20 px-gutter-md py-gutter-sm bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-gutter-sm theme-surface">
      <div class="flex items-center gap-gutter-sm">
        <span class="w-8 h-8 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center theme-accent-bg">
          <span class="material-symbols-outlined text-[18px]">query_stats</span>
        </span>
        <div>
          <span data-design-text-token="title-md" class="font-headline text-title-md block leading-tight">Suprimentos</span>
          <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant block">Tibia Global 100%</span>
        </div>
      </div>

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

      <!-- 3 Fixed KPI Strip (Compact 3-col or stacked cleanly) -->
      <section aria-label="KPIs em destaque" class="grid grid-cols-3 gap-gutter-xs">
        <div class="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
          <span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">GP/Mana</span>
          <span class="block font-mono text-title-md tabular-nums text-light-primary dark:text-dark-primary theme-accent-text">0,56</span>
          <span class="block font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">SMP</span>
        </div>
        <div class="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
          <span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">GP/Vida</span>
          <span class="block font-mono text-title-md tabular-nums text-light-on-surface dark:text-dark-on-surface">0,31</span>
          <span class="block font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">GHP</span>
        </div>
        <div class="p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
          <span class="block font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Pts/oz</span>
          <span class="block font-mono text-title-md tabular-nums text-light-on-surface dark:text-dark-on-surface">225,8</span>
          <span class="block font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">UMP</span>
        </div>
      </section>

      <!-- Mobile Sub-Tabs -->
      <div role="tablist" aria-label="Modos do laboratório" class="grid grid-cols-3 gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
        <button role="tab" id="m-tab-calc" aria-selected="true" aria-controls="m-panel-calc" class="m-subtab min-h-[44px] rounded-sm font-label text-label-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">Calculadora</button>
        <button role="tab" id="m-tab-cards" aria-selected="false" aria-controls="m-panel-cards" class="m-subtab min-h-[44px] rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">NPC / Market</button>
        <button role="tab" id="m-tab-cap" aria-selected="false" aria-controls="m-panel-cap" class="m-subtab min-h-[44px] rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Carga / Cap</button>
      </div>

      <!-- Mobile Panel 1: Calculadora Rápida -->
      <section role="tabpanel" id="m-panel-calc" aria-labelledby="m-tab-calc" class="flex flex-col gap-gutter-md">
        <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-sm theme-card">
          <label class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Poção</span>
            <select id="m-calc-potion" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-body-md px-gutter-sm theme-surface">
              <option value="gmp" selected>Great Mana Potion (200 mana)</option>
              <option value="ump">Ultimate Mana Potion (500 mana)</option>
              <option value="smp">Strong Mana Potion (165 mana)</option>
            </select>
          </label>
          <div class="grid grid-cols-2 gap-gutter-sm">
            <label class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Quantidade</span>
              <input id="m-calc-qty" type="number" value="600" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-md tabular-nums px-gutter-sm theme-surface">
            </label>
            <label class="flex flex-col gap-gutter-xs">
              <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Preço (gp)</span>
              <input id="m-calc-price" type="number" value="144" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-md tabular-nums px-gutter-sm theme-surface">
            </label>
          </div>
        </div>

        <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-sm tabular-nums theme-card">
          <div class="flex items-center justify-between">
            <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Custo do Lote</span>
            <span id="m-calc-gp" class="font-mono text-mono-metric text-light-primary dark:text-dark-primary theme-accent-text">86.400 gp</span>
          </div>
          <div class="flex items-center justify-between pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
            <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Mana · Peso Total</span>
            <span id="m-calc-meta" class="font-mono text-mono-sm">120.000 · 1.860,0 oz</span>
          </div>
        </div>
      </section>

      <!-- Mobile Panel 2: Stackable Potion Cards (Zero Horizontal Scroll) -->
      <section role="tabpanel" id="m-panel-cards" aria-labelledby="m-tab-cards" hidden class="flex flex-col gap-gutter-sm">
        <div class="flex items-center gap-gutter-xs">
          <input id="m-potion-search" type="search" placeholder="Filtrar poção..." class="flex-1 min-h-[44px] rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-body-sm px-gutter-sm theme-card">
          <button type="button" class="min-h-[44px] px-gutter-md rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm theme-accent-bg">+ Nova</button>
        </div>

        <div id="m-potion-list" class="flex flex-col gap-gutter-sm">
          <!-- Stackable cards injected cleanly -->
        </div>
      </section>

      <!-- Mobile Panel 3: Simulador de Carga/Cap -->
      <section role="tabpanel" id="m-panel-cap" aria-labelledby="m-tab-cap" hidden class="flex flex-col gap-gutter-sm">
        <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-2 gap-gutter-sm theme-card">
          <label class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Cap Livre (oz)</span>
            <input type="number" value="3200" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm px-gutter-sm theme-surface">
          </label>
          <label class="flex flex-col gap-gutter-xs">
            <span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Duração (h)</span>
            <input type="number" value="2" class="min-h-[44px] rounded bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant font-mono text-body-sm px-gutter-sm theme-surface">
          </label>
        </div>

        <article class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs tabular-nums theme-card">
          <span class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Opção A · Great Mana Potion</span>
          <div class="flex justify-between text-body-sm"><span>Máximo na Cap</span><span class="font-mono">1.032 un</span></div>
          <div class="flex justify-between text-body-sm"><span>Mana Total</span><span class="font-mono">206.400</span></div>
          <div class="flex justify-between text-body-sm"><span>Custo Total</span><span class="font-mono">136.224 gp</span></div>
        </article>

        <article class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs tabular-nums theme-card">
          <span class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Opção B · Ultimate Mana Potion</span>
          <div class="flex justify-between text-body-sm"><span>Máximo na Cap</span><span class="font-mono">1.032 un</span></div>
          <div class="flex justify-between text-body-sm"><span>Mana Total</span><span class="font-mono">516.000</span></div>
          <div class="flex justify-between text-body-sm"><span>Custo Total</span><span class="font-mono">423.120 gp</span></div>
        </article>
      </section>
    </main>

    <!-- Fixed Bottom Tab Bar (Shell Parity) -->
    <nav aria-label="Navegação inferior" class="fixed bottom-0 inset-x-0 z-30 bg-light-surface-container-low dark:bg-dark-surface-container-low border-t border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-4 theme-card">
      <a href="#inicio" class="min-h-[56px] flex flex-col items-center justify-center gap-gutter-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <span class="material-symbols-outlined text-[20px]">home</span>
        <span data-design-text-token="label-sm" class="font-label text-label-sm">Início</span>
      </a>
      <a href="#suprimentos" aria-current="page" class="min-h-[56px] flex flex-col items-center justify-center gap-gutter-xs text-light-primary dark:text-dark-primary theme-accent-text">
        <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: &#39;FILL&#39; 1;">science</span>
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
        if (isOpen) { mThemeDropdown.setAttribute('hidden', ''); mThemeBtn.setAttribute('aria-expanded', 'false'); }
        else { mThemeDropdown.removeAttribute('hidden'); mThemeBtn.setAttribute('aria-expanded', 'true'); }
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

      const subtabs = document.querySelectorAll('.m-subtab');
      subtabs.forEach(function (t) {
        t.addEventListener('click', function () {
          subtabs.forEach(function (other) {
            other.setAttribute('aria-selected', 'false');
            other.className = 'm-subtab min-h-[44px] rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant';
            document.getElementById(other.getAttribute('aria-controls')).setAttribute('hidden', '');
          });
          t.setAttribute('aria-selected', 'true');
          t.className = 'm-subtab min-h-[44px] rounded-sm font-label text-label-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
          document.getElementById(t.getAttribute('aria-controls')).removeAttribute('hidden');
        });
      });

      const list = [
        { name: 'Strong Mana Potion', voc: 'EK', npc: 93, market: 86, pts: 165, oz: 2.9 },
        { name: 'Great Mana Potion', voc: 'MS · ED', npc: 144, market: 132, pts: 200, oz: 3.1 },
        { name: 'Ultimate Mana Potion', voc: 'MS · ED', npc: 438, market: 410, pts: 500, oz: 3.1 },
        { name: 'Ultimate Spirit Potion', voc: 'RP', npc: 438, market: 420, pts: 710, oz: 3.1 },
        { name: 'Supreme Health Potion', voc: 'EK', npc: 625, market: 590, pts: 875, oz: 3.1 }
      ];

      function renderCards() {
        const q = document.getElementById('m-potion-search').value.toLowerCase();
        const container = document.getElementById('m-potion-list');
        container.innerHTML = '';
        list.filter(function (p) { return p.name.toLowerCase().includes(q); }).forEach(function (p) {
          const card = document.createElement('article');
          card.className = 'p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs theme-card';
          card.innerHTML =
            '<div class="flex items-center justify-between"><span class="font-title text-title-md">' + p.name + '</span><span class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + p.voc + '</span></div>' +
            '<div class="flex items-center justify-between font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant"><span>NPC ' + p.npc + ' gp · Market ' + p.market + ' gp</span><span class="text-light-primary dark:text-dark-primary theme-accent-text">' + (p.market / p.pts).toFixed(2).replace('.', ',') + ' gp/pt</span></div>';
          container.appendChild(card);
        });
      }
      renderCards();
      document.getElementById('m-potion-search').addEventListener('input', renderCards);
    })();
  </script>


</body></html>