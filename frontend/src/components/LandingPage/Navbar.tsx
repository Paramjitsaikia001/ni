import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";

const Navbar = () => {
  const [solid, setSolid] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-30 transition-all duration-200 ${
        solid || pathname !== "/"
          ? "bg-background/90 backdrop-blur-md border-b border-border py-3.5"
          : "py-5"
      }`}
    >
      <div className="apex-container flex items-center justify-between gap-8">
        <Link
          to="/"
          className="font-head text-[1.45rem] text-secondary-foreground tracking-tight whitespace-nowrap shrink-0"
        >
          HireGenie
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-[0.9rem] font-medium text-muted-foreground">
          <Link
            to="/practice"
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-secondary-foreground ${
              pathname === "/practice" ? "text-secondary-foreground" : ""
            }`}
          >
            Practice
          </Link>
          <a
            href="/#how"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-secondary-foreground"
          >
            How It Works
          </a>
          <Link
            to="/history"
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-secondary-foreground ${
              pathname === "/history" ? "text-secondary-foreground" : ""
            }`}
          >
            History
          </Link>
        </nav>

        <div className="flex items-center shrink-0">
          <Link
            to="/practice"
            className="inline-flex items-center px-4 py-2 rounded-lg bg-primary text-primary-foreground text-[0.82rem] font-semibold whitespace-nowrap shrink-0 transition-transform duration-200 hover:-translate-y-0.5"
          >
            Start Practice
          </Link>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
