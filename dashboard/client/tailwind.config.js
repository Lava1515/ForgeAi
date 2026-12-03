import colors from 'tailwindcss/colors';

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Warm graphite neutrals (100 = bone text, 950 = page)
        ink: {
          50: '#F7F5F1', 100: '#EDE9E3', 200: '#D8D3CA', 300: '#B7B1A7', 400: '#8E8980',
          500: '#6A6660', 600: '#4A4743', 700: '#363431', 750: '#2E2C29', 800: '#272523', 850: '#1F1E1C', 900: '#181716', 950: '#0E0D0C',
        },
        // Molten accent — primary actions, active states, prices
        ember: {
          50: '#FFF3EC', 100: '#FFE2D1', 200: '#FFC2A1', 300: '#FF9A6B', 400: '#FF7740',
          500: '#FF5A1F', 600: '#E8430B', 700: '#C0340A', 800: '#992B0F', 900: '#7C2610', 950: '#431006',
        },
        // Status colours: names for the Tailwind scales the pages already use for each meaning
        // (grep of src/ on 2026-12-03: rose 92x, emerald 45x, amber 39x). No new hue.
        // `info` has no colour of its own in the pages (nothing blue is used), so it is the ember accent.
        // Example: text-danger-300, bg-success-500/15, border-warning-500/30.
        success: colors.emerald,
        warning: colors.amber,
        danger: colors.rose,
        info: {
          50: '#FFF3EC', 100: '#FFE2D1', 200: '#FFC2A1', 300: '#FF9A6B', 400: '#FF7740',
          500: '#FF5A1F', 600: '#E8430B', 700: '#C0340A', 800: '#992B0F', 900: '#7C2610', 950: '#431006',
        },
      },
      fontFamily: {
        sans: ['Geist', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono"', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      // Named steps for the sizes pages used to write as text-[Npx]. A plain string sets no line height,
      // so each one renders exactly like the arbitrary value it replaces.
      fontSize: {
        micro: '9.5px',   // was text-[9.5px]
        '2xs': '10px',    // was text-[10px]
        caption: '11px',  // was text-[11px] (labels, badges, hints)
        compact: '13px',  // was text-[13px] (dense body text, product name)
      },
      // One scale instead of z-10..z-50 scattered in pages. The plain z-10..z-50 classes still work.
      zIndex: {
        raised: '10',   // badge on a card
        header: '20',   // mobile header
        drawer: '30',   // log drawer
        handle: '40',   // drag handle of the log drawer
        overlay: '50',  // pop-ups, menus, mobile navigation
      },
      borderRadius: {
        control: '0.625rem', // inputs (same value as --radius-control)
        panel: '1rem',       // panels, cards, pop-ups (same value as --radius-panel)
        pip: '2px',          // the small square inside the logo mark
      },
      boxShadow: {
        panel: '0 18px 42px -30px rgb(0 0 0 / 0.78), inset 0 1px 0 rgb(237 233 227 / 0.035)', // same as --shadow-panel
        'glow-ember': '0 0 24px -4px rgba(255, 90, 31, 0.6)',
        'dot-ember': '0 0 8px rgba(255, 90, 31, 0.8)',
        'dot-success': '0 0 8px rgba(52, 211, 153, 0.8)',
      },
      // Heights/widths of controls and touch targets that pages wrote as min-h-[32px] / [36px] / [40px] / [44px].
      // They also give h-control, w-touch, etc.
      spacing: {
        'control-sm': '2rem',   // 32px
        control: '2.25rem',     // 36px
        'control-lg': '2.5rem', // 40px
        touch: '2.75rem',       // 44px (finger-size minimum)
      },
    },
  },
  plugins: [],
}
