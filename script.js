/* ===================================================
   FINANCE TRACKER — script.js  v3
   Live exchange rates · Multi-currency · Target period
   =================================================== */

// ═══════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════
const DEFAULT_RATES = { EUR: 0.25, USD: 0.27, JOD: 0.19 };

let state = {
  transactions: [],
  settings: {
    targetILS:    10000,
    targetStart:  '',        // ISO date string YYYY-MM-DD
    targetEnd:    '',
    quickPrimary: 5,
    quickSecondary: 10,
  },
  rates: { ...DEFAULT_RATES },
  ratesUpdated: null         // ISO timestamp of last fetch
};

let filters = { type: 'all', currency: 'all' };

// ═══════════════════════════════════════════════════
// STORAGE
// ═══════════════════════════════════════════════════
function saveState() {
  localStorage.setItem('ft_transactions', JSON.stringify(state.transactions));
  localStorage.setItem('ft_settings',     JSON.stringify(state.settings));
  localStorage.setItem('ft_rates',        JSON.stringify(state.rates));
  localStorage.setItem('ft_rates_ts',     state.ratesUpdated || '');
}

function loadState() {
  try {
    const txs  = localStorage.getItem('ft_transactions');
    const sets = localStorage.getItem('ft_settings');
    const rates= localStorage.getItem('ft_rates');
    const ts   = localStorage.getItem('ft_rates_ts');

    if (txs)  state.transactions = JSON.parse(txs);
    if (sets) state.settings = { ...state.settings, ...JSON.parse(sets) };
    if (rates) {
      const r = JSON.parse(rates);
      // Validate saved rates are numbers
      ['EUR','USD','JOD'].forEach(k => {
        if (typeof r[k] === 'number' && r[k] > 0) state.rates[k] = r[k];
      });
    }
    if (ts) state.ratesUpdated = ts;
  } catch(e) {
    console.error('loadState error:', e);
  }
}

// ═══════════════════════════════════════════════════
// EXCHANGE RATES — live fetch
// ═══════════════════════════════════════════════════
async function fetchRates(manual = false) {
  const btn = document.getElementById('btn-refresh-rates');
  if (btn) { btn.disabled = true; btn.style.opacity = '0.6'; }

  try {
    // Try primary API
    const res = await Promise.race([
      fetch('https://open.er-api.com/v6/latest/ILS'),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000))
    ]);

    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();

    if (data && data.rates) {
      const r = data.rates;
      if (r.EUR) state.rates.EUR = parseFloat((r.EUR).toFixed(6));
      if (r.USD) state.rates.USD = parseFloat((r.USD).toFixed(6));
      if (r.JOD) state.rates.JOD = parseFloat((r.JOD).toFixed(6));
      state.ratesUpdated = new Date().toISOString();
      saveState();
      updateUI();
      if (manual) showToast('✅ Exchange rates updated');
    } else {
      throw new Error('Invalid response');
    }
  } catch(err) {
    console.warn('fetchRates failed:', err.message);
    // Fallback: use saved rates or defaults (already loaded)
    if (manual) {
      if (state.ratesUpdated) {
        showToast('⚠️ Using cached rates — check your connection');
      } else {
        showToast('⚠️ Using default rates — no connection');
      }
    }
  } finally {
    if (btn) { btn.disabled = false; btn.style.opacity = ''; }
  }
}

// ═══════════════════════════════════════════════════
// CONVERSION HELPERS
// ═══════════════════════════════════════════════════
// Convert any currency amount → ILS
function toILS(amount, currency) {
  if (currency === 'ILS') return amount;
  const rate = state.rates[currency];
  if (!rate) return amount;
  return amount / rate;   // e.g. 1 EUR / 0.25 = 4 ILS
}

// Convert ILS amount → target currency
function fromILS(amountILS, currency) {
  return amountILS * (state.rates[currency] || 0);
}

function fmtCur(val, currency) {
  const sym = { ILS: '₪', EUR: '€', USD: '$', JOD: 'د.أ' };
  const prefix = (currency === 'USD') ? '$' : '';
  const suffix = (currency === 'USD') ? '' : (' ' + (sym[currency] || currency));
  return prefix + val.toFixed(2) + suffix;
}

