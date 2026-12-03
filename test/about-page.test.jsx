import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import About from "../client/src/pages/About.jsx";
import App from "../client/src/App.jsx";

const projectRoot = process.cwd();
const appSource = readFileSync(resolve(projectRoot, "client/src/App.jsx"), "utf8");
const cssSource = readFileSync(resolve(projectRoot, "client/src/index.css"), "utf8");
let root;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  root = undefined;
});

describe("About page", () => {
  it("is wired into the active runtime and discoverable from the dashboard shell", async () => {
    expect(appSource).toContain("window.location.pathname === '/about'");
    expect(appSource).toContain('href="/about"');
    expect(appSource).toContain("const isAboutPage = typeof window !== 'undefined' && window.location.pathname === '/about';");
    expect(appSource).toContain("{isAboutPage ? <About /> : <>");

    window.history.replaceState({}, "", "/about");
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<App />);
    });
    expect(container.textContent).toContain("About the builder");
    expect(container.querySelector('.skip-about-link')?.getAttribute('aria-current')).toBe('page');
    expect(container.querySelector('.skip-about-link')?.textContent).toContain('About Me');
    expect(container.querySelector('.skip-ticker-shell')?.textContent).toContain('PROFILE · SKIP About');
    expect(container.querySelector('.skip-ticker-shell')?.textContent).toContain('Static profile view');
  });

  it("renders the live dashboard About entry at the home path", async () => {
    window.history.replaceState({}, "", "/");
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<App />);
    });
    expect(container.querySelector('a[href="/about"]')).not.toBeNull();
  });

  it("renders the approved founder positioning and named baseball experience", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    expect(container.textContent).toContain("Lucas Rumpler");
    expect(container.textContent).toContain("first-generation Arizona State University graduate");
    expect(container.textContent).toContain("baseball operations, scouting, contracts, systems, and video");
    expect(container.textContent).toContain("San Diego Padres");
    expect(container.textContent).toContain("Arizona Fall League");
    expect(container.textContent).toContain("Arizona State Baseball");
    expect(container.textContent).toContain("Healdsburg Prune Packers");
    expect(container.textContent).toContain("platform is in development");
    expect(container.textContent).not.toContain("BASEBALL OPS");
    expect(container.textContent).not.toContain("Operations / systems");
    expect(container.querySelector('.skip-about-stat-grid')?.style.gridTemplateColumns).toContain('repeat(3');
    const summaryCards = container.querySelectorAll('.skip-about-stat-grid > div');
    expect(summaryCards).toHaveLength(3);
    expect(summaryCards[2]?.style.borderRight).toBe('');
  });

  it("adds a restrained entrance transition with a reduced-motion fallback", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    const page = container.querySelector('.skip-about-page');
    expect(page).not.toBeNull();
    expect(page?.className).toContain('skip-page-fade-in');
    expect(page?.style.transition).toContain('280ms');
    expect(cssSource).toContain('@keyframes skipPageFadeIn');
    expect(cssSource).toContain('animation: skipPageFadeIn 280ms cubic-bezier(.23, 1, .32, 1) both;');
    expect(cssSource).toContain('.skip-page-fade-in { animation: none; }');
  });

  it("renders the compact professional headshot and Core Skills", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    expect(container.querySelector('[aria-label="Professional headshot of Lucas Rumpler"]')).not.toBeNull();
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.getAttribute('src')).toBe('/manus-storage/lucas-rumpler-headshot_ef3db5b7.jpg');
    expect(container.querySelector('.skip-about-headshot')?.style.height).toBe('205px');
    expect(container.querySelector('.skip-about-headshot-fill')).not.toBeNull();
    expect(container.querySelector('.skip-about-headshot-fill')?.style.backgroundImage).toContain('lucas-rumpler-headshot_ef3db5b7.jpg');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.width).toBe('auto');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.height).toBe('180px');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.objectFit).toBe('contain');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.objectPosition).toBe('center');
    expect(container.querySelector('.skip-about-references-grid')).not.toBeNull();
    expect(container.querySelector('form')).toBeNull();
    expect(container.querySelector('a[href="mailto:lukerumpler@gmail.com"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Contact Lucas");
    expect(container.textContent).toContain("Core skills");
    expect(container.textContent).toContain("Scouting + player evaluation");
    expect(container.textContent).toContain("SQL + Power BI");
    expect(container.textContent).toContain("Cross-functional communication");
  });

  it("renders the uploaded resume download link", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    const resumeLink = container.querySelector('a[download="Lucas-Rumpler-Resume-and-CV.pdf"]');
    expect(resumeLink).not.toBeNull();
    expect(resumeLink.style.background).toBe('var(--teal)');
    expect(resumeLink.getAttribute("href")).toBe("/manus-storage/LucasRumplerResumeandCV_4ca8c2eb.pdf");
    expect(resumeLink.getAttribute("aria-label")).toBe("Download Lucas Rumpler resume");
  });

  it("renders the approved public contact destinations", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    expect(container.querySelector('a[href="mailto:lukerumpler@gmail.com"]')).not.toBeNull();
    expect(container.querySelector('a[href="https://www.linkedin.com/in/lucasrumpler/"]')).not.toBeNull();
    expect(container.querySelector('a[aria-label="Open Lucas Rumpler LinkedIn profile"]')).not.toBeNull();
    expect(container.querySelector('a[aria-label="Open Lucas Rumpler LinkedIn profile from External References"]')).not.toBeNull();
    expect(container.querySelector('a[href="https://lukerumpler.com/"]')).toBeNull();
    expect(container.textContent).toContain("portfolio");
  });

  it("renders the uploaded baseball operations portfolio download link", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    const portfolioLink = container.querySelector(
      'a[download="Lucas-Rumpler-Baseball-Operations-Portfolio-2026.docx"]',
    );
    expect(portfolioLink).not.toBeNull();
    expect(portfolioLink.getAttribute("href")).toBe(
      "/manus-storage/public/LucasRumplerBaseballPortfolio2026_dee37fc9.docx",
    );
    expect(portfolioLink.getAttribute("aria-label")).toBe(
      "Download Lucas Rumpler baseball operations portfolio",
    );
    expect(portfolioLink.textContent).toContain(
      "Download baseball operations portfolio",
    );
  });
});
