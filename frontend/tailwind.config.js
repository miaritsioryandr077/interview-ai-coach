/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Geist Variable',
          'Geist',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'sans-serif',
        ],
        display: [
          'Geist Variable',
          'Geist',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'sans-serif',
        ],
      },
      colors: {
        brand: {
          50: '#f0fcff',
          100: '#dcf8ff',
          200: '#b5efff',
          300: '#85e5ff',
          400: '#60D9FF',
          500: '#48cff8',
          600: '#60D9FF',
          700: '#0e7490',
          800: '#155e75',
          900: '#164e63',
          950: '#083344',
        },
        dark: {
          900: '#0b0f19',
          800: '#111827',
          700: '#1f2937',
          600: '#374151',
        },
        // Tokens sémantiques pilotés par les variables CSS de index.css.
        // Les mêmes classes s'adaptent donc automatiquement au thème actif.
        app: {
          bg: 'rgb(var(--app-bg) / <alpha-value>)',
          surface: 'rgb(var(--app-surface) / <alpha-value>)',
          'surface-2': 'rgb(var(--app-surface-2) / <alpha-value>)',
          input: 'rgb(var(--app-input) / <alpha-value>)',
          border: 'rgb(var(--app-border) / <alpha-value>)',
          'border-subtle': 'rgb(var(--app-border-subtle) / <alpha-value>)',
          'border-strong': 'rgb(var(--app-border-strong) / <alpha-value>)',
          text: 'rgb(var(--app-text) / <alpha-value>)',
          'text-2': 'rgb(var(--app-text-2) / <alpha-value>)',
          muted: 'rgb(var(--app-muted) / <alpha-value>)',
          subtle: 'rgb(var(--app-subtle) / <alpha-value>)',
          hover: 'rgb(var(--app-hover) / <alpha-value>)',
          'hover-strong': 'rgb(var(--app-hover-strong) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
}
