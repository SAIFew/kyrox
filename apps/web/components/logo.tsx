import Link from "next/link";

export function Logo() {
  return (
    <Link className="brand" href="/" aria-label="KYROX home">
      <img
        className="brand-logo"
        src="/brand/kyrox-logo-gradient-transparent-410.png"
        alt=""
        width={410}
        height={284}
        aria-hidden="true"
      />
      <span className="brand-wordmark">KYROX</span>
    </Link>
  );
}
