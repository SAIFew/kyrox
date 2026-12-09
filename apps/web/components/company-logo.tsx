"use client";

import { useState } from "react";

interface CompanyLogoDefinition {
  readonly src: string;
  readonly label: string;
  /** The source mark is dark-on-light and needs a neutral backing tile. */
  readonly tile?: boolean;
}

const COMPANY_LOGOS: Readonly<Record<string, CompanyLogoDefinition>> = {
  tAAPL: { src: "/brand/companies/apple.svg", label: "Apple" },
  tNVDA: { src: "/brand/companies/nvidia.svg", label: "NVIDIA" },
  tMSFT: { src: "/brand/companies/microsoft.svg", label: "Microsoft" },
  tGOOGL: { src: "/brand/companies/google.svg", label: "Google" },
  tAMZN: { src: "/brand/companies/amazon.svg", label: "Amazon", tile: true },
  tTSLA: { src: "/brand/companies/tesla.svg", label: "Tesla" },
  tMETA: { src: "/brand/companies/meta.svg", label: "Meta" },
};

export interface CompanyLogoProps {
  /** Canonical instrument ticker, such as `tNVDA`. */
  readonly symbol: string;
  readonly size?: number;
  /** Accessible label when the mark is not purely decorative. */
  readonly label?: string;
  readonly decorative?: boolean;
  readonly fallbackLetter?: string;
  readonly accent?: string;
  readonly className?: string;
}

/**
 * Central company-mark renderer for equity reference instruments.
 *
 * The mark is decorative by default because instrument names sit next to it.
 * Unknown or failed assets fall back to the existing neutral monogram.
 */
export function CompanyLogo({
  symbol,
  size = 28,
  label,
  decorative = true,
  fallbackLetter,
  accent,
  className,
}: CompanyLogoProps) {
  const [failed, setFailed] = useState(false);
  const definition = COMPANY_LOGOS[symbol];
  const accessibleLabel = label ?? definition?.label ?? symbol;
  const letter = (fallbackLetter ?? accessibleLabel).slice(0, 1).toUpperCase();

  if (definition === undefined || failed) {
    return (
      <span
        className={`company-logo company-logo-fallback ${className ?? ""}`}
        style={{
          width: size,
          height: size,
          background: accent === undefined ? undefined : `${accent}0d`,
          borderColor: accent === undefined ? undefined : `${accent}48`,
          color: accent,
          fontSize: Math.max(9, Math.round(size * 0.3)),
        }}
        aria-hidden={decorative ? true : undefined}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : accessibleLabel}
      >
        {letter}
      </span>
    );
  }

  return (
    <span
      className={`company-logo ${definition.tile === true ? "has-tile" : ""} ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        ...(definition.tile === true ? { padding: Math.max(3, Math.round(size * 0.14)) } : {}),
      }}
      aria-hidden={decorative ? true : undefined}
    >
      <img
        src={definition.src}
        alt={decorative ? "" : accessibleLabel}
        width={size}
        height={size}
        draggable={false}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
