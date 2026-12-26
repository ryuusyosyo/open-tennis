/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        court: {
          green: '#0F4C3A',
          greenLight: '#16654E',
          blue: '#1E3A8A',
          ball: '#BEF264',
          ballDark: '#84CC16',
        },
      },
    },
  },
  plugins: [],
};
