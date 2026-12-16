import { Link } from "react-router-dom";

const steps = [
  {
    num: "01. Supply Your Target JD",
    desc: "Paste any role description directly from a career page or upload a PDF/TXT job specification. Edit the extracted requirements before starting.",
  },
  {
    num: "02. Upload Your Resume",
    desc: "Drop your PDF resume. Gemini cross-references your real projects and experience against the job description to build five targeted questions.",
  },
  {
    num: "03. Practice & Review Scorecards",
    desc: "Respond via microphone or keyboard with automatic browser speech fallbacks, receive concise turn-by-turn feedback, and review saved sessions locally.",
  },
];

const HowItWorks = () => {
  return (
    <section id="how" className="py-24 lg:py-32 bg-deep border-b border-border">
      <div className="apex-container space-y-16">
        <div className="max-w-2xl">
          <p className="text-xs font-mono tracking-wider uppercase text-primary mb-3">
            How It Works
          </p>
          <h2 className="apex-section-title text-balance">
            Built for open-source self-hosting and focused rehearsal
          </h2>
          <p className="text-base text-muted-foreground leading-relaxed">
            Fork the repository, set a Gemini API key, and run full mock interviews
            without configuring external databases or object storage.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {steps.map((step) => (
            <div
              key={step.num}
              className="rounded-2xl border border-border bg-card p-7 space-y-3"
            >
              <h3 className="text-lg font-semibold text-secondary-foreground">
                {step.num}
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {step.desc}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-border bg-card p-8 md:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <h3 className="font-head text-2xl md:text-3xl text-secondary-foreground">
              Ready to run a practice interview?
            </h3>
            <p className="text-sm text-muted-foreground">
              Bring a job description and resume PDF—your session starts in seconds.
            </p>
          </div>
          <Link
            to="/practice"
            className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-semibold whitespace-nowrap shrink-0 transition-transform duration-200 hover:-translate-y-0.5"
          >
            Open Practice Studio
          </Link>
        </div>
      </div>
    </section>
  );
};

export default HowItWorks;
