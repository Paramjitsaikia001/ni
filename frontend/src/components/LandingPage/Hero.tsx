import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";

const workflowStages = [
  {
    step: "01",
    title: "Target Job Description",
    detail: "Paste any role description or upload a PDF/TXT specification",
  },
  {
    step: "02",
    title: "Resume PDF",
    detail: "Parsed locally in memory so questions probe your real projects",
  },
  {
    step: "03",
    title: "Five Tailored Questions",
    detail: "Covers resume depth, experience, and JD technical requirements",
  },
  {
    step: "04",
    title: "Voice or Text Response",
    detail: "Speak naturally with browser/Sarvam speech or type answers anytime",
  },
  {
    step: "05",
    title: "Scored Debrief",
    detail: "Per-question scores and actionable feedback saved to your browser",
  },
];

const Hero = () => {
  return (
    <section
      id="hero"
      className="relative min-h-[88vh] flex items-center pt-28 pb-20 border-b border-border overflow-hidden"
    >
      <div className="apex-container w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs font-mono tracking-wider uppercase text-primary mb-5">
              Open-Source Mock Interview Studio
            </p>

            <h1 className="font-head text-[clamp(2.6rem,5.5vw,4.75rem)] leading-[1.02] tracking-[-0.025em] text-secondary-foreground text-balance mb-6">
              Practice the exact interview you are preparing for.
            </h1>

            <p className="text-base md:text-lg text-muted-foreground max-w-xl leading-relaxed mb-10">
              Upload your resume and any custom job description. HireGenie runs a
              focused five-question interview in voice or text mode and saves your
              scored debrief locally—with no account or database setup required.
            </p>

            <div className="flex flex-wrap items-center gap-5 mb-12">
              <Link
                to="/practice"
                className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold whitespace-nowrap transition-transform duration-200 hover:-translate-y-0.5"
              >
                Start Practice
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/history"
                className="text-sm font-medium text-muted-foreground hover:text-secondary-foreground transition-colors whitespace-nowrap"
              >
                View Past Sessions
              </Link>
            </div>

            <div className="pt-7 border-t border-border flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground font-mono">
              <span>Zero Login</span>
              <span aria-hidden="true">·</span>
              <span>Custom JD (Paste, PDF, TXT)</span>
              <span aria-hidden="true">·</span>
              <span>Browser Speech & Text Fallback</span>
            </div>
          </div>

          <div className="lg:col-span-5 flex">
            <div className="w-full rounded-2xl border border-border bg-card p-6 md:p-8 flex flex-col justify-between">
              <div className="mb-6">
                <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1">
                  Session Blueprint
                </p>
                <h2 className="font-head text-2xl text-secondary-foreground">
                  From job spec to scored debrief
                </h2>
              </div>

              <div className="divide-y divide-border">
                {workflowStages.map((item) => (
                  <div
                    key={item.step}
                    className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-4"
                  >
                    <span className="font-mono tabular-nums text-xs text-primary pt-0.5 shrink-0">
                      {item.step}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-secondary-foreground">
                        {item.title}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Hero;
