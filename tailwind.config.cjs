/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './client/index.html',
    './client/src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      screens: {
        xs: '400px',
      },
      colors: {
        cgt: {
          bg: '#212121',
          sidebar: '#171717',
          surface: '#2f2f2f',
          surfaceHover: '#383838',
          border: 'rgba(255, 255, 255, 0.1)',
          text: '#ececec',
          muted: '#b4b4b4',
          subtle: '#8e8e8e',
          gold: '#f5b800',
          unionBlue: '#38bdf8',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
      keyframes: {
        bomboHit: {
          '0%, 100%': { transform: 'scale(1) rotate(0deg)' },
          '25%': { transform: 'scale(1.06) rotate(-2deg)' },
          '50%': { transform: 'scale(0.97) rotate(2deg)' },
          '75%': { transform: 'scale(1.04) rotate(-1deg)' },
        },
        stickSwingLeft: {
          '0%, 100%': { transform: 'rotate(0deg)' },
          '35%': { transform: 'rotate(24deg)' },
          '65%': { transform: 'rotate(-8deg)' },
        },
        stickSwingRight: {
          '0%, 100%': { transform: 'rotate(0deg)' },
          '35%': { transform: 'rotate(-8deg)' },
          '65%': { transform: 'rotate(-24deg)' },
        },
        pulseRing: {
          '0%': { transform: 'scale(0.85)', opacity: '0.7' },
          '100%': { transform: 'scale(1.55)', opacity: '0' },
        },
        fadeSlideIn: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        marchThump: {
          '0%, 100%': { transform: 'scale(1.02) translate(0px, 0px)' },
          '18%': { transform: 'scale(1.032) translate(-1px, 1px)' },
          '36%': { transform: 'scale(1.022) translate(1px, -1px)' },
          '54%': { transform: 'scale(1.034) translate(0px, 1px)' },
          '72%': { transform: 'scale(1.02) translate(-1px, 0px)' },
        },
        newsTicker: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        bomboHit: 'bomboHit 0.55s ease-in-out infinite',
        stickLeft: 'stickSwingLeft 0.55s ease-in-out infinite',
        stickRight: 'stickSwingRight 0.55s ease-in-out infinite',
        pulseRing: 'pulseRing 1.1s ease-out infinite',
        fadeSlideIn: 'fadeSlideIn 0.2s ease-out',
        marchThump: 'marchThump 1.1s ease-in-out infinite',
        newsTicker: 'newsTicker 28s linear infinite',
      },
    },
  },
  plugins: [],
};
