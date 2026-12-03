import React, { useEffect, useState } from 'react';
import { ArrowUpRight, BarChart3, Download, ExternalLink, FileText, Mail, Radar, ShieldCheck } from 'lucide-react';
import { C, px, sans } from '../constants/colors.js';
import { Badge, Panel } from '../components/atoms.jsx';

const experience = [
  { organization: 'San Diego Padres', role: 'Spring Training Operations Assistant', detail: 'Clubhouse operations, transportation, events, facility readiness, daily batting practice, and exposure to Baseball Operations, Player Development, Video Operations, BATS, and pitching-evaluation workflows.', accent: C.teal },
  { organization: 'Arizona Fall League', role: 'Finance + Business Development Associate', detail: 'Invoices, reimbursements, vendor payments, multi-year spending analysis, and a Power BI dashboard supporting MLB league-office budget review.', accent: C.amber },
  { organization: 'Arizona State Baseball', role: 'Student Manager', detail: 'Field and cage setup, player support, Synergy and Yakkertech pitch-tracking capture, and a first-hand view of how collegiate staff use video and data to prepare.', accent: C.rust },
  { organization: 'Healdsburg Prune Packers', role: 'Vice President of Operations', detail: 'Recruiting and training interns, coordinating ticketing, promotions, statistics, housing, game-day logistics, and a live-videography system for a championship summer program.', accent: C.slate },
];

const principles = [
  { icon: Radar, title: 'Watch first', detail: 'Evaluation starts with movement, mechanics, athleticism, body control, competitiveness, and projection.' },
  { icon: BarChart3, title: 'Use data to challenge', detail: 'Tracking data and advanced metrics refine an observation; they do not replace the work of seeing and thinking clearly.' },
  { icon: ShieldCheck, title: 'Be honest about uncertainty', detail: 'Missed evaluations are part of the process. Reviewing them is how a framework becomes more useful over time.' },
];

const skillGroups = [
  { label: 'Baseball operations', skills: ['Scouting + player evaluation', 'Roster and player context', 'Clubhouse + event operations', 'BATS, Synergy + Yakkertech'] },
  { label: 'Analytics + systems', skills: ['SQL + Power BI', 'Player valuation + contracts', 'Data QA + reporting', 'MLB Stats API + Baseball Savant'] },
  { label: 'Execution', skills: ['Process improvement', 'Cross-functional communication', 'Microsoft Office + Teams', 'Operational accuracy'] },
];

function FieldLabel({ children }) {
  return <div style={px({ fontSize:9, fontWeight:800, letterSpacing:'.08em', textTransform:'uppercase', color:C.text3 })}>{children}</div>;
}

