/**
 * Reusable inline SVG icon component (search, bag, book, sparkle).
 */
import React from "react";

export default function Icon({ name, size = 20 }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  if (name === "search") {
    return <svg {...common}><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.2 4.2" /></svg>;
  }
  if (name === "bag") {
    return <svg {...common}><path d="M5 8h14l1 12H4L5 8Z" /><path d="M9 9V6a3 3 0 0 1 6 0v3" /></svg>;
  }
  if (name === "book") {
    return <svg {...common}><path d="M12 6.5C9.8 4.9 6.8 4.6 3.5 5.5v13c3.3-.9 6.3-.6 8.5 1 2.2-1.6 5.2-1.9 8.5-1v-13c-3.3-.9-6.3-.6-8.5 1Z" /><path d="M12 6.5v13" /></svg>;
  }
  return <svg {...common}><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" /><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" /></svg>;
}