// Build multi-currency conversion string for a given ILS value
function conversionPills(amountILS) {
  return [
    { k: 'EUR', sym: '€' },
    { k: 'USD', sym: '$' },
    { k: 'JOD', sym: 'د.أ' }
  ].map(c => {
    const val = fromILS(amountILS, c.k);
    const label = c.k === 'USD' ? `$${val.toFixed(2)}` : `${val.toFixed(2)} ${c.sym}`;
    return `<span class="report-conv-pill">${label}</span>`;
  }).join('');
}

// ═══════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  setHeaderMonth();
  updateUI();
  fetchRates(false);   // silent background fetch
});

function setHeaderMonth() {
  const el = document.getElementById('header-month-badge');
  if (el) el.textContent = new Date().toLocaleDateString('en-US', { month: 'short', year: '2-digit' }).toUpperCase();
}

// ═══════════════════════════════════════════════════
// NAVIGATION
// ═══════════════════════════════════════════════════
function switchPage(name, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const page = document.getElementById('page-' + name);
  if (page) {
    page.classList.add('active');
    const ps = page.querySelector('.page-scroll');
    if (ps) ps.scrollTop = 0;
  }
  if (btn) btn.classList.add('active');
  if (name === 'reports') setTimeout(renderCharts, 60);
}

