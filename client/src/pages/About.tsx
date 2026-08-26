import React from "react";
import { ArrowUpRight, BarChart3, BookOpen, ExternalLink, Github, Mail, Radar, ShieldCheck } from "lucide-react";

const experience = [
  {
    organization: "San Diego Padres",
    role: "Operations Assistant",
    detail: "Clubhouse operations, organizational events, transportation, and exposure to baseball operations workflows, BATS, and video systems.",
    accent: "bg-[#2f5d50]",
  },
  {
    organization: "Arizona Fall League",
    role: "Finance Associate",
    detail: "Invoice accuracy, reimbursement visibility, Power BI dashboarding, and multi-year financial data organization for the MLB Office of the Commissioner.",
    accent: "bg-[#bf7b2d]",
  },
  {
    organization: "Arizona Diamondbacks",
    role: "Guest Relations Representative",
    detail: "VIP services, ADA support, event operations, and guest experience across the MLB Draft Combine, playoffs, and 2023 World Series.",
    accent: "bg-[#a53f32]",
  },
  {
    organization: "Microsoft + Carvana",
    role: "Technology & data operations",
    detail: "Technical support for small businesses and high-volume, confidential multi-state transactions requiring careful systems thinking and accuracy.",
    accent: "bg-[#48647a]",
  },
];

const principles = [
  {
    icon: Radar,
    title: "Watch first",
    text: "Evaluation starts with the player: movement, mechanics, athleticism, body control, competitiveness, and projection.",
  },
  {
    icon: BarChart3,
    title: "Use data to challenge",
    text: "Tracking data and advanced metrics refine an observation. They do not replace the work of seeing and thinking clearly.",
  },
  {
    icon: ShieldCheck,
    title: "Be honest about uncertainty",
    text: "Missed evaluations are part of the process. Reviewing them is how a framework becomes more useful over time.",
  },
];

