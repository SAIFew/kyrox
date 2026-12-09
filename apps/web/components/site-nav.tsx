"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAccount, ConnectButton } from "./account-provider";
import { environmentShortLabel } from "../lib/presentation";
import { ActivityIcon, ChartIcon, CodeIcon, GridIcon, LayersIcon, CloseIcon } from "./icons";
import { Logo } from "./logo";

const PRIMARY = [
  { href: "/markets", label: "Markets", icon: ChartIcon },
  { href: "/portfolio", label: "Portfolio", icon: GridIcon },
  { href: "/basket", label: "Basket", icon: LayersIcon },
  { href: "/activity", label: "Activity", icon: ActivityIcon },
  { href: "/developers", label: "Developers", icon: CodeIcon },
] as const;

const SECONDARY = [
  { href: "/rewards", label: "Rewards" },
  { href: "/status", label: "System status" },
  { href: "/mainnet", label: "Base Mainnet" },
  { href: "/legal", label: "Risk & terms" },
  { href: "/privacy", label: "Privacy" },
] as const;

const MOBILE = PRIMARY.slice(0, 4);

export function SiteNav() {
  const pathname = usePathname();
  const { environment, environmentStatus } = useAccount();
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open && !moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setMoreOpen(false);
      }
    };
    const onPointer = (event: MouseEvent) => {
      if (moreOpen && moreRef.current !== null && !moreRef.current.contains(event.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open, moreOpen]);

  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const simulated = environment?.simulated ?? false;
  const secondaryActive = SECONDARY.some((link) => active(link.href));
  const unavailable = environmentStatus === "error" && environment === null;
  const environmentLabel = unavailable
    ? "Environment unavailable"
    : environment === null
      ? "Checking environment"
      : environmentShortLabel(environment);

  return (
    <>
      <header className="site-header">
        <div className="nav-inner">
          <Logo />
          <nav className="nav-links" aria-label="Primary">
            {PRIMARY.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`nav-link ${active(link.href) ? "is-active" : ""}`}
                aria-current={active(link.href) ? "page" : undefined}
              >
                {link.label}
              </Link>
            ))}
            <div className="nav-more" ref={moreRef}>
              <button
                type="button"
                className={`nav-link nav-more-trigger ${moreOpen || secondaryActive ? "is-active" : ""}`}
                aria-expanded={moreOpen}
                aria-haspopup="true"
                aria-current={secondaryActive ? "page" : undefined}
                onClick={() => setMoreOpen((value) => !value)}
              >
                More
              </button>
              {moreOpen && (
                <div className="nav-more-menu" role="menu" aria-label="More destinations">
                  {SECONDARY.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      role="menuitem"
                      className={active(link.href) ? "is-active" : ""}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>
          <div className="nav-actions">
            <Link
              href="/status"
              className={`env-chip ${
                unavailable
                  ? "is-unavailable"
                  : environment === null
                    ? "is-checking"
                    : simulated
                      ? "is-simulated"
                      : "is-live"
              }`}
              title={
                unavailable
                  ? "Environment status is unavailable"
                  : environment === null
                    ? "Checking the environment"
                    : simulated
                      ? "Simulation environment — prices and balances are not live"
                      : "Environment status"
              }
              aria-label={
                unavailable
                  ? "Environment status is unavailable"
                  : simulated
                    ? "Simulation environment"
                    : environmentLabel
              }
            >
              <span className={`env-dot ${unavailable ? "is-unavailable" : ""}`} />
              {environmentLabel}
            </Link>
            <ConnectButton />
            <button
              className="icon-button nav-menu-button"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
            >
              {open ? <CloseIcon size={18} /> : <GridIcon size={18} />}
            </button>
          </div>
        </div>
        {open && (
          <div className="menu-sheet" id="mobile-menu">
            <nav aria-label="Primary" className="menu-primary">
              {PRIMARY.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={active(link.href) ? "is-active" : ""}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <nav aria-label="Secondary">
              {SECONDARY.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={active(link.href) ? "is-active" : ""}
                >
                  {link.label}
                </Link>
              ))}
              <a href="https://x.com/Kyrox_io" target="_blank" rel="noopener noreferrer">
                Follow on X ↗
              </a>
            </nav>
          </div>
        )}
      </header>

      <nav className="mobile-tabs" aria-label="Primary mobile">
        {MOBILE.map((link) => {
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`mobile-tab ${active(link.href) ? "is-active" : ""}`}
              aria-current={active(link.href) ? "page" : undefined}
            >
              <Icon size={18} />
              <span>{link.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`mobile-tab ${open ? "is-active" : ""}`}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? "Close menu" : "Open all navigation"}
        >
          <GridIcon size={18} />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
