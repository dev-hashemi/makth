/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['selector', '[data-mode="dark"]'],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: 'var(--paper)',
        panel: 'var(--panel)',
        ink: 'var(--ink)',
        'muted-ink': 'var(--muted)',
        brand: 'var(--accent)',
        'brand-text': 'var(--accent-text)',
        line: 'var(--line)',
        control: 'var(--control)',
        danger: 'var(--danger)',
        success: 'var(--success)',
        scrim: 'var(--scrim)',
      },
      fontFamily: {
        ui: ['var(--font-ui)'],
        write: ['var(--font-write)'],
        brand: ['var(--font-brand)'],
      },
      borderRadius: {
        control: 'var(--radius-control)',
        menu: 'var(--radius-menu)',
        sheet: 'var(--radius-sheet)',
      },
    },
  },
  plugins: [],
}
