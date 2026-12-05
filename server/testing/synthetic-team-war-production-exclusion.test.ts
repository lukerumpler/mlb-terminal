import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const apiDirectory = new URL('../api/', import.meta.url);
const fixtureUrl = new URL('./synthetic-team-war-provider.js', import.meta.url);

describe('synthetic Team WAR fixture production exclusion', () => {
  it('is not imported by any production API route', () => {
    const routeSources = readdirSync(apiDirectory, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
      .map(entry => readFileSync(join(apiDirectory.pathname, entry.name), 'utf8'))
      .join('\n');

    expect(routeSources).not.toContain('synthetic-team-war-provider');
  });

  it('labels the fixture as synthetic and test-only at its source boundary', () => {
    const fixtureSource = readFileSync(fixtureUrl, 'utf8');

    expect(fixtureSource).toContain('Synthetic test fixture — not live data');
    expect(fixtureSource).toContain("process.env.NODE_ENV !== 'test'");
  });
});
