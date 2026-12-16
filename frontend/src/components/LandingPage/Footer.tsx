import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <footer className="bg-background py-12">
      <div className="apex-container flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="space-y-1">
          <Link
            to="/"
            className="font-head text-xl text-secondary-foreground tracking-tight"
          >
            HireGenie
          </Link>
          <p className="text-xs text-muted-foreground">
            Open-source AI mock interview studio for custom job descriptions and resumes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-muted-foreground">
          <Link to="/practice" className="hover:text-secondary-foreground transition-colors">
            Practice Studio
          </Link>
          <Link to="/history" className="hover:text-secondary-foreground transition-colors">
            Session History
          </Link>
          <a href="/#how" className="hover:text-secondary-foreground transition-colors">
            How It Works
          </a>
          <span>© 2026 HireGenie · MIT License</span>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
