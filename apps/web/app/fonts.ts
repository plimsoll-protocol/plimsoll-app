import localFont from "next/font/local";

/**
 * Self-hosted Inter variable font. `display: "swap"` shows the fallback
 * stack immediately and swaps to Inter when the file is ready, so text never
 * blocks on the font download. next/font also preloads the file.
 */
export const inter = localFont({
  src: "./fonts/inter-latin-variable.woff2",
  display: "swap",
  weight: "100 900",
  style: "normal",
  variable: "--font-inter",
  preload: true,
  fallback: [
    "-apple-system",
    "BlinkMacSystemFont",
    "Segoe UI",
    "Roboto",
    "Helvetica Neue",
    "Arial",
    "sans-serif",
  ],
});
