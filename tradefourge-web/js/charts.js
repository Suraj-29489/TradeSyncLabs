/**
 * TradeFourge V3.0 Institutional - Chart.js Visualizations Manager
 * Dynamically theme-aware via CSS Custom Properties across Classic, Midnight & Light themes
 */

const ChartManager = {
  instances: {
    tradesDonut: null,
    daysDonut: null,
    pnlMain: null,
    weeklyPerformance: null,
    pnlPerformance: null,
    symbolBar: null,
    weekdayBar: null,
    durationDist: null,
    durationOutcome: null,
    lotSizeBar: null
  },

  currentPnLView: 'cumulative', // 'cumulative', 'daily', 'weekly', 'monthly'
  currentLotView: 'pnl', // 'pnl' or 'trades'
  _lastMetrics: null,
  _lastWeekly: null,
  _lastPnlPerf: null,

  isCompactViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= 767;
  },

  /**
   * Read active CSS custom properties from documentElement with safe Classic defaults
   */
  getThemeTokens() {
    const fallback = {
      profitChart: '#35B779',
      lossChart: '#E05260',
      profit: '#4CAF78',
      loss: '#E4777F',
      profitBorder: '#24563D',
      lossBorder: '#63313A',
      grid: '#243239',
      tick: '#64748b',
      tickStrong: '#94a3b8',
      tooltipBg: '#141D21',
      tooltipBorder: '#243239',
      tooltipTitle: '#94a3b8',
      tooltipBody: '#f1f5f9',
      emptyTrack: '#141D21',
      profitFill: 'rgba(18, 53, 38, 0.55)',
      lossFill: 'rgba(58, 29, 37, 0.55)',
      neutralAccent: '#c0c1ff',
      bgCard: '#141D21',
      bgLowest: '#141D21',
      borderColor: '#283034',
      textMain: '#E6ECEF'
    };

    if (typeof window === 'undefined' || typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
      return fallback;
    }

    const styles = getComputedStyle(document.documentElement);
    const read = (prop, def) => {
      const val = styles.getPropertyValue(prop);
      return val && val.trim() ? val.trim() : def;
    };

    return {
      profitChart: read('--profit-chart', fallback.profitChart),
      lossChart: read('--loss-chart', fallback.lossChart),
      profit: read('--profit', fallback.profit),
      loss: read('--loss', fallback.loss),
      profitBorder: read('--profit-border', fallback.profitBorder),
      lossBorder: read('--loss-border', fallback.lossBorder),
      grid: read('--chart-grid', fallback.grid),
      tick: read('--chart-tick', fallback.tick),
      tickStrong: read('--chart-tick-strong', fallback.tickStrong),
      tooltipBg: read('--chart-tooltip-bg', fallback.tooltipBg),
      tooltipBorder: read('--chart-tooltip-border', fallback.tooltipBorder),
      tooltipTitle: read('--chart-tooltip-title', fallback.tooltipTitle),
      tooltipBody: read('--chart-tooltip-body', fallback.tooltipBody),
      emptyTrack: read('--chart-empty-track', fallback.emptyTrack),
      profitFill: read('--chart-profit-fill', fallback.profitFill),
      lossFill: read('--chart-loss-fill', fallback.lossFill),
      neutralAccent: read('--chart-neutral-accent', fallback.neutralAccent),
      bgCard: read('--bg-card', fallback.bgCard),
      bgLowest: read('--bg-lowest', fallback.bgLowest),
      borderColor: read('--border-color', fallback.borderColor),
      textMain: read('--text-main', fallback.textMain)
    };
  },

  /**
   * Re-render all cached/active Chart.js visualizations when global theme changes
   */
  refreshTheme(metricsOverride = null) {
    const metrics = metricsOverride || this._lastMetrics;
    if (metrics) {
      this.updateDashboardCharts(metrics);
      if (this.instances.symbolBar || this.instances.weekdayBar) {
        this.renderReportsCharts(metrics);
      }
      if (this.instances.durationDist || this.instances.durationOutcome || this.instances.lotSizeBar) {
        this.updateAnalyticsCharts(metrics);
      }
    }
    if (this._lastWeekly) {
      this.renderWeeklyPerformanceChart(this._lastWeekly.trades, this._lastWeekly.filterConfig);
    }
    if (this._lastPnlPerf) {
      this.renderPnLPerformanceChart(this._lastPnlPerf.trades, this._lastPnlPerf.filterConfig);
    }
  },

  /**
   * Render or update all charts from calculated metrics
   */
  updateDashboardCharts(metrics) {
    this._lastMetrics = metrics;
    this.renderTradesDonut(metrics);
    this.renderDaysDonut(metrics);
    this.renderMainPnLChart(metrics);
  },

  /**
   * Render Winning % by Trades Donut Chart + Telemetry
   */
  renderTradesDonut(metrics) {
    this._lastMetrics = metrics;
    const t = this.getThemeTokens();
    const ctx = document.getElementById('tradesDonutCanvas') || document.getElementById('tradesDonutChart');

    const wins = metrics.winnersCount || 0;
    const losses = metrics.losersCount || 0;
    const draws = metrics.breakEvenCount || 0;
    const total = metrics.totalTrades || (wins + losses + draws);
    const hasData = (wins + losses + draws) > 0;

    // Update Donut Card Telemetry (V3.0 & legacy IDs)
    const winPctStr = `${Number(metrics.winRate || 0).toFixed(1)}%`;
    const labelEl = document.getElementById('tradesDonutCenterVal') || document.getElementById('donutTradesWinPct');
    if (labelEl) {
      labelEl.innerText = `${metrics.winRate}%`;
      labelEl.style.color = metrics.winRate >= 50 ? t.profit : (hasData ? t.loss : t.textMain);
    }
    const v3PctEl = document.getElementById('donutTradesWinPct');
    if (v3PctEl) {
      v3PctEl.innerText = winPctStr;
      v3PctEl.style.color = metrics.winRate >= 50 ? t.profit : (hasData ? t.loss : t.textMain);
    }

    const badgeEl = document.getElementById('donutTradesBadge');
    if (badgeEl) {
      badgeEl.innerText = `${wins}W / ${losses}L`;
      badgeEl.className = `donut-card-badge ${metrics.winRate >= 50 ? 'profit' : 'loss'}`;
    }

    const winsEl = document.getElementById('donutTradesWins');
    if (winsEl) winsEl.innerText = String(wins);
    const drawsEl = document.getElementById('donutTradesDraws');
    if (drawsEl) drawsEl.innerText = String(draws);
    const lossesEl = document.getElementById('donutTradesLosses');
    if (lossesEl) lossesEl.innerText = String(losses);
    const totalEl = document.getElementById('donutTradesTotal');
    if (totalEl) totalEl.innerText = String(total);

    // Best symbol win rate
    const bestSymEl = document.getElementById('donutTradesBestSym');
    const bestRateEl = document.getElementById('donutTradesBestRate');
    if (bestSymEl || bestRateEl) {
      const syms = metrics.symbolBreakdown || [];
      if (syms.length > 0) {
        let best = syms[0];
        let bestWr = best.trades > 0 ? (best.wins / best.trades) * 100 : 0;
        syms.forEach(s => {
          const wr = s.trades > 0 ? (s.wins / s.trades) * 100 : 0;
          if (wr > bestWr || (wr === bestWr && s.pnl > best.pnl)) {
            best = s;
            bestWr = wr;
          }
        });
        if (bestSymEl) bestSymEl.innerText = best.symbol;
        if (bestRateEl) bestRateEl.innerText = `${bestWr.toFixed(1)}%`;
      } else {
        if (bestSymEl) bestSymEl.innerText = '--';
        if (bestRateEl) bestRateEl.innerText = '--';
      }
    }

    if (!ctx) return;

    if (this.instances.tradesDonut) {
      this.instances.tradesDonut.destroy();
    }
    const existing = Chart.getChart(ctx);
    if (existing) existing.destroy();

    const dataValues = hasData ? [wins, losses] : [1];
    const backgroundColors = hasData ? [t.profitChart, t.lossChart] : [t.emptyTrack];

    this.instances.tradesDonut = new Chart(ctx, {
      type: 'doughnut',
      data: {
        datasets: [{
          data: dataValues,
          backgroundColor: backgroundColors,
          borderWidth: 0,
          hoverOffset: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '76%',
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: hasData,
            backgroundColor: t.tooltipBg,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            callbacks: {
              label: (context) => {
                const label = context.dataIndex === 0 ? 'Winners' : 'Losers';
                return ` ${label}: ${context.raw} trades`;
              }
            }
          }
        }
      }
    });
  },

  /**
   * Render Winning % by Days Donut Chart + Telemetry
   */
  renderDaysDonut(metrics) {
    this._lastMetrics = metrics;
    const t = this.getThemeTokens();
    const ctx = document.getElementById('daysDonutCanvas') || document.getElementById('daysDonutChart');

    const wins = metrics.winningDaysCount || 0;
    const losses = metrics.losingDaysCount || 0;
    const dailyMap = metrics.dailyMap || {};
    const totalDays = Object.keys(dailyMap).length || (wins + losses);
    const flatDays = Math.max(0, totalDays - wins - losses);
    const hasData = (wins + losses + flatDays) > 0;

    // Update Donut Card Telemetry
    const dayPctStr = `${Number(metrics.dayWinRate || 0).toFixed(1)}%`;
    const labelEl = document.getElementById('daysDonutCenterVal') || document.getElementById('donutDaysWinPct');
    if (labelEl) {
      labelEl.innerText = `${metrics.dayWinRate}%`;
      labelEl.style.color = metrics.dayWinRate >= 50 ? t.profit : (hasData ? t.loss : t.textMain);
    }
    const v3PctEl = document.getElementById('donutDaysWinPct');
    if (v3PctEl) {
      v3PctEl.innerText = dayPctStr;
      v3PctEl.style.color = metrics.dayWinRate >= 50 ? t.profit : (hasData ? t.loss : t.textMain);
    }

    const badgeEl = document.getElementById('donutDaysBadge');
    if (badgeEl) {
      badgeEl.innerText = `${wins}D / ${losses}D`;
      badgeEl.className = `donut-card-badge ${metrics.dayWinRate >= 50 ? 'profit' : 'loss'}`;
    }

    const profitEl = document.getElementById('donutDaysProfit');
    if (profitEl) profitEl.innerText = String(wins);
    const flatEl = document.getElementById('donutDaysFlat');
    if (flatEl) flatEl.innerText = String(flatDays);
    const lossEl = document.getElementById('donutDaysLoss');
    if (lossEl) lossEl.innerText = String(losses);
    const totalEl = document.getElementById('donutDaysTotal');
    if (totalEl) totalEl.innerText = String(totalDays);

    const bestDayEl = document.getElementById('donutDaysBestDay');
    const bestValEl = document.getElementById('donutDaysBestVal');
    if (bestDayEl || bestValEl) {
      if (metrics.profitableDay) {
        if (bestDayEl) bestDayEl.innerText = metrics.profitableDay.dayName || '--';
        if (bestValEl && typeof TradeAnalytics !== 'undefined') {
          bestValEl.innerText = TradeAnalytics.formatCurrency(metrics.profitableDay.pnl, true);
        }
      } else {
        if (bestDayEl) bestDayEl.innerText = '--';
        if (bestValEl) bestValEl.innerText = '--';
      }
    }

    if (!ctx) return;

    if (this.instances.daysDonut) {
      this.instances.daysDonut.destroy();
    }
    const existing = Chart.getChart(ctx);
    if (existing) existing.destroy();

    const dataValues = hasData ? [wins, losses] : [1];
    const backgroundColors = hasData ? [t.profitChart, t.lossChart] : [t.emptyTrack];

    this.instances.daysDonut = new Chart(ctx, {
      type: 'doughnut',
      data: {
        datasets: [{
          data: dataValues,
          backgroundColor: backgroundColors,
          borderWidth: 0,
          hoverOffset: 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '76%',
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: hasData,
            backgroundColor: t.tooltipBg,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            callbacks: {
              label: (context) => {
                const label = context.dataIndex === 0 ? 'Winning Days' : 'Losing Days';
                return ` ${label}: ${context.raw} days`;
              }
            }
          }
        }
      }
    });
  },

  /**
   * Render Main P&L Chart (Cumulative Line, Daily Bar, Weekly Bar, or Monthly Bar)
   */
  renderMainPnLChart(metrics) {
    this._lastMetrics = metrics;
    const t = this.getThemeTokens();
    const ctx = document.getElementById('pnlMainCanvas') || document.getElementById('mainPnLChart');
    if (!ctx) return;

    if (this.instances.pnlMain) {
      this.instances.pnlMain.destroy();
      this.instances.pnlMain = null;
    }
    const existing = Chart.getChart(ctx);
    if (existing) {
      existing.destroy();
    }

    const compact = this.isCompactViewport();
    const subtextEl = document.getElementById('pnlChartSubtext');

    if (this.currentPnLView === 'cumulative') {
      if (subtextEl) subtextEl.innerText = 'Realized Equity Growth';
      const timeseries = metrics.cumulativeTimeseries || [];

      const labels = timeseries.map(pt => {
        const parts = pt.date.split('-');
        if (parts.length === 3) {
          return `${parts[1]}/${parts[2]}/${parts[0].slice(2)}`;
        }
        return pt.date;
      });

      const values = timeseries.map(pt => pt.cumulativePnL);
      const finalVal = values.length > 0 ? values[values.length - 1] : 0;
      const lineColor = finalVal >= 0 ? t.profitChart : t.lossChart;
      const fillColor = finalVal >= 0 ? t.profitFill : t.lossFill;

      this.instances.pnlMain = new Chart(ctx, {
        type: 'line',
        data: {
          labels,
          datasets: [{
            label: 'Cumulative Net P&L',
            data: values,
            borderColor: lineColor,
            borderWidth: 2.5,
            backgroundColor: fillColor,
            fill: true,
            tension: 0.25,
            pointRadius: values.length > 30 ? 0 : 3.5,
            pointHoverRadius: 6,
            pointBackgroundColor: lineColor,
            pointBorderColor: t.bgCard,
            pointBorderWidth: 1.5
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: t.tooltipBg,
              titleColor: t.tooltipTitle,
              bodyColor: t.tooltipBody,
              borderColor: t.tooltipBorder,
              borderWidth: 1,
              padding: 12,
              displayColors: false,
              callbacks: {
                title: (items) => `Date: ${items[0].label}`,
                label: (item) => {
                  const val = item.raw;
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const prefix = val >= 0 ? `+${sym}` : `-${sym}`;
                  return `Cumulative P&L: ${prefix}${Math.abs(val).toFixed(2)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { color: t.grid, drawBorder: false },
              ticks: { color: t.tick, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, maxTicksLimit: compact ? 5 : 8 }
            },
            y: {
              grid: { color: t.grid, drawBorder: false },
              ticks: {
                color: t.tick,
                font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
                callback: (val) => {
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  return `${sym}${val}`;
                }
              }
            }
          }
        }
      });
    } else if (this.currentPnLView === 'weekly') {
      if (subtextEl) subtextEl.innerText = 'Week-by-Week Net Profit / Loss';
      const timeseries = metrics.weeklyTimeseries || [];

      const labels = timeseries.map(pt => pt.shortLabel || pt.label || pt.weekStart);
      const values = timeseries.map(pt => pt.weeklyPnL);
      const barColors = values.map(v => v >= 0 ? t.profitChart : t.lossChart);
      const borderColors = values.map(v => v >= 0 ? t.profitBorder : t.lossBorder);

      this.instances.pnlMain = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Weekly Net P&L',
            data: values,
            backgroundColor: barColors,
            borderColor: borderColors,
            borderWidth: 1,
            borderRadius: 3
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: t.tooltipBg,
              titleColor: t.tooltipTitle,
              bodyColor: t.tooltipBody,
              borderColor: t.tooltipBorder,
              borderWidth: 1,
              padding: 12,
              callbacks: {
                title: (items) => {
                  const idx = items[0].dataIndex;
                  const item = timeseries[idx];
                  return item ? `Week: ${item.label}` : items[0].label;
                },
                label: (item) => {
                  const idx = item.dataIndex;
                  const tData = timeseries[idx];
                  const val = item.raw;
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const prefix = val >= 0 ? `+${sym}` : `-${sym}`;
                  const tradeInfo = tData ? ` (${tData.trades} trades: ${tData.wins}W / ${tData.losses}L)` : '';
                  return `Weekly Net P&L: ${prefix}${Math.abs(val).toFixed(2)}${tradeInfo}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { color: t.grid, drawBorder: false },
              ticks: { color: t.tick, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, maxTicksLimit: compact ? 5 : 10 }
            },
            y: {
              grid: { color: t.grid, drawBorder: false },
              ticks: {
                color: t.tick,
                font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
                callback: (val) => {
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  return `${sym}${val}`;
                }
              }
            }
          }
        }
      });
    } else if (this.currentPnLView === 'monthly') {
      if (subtextEl) subtextEl.innerText = 'Month-by-Month Net Profit / Loss';
      const timeseries = metrics.monthlyTimeseries || [];

      const labels = timeseries.map(pt => pt.label);
      const values = timeseries.map(pt => pt.monthlyPnL);
      const barColors = values.map(v => v >= 0 ? t.profitChart : t.lossChart);
      const borderColors = values.map(v => v >= 0 ? t.profitBorder : t.lossBorder);

      this.instances.pnlMain = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Monthly Net P&L',
            data: values,
            backgroundColor: barColors,
            borderColor: borderColors,
            borderWidth: 1,
            borderRadius: 3
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: t.tooltipBg,
              titleColor: t.tooltipTitle,
              bodyColor: t.tooltipBody,
              borderColor: t.tooltipBorder,
              borderWidth: 1,
              padding: 12,
              callbacks: {
                title: (items) => {
                  const idx = items[0].dataIndex;
                  const item = timeseries[idx];
                  return item ? (item.fullLabel || item.label) : items[0].label;
                },
                label: (item) => {
                  const idx = item.dataIndex;
                  const tData = timeseries[idx];
                  const val = item.raw;
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const prefix = val >= 0 ? `+${sym}` : `-${sym}`;
                  const lines = [
                    `Net P&L: ${prefix}${Math.abs(val).toFixed(2)}`
                  ];
                  if (tData) {
                    lines.push(`Trades: ${tData.trades}`);
                    lines.push(`Wins: ${tData.wins}`);
                    lines.push(`Losses: ${tData.losses}`);
                    lines.push(`Win rate: ${tData.winRate}%`);
                  }
                  return lines;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { color: t.grid, drawBorder: false },
              ticks: {
                color: t.tick,
                font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
                autoSkip: compact,
                maxTicksLimit: compact ? 6 : undefined
              }
            },
            y: {
              grid: { color: t.grid, drawBorder: false },
              ticks: {
                color: t.tick,
                font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
                callback: (val) => {
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  return `${sym}${val}`;
                }
              }
            }
          }
        }
      });
    } else {
      // Bar Chart for Daily P&L
      if (subtextEl) subtextEl.innerText = 'Day-by-Day Net Profit / Loss';
      const timeseries = metrics.dailyTimeseries || [];

      const labels = timeseries.map(pt => {
        const parts = pt.date.split('-');
        if (parts.length === 3) {
          return `${parts[1]}/${parts[2]}/${parts[0].slice(2)}`;
        }
        return pt.date;
      });

      const values = timeseries.map(pt => pt.dailyPnL);
      const barColors = values.map(v => v >= 0 ? t.profitChart : t.lossChart);
      const borderColors = values.map(v => v >= 0 ? t.profitBorder : t.lossBorder);

      this.instances.pnlMain = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Daily Net P&L',
            data: values,
            backgroundColor: barColors,
            borderColor: borderColors,
            borderWidth: 1,
            borderRadius: 3
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: t.tooltipBg,
              titleColor: t.tooltipTitle,
              bodyColor: t.tooltipBody,
              borderColor: t.tooltipBorder,
              borderWidth: 1,
              padding: 12,
              callbacks: {
                label: (item) => {
                  const val = item.raw;
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const prefix = val >= 0 ? `+${sym}` : `-${sym}`;
                  return `Daily P&L: ${prefix}${Math.abs(val).toFixed(2)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { color: t.grid, drawBorder: false },
              ticks: { color: t.tick, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, maxTicksLimit: compact ? 5 : 8 }
            },
            y: {
              grid: { color: t.grid, drawBorder: false },
              ticks: {
                color: t.tick,
                font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
                callback: (val) => {
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  return `${sym}${val}`;
                }
              }
            }
          }
        }
      });
    }
  },

  /**
   * Render Dashboard Weekly Performance 7-Day Bar Chart (Sunday -> Saturday)
   */
  renderWeeklyPerformanceChart(trades = [], filterConfig = { mode: 'all' }) {
    this._lastWeekly = { trades, filterConfig };
    const t = this.getThemeTokens();
    const canvas = document.getElementById('weeklyPerformanceCanvas') || document.getElementById('weeklyPerfChart');
    const emptyEl = document.getElementById('weeklyPerfEmpty');
    const canvasWrap = document.getElementById('weeklyPerfCanvasWrap');
    if (!canvas) return;

    if (this.instances.weeklyPerformance) {
      this.instances.weeklyPerformance.destroy();
      this.instances.weeklyPerformance = null;
    }
    const existing = Chart.getChart(canvas);
    if (existing) existing.destroy();

    if (!trades || trades.length === 0) {
      if (emptyEl) emptyEl.style.display = 'flex';
      if (canvasWrap) canvasWrap.style.display = 'none';
      return;
    }

    // 1. Filter trades based on filterConfig
    let scopedTrades = trades;
    if (filterConfig.mode === 'month' && filterConfig.monthKey) {
      scopedTrades = trades.filter(tr => {
        const dStr = (tr.closeTime || tr.openTime || '').slice(0, 10);
        return dStr && dStr.startsWith(filterConfig.monthKey);
      });
    } else if (filterConfig.mode === 'week' && filterConfig.weekStart && filterConfig.weekEnd) {
      scopedTrades = trades.filter(tr => {
        const dStr = (tr.closeTime || tr.openTime || '').slice(0, 10);
        return dStr && dStr >= filterConfig.weekStart && dStr <= filterConfig.weekEnd;
      });
    }

    // 2. Aggregate P&L across 7 fixed weekdays: Sunday (0) to Saturday (6)
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const dayShortNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const buckets = [0, 1, 2, 3, 4, 5, 6].map(i => ({
      dayIndex: i,
      dayName: dayNames[i],
      shortName: dayShortNames[i],
      pnl: 0,
      trades: 0,
      wins: 0,
      losses: 0,
      breakEven: 0
    }));

    scopedTrades.forEach(trade => {
      const dateStr = (trade.closeTime || trade.openTime || '').slice(0, 10);
      if (!dateStr || dateStr.length < 10) return;
      const parts = dateStr.split('-').map(Number);
      if (parts.length < 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return;

      const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
      const dayOfWeek = d.getUTCDay(); // 0=Sunday, 1=Monday, ..., 6=Saturday
      const pnl = Number(trade.profit) || 0;

      buckets[dayOfWeek].pnl += pnl;
      buckets[dayOfWeek].trades += 1;
      if (pnl > 0) buckets[dayOfWeek].wins += 1;
      else if (pnl < 0) buckets[dayOfWeek].losses += 1;
      else buckets[dayOfWeek].breakEven += 1;
    });

    const totalTradesInScope = buckets.reduce((acc, b) => acc + b.trades, 0);
    if (totalTradesInScope === 0 && filterConfig.mode !== 'all') {
      if (emptyEl) emptyEl.style.display = 'flex';
      if (canvasWrap) canvasWrap.style.display = 'none';
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';
    if (canvasWrap) canvasWrap.style.display = 'block';

    const values = buckets.map(b => Math.round(b.pnl * 100) / 100);
    const barColors = values.map(v => v > 0 ? t.profitChart : (v < 0 ? t.lossChart : t.bgLowest));
    const borderColors = values.map(v => v > 0 ? t.profitBorder : (v < 0 ? t.lossBorder : t.borderColor));
    const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
    const compact = this.isCompactViewport();

    this.instances.weeklyPerformance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: dayShortNames,
        datasets: [{
          label: `Net P&L (${sym})`,
          data: values,
          backgroundColor: barColors,
          borderColor: borderColors,
          borderWidth: 0,
          borderRadius: { topLeft: 5, topRight: 5, bottomLeft: 0, bottomRight: 0 },
          borderSkipped: false,
          barPercentage: 0.62,
          maxBarThickness: 32
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: t.tooltipBg,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            padding: 12,
            callbacks: {
              title: (items) => {
                const idx = items[0].dataIndex;
                return buckets[idx].dayName;
              },
              label: (item) => {
                const idx = item.dataIndex;
                const b = buckets[idx];
                const val = item.raw;
                const sign = val > 0 ? '+' : (val < 0 ? '-' : '');
                const formattedPnl = `${sign}${sym}${Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                const lines = [
                  `Net P&L: ${formattedPnl}`,
                  `Trades: ${b.trades}`
                ];
                if (b.trades > 0) {
                  lines.push(`Wins: ${b.wins}`);
                  lines.push(`Losses: ${b.losses}`);
                  if (b.breakEven > 0) {
                    lines.push(`Break Even: ${b.breakEven}`);
                  }
                }
                return lines;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: t.grid, drawBorder: false },
            ticks: { color: t.tickStrong, font: { size: compact ? 10 : 11, weight: '700', family: "'JetBrains Mono', monospace" } }
          },
          y: {
            border: { display: false },
            grid: {
              color: t.grid,
              drawBorder: false,
              tickLength: 0
            },
            ticks: {
              color: t.tick,
              font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
              callback: (val) => {
                const isNeg = val < 0;
                return `${isNeg ? '-' : ''}${sym}${Math.abs(val)}`;
              }
            }
          }
        }
      }
    });
  },

  /**
   * Render Dashboard Bottommost P&L Performance Line Chart (P&L Over Time)
   */
  renderPnLPerformanceChart(trades = [], filterConfig = { mode: 'all' }) {
    this._lastPnlPerf = { trades, filterConfig };
    const t = this.getThemeTokens();
    const canvas = document.getElementById('pnlPerformanceCanvas') || document.getElementById('pnlPerfChart');
    const emptyEl = document.getElementById('pnlPerfEmpty');
    const canvasWrap = document.getElementById('pnlPerfCanvasWrap');
    if (!canvas) return;

    if (this.instances.pnlPerformance) {
      this.instances.pnlPerformance.destroy();
      this.instances.pnlPerformance = null;
    }
    const existing = Chart.getChart(canvas);
    if (existing) {
      existing.destroy();
    }

    if (!trades || trades.length === 0) {
      if (emptyEl) emptyEl.style.display = 'flex';
      if (canvasWrap) canvasWrap.style.display = 'none';
      return;
    }

    // 1. Filter trades based on filterConfig
    let scopedTrades = trades;
    if (filterConfig.mode === 'monthly' && filterConfig.selectedMonth) {
      scopedTrades = trades.filter(tr => {
        const dStr = (tr.closeTime || tr.openTime || '').slice(0, 7);
        return dStr === filterConfig.selectedMonth;
      });
    } else if (filterConfig.mode === 'yearly' && filterConfig.selectedYear) {
      scopedTrades = trades.filter(tr => {
        const dStr = (tr.closeTime || tr.openTime || '').slice(0, 4);
        return dStr === String(filterConfig.selectedYear);
      });
    } else if (filterConfig.mode === 'custom') {
      const start = filterConfig.customStart;
      const end = filterConfig.customEnd;
      scopedTrades = trades.filter(tr => {
        const dStr = (tr.closeTime || tr.openTime || '').slice(0, 10);
        return dStr && (!start || dStr >= start) && (!end || dStr <= end);
      });
    }

    if (scopedTrades.length === 0) {
      if (emptyEl) emptyEl.style.display = 'flex';
      if (canvasWrap) canvasWrap.style.display = 'none';
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';
    if (canvasWrap) canvasWrap.style.display = 'block';

    // 2. Sort chronologically
    const sortedTrades = [...scopedTrades].sort((a, b) => {
      const da = new Date(a.closeTime || a.openTime || 0).getTime();
      const db = new Date(b.closeTime || b.openTime || 0).getTime();
      return da - db;
    });

    // 3. Group by unique date (YYYY-MM-DD)
    const dailyMap = {};
    sortedTrades.forEach(tr => {
      const dStr = (tr.closeTime || tr.openTime || '').slice(0, 10);
      if (!dStr || dStr.length < 10) return;
      if (!dailyMap[dStr]) {
        dailyMap[dStr] = { date: dStr, pnl: 0, count: 0, wins: 0, losses: 0 };
      }
      const pnl = Number(tr.profit) || 0;
      dailyMap[dStr].pnl += pnl;
      dailyMap[dStr].count += 1;
      if (pnl > 0) dailyMap[dStr].wins += 1;
      else if (pnl < 0) dailyMap[dStr].losses += 1;
    });

    const dateKeys = Object.keys(dailyMap).sort();
    if (dateKeys.length === 0) {
      if (emptyEl) emptyEl.style.display = 'flex';
      if (canvasWrap) canvasWrap.style.display = 'none';
      return;
    }

    let runningCum = 0;
    const timeseries = dateKeys.map(d => {
      const dayData = dailyMap[d];
      runningCum += dayData.pnl;
      const parts = d.split('-');
      const shortLabel = parts.length === 3 ? `${parts[1]}/${parts[2]}` : d;
      return {
        date: d,
        shortLabel,
        dailyPnL: Math.round(dayData.pnl * 100) / 100,
        cumulativePnL: Math.round(runningCum * 100) / 100,
        trades: dayData.count,
        wins: dayData.wins,
        losses: dayData.losses
      };
    });

    const labels = timeseries.map(pt => pt.shortLabel);
    const values = timeseries.map(pt => pt.cumulativePnL);
    const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
    const compact = this.isCompactViewport();
    const finalVal = values[values.length - 1] || 0;
    const isNetPositive = finalVal >= 0;
    const lineColor = isNetPositive ? t.profitChart : t.lossChart;
    const pointColor = isNetPositive ? t.profitChart : t.lossChart;
    const fillColor = isNetPositive ? t.profitFill : t.lossFill;

    this.instances.pnlPerformance = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: `Cumulative Net P&L (${sym})`,
          data: values,
          borderColor: lineColor,
          borderWidth: 2.5,
          backgroundColor: fillColor,
          fill: true,
          tension: 0.25,
          pointRadius: values.length > 35 ? 0 : 3.5,
          pointHoverRadius: 6,
          pointBackgroundColor: pointColor,
          pointBorderColor: t.bgCard,
          pointBorderWidth: 1.5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: t.tooltipBg,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            padding: 12,
            callbacks: {
              title: (items) => {
                const idx = items[0].dataIndex;
                const item = timeseries[idx];
                return item ? `Date: ${item.date}` : items[0].label;
              },
              label: (item) => {
                const idx = item.dataIndex;
                const tData = timeseries[idx];
                const cumVal = item.raw;
                const cumPrefix = cumVal > 0 ? '+' : (cumVal < 0 ? '-' : '');
                const formattedCum = `${cumPrefix}${sym}${Math.abs(cumVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

                const dailyVal = tData ? tData.dailyPnL : 0;
                const dailyPrefix = dailyVal > 0 ? '+' : (dailyVal < 0 ? '-' : '');
                const formattedDaily = `${dailyPrefix}${sym}${Math.abs(dailyVal).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

                return [
                  `Cumulative P&L: ${formattedCum}`,
                  `Day P&L: ${formattedDaily} (${tData ? tData.trades : 0} trades)`
                ];
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: t.grid, drawBorder: false },
            ticks: { color: t.tickStrong, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, maxTicksLimit: compact ? 5 : 10 }
          },
          y: {
            border: { display: false },
            grid: {
              color: t.grid,
              drawBorder: false,
              tickLength: 0
            },
            ticks: {
              color: t.tick,
              font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
              callback: (val) => {
                const isNeg = val < 0;
                return `${isNeg ? '-' : ''}${sym}${Math.abs(val)}`;
              }
            }
          }
        }
      }
    });
  },

  /**
   * Render Reports View Charts (Symbol breakdown & Day of Week)
   */
  renderReportsCharts(metrics) {
    this._lastMetrics = metrics;
    this.renderSymbolBarChart(metrics);
    this.renderWeekdayChart(metrics);
  },

  renderSymbolBarChart(metrics) {
    const t = this.getThemeTokens();
    const ctx = document.getElementById('symbolBarCanvas');
    if (!ctx) return;

    if (this.instances.symbolBar) {
      this.instances.symbolBar.destroy();
    }

    const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
    const compact = this.isCompactViewport();
    const symbols = (metrics.symbolBreakdown || []).slice(0, 8);
    const labels = symbols.map(s => s.symbol);
    const pnls = symbols.map(s => s.pnl);
    const colors = pnls.map(p => p >= 0 ? t.profitChart : t.lossChart);

    this.instances.symbolBar = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: `Net P&L (${sym})`,
          data: pnls,
          backgroundColor: colors,
          borderRadius: 4
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: t.tooltipBg,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label: (item) => `P&L: ${sym}${item.raw.toFixed(2)}`
            }
          }
        },
        scales: {
          x: {
            grid: { color: t.grid },
            ticks: { color: t.tick, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, maxTicksLimit: compact ? 5 : 8, callback: v => `${sym}${v}` }
          },
          y: {
            grid: { display: false },
            ticks: { color: t.tooltipBody, font: { size: compact ? 10 : 11, weight: '600', family: "'JetBrains Mono', monospace" } }
          }
        }
      }
    });
  },

  renderWeekdayChart(metrics) {
    const t = this.getThemeTokens();
    const ctx = document.getElementById('weekdayBarCanvas');
    if (!ctx) return;

    if (this.instances.weekdayBar) {
      this.instances.weekdayBar.destroy();
    }

    const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
    const compact = this.isCompactViewport();
    const dayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const dayIndices = [1, 2, 3, 4, 5];
    const data = dayIndices.map(idx => Math.round((metrics.weekdayMap[idx] || 0) * 100) / 100);
    const colors = data.map(d => d >= 0 ? t.profitChart : t.lossChart);

    this.instances.weekdayBar = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: dayLabels,
        datasets: [{
          label: `Net P&L (${sym})`,
          data,
          backgroundColor: colors,
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: t.tooltipBg,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label: (item) => `Net P&L: ${sym}${item.raw.toFixed(2)}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: t.tooltipBody, font: { size: compact ? 10 : 11, weight: '600', family: "'JetBrains Mono', monospace" } }
          },
          y: {
            grid: { color: t.grid },
            ticks: { color: t.tick, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, maxTicksLimit: compact ? 5 : 8, callback: v => `${sym}${v}` }
          }
        }
      }
    });
  },

  /**
   * Render or update all Analytics charts
   */
  updateAnalyticsCharts(metrics) {
    if (!metrics) return;
    this._lastMetrics = metrics;
    this.renderDurationChart(metrics.durationMetrics);
    this.renderDurationOutcomeChart(metrics.durationMetrics);
    this.renderLotSizeChart(metrics.lotMetrics, this.currentLotView);
  },

  /**
   * Render Trade Duration Distribution Chart
   */
  renderDurationChart(durationMetrics) {
    const t = this.getThemeTokens();
    const ctx = document.getElementById('durationDistCanvas') || document.getElementById('durationDistributionChart');
    if (!ctx) return;

    if (this.instances.durationDist) {
      this.instances.durationDist.destroy();
      this.instances.durationDist = null;
    }
    const existing = Chart.getChart(ctx);
    if (existing) existing.destroy();

    if (!durationMetrics || !durationMetrics.hasData || !durationMetrics.distribution || durationMetrics.distribution.length === 0) {
      return;
    }

    const compact = this.isCompactViewport();
    const dist = durationMetrics.distribution;
    const labels = dist.map(d => d.label);
    const winData = dist.map(d => d.wins);
    const lossData = dist.map(d => d.losses);

    this.instances.durationDist = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Winners',
            data: winData,
            backgroundColor: t.profitChart,
            borderRadius: 3,
            stack: 'trades'
          },
          {
            label: 'Losers',
            data: lossData,
            backgroundColor: t.lossChart,
            borderRadius: 3,
            stack: 'trades'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 10,
              boxHeight: 10,
              color: t.tickStrong,
              font: { size: 11, family: "'Manrope', sans-serif" }
            }
          },
          tooltip: {
            backgroundColor: t.tooltipBg,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            padding: 10,
            callbacks: {
              afterBody: (tooltipItems) => {
                const idx = tooltipItems[0]?.dataIndex;
                if (idx !== undefined && dist[idx]) {
                  const d = dist[idx];
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const sign = d.pnl >= 0 ? '+' : '-';
                  return `Total: ${d.trades} trades | Win Rate: ${d.winRate}%\nNet P&L: ${sign}${sym}${Math.abs(d.pnl).toFixed(2)}`;
                }
                return '';
              }
            }
          }
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: {
              color: t.tickStrong,
              autoSkip: compact,
              maxTicksLimit: compact ? 5 : undefined,
              font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }
            }
          },
          y: {
            stacked: true,
            grid: { color: t.grid, drawBorder: false },
            ticks: {
              color: t.tick,
              font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
              precision: 0
            }
          }
        }
      }
    });
  },

  /**
   * Render Hold Duration vs Trade Outcome Chart (Avg Win Hold vs Avg Loss Hold)
   */
  renderDurationOutcomeChart(durationMetrics) {
    const t = this.getThemeTokens();
    const ctx = document.getElementById('durationOutcomeChart');
    if (!ctx) return;

    if (this.instances.durationOutcome) {
      this.instances.durationOutcome.destroy();
      this.instances.durationOutcome = null;
    }
    const existing = Chart.getChart(ctx);
    if (existing) existing.destroy();

    if (!durationMetrics || !durationMetrics.hasData) return;

    const winMins = Math.round(((durationMetrics.avgWinDurationMs || 0) / 60000) * 100) / 100;
    const lossMins = Math.round(((durationMetrics.avgLossDurationMs || 0) / 60000) * 100) / 100;

    this.instances.durationOutcome = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Winning Trades', 'Losing Trades'],
        datasets: [{
          label: 'Avg Hold Time (mins)',
          data: [winMins, lossMins],
          backgroundColor: [t.profitChart, t.lossChart],
          borderColor: [t.profitBorder, t.lossBorder],
          borderWidth: 1,
          borderRadius: { topLeft: 5, topRight: 5, bottomLeft: 0, bottomRight: 0 },
          barPercentage: 0.62,
          maxBarThickness: 36
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: t.tooltipBg,
            borderColor: t.tooltipBorder,
            borderWidth: 1,
            titleColor: t.tooltipTitle,
            bodyColor: t.tooltipBody,
            callbacks: {
              label: (item) => {
                const isWin = item.dataIndex === 0;
                const rawMs = isWin ? durationMetrics.avgWinDurationMs : durationMetrics.avgLossDurationMs;
                const fmt = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.formatDuration(rawMs) : `${item.raw}m`;
                return ` Avg Hold: ${fmt}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: t.grid, drawBorder: false },
            ticks: {
              color: t.tick,
              font: { size: 10, family: "'JetBrains Mono', monospace" },
              callback: (v) => `${v}m`
            }
          },
          y: {
            grid: { display: false },
            ticks: {
              color: t.tickStrong,
              font: { size: 11, weight: '700', family: "'Manrope', sans-serif" }
            }
          }
        }
      }
    });
  },

  /**
   * Render Trade Size / Lot Analysis Chart
   */
  renderLotSizeChart(lotMetrics, mode = 'pnl') {
    this.currentLotView = mode;
    const t = this.getThemeTokens();
    const ctx = document.getElementById('lotSizeBarCanvas') || document.getElementById('lotSizeChart');
    if (!ctx) return;

    if (this.instances.lotSizeBar) {
      this.instances.lotSizeBar.destroy();
      this.instances.lotSizeBar = null;
    }
    const existing = Chart.getChart(ctx);
    if (existing) existing.destroy();

    if (!lotMetrics || !lotMetrics.hasData || !lotMetrics.lotBreakdown || lotMetrics.lotBreakdown.length === 0) {
      return;
    }

    const compact = this.isCompactViewport();
    const groups = lotMetrics.lotBreakdown;
    const labels = groups.map(g => `${g.lotLabel} lots`);

    if (mode === 'trades') {
      const counts = groups.map(g => g.trades);
      this.instances.lotSizeBar = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Trade Count',
            data: counts,
            backgroundColor: t.neutralAccent,
            borderRadius: 4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: t.tooltipBg,
              titleColor: t.tooltipTitle,
              bodyColor: t.tooltipBody,
              borderColor: t.tooltipBorder,
              borderWidth: 1,
              callbacks: {
                label: (item) => `Trades: ${item.raw}`,
                afterLabel: (item) => {
                  const g = groups[item.dataIndex];
                  const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const sign = g.netPnL >= 0 ? '+' : '-';
                  return `Win Rate: ${g.winRate}% | Net: ${sign}${sym}${Math.abs(g.netPnL).toFixed(2)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: t.tickStrong, autoSkip: compact, maxTicksLimit: compact ? 5 : undefined, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" } }
            },
            y: {
              grid: { color: t.grid, drawBorder: false },
              ticks: { color: t.tick, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" }, precision: 0 }
            }
          }
        }
      });
    } else {
      // Default: P&L by Lot Size
      const sym = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
      const pnls = groups.map(g => g.netPnL);
      const bgColors = pnls.map(p => p >= 0 ? t.profitChart : t.lossChart);
      const borderColors = pnls.map(p => p >= 0 ? t.profitBorder : t.lossBorder);

      this.instances.lotSizeBar = new Chart(ctx, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: `Net P&L (${sym})`,
            data: pnls,
            backgroundColor: bgColors,
            borderColor: borderColors,
            borderWidth: 1,
            borderRadius: 4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: t.tooltipBg,
              titleColor: t.tooltipTitle,
              bodyColor: t.tooltipBody,
              borderColor: t.tooltipBorder,
              borderWidth: 1,
              callbacks: {
                label: (item) => {
                  const val = item.raw;
                  const sym2 = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  const sign = val >= 0 ? '+' : '-';
                  return ` Net P&L: ${sign}${sym2}${Math.abs(val).toFixed(2)}`;
                },
                afterLabel: (item) => {
                  const g = groups[item.dataIndex];
                  const sym2 = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  return `Trades: ${g.trades} | Win Rate: ${g.winRate}% | Avg: ${sym2}${g.avgPnL.toFixed(2)}`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: t.tickStrong, autoSkip: compact, maxTicksLimit: compact ? 5 : undefined, font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" } }
            },
            y: {
              grid: { color: t.grid, drawBorder: false },
              ticks: {
                color: t.tick,
                font: { size: compact ? 10 : 11, family: "'JetBrains Mono', monospace" },
                callback: (v) => {
                  const sym2 = (typeof TradeAnalytics !== 'undefined') ? TradeAnalytics.getCurrencySymbol() : '$';
                  return `${sym2}${v}`;
                }
              }
            }
          }
        }
      });
    }
  }
};

if (typeof window !== 'undefined') {
  window.ChartManager = ChartManager;
}