export default function About() {
  const [isVisible, setIsVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const shouldReduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(Boolean(shouldReduce));
    if (shouldReduce) {
      setIsVisible(true);
      return undefined;
    }

    const reveal = () => setIsVisible(true);
    const usesAnimationFrame = typeof window !== 'undefined' && Boolean(window.requestAnimationFrame);
    const frame = usesAnimationFrame
      ? window.requestAnimationFrame(reveal)
      : window.setTimeout(reveal, 0);
    return () => {
      if (usesAnimationFrame) window.cancelAnimationFrame(frame);
      else window.clearTimeout(frame);
    };
  }, []);

  return (
    <div className="skip-page-fade-in skip-about-page" data-about-release="2026-08-27-clean" style={{ display:'flex', flexDirection:'column', gap:12, opacity:isVisible ? 1 : 0, transform:isVisible ? 'translateY(0)' : 'translateY(6px)', transition:reducedMotion ? 'none' : 'opacity 280ms cubic-bezier(.23,1,.32,1), transform 280ms cubic-bezier(.23,1,.32,1)' }}>
      <div className="skip-about-page-header" style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
        <div>
          <div style={px({ fontSize:9, color:C.text3, letterSpacing:'.05em', marginBottom:5 })}>Overview / About Lucas</div>
          <h1 style={sans({ margin:0, fontSize:22, lineHeight:1.1, fontWeight:800, letterSpacing:'-.03em', color:C.text })}>About the builder</h1>
          <p style={sans({ margin:'5px 0 0', fontSize:11, color:C.text3, lineHeight:1.45 })}>Professional background, evaluation philosophy, and the work behind SKIP.</p>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
          <Badge color={C.teal} bg={C.tealSoft} border={C.tealMid}>FOUNDER PROFILE</Badge>
          <Badge color={C.amber} bg={C.amberSoft} border={C.amberMid}>IN DEVELOPMENT</Badge>
        </div>
      </div>

      <div className="skip-about-grid" style={{ display:'grid', gridTemplateColumns:'minmax(0,1.25fr) minmax(260px,.75fr)', gap:12 }}>
        <Panel title="Lucas Rumpler" accent={C.teal} badge="Baseball operations + scouting">
          <div style={{ padding:'15px 14px 14px' }}>
            <div style={sans({ fontSize:18, fontWeight:800, color:C.text, letterSpacing:'-.025em', lineHeight:1.2 })}>Building a better connection between scouting and analytics.</div>
            <p style={sans({ margin:'10px 0 0', maxWidth:720, fontSize:12, lineHeight:1.65, color:C.text2 })}>I’m Lucas Rumpler, a first-generation Arizona State University graduate focused on baseball operations, scouting, contracts, systems, and video. My background spans San Diego Padres Spring Training, the Arizona Fall League, collegiate baseball, and game-day operations. SKIP is my working attempt to bring the observations, data, context, and decision questions around a player into one place.</p>
            <p style={sans({ margin:'9px 0 0', maxWidth:720, fontSize:12, lineHeight:1.65, color:C.text2 })}>The platform is in development. It uses public and third-party sources only, labels live, cached, calculated, and unavailable values, and is being designed so authorized club data—such as tracking, video, and internal baseball systems—can be added later without pretending those feeds exist today.</p>
            <div style={{ display:'flex', flexWrap:'wrap', gap:7, marginTop:13 }}>
              <a href="https://www.linkedin.com/in/lucasrumpler/" target="_blank" rel="noreferrer" aria-label="Open Lucas Rumpler LinkedIn profile" style={sans({ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 8px', border:`1px solid ${C.border}`, borderRadius:6, color:C.teal, background:C.tealSoft, textDecoration:'none', fontSize:10, fontWeight:800 })}>LinkedIn <ExternalLink size={11} /></a>
            </div>
          </div>
        </Panel>

        <Panel title="Professional headshot" accent={C.purple} badge="Profile asset">
          <div style={{ padding:14 }}>
            <div className="skip-about-headshot" role="img" aria-label="Professional headshot of Lucas Rumpler" style={{ height:205, minHeight:205, overflow:'hidden', position:'relative', display:'flex', alignItems:'center', justifyContent:'center', isolation:'isolate', border:`1px solid ${C.purpleMid}`, borderRadius:9, background:C.surface2, color:C.text3, textAlign:'center' }}>
              <div className="skip-about-headshot-fill" aria-hidden="true" style={{ position:'absolute', inset:-12, backgroundImage:'url(/manus-storage/lucas-rumpler-headshot_ef3db5b7.jpg)', backgroundSize:'cover', backgroundPosition:'center 20%', filter:'blur(10px)', transform:'scale(1.08)', opacity:.34, zIndex:-2 }} />
              <div aria-hidden="true" style={{ position:'absolute', inset:0, background:'rgba(247,244,237,.34)', zIndex:-1 }} />
              <img src="/manus-storage/lucas-rumpler-headshot_ef3db5b7.jpg" alt="Lucas Rumpler in a suit in front of a city skyline" style={{ position:'relative', zIndex:1, display:'block', width:'auto', height:180, maxWidth:'86%', objectFit:'contain', objectPosition:'center', margin:'0 auto', borderRadius:4, boxShadow:'0 7px 18px rgba(20,28,37,.18)' }} />
              <div style={{ position:'absolute', left:0, right:0, bottom:0, zIndex:2, padding:'17px 10px 8px', background:'linear-gradient(transparent, rgba(20,28,37,.8))', color:'#fff', textAlign:'left' }}><div style={px({ fontSize:8, letterSpacing:'.08em', textTransform:'uppercase', opacity:.78 })}>Lucas Rumpler / profile asset</div></div>
            </div>
            <div style={{ display:'flex', justifyContent:'space-between', marginTop:9 }}><FieldLabel>Profile ID</FieldLabel><span style={px({ fontSize:9, color:C.text3 })}>LR-001 / TEMPE, AZ</span></div>
          </div>
        </Panel>
      </div>

      <div className="skip-about-stat-grid" style={{ display:'grid', gridTemplateColumns:'repeat(3,minmax(0,1fr))', background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, overflow:'hidden', boxShadow:`0 8px 24px color-mix(in srgb, ${C.navy} 7%, transparent)` }} aria-label="Professional profile summary">
        {[
          ['EDUCATION', 'ASU', 'Business + Statistics'],
          ['EVALUATION', 'SKIP', 'Live data + original models'],
          ['CONTACT', 'EMAIL', 'lukerumpler@gmail.com'],
        ].map(([label, value, sub], index) => <div key={label} style={{ minWidth:0, padding:'11px 12px', borderRight:index < 2 ? `1px solid ${C.borderLight}` : 'none' }}><FieldLabel>{label}</FieldLabel><div style={px({ marginTop:5, fontSize:15, fontWeight:800, color:index === 1 ? C.teal : C.text, lineHeight:1.1, overflowWrap:'anywhere' })}>{value}</div><div style={sans({ marginTop:3, fontSize:9.5, color:C.text3, lineHeight:1.3, overflowWrap:'anywhere' })}>{sub}</div></div>)}
      </div>

      <Panel title="Core skills" accent={C.purple} badge="Scouting + systems">
        <div style={{ display:'grid', gridTemplateColumns:'repeat(3,minmax(0,1fr))' }}>
          {skillGroups.map(({ label, skills }, groupIndex) => <div key={label} style={{ minWidth:0, padding:'12px 14px', borderRight:groupIndex < skillGroups.length - 1 ? `1px solid ${C.borderLight}` : 'none' }}><FieldLabel>{label}</FieldLabel><div style={{ display:'flex', flexDirection:'column', gap:7, marginTop:9 }}>{skills.map((skill) => <div key={skill} style={{ display:'flex', alignItems:'flex-start', gap:7, ...sans({ fontSize:10.5, lineHeight:1.3, color:C.text2, fontWeight:700 }) }}><span style={{ width:5, height:5, flex:'0 0 5px', marginTop:4, borderRadius:'50%', background:C.purple }} />{skill}</div>)}</div></div>)}
        </div>
      </Panel>

      <div className="skip-about-grid" style={{ display:'grid', gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)', gap:12 }}>
        <Panel title="How I evaluate" accent={C.amber} badge="Process">
          <div>{principles.map(({ icon: Icon, title, detail }, index) => <div key={title} style={{ display:'flex', gap:10, padding:'11px 14px', borderBottom:index < principles.length - 1 ? `1px solid ${C.borderLight}` : 'none' }}><div style={{ display:'grid', placeItems:'center', width:28, height:28, flex:'0 0 28px', borderRadius:7, background:C.tealSoft, color:C.teal }}><Icon size={14} /></div><div><div style={sans({ fontSize:11, fontWeight:800, color:C.text })}>{title}</div><div style={sans({ marginTop:3, fontSize:10.5, lineHeight:1.45, color:C.text3 })}>{detail}</div></div></div>)}</div>
        </Panel>

        <Panel title="Selected experience" accent={C.rust} badge="Named organizations">
          <div>{experience.map((item, index) => <div key={item.organization} style={{ display:'grid', gridTemplateColumns:'minmax(120px,.72fr) minmax(0,1.28fr)', gap:10, padding:'10px 14px', borderBottom:index < experience.length - 1 ? `1px solid ${C.borderLight}` : 'none' }}><div style={{ minWidth:0 }}><div style={{ display:'flex', alignItems:'center', gap:6 }}><span style={{ width:6, height:6, flex:'0 0 6px', borderRadius:'50%', background:item.accent }} /><span style={sans({ fontSize:10.5, fontWeight:800, color:C.text, overflowWrap:'anywhere' })}>{item.organization}</span></div><div style={px({ margin:'3px 0 0 12px', fontSize:8.5, color:C.text3, letterSpacing:'.04em', textTransform:'uppercase' })}>{item.role}</div></div><div style={sans({ fontSize:10, lineHeight:1.45, color:C.text3 })}>{item.detail}</div></div>)}</div>
        </Panel>
      </div>

      <div className="skip-about-references-grid" style={{ display:'grid', gridTemplateColumns:'minmax(0,1fr)', gap:12 }}>
        <Panel title="External references" accent={C.slate} badge="Public links + portfolio">
          <div style={{ padding:14, display:'flex', flexDirection:'column', gap:8 }}>
            <a href="/manus-storage/public/LucasRumplerBaseballPortfolio2026_dee37fc9.docx" download="Lucas-Rumpler-Baseball-Operations-Portfolio-2026.docx" aria-label="Download Lucas Rumpler baseball operations portfolio" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'10px 11px', border:`1px solid ${C.purple}`, borderRadius:7, background:C.purple, color:'#fff', textDecoration:'none', boxShadow:`0 5px 14px color-mix(in srgb, ${C.purple} 22%, transparent)` }}><span style={{ display:'flex', alignItems:'center', gap:7, ...sans({ fontSize:10.5, fontWeight:800 }) }}><FileText size={14} color="#fff" /> Download baseball operations portfolio</span><ArrowUpRight size={13} color="#fff" /></a>
            <a href="/manus-storage/LucasRumplerResumeandCV_4ca8c2eb.pdf" download="Lucas-Rumpler-Resume-and-CV.pdf" aria-label="Download Lucas Rumpler resume" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'10px 11px', border:`1px solid ${C.teal}`, borderRadius:7, background:C.teal, color:'#fff', textDecoration:'none', boxShadow:`0 5px 14px color-mix(in srgb, ${C.teal} 22%, transparent)` }}><span style={{ display:'flex', alignItems:'center', gap:7, ...sans({ fontSize:10.5, fontWeight:800 }) }}><Download size={14} color="#fff" /> Download resume</span><ArrowUpRight size={13} color="#fff" /></a>
            <a href="mailto:lukerumpler@gmail.com" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'8px 9px', border:`1px solid ${C.border}`, borderRadius:7, background:C.surface2, color:C.text, textDecoration:'none' }}><span style={{ display:'flex', alignItems:'center', gap:7, ...sans({ fontSize:10.5, fontWeight:800 }) }}><Mail size={13} color={C.teal} /> lukerumpler@gmail.com</span><ArrowUpRight size={12} color={C.text3} /></a>
            <a href="https://www.linkedin.com/in/lucasrumpler/" target="_blank" rel="noreferrer" aria-label="Open Lucas Rumpler LinkedIn profile from External References" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8, padding:'8px 9px', border:`1px solid ${C.border}`, borderRadius:7, background:C.surface2, color:C.text, textDecoration:'none', ...sans({ fontSize:10.5, fontWeight:800 }) }}>LinkedIn profile <ExternalLink size={12} color={C.text3} /></a>
            <div style={{ marginTop:2, paddingTop:9, borderTop:`1px solid ${C.borderLight}`, ...sans({ fontSize:10, lineHeight:1.5, color:C.text3 }) }}>SKIP is a working beta. The goal is to make the evaluation process more connected, more transparent, and easier to interrogate.</div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
