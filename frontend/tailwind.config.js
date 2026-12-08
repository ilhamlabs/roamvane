/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        acid: "#cefa69",
        navy: {
          950: "#0b0c12",
          900: "#14151f",
          800: "#202231",
          700: "#34374c",
        },
      },
    },
  },
  plugins: [],
};
