import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import About from "../client/src/pages/About.tsx";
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
    expect(appSource).toContain("return isAboutPage ? <About /> : <DashboardApp />;");

    window.history.replaceState({}, "", "/about");
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      root = createRoot(container);
      root.render(<App />);
    });
    expect(container.textContent).toContain("Built from the intersection");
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
    expect(container.textContent).toContain("in-development platform");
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
    expect(container.querySelector('a[href="https://lukerumpler.com/"]')).not.toBeNull();
  });
});
