/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/**/*.{astro,html,js,ts,md}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        display: ['Syne', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        stage: { 950: '#0b0710', 900: '#140c1c', 800: '#1f1429' },
        spot: { pink: '#ff2e88', amber: '#ffb020', violet: '#8b5cf6' },
      },
    },
  },
};
