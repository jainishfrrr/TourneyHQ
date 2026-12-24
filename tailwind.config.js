/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ink: '#0B1220',
        'ink-soft': '#1B2536',
        canvas: '#F5F6F8',
        'surface-2': '#FAFBFC',
        brand: { DEFAULT: '#2563EB', deep: '#4338CA' },
        surface: '#FFFFFF',
        border: {
          DEFAULT: '#E5E8EC',
          soft: '#EEF0F3',
          strong: '#D3D8DF',
        },
        accent: {
          DEFAULT: '#2563EB',
          dim: '#EAF1FF',
          ink: '#1E3A8A',
          strong: '#1D4ED8',
        },
        success: {
          DEFAULT: '#16A34A',
          dim: '#E9F7EF',
        },
        warning: {
          DEFAULT: '#D97706',
          dim: '#FDF3E4',
        },
        danger: {
          DEFAULT: '#DC2626',
          dim: '#FCEAEA',
        },
        muted: '#667085',
        live: '#E11D48',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(11, 18, 32, 0.04), 0 0 0 1px rgba(11, 18, 32, 0.015)',
        raised: '0 2px 6px rgba(11, 18, 32, 0.05), 0 12px 28px rgba(11, 18, 32, 0.08)',
        pop: '0 16px 40px rgba(11, 18, 32, 0.16)',
        ring: '0 0 0 4px rgba(37, 99, 235, 0.14)',
      },
      borderRadius: {
        card: '14px',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0', transform: 'translateY(4px)' }, to: { opacity: '1', transform: 'none' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-in': 'fade-in 180ms ease-out both',
      },
    },
  },
  plugins: [],
};
