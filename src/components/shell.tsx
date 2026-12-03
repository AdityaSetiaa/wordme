"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { OfflineSync, OfflineView } from "./offline-view";
import { useOnline } from "@/src/features/offline/online";
import { BookOpen, Compass, GraduationCap, House, Settings } from "lucide-react";
import { Suspense, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useLocalReady, useTheme } from "@/src/features/vocabulary/local-progress";

const destinations = [
  { href: "/", label: "Today", Icon: House },
  { href: "/discover", label: "Discover", Icon: Compass },
  { href: "/library", label: "Library", Icon: BookOpen },
  { href: "/practice", label: "Practice", Icon: GraduationCap },
  { href: "/settings", label: "Settings", Icon: Settings },
];

export function Shell({ children }: { children: ReactNode }) {
  const ready = useLocalReady();
  const online = useOnline();
  const theme = useTheme();

  useEffect(() => {
    if (!ready) return;
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [ready, theme]);

  const wordmark = online ? <Link className="wordmark" href="/">Wordme</Link>
    : <a className="wordmark" href="/offline">Wordme</a>;

  return <>
    <OfflineSync />
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="topbar">{wordmark}</header>
    <aside className="sidebar">
      {wordmark}
      {online && <Suspense fallback={<Navigation pathname={null} />}>
        <CurrentNavigation />
      </Suspense>}
    </aside>
    <main id="main" className="content" tabIndex={-1}>
      {online ? children : <Suspense fallback={<h1>Offline library</h1>}><OfflineView /></Suspense>}
    </main>
  </>;
}


function Navigation({ pathname }: { pathname: string | null }) {
  const activeIndex = destinations.findIndex(({ href }) => href === "/"
    ? pathname === "/" || pathname === "/progress"
    : pathname === href || pathname?.startsWith(href + "/") || (href === "/library" && pathname?.startsWith("/word/")));
  const glass = useRef<HTMLSpanElement>(null);
  const previous = useRef(activeIndex);

  useEffect(() => {
    const from = previous.current;
    previous.current = activeIndex;
    if (from < 0 || activeIndex < 0 || from === activeIndex ||
        !window.matchMedia("(max-width: 1023px) and (prefers-reduced-motion: no-preference)").matches) return;
    const distance = Math.abs(activeIndex - from);
    const direction = Math.sign(activeIndex - from);
    const element = glass.current;
    if (!element) return;
    const shape = element.animate([
      { transform: "none", borderRadius: "18px" },
      { offset: 0.28, transform: `translateX(${direction * distance}%) scale(${1.1 + distance * 0.035}, ${0.96 - distance * 0.018})`, borderRadius: "25px" },
      { offset: 0.75, transform: "scale(0.98, 1.035)", borderRadius: "20px" },
      { transform: "none", borderRadius: "18px" },
    ], { duration: 520, easing: "ease-in-out" });
    return () => shape.cancel();
  }, [activeIndex]);

  return <nav className="nav" aria-label="Main navigation">
    <span className="nav-track" aria-hidden="true" hidden={activeIndex < 0}>
      <span className="nav-indicator" style={{ "--tab": Math.max(0, activeIndex) } as CSSProperties}>
        <span className="nav-glass" ref={glass} />
      </span>
    </span>
    {destinations.map(({ href, label, Icon }, index) =>
      <Link key={href} href={href} aria-current={index === activeIndex ? "page" : undefined}>
        <Icon strokeWidth={1.75} aria-hidden="true" /><span>{label}</span>
      </Link>
    )}
  </nav>;
}

function CurrentNavigation() {
  return <Navigation pathname={usePathname()} />;
}
