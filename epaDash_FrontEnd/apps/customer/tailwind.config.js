/** @type {import('tailwindcss').Config} */
import { epadashTheme } from "../../packages/design-tokens/src/tokens.js";

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
    "../../packages/*/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: epadashTheme,
  },
  plugins: [],
};
