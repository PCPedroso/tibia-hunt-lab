<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Fontes &amp; Bases de Cálculo</title>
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
          <a href="#dano-rotacao" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container font-label transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[20px]">swords</span>
            <span data-design-text-token="label-lg" class="sidebar-label text-label-lg">Dano &amp; Rotação</span>
          </a>
          <a href="#fontes" aria-current="page" class="flex items-center gap-gutter-sm min-h-[44px] px-gutter-sm rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-label theme-accent-text">
            <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: &#39;FILL&#39; 1;">menu_book</span>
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
          <span data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">Fontes &amp; Bases de Cálculo</span>
          <span class="text-light-on-surface-variant dark:text-dark-on-surface-variant">·</span>
          <span id="header-server-label" data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Auditoria Matemática</span>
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

      <!-- Main Editorial Content -->
      <main class="flex-1 w-full max-w-6xl mx-auto p-gutter-xl flex flex-col gap-gutter-xl">

        <!-- Editorial Intro & Data Sources -->
        <section class="flex flex-col gap-gutter-md">
          <div class="max-w-3xl flex flex-col gap-gutter-xs">
            <h1 data-design-text-token="headline-lg" class="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">Transparência &amp; Auditoria das Fórmulas</h1>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty max-w-prose">
              Todos os cálculos do Tibia HuntLab são auditáveis e derivam diretamente de documentação pública da comunidade e engines abertas.
            </p>
          </div>

          <!-- Clean 4-source strip -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs theme-card">
              <span class="font-title text-title-md">Tibia.com · TibiaData API</span>
              <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Dados de mundos e referências oficiais</span>
            </div>
            <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs theme-card">
              <span class="font-title text-title-md">TibiaWiki BR</span>
              <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Preços de NPC, pesos (oz) e Base Power</span>
            </div>
            <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs theme-card">
              <span class="font-title text-title-md">TibiaWiki Formulae</span>
              <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Equações de dano mágico, físico e runas</span>
            </div>
            <div class="p-gutter-md rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs theme-card">
              <span class="font-title text-title-md">Canary Engine</span>
              <span class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Validação de cooldowns e grupos de ataque</span>
            </div>
          </div>
        </section>

        <!-- 3 Mathematical Rules Cards -->
        <section aria-label="Regras matemáticas" class="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full flex flex-col gap-gutter-sm p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">Regra 01 · Base Power ÷ 25</span>
            <h2 data-design-text-token="title-md" class="font-title text-title-md">Conversão para Multiplicador</h2>
            <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              O Base Power oficial das magias é dividido por 25 para compor o coeficiente aplicado sobre o Magic Level ou Skill na faixa mínima e máxima.
            </p>
          </article>

          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full flex flex-col gap-gutter-sm p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">Regra 02 · Level 500+</span>
            <h2 data-design-text-token="title-md" class="font-title text-title-md">Escalonamento de Level</h2>
            <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              Acima do Level 500, o bônus linear de Level passa a seguir degraus progressivos (diminishing returns), preservados fielmente no simulador.
            </p>
          </article>

          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full flex flex-col gap-gutter-sm p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <span class="font-mono text-mono-sm text-light-primary dark:text-dark-primary theme-accent-text">Regra 03 · Famílias Distintas</span>
            <h2 data-design-text-token="title-md" class="font-title text-title-md">Não Compare Famílias</h2>
            <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              Base Power de magias de ataque mágico (MS/ED) não é diretamente comparável com golpes de arma/físico (EK) ou munição (RP).
            </p>
          </article>
        </section>

        <!-- Auditable Table by Vocation -->
        <section aria-label="Lista auditável por vocação" class="flex flex-col gap-gutter-md">
          <div class="flex flex-wrap items-center justify-between gap-gutter-md">
            <h2 data-design-text-token="headline-md" class="font-headline text-headline-md">Fórmulas Auditáveis por Vocação</h2>
            <div class="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Filtrar por vocação">
              <button type="button" data-voc-filter="ALL" class="audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg">Todas</button>
              <button type="button" data-voc-filter="MS" class="audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">MS</button>
              <button type="button" data-voc-filter="ED" class="audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">ED</button>
              <button type="button" data-voc-filter="EK" class="audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">EK</button>
              <button type="button" data-voc-filter="RP" class="audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">RP</button>
            </div>
          </div>

          <div class="overflow-x-auto rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant theme-card">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-light-outline-variant dark:border-dark-outline-variant text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <th class="py-gutter-sm px-gutter-md">Magia / Habilidade</th>
                  <th class="py-gutter-sm px-gutter-md">Vocação · Família</th>
                  <th class="py-gutter-sm px-gutter-md">Fórmula Aplicada</th>
                  <th class="py-gutter-sm px-gutter-md text-right">Base Power</th>
                  <th class="py-gutter-sm px-gutter-md text-right">Referência</th>
                </tr>
              </thead>
              <tbody id="audit-table-body" class="divide-y divide-light-outline-variant dark:divide-dark-outline-variant font-mono text-mono-sm tabular-nums">
                <!-- Populated by script -->
              </tbody>
            </table>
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

      const entries = [
        { name: 'Rage of the Skies', voc: 'MS', family: 'Magic UE', formula: '(lvl/5) + (ml * (BP/25) * 1.4)', bp: 145, url: 'https://tibia.fandom.com/wiki/Rage_of_the_Skies' },
        { name: 'Energy Wave', voc: 'MS', family: 'Magic Wave', formula: '(lvl/5) + (ml * (BP/25) * 1.1)', bp: 110, url: 'https://tibia.fandom.com/wiki/Energy_Wave' },
        { name: 'Eternal Winter', voc: 'ED', family: 'Magic UE', formula: '(lvl/5) + (ml * (BP/25) * 1.4)', bp: 150, url: 'https://tibia.fandom.com/wiki/Eternal_Winter' },
        { name: 'Terra Wave', voc: 'ED', family: 'Magic Wave', formula: '(lvl/5) + (ml * (BP/25) * 1.0)', bp: 98, url: 'https://tibia.fandom.com/wiki/Terra_Wave' },
        { name: 'Fierce Berserk', voc: 'EK', family: 'Melee Weapon', formula: '(lvl/5) + (skill * atk * (BP/25))', bp: 120, url: 'https://tibia.fandom.com/wiki/Fierce_Berserk' },
        { name: 'Divine Caldera', voc: 'RP', family: 'Holy Area', formula: '(lvl/5) + (ml * (BP/25) * 0.9)', bp: 82, url: 'https://tibia.fandom.com/wiki/Divine_Caldera' },
        { name: 'Avalanche Rune', voc: 'MS', family: 'Area Rune', formula: '(lvl/5) + (ml * (BP/25) * 0.65)', bp: 65, url: 'https://tibia.fandom.com/wiki/Avalanche_Rune' }
      ];

      let activeFilter = 'ALL';
      function renderAudit() {
        const tbody = document.getElementById('audit-table-body');
        tbody.innerHTML = '';
        entries
          .filter(function (e) { return activeFilter === 'ALL' || e.voc === activeFilter; })
          .forEach(function (e) {
            const tr = document.createElement('tr');
            tr.innerHTML =
              '<td class="py-gutter-sm px-gutter-md font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">' + e.name + '</td>' +
              '<td class="py-gutter-sm px-gutter-md font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">' + e.voc + ' · ' + e.family + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-light-on-surface dark:text-dark-on-surface">' + e.formula + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right text-light-primary dark:text-dark-primary theme-accent-text">' + e.bp + '</td>' +
              '<td class="py-gutter-sm px-gutter-md text-right"><a href="' + e.url + '" target="_blank" rel="noopener noreferrer" class="font-label text-label-sm text-light-primary dark:text-dark-primary underline theme-accent-text">TibiaWiki ↗</a></td>';
            tbody.appendChild(tr);
          });
      }
      renderAudit();

      document.querySelectorAll('.audit-filter-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeFilter = btn.getAttribute('data-voc-filter');
          document.querySelectorAll('.audit-filter-btn').forEach(function (b) {
            b.className = 'audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant';
          });
          btn.className = 'audit-filter-btn min-h-[36px] px-gutter-md rounded-sm font-label text-label-sm bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary theme-accent-bg';
          renderAudit();
        });
      });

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