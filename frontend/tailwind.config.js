/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#070d19",
          900: "#0b1426",
          800: "#12203b",
          700: "#1d3154",
        },
      },
    },
  },
  plugins: [],
};
