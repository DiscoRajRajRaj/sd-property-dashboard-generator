/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        sd: {
          forest: '#173F35',
          'forest-light': '#215447',
          'forest-dark': '#102D26',
          ivory: '#F4F0E6',
          'ivory-soft': '#FAF8F3',
          bronze: '#A77B4F',
          'bronze-light': '#C0966B',
          'bronze-soft': '#EDE4D6',
          border: '#DDD5C7',
          ink: '#1A2421',
          muted: '#5D6B66',
        },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'Georgia', 'serif'],
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