export default function About() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#f6f4ef] text-[#26322f]">
      <div className="relative isolate">
        <div className="pointer-events-none absolute -right-40 -top-40 -z-10 h-[34rem] w-[34rem] rounded-full bg-[#dbe8e0]/70 blur-3xl" />
        <div className="pointer-events-none absolute -left-56 top-[42rem] -z-10 h-[28rem] w-[28rem] rounded-full bg-[#efe1c9]/65 blur-3xl" />

        <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
          <a href="/" className="group inline-flex items-center gap-3" aria-label="Return to SKIP home">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#26322f] text-sm font-black tracking-[-0.08em] text-[#f4ecdc] shadow-[0_8px_24px_rgba(38,50,47,0.16)] transition-transform duration-200 group-hover:-translate-y-0.5">SK</span>
            <span className="hidden text-xs font-bold uppercase tracking-[0.2em] text-[#69736e] sm:block">Baseball intelligence</span>
          </a>
          <div className="flex items-center gap-4 text-xs font-bold uppercase tracking-[0.16em] text-[#69736e]">
            <span className="hidden sm:inline">About the builder</span>
            <a href="/" className="rounded-full border border-[#cfd8d2] bg-white/70 px-4 py-2 text-[#26322f] transition-colors hover:border-[#26322f] hover:bg-white">Open SKIP <ArrowUpRight className="ml-1 inline h-3.5 w-3.5" /></a>
          </div>
        </header>

        <section className="mx-auto grid max-w-7xl gap-14 px-5 pb-20 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-end lg:gap-20 lg:px-12 lg:pb-28">
          <div>
            <div className="mb-7 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.22em] text-[#b06c2c]"><span className="h-px w-10 bg-[#b06c2c]" /> Founder / operator / evaluator</div>
            <h1 className="max-w-4xl text-5xl font-semibold leading-[0.98] tracking-[-0.06em] text-[#26322f] sm:text-7xl lg:text-[6.3rem]">Built from the intersection of <span className="text-[#3d6d5c]">scouting, operations,</span> and data.</h1>
            <p className="mt-8 max-w-2xl text-lg leading-8 text-[#59655f] sm:text-xl">I’m Lucas Rumpler, a baseball operations and scouting professional building SKIP to make player evaluation more connected, more transparent, and more useful to the people making decisions.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="mailto:lukerumpler@gmail.com" className="inline-flex items-center gap-2 rounded-full bg-[#26322f] px-5 py-3 text-sm font-bold text-[#f4ecdc] transition-transform duration-200 hover:-translate-y-0.5"><Mail className="h-4 w-4" /> Contact me</a>
              <a href="https://www.linkedin.com/in/lucasrumpler/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-[#cfd8d2] bg-white/75 px-5 py-3 text-sm font-bold text-[#26322f] transition-colors hover:border-[#26322f] hover:bg-white">LinkedIn <ExternalLink className="h-4 w-4" /></a>
              <a href="https://lukerumpler.com/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-[#cfd8d2] bg-white/75 px-5 py-3 text-sm font-bold text-[#26322f] transition-colors hover:border-[#26322f] hover:bg-white">Portfolio <ExternalLink className="h-4 w-4" /></a>
            </div>
          </div>

          <aside className="relative overflow-hidden rounded-[2rem] border border-[#d9dfd9] bg-[#26322f] p-7 text-[#f4ecdc] shadow-[0_24px_70px_rgba(38,50,47,0.16)] sm:p-9">
            <div className="absolute right-0 top-0 h-40 w-40 translate-x-1/3 -translate-y-1/3 rounded-full border-[18px] border-[#bf7b2d]/30" />
            <div className="relative">
              <div className="flex items-start justify-between"><span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#a7c5b5]">Profile / 001</span><span className="rounded-full border border-[#7fa591]/40 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.15em] text-[#a7c5b5]">In progress</span></div>
              <div className="mt-16 grid h-20 w-20 place-items-center rounded-2xl border border-[#8eae9d]/30 bg-[#3d6d5c] text-3xl font-semibold tracking-[-0.08em] text-[#f4ecdc]">LR</div>
              <h2 className="mt-7 text-3xl font-semibold tracking-[-0.04em]">Lucas Rumpler</h2>
              <p className="mt-2 text-sm text-[#b8c8bf]">Baseball operations and scouting professional</p>
              <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#6e8278]/30 pt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#9bb5a7]"><span>Tempe, AZ</span><span className="text-right">ASU / Business + Statistics</span></div>
            </div>
          </aside>
        </section>
      </div>

      <section className="border-y border-[#dde2dd] bg-white/55">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[0.72fr_1.28fr] lg:gap-24 lg:px-12 lg:py-24">
          <div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#b06c2c]">01 / Why SKIP exists</p><h2 className="mt-5 max-w-md text-4xl font-semibold leading-tight tracking-[-0.05em] text-[#26322f] sm:text-5xl">The best evaluations live between the spreadsheet and the stands.</h2></div>
          <div className="space-y-6 text-lg leading-8 text-[#59655f]"><p>My path through baseball has moved between the field, the clubhouse, the front office, and the systems that support them. I have seen how much information lives in separate places—and how difficult it can be to turn all of it into one coherent view of a player.</p><p>SKIP is my attempt to close that gap. It brings live MLB Stats API and Baseball Savant data together with original evaluation systems, scouting context, projections, and value questions in one working environment.</p><p className="font-medium text-[#26322f]">It is an in-development platform, not a claim that the hard questions have been solved. The goal is to build a better place to ask them.</p></div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#b06c2c]">02 / How I evaluate</p><h2 className="mt-4 text-4xl font-semibold tracking-[-0.05em] text-[#26322f] sm:text-5xl">Observation, evidence, iteration.</h2></div><p className="max-w-sm text-sm leading-6 text-[#69736e]">A process built to make uncertainty visible instead of hiding it behind a single number.</p></div>
        <div className="grid gap-4 md:grid-cols-3">{principles.map(({ icon: Icon, title, text }, index) => <article key={title} className="rounded-2xl border border-[#d9dfd9] bg-white/70 p-6 transition-transform duration-200 hover:-translate-y-1"><div className="flex items-center justify-between"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e7f0ea] text-[#3d6d5c]"><Icon className="h-5 w-5" /></span><span className="font-mono text-[10px] text-[#a1aaa5]">0{index + 1}</span></div><h3 className="mt-8 text-xl font-semibold tracking-[-0.03em] text-[#26322f]">{title}</h3><p className="mt-3 text-sm leading-6 text-[#69736e]">{text}</p></article>)}</div>
      </section>

      <section className="bg-[#ebe8df]">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-24"><div className="grid gap-12 lg:grid-cols-[0.7fr_1.3fr] lg:gap-24"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#b06c2c]">03 / Experience</p><h2 className="mt-4 text-4xl font-semibold tracking-[-0.05em] text-[#26322f] sm:text-5xl">Learning the work from different seats.</h2><p className="mt-5 max-w-sm text-sm leading-6 text-[#69736e]">The operating details matter. They shape how I think about tools, decisions, and the people who use them.</p></div><div className="divide-y divide-[#d1d2c9]">{experience.map((item) => <div key={item.organization} className="grid gap-3 py-6 sm:grid-cols-[0.75fr_1fr] sm:gap-8"><div className="flex gap-3"><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.accent}`} /><div><h3 className="font-semibold text-[#26322f]">{item.organization}</h3><p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#8b918a]">{item.role}</p></div></div><p className="text-sm leading-6 text-[#69736e]">{item.detail}</p></div>)}</div></div></div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-24 lg:px-12 lg:py-24"><div><p className="font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-[#b06c2c]">04 / What I’m building</p><h2 className="mt-4 max-w-2xl text-4xl font-semibold leading-tight tracking-[-0.05em] text-[#26322f] sm:text-5xl">A working intelligence layer for modern baseball decisions.</h2><p className="mt-6 max-w-2xl text-lg leading-8 text-[#59655f]">SKIP brings team dashboards, player profiles, prospects, draft research, a baseball knowledge base, and original metrics into a single place. The product is designed for the questions that sit behind the box score: what is changing, why it matters, and what could happen next.</p><div className="mt-8 flex flex-wrap gap-3 text-xs font-bold uppercase tracking-[0.12em] text-[#3d6d5c]"><span className="rounded-full bg-[#e7f0ea] px-3 py-2">Live data</span><span className="rounded-full bg-[#e7f0ea] px-3 py-2">Scouting context</span><span className="rounded-full bg-[#e7f0ea] px-3 py-2">Original models</span></div></div><div className="rounded-2xl border border-[#d9dfd9] bg-[#f8faf7] p-7"><BookOpen className="h-6 w-6 text-[#bf7b2d]" /><h3 className="mt-6 text-xl font-semibold text-[#26322f]">Keep learning in public.</h3><p className="mt-3 text-sm leading-6 text-[#69736e]">The portfolio includes draft evaluations, free-agency contract projections, and scouting reports—projects built to test the process, document the work, and get better.</p><a href="https://lukerumpler.com/" target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#3d6d5c] hover:text-[#26322f]">View the portfolio <ArrowUpRight className="h-4 w-4" /></a></div></section>

      <footer className="border-t border-[#d9dfd9] bg-[#26322f] text-[#f4ecdc]"><div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-12"><div><p className="text-lg font-semibold tracking-[-0.03em]">Have a baseball question worth exploring?</p><p className="mt-1 text-sm text-[#aebdb5]">I’m always interested in thoughtful conversations about evaluation, data, and the game.</p></div><div className="flex flex-wrap gap-4 text-sm font-semibold"><a className="inline-flex items-center gap-2 text-[#b8d7c5] hover:text-white" href="mailto:lukerumpler@gmail.com"><Mail className="h-4 w-4" /> lukerumpler@gmail.com</a><a className="inline-flex items-center gap-2 text-[#b8d7c5] hover:text-white" href="https://www.linkedin.com/in/lucasrumpler/" target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> LinkedIn</a><a className="inline-flex items-center gap-2 text-[#b8d7c5] hover:text-white" href="https://lukerumpler.com/" target="_blank" rel="noreferrer"><Github className="h-4 w-4" /> Portfolio</a></div></div></footer>
    </main>
  );
}
