import { ArrowUpRight, BarChart3, Database, Radar } from "lucide-react";
import { Link } from "wouter";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f6f4ef] text-[#26322f]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link href="/" className="inline-flex items-center gap-3" aria-label="SKIP home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#26322f] text-sm font-black tracking-[-0.08em] text-[#f4ecdc]">SK</span>
          <span className="hidden text-xs font-bold uppercase tracking-[0.2em] text-[#69736e] sm:block">Baseball intelligence</span>
        </Link>
        <Link href="/about" className="inline-flex items-center gap-2 rounded-full border border-[#cfd8d2] bg-white/75 px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] text-[#26322f] transition-colors hover:border-[#26322f] hover:bg-white">About Lucas <ArrowUpRight className="h-3.5 w-3.5" /></Link>
      </header>

      <section className="mx-auto max-w-7xl px-5 pb-20 pt-16 sm:px-8 lg:px-12 lg:pb-28 lg:pt-24">
        <div className="max-w-4xl"><p className="mb-6 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.22em] text-[#b06c2c]"><span className="h-px w-10 bg-[#b06c2c]" /> SKIP / Baseball intelligence terminal</p><h1 className="text-5xl font-semibold leading-[0.98] tracking-[-0.06em] sm:text-7xl">See the game through <span className="text-[#3d6d5c]">more than one lens.</span></h1><p className="mt-8 max-w-2xl text-lg leading-8 text-[#59655f]">A working environment for scouting, player evaluation, advanced metrics, projections, and the front-office questions behind the box score.</p><div className="mt-9 flex flex-wrap gap-3"><button type="button" className="rounded-full bg-[#26322f] px-5 py-3 text-sm font-bold text-[#f4ecdc] transition-transform duration-200 hover:-translate-y-0.5">Open dashboard</button><Link href="/about" className="inline-flex items-center gap-2 rounded-full border border-[#cfd8d2] bg-white/75 px-5 py-3 text-sm font-bold text-[#26322f] hover:bg-white">Meet the builder <ArrowUpRight className="h-4 w-4" /></Link></div></div>
        <div className="mt-16 grid gap-4 md:grid-cols-3"><div className="rounded-2xl border border-[#d9dfd9] bg-white/70 p-6"><Radar className="h-6 w-6 text-[#3d6d5c]" /><h2 className="mt-8 text-xl font-semibold">Scout with context</h2><p className="mt-2 text-sm leading-6 text-[#69736e]">Player reports, tools, mechanics, and projection in one view.</p></div><div className="rounded-2xl border border-[#d9dfd9] bg-white/70 p-6"><BarChart3 className="h-6 w-6 text-[#bf7b2d]" /><h2 className="mt-8 text-xl font-semibold">Measure what matters</h2><p className="mt-2 text-sm leading-6 text-[#69736e]">Advanced metrics organized around actionable baseball questions.</p></div><div className="rounded-2xl border border-[#d9dfd9] bg-white/70 p-6"><Database className="h-6 w-6 text-[#48647a]" /><h2 className="mt-8 text-xl font-semibold">Keep the work together</h2><p className="mt-2 text-sm leading-6 text-[#69736e]">A single intelligence layer instead of a patchwork of documents.</p></div></div>
      </section>
    </main>
  );
}
