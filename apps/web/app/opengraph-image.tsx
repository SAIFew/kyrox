import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { ImageResponse } from "next/og";

export const alt = "KYROX — Reference prices for tokenized equities";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const candidates = [
  join(process.cwd(), "public/brand/kyrox-logo-gradient-transparent-410.png"),
  join(process.cwd(), "apps/web/public/brand/kyrox-logo-gradient-transparent-410.png"),
];
const fallback = candidates[1] as string;
const logoPath = candidates.find((candidate) => existsSync(candidate)) ?? fallback;
const logo = `data:image/png;base64,${readFileSync(logoPath).toString("base64")}`;

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        background: "#0a0b0a",
        color: "#f0f1e9",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        justifyContent: "space-between",
        padding: "64px 72px",
        width: "100%",
      }}
    >
      <div style={{ alignItems: "center", display: "flex", gap: 14 }}>
        <img src={logo} alt="" height={54} width={78} />
        <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: 2 }}>KYROX</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 68,
            fontWeight: 600,
            letterSpacing: -3,
            lineHeight: 1.02,
            maxWidth: 880,
          }}
        >
          Reference prices for tokenized equities.
        </div>
        <div style={{ color: "#a6ada1", fontSize: 24, lineHeight: 1.45, maxWidth: 780 }}>
          Inspect the price, source timestamp and quote limits before preparing a wallet
          transaction.
        </div>
      </div>

      <div
        style={{
          borderTop: "1px solid rgba(236,238,229,0.14)",
          color: "#7b8377",
          display: "flex",
          fontSize: 17,
          justifyContent: "space-between",
          paddingTop: 20,
        }}
      >
        <span>Simulation · reference venue</span>
        <span>Read-only agent bridge</span>
        <span>Non-custodial signing</span>
      </div>
    </div>,
    size,
  );
}
