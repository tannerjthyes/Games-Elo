const PALETTE = [
  '#3b82f6', '#e5484d', '#22c55e', '#eab308', '#a855f7',
  '#06b6d4', '#f97316', '#ec4899', '#84cc16', '#14b8a6',
];

export class ChartManager {
  constructor() {
    this.instances = new Map();
  }

  _replace(canvasId, config) {
    const existing = this.instances.get(canvasId);
    if (existing) existing.destroy();
    const ctx = document.getElementById(canvasId);
    if (!ctx || typeof window.Chart === 'undefined') return null;
    const chart = new window.Chart(ctx, config);
    this.instances.set(canvasId, chart);
    return chart;
  }

  renderEloTrajectory(canvasId, analysis, mode = 'overall', activePlayerIds = null) {
    const maxIdx = analysis.totalGames;
    const labels = Array.from({ length: maxIdx + 1 }, (_, i) => (i === 0 ? 'Start' : `G${i}`));
    const chosen = analysis.playerStats.filter(
      (p) => !activePlayerIds || activePlayerIds.has(p.id)
    );

    const datasets = chosen.map((p, i) => {
      const byMatch = new Map(p.history.map((h) => [h.matchIndex, h[mode]]));
      let last = 1200;
      const data = labels.map((_, idx) => {
        if (byMatch.has(idx)) last = byMatch.get(idx);
        return last;
      });
      return {
        label: p.name,
        data,
        borderColor: PALETTE[i % PALETTE.length],
        backgroundColor: PALETTE[i % PALETTE.length],
        tension: 0.25,
        borderWidth: 2.2,
        pointRadius: 2.5,
      };
    });

    return this._replace(canvasId, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#e8eef7', boxWidth: 10 } } },
        scales: {
          x: { ticks: { color: '#8b9bb4' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { ticks: { color: '#8b9bb4' }, grid: { color: 'rgba(255,255,255,0.06)' } },
        },
      },
    });
  }

  renderRoleComparison(canvasId, analysis) {
    const players = [...analysis.playerStats].sort((a, b) => b.overallElo - a.overallElo);
    return this._replace(canvasId, {
      type: 'bar',
      data: {
        labels: players.map((p) => p.name),
        datasets: [
          {
            label: 'Spymaster Win %',
            data: players.map((p) => (p.spyWinPct !== null ? Math.round(p.spyWinPct * 100) : 0)),
            backgroundColor: 'rgba(229, 72, 77, 0.78)',
            borderRadius: 6,
          },
          {
            label: 'Operative Win %',
            data: players.map((p) => (p.opWinPct !== null ? Math.round(p.opWinPct * 100) : 0)),
            backgroundColor: 'rgba(59, 130, 246, 0.78)',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#e8eef7' } } },
        scales: {
          x: { ticks: { color: '#8b9bb4' }, grid: { display: false } },
          y: {
            min: 0,
            max: 100,
            ticks: { color: '#8b9bb4', callback: (v) => `${v}%` },
            grid: { color: 'rgba(255,255,255,0.06)' },
          },
        },
      },
    });
  }

  renderFeatureWeights(canvasId, model, featureNames) {
    return this._replace(canvasId, {
      type: 'bar',
      data: {
        labels: featureNames,
        datasets: [
          {
            label: 'Model Weight (β)',
            data: model.weights.w.map((v) => Number(v.toFixed(3))),
            backgroundColor: model.weights.w.map((v) =>
              v >= 0 ? 'rgba(59, 130, 246, 0.8)' : 'rgba(229, 72, 77, 0.8)'
            ),
            borderRadius: 6,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#8b9bb4' }, grid: { color: 'rgba(255,255,255,0.06)' } },
          y: { ticks: { color: '#e8eef7' }, grid: { display: false } },
        },
      },
    });
  }

  renderDossierElo(canvasId, playerStat) {
    const labels = playerStat.history.map((h) => (h.matchIndex === 0 ? 'Start' : `G${h.matchIndex}`));
    return this._replace(canvasId, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Overall',
            data: playerStat.history.map((h) => h.overall),
            borderColor: '#eab308',
            tension: 0.25,
            borderWidth: 2.4,
          },
          {
            label: 'Spymaster',
            data: playerStat.history.map((h) => h.spy),
            borderColor: '#e5484d',
            tension: 0.25,
            borderWidth: 1.8,
            borderDash: [4, 3],
          },
          {
            label: 'Operative',
            data: playerStat.history.map((h) => h.op),
            borderColor: '#3b82f6',
            tension: 0.25,
            borderWidth: 1.8,
            borderDash: [4, 3],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#e8eef7' } } },
        scales: {
          x: { ticks: { color: '#8b9bb4' }, grid: { color: 'rgba(255,255,255,0.05)' } },
          y: { ticks: { color: '#8b9bb4' }, grid: { color: 'rgba(255,255,255,0.06)' } },
        },
      },
    });
  }
}