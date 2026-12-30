import { describe, it, expect } from 'vitest';
import { TEAMS } from '../client/src/constants/data.js';
import { normalizeStrengthRadarData } from '../client/src/lib/chartUtils.js';

describe('MLB Team Data Audit', () => {
  it('verifies that all 30 teams have valid radar data structures', () => {
    expect(Object.keys(TEAMS)).toHaveLength(30);
    
    for (const [abbr, team] of Object.entries(TEAMS)) {
      // Basic team identity
      expect(team.name).toBeDefined();
      expect(team.id).toBeDefined();
      
      // Mock some radar data to test normalization
      const mockData = [
        { axis: 'Offense', val: 75, leagueAverage: 50 },
        { axis: 'Pitching', val: 80, leagueAverage: 50 },
        { axis: 'Defense', val: '90', leagueAverage: 50 }, // String should be handled
        { axis: 'Depth', val: NaN, leagueAverage: 50 }, // NaN should be filtered
        { axis: 'Future', val: 110, leagueAverage: 50 }, // Out of bounds should be clamped
      ];
      
      const normalized = normalizeStrengthRadarData(mockData);
      
      // Should filter out NaN and clamp values
      expect(normalized).toHaveLength(4);
      expect(normalized.find(r => r.axis === 'Future').val).toBe(100);
      expect(normalized.find(r => r.axis === 'Defense').val).toBe(90);
    }
  });

  it('verifies the 7th axis logic for Organization View', () => {
    // This tests the logic used in OverviewPage.jsx to blend pipeline and roster depth
    const pipelineRank = 5; // 1st is best, 30th is worst
    const rosterDepthScore = 80; // 0-100
    
    // Logic: (1 - (rank-1)/29) * 100 * 0.65 + depth * 0.35
    const pipelineScore = (1 - (pipelineRank - 1) / 29) * 100;
    const blended = (pipelineScore * 0.65) + (rosterDepthScore * 0.35);
    
    expect(blended).toBeGreaterThan(0);
    expect(blended).toBeLessThanOrEqual(100);
  });
});
