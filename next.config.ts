import type {NextConfig} from 'next';
import {PHASE_DEVELOPMENT_SERVER} from 'next/constants';

export default function createNextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    reactStrictMode: true,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: false,
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
        {
          protocol: 'https',
          hostname: 'static.wikia.nocookie.net',
          port: '',
          pathname: '/**',
        },
      ],
    },
    productionBrowserSourceMaps: false,
    output: 'standalone',
    outputFileTracingExcludes: {
      '*': [
        'public/assets/**',
        'public/equipment/**',
        '.next-dev/**',
        'docs/**',
        'scripts/**',
        'tests/**',
        'coverage/**',
        '.aistudio/**',
        '.sync-backups/**',
      ],
    },
    experimental: {
      webpackMemoryOptimizations: true,
      webpackBuildWorker: true,
      preloadEntriesOnStart: false,
      serverSourceMaps: false,
      cpus: 1,
      staticGenerationMaxConcurrency: 2,
    },
    transpilePackages: ['motion'],
    webpack: (config, {dev}) => {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === 'true') {
        config.watchOptions = {
          ignored: /.*/,
        };
      }
      return config;
    },
  };
}
