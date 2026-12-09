import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KYROX — Reference prices for tokenized equities",
    short_name: "KYROX",
    description:
      "Inspect reference prices, source timestamps and quote limits before preparing a wallet transaction.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0b0a",
    theme_color: "#0a0b0a",
    icons: [
      {
        src: "/brand/kyrox-logo-gradient-square-1024.png",
        sizes: "1024x1024",
        type: "image/png",
      },
    ],
  };
}
