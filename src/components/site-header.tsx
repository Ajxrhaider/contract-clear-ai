"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useState } from "react";
import { ArrowUpRight, ChevronDown, LogOut, Menu, ShieldCheck, X } from "lucide-react";

function BrandMark() {
  return (
    <Link className="brand-lockup" href="/" aria-label="ContractClear AI by Hizaki Labs, home">
      <span className="brand-icon" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none">
          <rect x="3" y="3" width="34" height="34" rx="11" fill="currentColor" />
          <path d="M13 11.5h10.3L28 16v12.5H13v-17Z" stroke="white" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M23 11.7v4.7h4.7M16.5 21.2h8M16.5 24.8h5.2" stroke="white" strokeWidth="1.7" strokeLinecap="round" />
          <path d="m16.2 17.7 1.7 1.7 3.5-3.7" stroke="#bfe8d1" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="brand-wordmark">
        <span className="brand-name">ContractClear <span>AI</span></span>
        <span className="brand-byline">A HIZAKI LABS PRODUCT</span>
      </span>
    </Link>
  );
}

const navigation = [
  { href: "/", label: "Home", exact: true },
  { href: "/workspace", label: "Review a contract" },
  { href: "/#plans", label: "Plans" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);


  const displayName = session?.user?.name?.trim() || session?.user?.email?.split("@")[0] || "Your account";
  const initials = displayName
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";

  return (
    <header className="site-header">
      <div className="header-inner">
        <BrandMark />
        <nav className={`primary-nav${menuOpen ? " is-open" : ""}`} aria-label="Main navigation">
          {navigation.map((item) => {
            const active = item.exact ? pathname === item.href : item.href === "/workspace" && pathname.startsWith("/workspace");
            return (
              <Link key={item.href} href={item.href} className={`nav-link${active ? " is-active" : ""}`} onClick={() => { setMenuOpen(false); setAccountOpen(false); }}>
                {item.label}
              </Link>
            );
          })}
          {status === "authenticated" ? (
            <Link className="nav-link nav-dashboard-mobile" href="/dashboard" onClick={() => { setMenuOpen(false); setAccountOpen(false); }}>Dashboard</Link>
          ) : status === "unauthenticated" ? (
            <>
              <Link className="nav-link nav-dashboard-mobile" href="/sign-in" onClick={() => setMenuOpen(false)}>Sign in</Link>
              <Link className="nav-link nav-dashboard-mobile" href="/register" onClick={() => setMenuOpen(false)}>Create an account</Link>
            </>
          ) : null}
        </nav>

        <div className="header-actions">
          {status === "loading" ? (
            <span className="header-skeleton" aria-label="Loading account" />
          ) : session?.user ? (
            <div className="account-menu-wrap">
              <button
                className="account-trigger"
                type="button"
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                onClick={() => setAccountOpen((open) => !open)}
              >
                <span className="avatar">{initials}</span>
                <span className="account-trigger-copy">
                  <span>{displayName}</span>
                  <span className="account-tier">{session.user.plan === "lifetime" ? "Lifetime" : session.user.plan}</span>
                </span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              {accountOpen ? (
                <div className="account-menu" role="menu">
                  <Link role="menuitem" href="/dashboard" onClick={() => setAccountOpen(false)}>Dashboard</Link>
                  <Link role="menuitem" href="/workspace" onClick={() => setAccountOpen(false)}>New review</Link>
                  <button role="menuitem" type="button" onClick={() => { setAccountOpen(false); void signOut({ callbackUrl: "/" }); }}>
                    <LogOut size={15} aria-hidden="true" /> Sign out
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <Link className="header-signin" href="/sign-in">Sign in</Link>
              <Link className="button button-small button-primary header-cta" href="/workspace">
                Start a review <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </>
          )}
          <button
            className="mobile-menu-button"
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
    </header>
  );
}

export function LegalNoticeBar() {
  return (
    <aside className="legal-notice-bar" role="note" aria-label="Important legal information">
      <ShieldCheck size={15} aria-hidden="true" />
      <span>Informational contract assistance only — not formal legal advice. Consult a qualified lawyer before signing.</span>
      <Link href="/terms">Learn more</Link>
    </aside>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <BrandMark />
        <p>Clarity for the agreements that move your work and life forward.</p>
        <nav aria-label="Footer navigation" className="footer-links">
          <Link href="/workspace">Review a contract</Link>
          <Link href="/#plans">Plans</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} Hizaki Labs. All rights reserved.</span>
        <span>Made for clearer conversations — not a substitute for legal counsel.</span>
      </div>
    </footer>
  );
}
