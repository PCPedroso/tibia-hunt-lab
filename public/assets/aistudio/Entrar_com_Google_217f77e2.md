<!DOCTYPE html><html lang="pt-BR" class="dark" data-theme="obsidian-gold"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tibia HuntLab — Entrar com Google</title>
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
  <div class="min-h-[1024px] grid grid-cols-1 lg:grid-cols-12 theme-surface" data-stitch-vh="min-h-[1024px]===min-h-screen">

    <!-- Left Column: Focused Auth Panel -->
    <div class="lg:col-span-6 flex flex-col justify-between p-gutter-xl">
      <!-- Top Bar: Brand + Theme Switcher -->
      <header class="flex items-center justify-between gap-gutter-md">
        <div class="flex items-center gap-gutter-sm">
          <span class="w-9 h-9 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center theme-accent-bg">
            <span class="material-symbols-outlined text-[20px]">query_stats</span>
          </span>
          <div>
            <span data-design-text-token="title-md" class="font-headline text-title-md block leading-none">Tibia HuntLab</span>
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Analytics Tático</span>
          </div>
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
      </header>

      <!-- Centered Auth Card -->
      <main class="w-full max-w-md mx-auto my-auto py-gutter-xl flex flex-col gap-gutter-lg">
        <div class="flex flex-col gap-gutter-sm">
          <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-primary dark:text-dark-primary theme-accent-text">Acesso Rápido &amp; Seguro</span>
          <h1 data-component-id="typography-display" data-component-type="typography" data-component-variant="display" data-design-text-token="headline-lg" class="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
            Acesse suas simulações e builds de hunt
          </h1>
          <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
            Sincronize perfis de vocação, preços editados do Market e rotações do RTC Caster entre Desktop e Mobile.
          </p>
        </div>

        <!-- Google Sign-In Card -->
        <div class="p-gutter-lg rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-md theme-card">
          <!-- Official Google Sign-In Button -->
          <button id="google-login-btn" type="button" class="w-full min-h-[48px] px-gutter-md rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant flex items-center justify-center gap-gutter-sm font-label text-label-lg hover:bg-light-surface-container-high transition-colors duration-state-change">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"></path>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"></path>
              <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"></path>
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"></path>
            </svg>
            <span data-design-text-token="label-lg">Continuar com o Google</span>
          </button>

          <div class="flex items-center gap-gutter-sm">
            <span class="flex-1 h-px bg-light-outline-variant dark:bg-dark-outline-variant"></span>
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">ou</span>
            <span class="flex-1 h-px bg-light-outline-variant dark:bg-dark-outline-variant"></span>
          </div>

          <!-- Local Mode Fallback -->
          <a href="#inicio" class="w-full min-h-[44px] px-gutter-md rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface flex items-center justify-center gap-gutter-xs font-label text-label-lg hover:border-light-primary dark:hover:border-dark-primary transition-colors duration-state-change">
            <span class="material-symbols-outlined text-[18px]">person_off</span>
            <span data-design-text-token="label-lg">Continuar sem conta (Modo Local)</span>
          </a>

          <p id="login-feedback" hidden class="p-gutter-sm rounded bg-light-surface dark:bg-dark-surface border border-success text-body-sm text-success flex items-center gap-gutter-xs theme-surface">
            <span class="material-symbols-outlined text-[18px]">check_circle</span>
            <span>Autenticação OAuth 2.0 simulada com sucesso. Redirecionando...</span>
          </p>
        </div>

        <p data-design-text-token="body-sm" class="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Autenticação via Google OAuth 2.0 · Sem senha armazenada · Seus dados locais permanecem sob seu controle.
        </p>
      </main>

      <footer class="flex items-center justify-between text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <span>Tibia HuntLab</span>
        <span>Tibia Global 100% · RubinOT</span>
      </footer>
    </div>

    <!-- Right Column: Atmospheric Tactical Visual -->
    <aside class="hidden lg:flex lg:col-span-6 relative overflow-hidden min-h-[1024px] border-l border-light-outline-variant dark:border-dark-outline-variant" data-stitch-vh="min-h-[1024px]===min-h-screen">
      <img src="https://lh3.googleusercontent.com/aida/ALJJyrCvSiP0spKBiLQ8vuxwan3ZhRb9OhSadyRX-REBQavcOPiY67b_1JzG9dbaHx-2gT7cBTN1FkE-_Hz1XCSjsquGXYQVvrQ23ewTdH08rVLryTtCDMH3WPFH3kkNJs20wRKbUOrGO6A8cEl2PGAyVTJ7p4EmtYA-zy-9FgN80ZnU38rGKrYVf_OMDqA9ZFyZ0wVJi7QZyY5pXv0D3F4fHApQB9L4PON9Z85t1SBXBEB4LdOLOzwo05fmU7LZi5NF0_w" alt="Mesa tática arcana em obsidiana com poções cristalinas e runas douradas" class="w-full h-full object-cover">
      <div class="absolute inset-0 bg-gradient-to-t from-dark-surface via-dark-surface/40 to-transparent"></div>
      <div class="absolute inset-x-0 bottom-0 p-gutter-xl flex flex-col gap-gutter-md">
        <div class="p-gutter-lg rounded-md bg-dark-surface-container/90 border border-dark-outline-variant flex flex-col gap-gutter-sm">
          <span class="font-mono text-mono-sm text-dark-primary">Sincronização em Tempo Real</span>
          <p class="font-title text-title-md text-dark-on-surface">Suas decisões de hunt sempre à mão</p>
          <p class="font-body text-body-sm text-dark-on-surface-variant">
            Custo de poções · DPS na box · Conflitos de cooldown · Bases auditáveis
          </p>
        </div>
      </div>
    </aside>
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

      document.getElementById('google-login-btn').addEventListener('click', function () {
        document.getElementById('login-feedback').removeAttribute('hidden');
      });
    })();
  </script>


</body></html>