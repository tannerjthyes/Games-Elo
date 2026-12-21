export class ChartManager {
  constructor() {
    this.eloChart = null;
    this.roleChart = null;
    this.weightsChart = null;
    this.dossierChart = null;
  }

  renderEloTrajectory(engineData, mode, visibleSet, formatName = (n) => n) {
    const canvas = document.getElementById('eloTrajectoryChart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    const total = engineData.summary.total;
    const labels = ['Start'];
    for (let i = 1; i <= total; i++) labels.push(`G${i}`);

    const key = mode === 'spy' ? 'historySpy' : mode === 'op' ? 'historyOp' : 'historyOverall';
    const datasets = Object.values(engineData.stats)
      .filter((p) => visibleSet.has(p.name))
      .map((p) => ({
        label: formatName(p.name),
        data: p[key],
        borderColor: p.color,
        backgroundColor: p.color,
        borderWidth: 2.2,
        pointRadius: total > 24 ? 1.5 : 3,
        tension: 0.25,
      }));

    if (this.eloChart) this.eloChart.destroy();
    this.eloChart = new window.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { backgroundColor: '#0b0f14', borderColor: '#334155', borderWidth: 1 },
        },
        scales: {
          x: { grid: { color: 'rgba(148,163,184,0.06)' }, ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 10 } } },
          y: { grid: { color: 'rgba(148,163,184,0.06)' }, ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 10 } } },
        },
      },
    });
  }

  renderRoleWinChart(engineData, formatName = (n) => n) {
    const canvas = document.getElementById('roleWinChart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    const players = Object.values(engineData.stats).sort((a, b) => b.overallElo - a.overallElo);
    if (this.roleChart) this.roleChart.destroy();
    this.roleChart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: players.map((p) => formatName(p.name)),
        datasets: [
          {
            label: 'Spymaster Win %',
            data: players.map((p) => (p.spyWinPct !== null ? Number(p.spyWinPct.toFixed(1)) : 0)),
            backgroundColor: 'rgba(168, 85, 247, 0.85)',
            borderRadius: 6,
          },
          {
            label: 'Operative Win %',
            data: players.map((p) => (p.opWinPct !== null ? Number(p.opWinPct.toFixed(1)) : 0)),
            backgroundColor: 'rgba(59, 130, 246, 0.85)',
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#cbd5e1', font: { size: 11 } } } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#cbd5e1', font: { size: 11 } } },
          y: {
            min: 0,
            max: 100,
            grid: { color: 'rgba(148,163,184,0.06)' },
            ticks: { color: '#94a3b8', callback: (v) => `${v}%`, font: { family: 'JetBrains Mono', size: 10 } },
          },
        },
      },
    });
  }

  renderFeatureWeights(mlModel) {
    const canvas = document.getElementById('featureWeightsChart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    if (this.weightsChart) this.weightsChart.destroy();
    this.weightsChart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: mlModel.featureNames,
        datasets: [
          {
            label: 'Learned Standardized Weight',
            data: mlModel.weights.map((w) => Number(w.toFixed(3))),
            backgroundColor: mlModel.weights.map((w) =>
              w >= 0 ? 'rgba(245, 158, 11, 0.85)' : 'rgba(239, 68, 68, 0.8)'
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
          x: { grid: { color: 'rgba(148,163,184,0.06)' }, ticks: { color: '#94a3b8', font: { family: 'JetBrains Mono', size: 10 } } },
          y: { grid: { display: false }, ticks: { color: '#e2e8f0', font: { size: 11 } } },
        },
      },
    });
  }

  renderDossierChart(playerStat) {
    const canvas = document.getElementById('dossierEloChart');
    if (!canvas || typeof window.Chart === 'undefined') return;

    if (this.dossierChart) this.dossierChart.destroy();
    const labels = playerStat.historyOverall.map((_, i) => (i === 0 ? 'Start' : `G${i}`));
    this.dossierChart = new window.Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Overall Elo',
            data: playerStat.historyOverall,
            borderColor: playerStat.color,
            backgroundColor: `${playerStat.color}22`,
            fill: true,
            borderWidth: 2,
            pointRadius: 2,
            tension: 0.25,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#64748b', font: { size: 9, family: 'JetBrains Mono' }, maxTicksLimit: 8 } },
          y: { grid: { color: 'rgba(148,163,184,0.06)' }, ticks: { color: '#94a3b8', font: { size: 10, family: 'JetBrains Mono' } } },
        },
      },
    });
  }
}