// ═══════════════════════════════════════════════════
// CALCULATIONS
// ═══════════════════════════════════════════════════
function getMonthTransactions() {
  const now = new Date();
  return state.transactions.filter(tx => {
    const d = new Date(tx.date);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
}

function getTodayTransactions() {
  const today = new Date().toDateString();
  return state.transactions.filter(tx => new Date(tx.date).toDateString() === today);
}

// Returns { totalIncomeILS, totalExpenseILS, netILS }
function calcTotalsILS(txs) {
  let income = 0, expense = 0;
  txs.forEach(tx => {
    const ils = toILS(tx.amount, tx.currency);
    if (tx.type === 'income') income += ils;
    else expense += ils;
  });
  return { totalIncomeILS: income, totalExpenseILS: expense, netILS: income - expense };
}

// Target period helpers
function getTargetDays() {
  const { targetStart, targetEnd } = state.settings;
  if (!targetStart || !targetEnd) return null;
  const start = new Date(targetStart + 'T00:00:00');
  const end   = new Date(targetEnd   + 'T23:59:59');
  const now   = new Date();
  const total = Math.max(1, Math.round((end - start) / 86400000));
  const elapsed = Math.max(0, Math.min(total, Math.round((now - start) / 86400000)));
  const remaining = Math.max(0, Math.round((end - now) / 86400000));
  const ended = now > end;
  return { start, end, total, elapsed, remaining, ended };
}

// ═══════════════════════════════════════════════════
// MASTER UPDATE
// ═══════════════════════════════════════════════════
function updateUI() {
  updateHome();
  updateSettings();
  renderTransactions();
  renderReports();
}

// ═══════════════════════════════════════════════════
// HOME
// ═══════════════════════════════════════════════════
function updateHome() {
  const now = new Date();
  setText('overview-month', now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase());

  const monthTxs = getMonthTransactions();
  const { totalIncomeILS, totalExpenseILS, netILS } = calcTotalsILS(monthTxs);

  // Net balance
  const balEl = document.getElementById('overview-balance');
  const amountEl = document.getElementById('balance-amount-val');
  if (amountEl) amountEl.textContent = Math.abs(netILS).toFixed(2);
  if (balEl) balEl.style.color = netILS >= 0 ? 'var(--blue)' : 'var(--red)';
  // Currency symbol color
  const curEl = balEl?.querySelector('.balance-currency');
  if (curEl) curEl.style.color = netILS >= 0 ? 'var(--blue)' : 'var(--red)';

  // Multi-currency pills
  setText('bal-eur', fromILS(netILS, 'EUR').toFixed(2) + ' €');
  setText('bal-usd', '$' + fromILS(netILS, 'USD').toFixed(2));
  setText('bal-jod', fromILS(netILS, 'JOD').toFixed(2) + ' د.أ');

  // Target
  const target = state.settings.targetILS;
  setText('target-ils-display', 'Target: ' + fmt(target) + ' ₪');

  // Money progress
  const moneyPct = Math.min((totalIncomeILS / target) * 100, 100);
  const remaining = Math.max(target - totalIncomeILS, 0);
  setWidth('money-fill', moneyPct);
  setText('money-pct', moneyPct.toFixed(0) + '%');
  setText('money-earned', fmt(totalIncomeILS) + ' ₪ earned');
  setText('money-remaining', fmt(remaining) + ' ₪ to go');

  // Time progress + days badge
  const period = getTargetDays();
  const badge  = document.getElementById('target-days-badge');
  const timeBlock = document.getElementById('time-progress-block');

  if (!period) {
    if (badge) { badge.textContent = 'No period set'; badge.className = 'target-period-badge'; }
    if (timeBlock) timeBlock.style.display = 'none';
    const insight = document.getElementById('target-insight'); if (insight) insight.style.display = 'none';
  } else if (period.ended) {
    if (badge) { badge.textContent = 'Period ended'; badge.className = 'target-period-badge ended'; }
    if (timeBlock) timeBlock.style.display = 'none';
    const insight = document.getElementById('target-insight'); if (insight) insight.style.display = 'none';
  } else {
    if (badge) {
      badge.textContent = period.remaining + ' day' + (period.remaining !== 1 ? 's' : '') + ' left';
      badge.className = 'target-period-badge';
    }
    if (timeBlock) timeBlock.style.display = '';
    const timePct = Math.min((period.elapsed / period.total) * 100, 100);
    setWidth('time-fill', timePct);
    setText('time-pct', timePct.toFixed(0) + '%');
    setText('time-start-label', 'From ' + fmtDateShort(period.start));
    setText('time-end-label', 'Ends ' + fmtDateShort(period.end));
    updateTargetInsight(moneyPct, timePct, remaining);
  }

  // Quick action labels
  setText('quick-primary-label',   state.settings.quickPrimary   + ' ₪');
  setText('quick-secondary-label', '+' + state.settings.quickSecondary + ' ₪');

  // Today
  const todayTxs = getTodayTransactions();
  const todayTotals = calcTotalsILS(todayTxs);
  setText('today-income',   todayTotals.totalIncomeILS.toFixed(2)  + ' ₪');
  setText('today-expenses', todayTotals.totalExpenseILS.toFixed(2) + ' ₪');
  setText('today-net',      todayTotals.netILS.toFixed(2)          + ' ₪');

  renderRecentActivity();
}

function updateTargetInsight(moneyPct, timePct, remaining) {
  const insight = document.getElementById('target-insight');
  const text = document.getElementById('target-insight-text');
  const icon = document.getElementById('target-insight-icon');
  if (!insight || !text || !icon) return;

  insight.style.display = '';
  insight.classList.remove('on-track', 'behind', 'complete');

  if (remaining <= 0 || moneyPct >= 100) {
    insight.classList.add('complete');
    icon.textContent = '🏁';
    text.textContent = 'Goal reached — great work';
    return;
  }

  const difference = moneyPct - timePct;
  if (difference >= -3) {
    insight.classList.add('on-track');
    icon.textContent = '✓';
    text.textContent = 'You’re on track';
  } else {
    insight.classList.add('behind');
    icon.textContent = '⚠';
    text.textContent = 'You’re behind schedule';
  }
}

function renderRecentActivity() {
  const container = document.getElementById('recent-activity');
  const recent = [...state.transactions].sort((a,b) => new Date(b.date)-new Date(a.date)).slice(0, 5);
  if (!recent.length) {
    container.innerHTML = `<div class="empty-state">
      <div class="empty-icon">💸</div>
      <p>No transactions yet</p>
      <small>Start by adding income or expenses</small>
      <button class="empty-cta" onclick="openIncomeModal()">+ Add first income</button>
    </div>`;
    return;
  }
  container.innerHTML = recent.map(tx => txItemHTML(tx, true)).join('');
}

// ═══════════════════════════════════════════════════
// TRANSACTIONS PAGE
// ═══════════════════════════════════════════════════
function renderTransactions() {
  const search = (document.getElementById('tx-search')?.value || '').toLowerCase().trim();
  const container = document.getElementById('tx-list');
  if (!container) return;

  let txs = [...state.transactions].sort((a,b) => new Date(b.date)-new Date(a.date));
  if (filters.type !== 'all')     txs = txs.filter(tx => tx.type === filters.type);
  if (filters.currency !== 'all') txs = txs.filter(tx => tx.currency === filters.currency);
  if (search) txs = txs.filter(tx =>
    tx.title.toLowerCase().includes(search) ||
    (tx.note||'').toLowerCase().includes(search)
  );

  const n = txs.length;
  setText('tx-count', n + ' transaction' + (n !== 1 ? 's' : ''));

  if (!n) {
    container.innerHTML = `<div class="card"><div class="empty-state">
      <div class="empty-icon">🔍</div><p>No transactions found</p>
      <small>Try a different search or filter</small>
    </div></div>`;
    return;
  }
  container.innerHTML = `<div class="card">${txs.map(tx => txItemHTML(tx, false)).join('')}</div>`;
}

function txItemHTML(tx, compact) {
  const sign   = tx.type === 'income' ? '+' : '-';
  const symMap = { ILS:'₪', EUR:'€', USD:'$', JOD:'د.أ' };
  const sym    = symMap[tx.currency] || tx.currency;
  const amtStr = tx.currency === 'USD'
    ? sign + '$' + tx.amount.toFixed(2)
    : sign + tx.amount.toFixed(2) + ' ' + sym;

  // Show ILS equivalent if not ILS
  const ilsVal = toILS(tx.amount, tx.currency);
  const ilsLine = tx.currency !== 'ILS'
    ? `<div class="tx-amount-ils">≈ ${ilsVal.toFixed(2)} ₪</div>` : '';

  const inSVG  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
  const exSVG  = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>`;

  const noteHTML = tx.note ? `<div class="tx-note">${escHtml(tx.note)}</div>` : '';

  return `<div class="tx-item ${tx.type}-item">
    <div class="tx-icon ${tx.type}">${tx.type === 'income' ? inSVG : exSVG}</div>
    <div class="tx-info">
      <div class="tx-title">${escHtml(tx.title)}</div>
      <div class="tx-date">${formatDate(tx.date)}</div>
      ${compact ? '' : noteHTML}
    </div>
    <div class="tx-right">
      <div>
        <div class="tx-amount ${tx.type}">${amtStr}</div>
        ${ilsLine}
      </div>
      <button class="btn-delete" onclick="deleteTransaction('${tx.id}')" aria-label="Delete">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
      </button>
    </div>
  </div>`;
}

function setFilter(type, value, btn) {
  filters[type] = value;
  btn.parentElement.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderTransactions();
}

// ═══════════════════════════════════════════════════
// REPORTS
// ═══════════════════════════════════════════════════
function renderReports() {
  const now = new Date();
  setText('report-month-label', now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));

  const monthTxs = getMonthTransactions();
  const { totalIncomeILS, totalExpenseILS, netILS } = calcTotalsILS(monthTxs);

  setText('report-income-ils',  totalIncomeILS.toFixed(2)  + ' ₪');
  setText('report-expense-ils', totalExpenseILS.toFixed(2) + ' ₪');
  setText('report-net-ils',     netILS.toFixed(2)          + ' ₪');

  setHTML('report-income-conv',  conversionPills(totalIncomeILS));
  setHTML('report-expense-conv', conversionPills(totalExpenseILS));
  setHTML('report-net-conv',     conversionPills(netILS));

  // Net color
  const netEl = document.getElementById('report-net-ils');
  if (netEl) netEl.style.color = netILS >= 0 ? 'var(--blue)' : 'var(--red)';
}

function renderCharts() {
  renderBarChart();
  renderPieChart();
}

function renderBarChart() {
  const canvas = document.getElementById('bar-chart');
  if (!canvas) return;
  const parent = canvas.parentElement;
  const W = parent.offsetWidth || 340;
  const H = 180;
  canvas.width  = W * 2;
  canvas.height = H * 2;
  canvas.style.width  = W  + 'px';
  canvas.style.height = H  + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, W, H);

  const monthTxs = getMonthTransactions();
  const { totalIncomeILS, totalExpenseILS } = calcTotalsILS(monthTxs);
  const maxVal = Math.max(totalIncomeILS, totalExpenseILS, 1);

  const padL = 36, padR = 16, padT = 28, padB = 28;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const barW   = Math.min(60, (chartW / 2) - 16);
  const gap    = (chartW - barW * 2) / 3;

  // Grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (chartH / 4) * i;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.font = '9px DM Mono, monospace';
    ctx.textAlign = 'right';
    const v = maxVal - (maxVal / 4) * i;
    ctx.fillText(v >= 1000 ? (v/1000).toFixed(1)+'k' : Math.round(v), padL - 4, y + 3);
  }

  // Income bar
  const ih = Math.max((totalIncomeILS / maxVal) * chartH, 2);
  const ix = padL + gap;
  ctx.fillStyle = '#00e676'; ctx.globalAlpha = 0.88;
  rRect(ctx, ix, padT + chartH - ih, barW, ih, 5); ctx.fill();

  // Value label
  ctx.fillStyle = '#00e676'; ctx.globalAlpha = 1; ctx.font = 'bold 9px DM Mono, monospace'; ctx.textAlign = 'center';
  ctx.fillText(totalIncomeILS.toFixed(0) + '₪', ix + barW/2, padT + chartH - ih - 5);

  // Expense bar
  const eh = Math.max((totalExpenseILS / maxVal) * chartH, 2);
  const ex = padL + gap + barW + gap;
  ctx.fillStyle = '#ff5252'; ctx.globalAlpha = 0.88;
  rRect(ctx, ex, padT + chartH - eh, barW, eh, 5); ctx.fill();

  ctx.fillStyle = '#ff5252'; ctx.globalAlpha = 1;
  ctx.fillText(totalExpenseILS.toFixed(0) + '₪', ex + barW/2, padT + chartH - eh - 5);

  // X labels
  ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.font = '10px DM Sans, sans-serif';
  ctx.fillText('Income',   ix + barW/2, H - 6);
  ctx.fillText('Expenses', ex + barW/2, H - 6);
}

function renderPieChart() {
  const canvas = document.getElementById('pie-chart');
  const legend = document.getElementById('pie-legend');
  if (!canvas || !legend) return;

  const SIZE = 160;
  canvas.width = SIZE * 2; canvas.height = SIZE * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const monthTxs = getMonthTransactions().filter(tx => tx.type === 'expense');
  const cats = {};
  monthTxs.forEach(tx => {
    cats[tx.title] = (cats[tx.title] || 0) + toILS(tx.amount, tx.currency);
  });

  const colors = ['#ff5252','#ffb74d','#ffd54f','#4da8ff','#b39dff','#00e676','#ff80ab','#80cbc4'];
  const entries = Object.entries(cats).sort((a,b) => b[1]-a[1]);
  const total   = entries.reduce((s,[,v]) => s+v, 0);
  const cx = SIZE/2, cy = SIZE/2, r = SIZE/2 - 10;

  if (!entries.length) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fill();
    legend.innerHTML = '<div style="text-align:center;color:var(--text-3);font-size:13px;padding:8px 0">No expense data this month</div>';
    return;
  }

  let angle = -Math.PI / 2;
  entries.forEach(([,val], i) => {
    const slice = (val / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle, angle + slice);
    ctx.closePath();
    ctx.fillStyle = colors[i % colors.length];
    ctx.fill();
    ctx.strokeStyle = '#09090e'; ctx.lineWidth = 1.5; ctx.stroke();
    angle += slice;
  });

  // Center hole
  ctx.beginPath(); ctx.arc(cx, cy, r - 40, 0, Math.PI*2);
  ctx.fillStyle = '#111118'; ctx.fill();

  legend.innerHTML = entries.map(([name, val], i) => `
    <div class="pie-legend-item">
      <div class="pie-legend-left">
        <div class="pie-legend-dot" style="background:${colors[i%colors.length]}"></div>
        <span>${escHtml(name)}</span>
      </div>
      <span class="pie-legend-val">${val.toFixed(2)} ₪</span>
    </div>`).join('');
}

function rRect(ctx, x, y, w, h, r) {
  if (h < r) r = Math.max(0, h);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x+w, y, x+w, y+r);
  ctx.lineTo(x+w, y+h); ctx.lineTo(x, y+h);
  ctx.lineTo(x, y+r);
  ctx.quadraticCurveTo(x, y, x+r, y);
  ctx.closePath();
}

// ═══════════════════════════════════════════════════
// SETTINGS
// ═══════════════════════════════════════════════════
function updateSettings() {
  const t = state.settings.targetILS;
  setText('settings-target-ils', fmt(t) + ' ₪');
  setText('settings-target-eur', fromILS(t,'EUR').toFixed(2) + ' €');
  setText('settings-target-usd', '$' + fromILS(t,'USD').toFixed(2));
  setText('settings-target-jod', fromILS(t,'JOD').toFixed(2) + ' د.أ');

  const { targetStart, targetEnd } = state.settings;
  setText('settings-start-date', targetStart ? fmtDateShort(new Date(targetStart + 'T00:00:00')) : 'Not set');
  setText('settings-end-date',   targetEnd   ? fmtDateShort(new Date(targetEnd   + 'T00:00:00')) : 'Not set');

  // Rates
  setText('rate-eur', state.rates.EUR.toFixed(4) + ' €');
  setText('rate-usd', state.rates.USD.toFixed(4) + ' $');
  setText('rate-jod', state.rates.JOD.toFixed(4) + ' د.أ');
  setText('rate-updated', state.ratesUpdated ? fmtDateTime(new Date(state.ratesUpdated)) : 'Never');

  // Quick add
  setText('settings-primary',   '+' + state.settings.quickPrimary   + ' ₪');
  setText('settings-secondary', '+' + state.settings.quickSecondary + ' ₪');
}

// ═══════════════════════════════════════════════════
// MODALS
// ═══════════════════════════════════════════════════
function openModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.add('open');
}
function closeModal(id) {
  const m = document.getElementById(id);
  if (m) m.classList.remove('open');
}
function closeModalOutside(e, id) {
  if (e.target.id === id) closeModal(id);
}

function openExpenseModal() {
  document.getElementById('expense-amount').value = '';
  document.getElementById('expense-note').value = '';
  openModal('modal-expense');
  setTimeout(() => document.getElementById('expense-amount').focus(), 300);
}
function openIncomeModal() {
  document.getElementById('income-amount').value = '';
  document.getElementById('income-note').value = '';
  openModal('modal-income');
  setTimeout(() => document.getElementById('income-amount').focus(), 300);
}
function openTargetModal() {
  document.getElementById('target-ils-input').value = state.settings.targetILS;
  document.getElementById('target-start-input').value = state.settings.targetStart || '';
  document.getElementById('target-end-input').value   = state.settings.targetEnd   || '';
  openModal('modal-target');
}
function openQuickAddModal() {
  document.getElementById('quickadd-primary').value   = state.settings.quickPrimary;
  document.getElementById('quickadd-secondary').value = state.settings.quickSecondary;
  openModal('modal-quickadd');
}
function openClearModal() { openModal('modal-clear'); }

// ═══════════════════════════════════════════════════
// TRANSACTIONS — add / delete
// ═══════════════════════════════════════════════════
function addTransaction(type, amount, currency, title, note) {
  const symMap = { ILS:'₪', EUR:'€', USD:'$', JOD:'د.أ' };
  const sym = currency === 'USD' ? '$' + amount.toFixed(2) : amount.toFixed(2) + ' ' + (symMap[currency]||currency);
  const tx = {
    id:       Date.now().toString(),
    type, amount: parseFloat(amount), currency, title,
    note:     note || '',
    date:     new Date().toISOString()
  };
  state.transactions.unshift(tx);
  saveState();
  updateUI();
  showToast((type === 'income' ? '✅ Income' : '🔴 Expense') + ' added: ' + sym);
}

function addExpense() {
  const amount   = parseFloat(document.getElementById('expense-amount').value);
  const currency = document.getElementById('expense-currency').value;
  const category = document.getElementById('expense-category').value;
  const note     = document.getElementById('expense-note').value;
  if (!amount || amount <= 0) { showToast('⚠️ Enter a valid amount'); return; }
  closeModal('modal-expense');
  addTransaction('expense', amount, currency, category, note);
}

function addIncome() {
  const amount   = parseFloat(document.getElementById('income-amount').value);
  const currency = document.getElementById('income-currency').value;
  const note     = document.getElementById('income-note').value.trim() || 'Income';
  if (!amount || amount <= 0) { showToast('⚠️ Enter a valid amount'); return; }
  closeModal('modal-income');
  addTransaction('income', amount, currency, note, '');
}

function quickAddIncome()    { addTransaction('income', state.settings.quickPrimary,   'ILS', 'Income', ''); }
function quickAddSecondary() { addTransaction('income', state.settings.quickSecondary, 'ILS', 'Income', ''); }

function deleteTransaction(id) {
  state.transactions = state.transactions.filter(tx => tx.id !== id);
  saveState();
  updateUI();
  showToast('🗑️ Transaction deleted');
}

// ═══════════════════════════════════════════════════
// SETTINGS ACTIONS
// ═══════════════════════════════════════════════════
function saveTarget() {
  const ils   = parseFloat(document.getElementById('target-ils-input').value);
  const start = document.getElementById('target-start-input').value;
  const end   = document.getElementById('target-end-input').value;

  if (ils > 0) state.settings.targetILS = ils;

  if (start && end && end < start) {
    showToast('⚠️ End date must be after start date'); return;
  }
  state.settings.targetStart = start || '';
  state.settings.targetEnd   = end   || '';

  saveState();
  closeModal('modal-target');
  updateUI();
  showToast('✅ Target saved');
}

function saveQuickAdd() {
  const p = parseInt(document.getElementById('quickadd-primary').value);
  const s = parseInt(document.getElementById('quickadd-secondary').value);
  if (p > 0) state.settings.quickPrimary   = p;
  if (s > 0) state.settings.quickSecondary = s;
  saveState();
  closeModal('modal-quickadd');
  updateUI();
  showToast('✅ Quick add updated');
}

function clearAllData() {
  state.transactions = [];
  state.settings     = { targetILS: 10000, targetStart: '', targetEnd: '', quickPrimary: 5, quickSecondary: 10 };
  state.rates        = { ...DEFAULT_RATES };
  state.ratesUpdated = null;
  saveState();
  closeModal('modal-clear');
  updateUI();
  showToast('🗑️ All data cleared');
}

// ═══════════════════════════════════════════════════
// EXPORT
// ═══════════════════════════════════════════════════
function exportPDF() {
  const monthTxs = getMonthTransactions();
  const { totalIncomeILS, totalExpenseILS, netILS } = calcTotalsILS(monthTxs);
  const now   = new Date();
  const month = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Finance Report – ${month}</title>
<style>
  body{font-family:sans-serif;color:#111;max-width:640px;margin:0 auto;padding:30px}
  h1{color:#1a6ef7;margin-bottom:4px}
  .sub{color:#666;margin-bottom:20px;font-size:14px}
  .summary{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:24px}
  .sc{border-radius:8px;padding:14px}
  .si{background:#e8faf0;border:1px solid #a8e6bf}.se{background:#fdecea;border:1px solid #f5b8b4}.sn{background:#e8f1fc;border:1px solid #a8c7f0}
  .sl{font-size:11px;color:#666;margin-bottom:4px;text-transform:uppercase}
  .sv{font-size:22px;font-weight:700}
  .si .sv{color:#00a854}.se .sv{color:#d4380d}.sn .sv{color:#1a6ef7}
  .sc2{font-size:11px;color:#888;margin-top:3px}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{background:#f5f5f5;text-align:left;padding:8px 10px;border-bottom:2px solid #ddd}
  td{padding:8px 10px;border-bottom:1px solid #eee}
  .ai{color:#00a854;font-weight:600}.ae{color:#d4380d;font-weight:600}
  footer{margin-top:24px;font-size:11px;color:#aaa;border-top:1px solid #eee;padding-top:12px}
</style></head><body>
<h1>Finance Tracker Report</h1>
<div class="sub">${month}</div>
<div class="summary">
  <div class="sc si"><div class="sl">Total Income</div><div class="sv">${totalIncomeILS.toFixed(2)} ₪</div><div class="sc2">${fromILS(totalIncomeILS,'EUR').toFixed(2)} € · $${fromILS(totalIncomeILS,'USD').toFixed(2)}</div></div>
  <div class="sc se"><div class="sl">Total Expenses</div><div class="sv">${totalExpenseILS.toFixed(2)} ₪</div><div class="sc2">${fromILS(totalExpenseILS,'EUR').toFixed(2)} € · $${fromILS(totalExpenseILS,'USD').toFixed(2)}</div></div>
  <div class="sc sn"><div class="sl">Net Result</div><div class="sv">${netILS.toFixed(2)} ₪</div><div class="sc2">${fromILS(netILS,'EUR').toFixed(2)} € · $${fromILS(netILS,'USD').toFixed(2)}</div></div>
</div>
<table><thead><tr><th>Date</th><th>Type</th><th>Category</th><th>Note</th><th>Amount</th></tr></thead>
<tbody>${monthTxs.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(tx=>{
  const symMap={ILS:'₪',EUR:'€',USD:'$',JOD:'د.أ'};
  const sym=symMap[tx.currency]||tx.currency;
  const amtStr=tx.currency==='USD'?'$'+tx.amount.toFixed(2):tx.amount.toFixed(2)+' '+sym;
  return `<tr><td>${formatDate(tx.date)}</td><td>${tx.type==='income'?'Income':'Expense'}</td><td>${escHtml(tx.title)}</td><td>${escHtml(tx.note||'')}</td><td class="${tx.type==='income'?'ai':'ae'}">${tx.type==='income'?'+':'-'}${amtStr}</td></tr>`;
}).join('')}</tbody></table>
<footer>Generated by Finance Tracker · ${new Date().toLocaleString()} · Rates: 1₪ = ${state.rates.EUR.toFixed(4)}€ / $${state.rates.USD.toFixed(4)}</footer>
</body></html>`;

  const blob = new Blob([html], { type: 'text/html' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), { href: url, download: `finance-report-${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}.html` });
  a.click();
  URL.revokeObjectURL(url);
  showToast('📄 Report exported — open to print as PDF');
}

function exportExcel() {
  const monthTxs = getMonthTransactions();
  const now = new Date();
  const symMap = { ILS:'₪', EUR:'€', USD:'$', JOD:'د.أ' };

  const rows = [
    ['Date','Type','Category','Note','Amount','Currency','Amount (ILS)'],
    ...monthTxs.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(tx => [
      formatDate(tx.date),
      tx.type === 'income' ? 'Income' : 'Expense',
      tx.title, tx.note||'',
      (tx.type==='income'?'+':'-') + tx.amount.toFixed(2),
      tx.currency,
      toILS(tx.amount, tx.currency).toFixed(2)
    ])
  ];

  const csv  = rows.map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF'+csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = Object.assign(document.createElement('a'), { href: url, download: `finance-transactions-${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}.csv` });
  a.click();
  URL.revokeObjectURL(url);
  showToast('📊 CSV exported');
}

// ═══════════════════════════════════════════════════
// UTILITIES
// ═══════════════════════════════════════════════════
function fmt(n) { return parseFloat(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' })
    + ' · ' + d.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit', hour12: false });
}

function fmtDateShort(d) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtDateTime(d) {
  return d.toLocaleDateString('en-US', { month:'short', day:'numeric' })
    + ' ' + d.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit', hour12: false });
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}
function setHTML(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function setWidth(id, pct) {
  const el = document.getElementById(id);
  if (el) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
}
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}
