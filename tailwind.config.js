/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: 'rgb(var(--accent) / <alpha-value>)',
        'accent-fg': 'rgb(var(--accent-contrast) / <alpha-value>)',
        canvas: 'rgb(var(--bg) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        surface2: 'rgb(var(--surface-2) / <alpha-value>)',
        fg: 'rgb(var(--text) / <alpha-value>)',
        muted: 'rgb(var(--muted) / <alpha-value>)',
        src: {
          spotify: '#1DB954',
          youtube: '#FF0033',
          soundcloud: '#FF5500',
          local: '#3B82F6'
        }
      },
      borderRadius: {
        panel: 'var(--radius)',
        lg: '5px',
        xl: '6px',
        '2xl': '8px',
        '3xl': '8px'
      },
      fontFamily: {
        sans: ['Onest', '"Segoe UI Variable Text"', '"Segoe UI"', 'Inter', 'system-ui', 'sans-serif']
      },
      keyframes: {
        fadeIn: {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'none' }
        }
      },
      animation: {
        'fade-in': 'fadeIn .25s ease-out'
      }
    }
  },
  plugins: []
}
