import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import About, { buildContactMailto, submitContactDraft } from "../client/src/pages/About.jsx";
import App from "../client/src/App.jsx";

const projectRoot = process.cwd();
const appSource = readFileSync(resolve(projectRoot, "client/src/App.jsx"), "utf8");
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
    expect(container.textContent).toContain("baseball operations and scouting professional");
    expect(container.textContent).toContain("San Diego Padres");
    expect(container.textContent).toContain("Arizona Fall League");
    expect(container.textContent).toContain("Arizona Diamondbacks");
    expect(container.textContent).toContain("Microsoft + Carvana");
    expect(container.textContent).toContain("platform is in development");
  });

  it("renders the compact professional headshot and lightweight email form", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    expect(container.querySelector('[aria-label="Professional headshot of Lucas Rumpler"]')).not.toBeNull();
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.getAttribute('src')).toBe('/manus-storage/lucas-rumpler-headshot_ef3db5b7.jpg');
    expect(container.querySelector('.skip-about-headshot')?.style.height).toBe('205px');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.width).toBe('100%');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.height).toBe('100%');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.objectFit).toBe('cover');
    expect(container.querySelector('img[alt="Lucas Rumpler in a suit in front of a city skyline"]')?.style.objectPosition).toBe('center 20%');
    expect(container.querySelector('form')).not.toBeNull();
    expect(container.querySelector('textarea[required]')).not.toBeNull();
    expect(container.querySelector('a[href="mailto:lukerumpler@gmail.com"]')).not.toBeNull();
    expect(container.textContent).toContain("Open email draft");
    expect(container.textContent).toContain("Core skills");
    expect(container.textContent).toContain("Scouting + player evaluation");
    expect(container.textContent).toContain("SQL + Power BI");
    expect(container.textContent).toContain("Cross-functional communication");
  });

  it("builds a pre-addressed email draft from contact details", () => {
    const draft = buildContactMailto({ name: "Alex Scout", email: "alex@example.com", message: "Let’s discuss SKIP." });
    expect(draft).toContain("mailto:lukerumpler@gmail.com");
    expect(draft).toContain(encodeURIComponent("SKIP inquiry from Alex Scout"));
    expect(draft).toContain(encodeURIComponent("Name: Alex Scout"));
    expect(draft).toContain(encodeURIComponent("Email: alex@example.com"));
    expect(draft).toContain(encodeURIComponent("Let’s discuss SKIP."));
  });

  it("submits populated contact details to the exact mailto draft", () => {
    const navigate = vi.fn();
    const preventDefault = vi.fn();
    const draft = submitContactDraft({
      name: "Alex Scout",
      email: "alex@example.com",
      message: "Let’s discuss SKIP.",
      event: { preventDefault },
      navigate,
    });
    expect(preventDefault).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(draft);
    expect(draft).toContain("mailto:lukerumpler@gmail.com");
    expect(draft).toContain(encodeURIComponent("SKIP inquiry from Alex Scout"));
    expect(draft).toContain(encodeURIComponent("Name: Alex Scout"));
    expect(draft).toContain(encodeURIComponent("Email: alex@example.com"));
    expect(draft).toContain(encodeURIComponent("Let’s discuss SKIP."));
  });

  it("submits the rendered contact form to the expected mailto draft", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<About />);
    });

    const form = container.querySelector("form");
    const messageField = container.querySelector("textarea[required]");
    expect(form).not.toBeNull();
    expect(messageField).not.toBeNull();
    await act(async () => {
      messageField.value = "Let’s discuss SKIP.";
      messageField.dispatchEvent(new Event("input", { bubbles: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(assign).toHaveBeenCalledWith(expect.stringContaining("mailto:lukerumpler@gmail.com"));
    expect(assign.mock.calls[0][0]).toContain(encodeURIComponent("I would like to connect about SKIP."));
    vi.unstubAllGlobals();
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
    expect(container.querySelector('a[href="https://lukerumpler.com/"]')).not.toBeNull();
  });
});
