/**
 * TradeFourge - Main Application Controller
 */

const App = {
  trades: [],
  filteredTrades: [],
  currentMetrics: null,
  activeView: 'dashboard',
  selectedAccount: 'all', // 'all', 'exness_standard', 'exness_cents'
  dateFilter: 'all', // 'all', 'last30', 'custom'
  customStartDate: '',
  customEndDate: '',
  customRangeSelectionStep: 0,
  miniCalYear: new Date().getFullYear(),
  miniCalMonth: new Date().getMonth(),
  _miniCalInitialized: false,
  analyticsPairSort: 'pnl', // 'pnl' | 'winrate'

  // Trade Log Table state
  tradeLogState: {
    search: '',
    symbol: 'all',
    type: 'all',
    outcome: 'all',
    sortField: 'closeTime',
    sortAsc: false,
    currentPage: 1,
    pageSize: 15
  },

  // Weekly Performance Chart state
  weeklyPerfState: {
    mode: 'all', // 'all', 'month', 'week'
    selectedMonth: null, // 'YYYY-MM'
    selectedWeek: null, // 'YYYY-MM-DD_YYYY-MM-DD'
    weekStart: null,
    weekEnd: null
  },

  // P&L Performance Chart state (Bottommost Dashboard Section)
  pnlPerfState: {
    mode: 'all', // 'all', 'monthly', 'yearly', 'custom'
    selectedMonth: null, // 'YYYY-MM'
    selectedYear: null, // 'YYYY'
    customStart: null, // 'YYYY-MM-DD'
    customEnd: null // 'YYYY-MM-DD'
  },

  // Trading Report Statement State
  reportState: {
    preset: 'custom',
    startDate: '',
    endDate: '',
    instrument: 'all',
    _listenersAttached: false,
    _chartInstance: null
  },

  /**
   * Application Initialization
   */
  async init() {
    this._deferredCloudMigration = false;
    this._suppressNextUnlockToast = false;

    const cbNotice = (typeof GoogleAuthManager !== 'undefined' && GoogleAuthManager.consumeCallbackParams)
      ? GoogleAuthManager.consumeCallbackParams()
      : null;

    if (typeof AuthSessionManager !== 'undefined') {
      const preAuthState = AuthSessionManager.init();
      this._suppressNextUnlockToast = Boolean(
        preAuthState &&
        preAuthState.isAuthenticated &&
        !(cbNotice && cbNotice.callbackSuccess)
      );
      this._authUnsubscribe = AuthSessionManager.subscribe((authSession) => {
        this._handleAuthSessionEvent(authSession);
      });
    }
    if (typeof AuthUIController !== 'undefined') {
      AuthUIController.init();
      if (cbNotice && !cbNotice.ok && (typeof AuthSessionManager === 'undefined' || !AuthSessionManager.isAuthenticated())) {
        AuthUIController.showAlert({
          type: cbNotice.errorCode === 'server_not_configured' ? 'info' : 'error',
          title: cbNotice.errorCode === 'server_not_configured' ? 'Google Sign-In Unavailable' : 'Google Sign-In Did Not Complete',
          message: cbNotice.message || 'Could not complete Google sign-in.'
        });
      }
    }
    if (typeof ThemeManager !== 'undefined') {
      ThemeManager.init();
      this._themeUnsubscribe = ThemeManager.subscribe(() => {
        if (typeof ChartManager !== 'undefined') {
          ChartManager.refreshTheme(this.currentMetrics);
        }
        if (typeof CalendarManager !== 'undefined' && this.currentMetrics) {
          CalendarManager.update(this.currentMetrics);
        }
        this.renderExitBreakdown();
        if (this.activeView === 'reports') {
          this.renderReportsView();
        }
        const dayTradesModal = document.getElementById('dayTradesModal');
        if (dayTradesModal && dayTradesModal.classList.contains('active') && this._activeDayKey && this._activeDayData) {
          this.openDayTradesModal(this._activeDayKey, this._activeDayData);
        }
      });
    }

    let cloudBootPromise = null;
    if (typeof CloudSyncManager !== 'undefined') {
      this._cloudUnsubscribe = CloudSyncManager.subscribe((cloudState) => {
        this._handleCloudSyncEvent(cloudState);
      });
      cloudBootPromise = CloudSyncManager.init();
    }

    this.initCurrency();
    this.initAccountSelector();
    this.initSidebarState();
    this.initMobileViewportHandling();
    this.bindEvents();
    this.bindCloudEvents();
    this.initGatewayHub();
    this.initPWA();

    // Restore persisted trade dataset from active StorageManager namespace (anonymous or isolated Google cache)
    const storedTrades = StorageManager.getTrades();
    if (Array.isArray(storedTrades) && storedTrades.length > 0) {
      this.trades = [...storedTrades];
    } else {
      this.trades = [];
    }
    if (StorageManager._lastDedupCleanedCount > 0) {
      const cleaned = StorageManager._lastDedupCleanedCount;
      this.showToast(`Cleaned ${cleaned} duplicate trade${cleaned > 1 ? 's' : ''} (${this.trades.length} unique synced)`, 'info');
    }
    this.processTrades();
    this.updateCloudSyncUI();

    if (cloudBootPromise) {
      try {
        await cloudBootPromise;
      } catch (e) {
        // Offline / auth expired states are tracked smoothly inside CloudSyncManager
      }
      this._suppressNextUnlockToast = false;
      this.updateCloudSyncUI();
    } else if (typeof AuthSessionManager !== 'undefined' && typeof AuthSessionManager.syncWithServerSession === 'function') {
      try {
        await AuthSessionManager.syncWithServerSession();
      } catch (e) {}
      this._suppressNextUnlockToast = false;
    }

    if (cbNotice && !cbNotice.ok && typeof AuthSessionManager !== 'undefined' && AuthSessionManager.isAuthenticated()) {
      this.showToast(cbNotice.message || 'Google sign-in update did not complete.', 'info');
    }
  },

  /**
   * Resolve human-readable label for an internal account ID
   */
  getAccountLabel(accountId = this.selectedAccount) {
    if (accountId === 'exness_standard') return 'Exness Account';
    if (accountId === 'exness_cents') return 'Cents Account';
    return 'All Accounts';
  },

  /**
   * Build the ordered list of account selector options based on detected accounts.
   * Individual accounts appear automatically once detected; All Accounts is always available.
   */
  getAvailableAccountOptions() {
    const trades = Array.isArray(this.trades) ? this.trades : [];
    const counts = {
      exness_standard: 0,
      exness_cents: 0,
      all: trades.length
    };

    trades.forEach((t) => {
      if (!t || typeof t !== 'object') return;
      let accId = t.accountId;
      if (!accId && typeof StorageManager !== 'undefined' && typeof StorageManager.identifyTradeAccount === 'function') {
        accId = StorageManager.identifyTradeAccount(t).accountId;
      }
      if (accId === 'exness_cents') {
        counts.exness_cents += 1;
      } else {
        counts.exness_standard += 1;
      }
    });

    const storedAccounts = (typeof StorageManager !== 'undefined' && typeof StorageManager.getAccounts === 'function')
      ? StorageManager.getAccounts()
      : [];
    const storedIds = new Set((storedAccounts || []).map((a) => a && a.id).filter(Boolean));

    const options = [];
    if (counts.exness_standard > 0 || (trades.length > 0 && storedIds.has('exness_standard'))) {
      options.push({
        id: 'exness_standard',
        name: 'Exness Account',
        count: counts.exness_standard
      });
    }
    if (counts.exness_cents > 0 || (trades.length > 0 && storedIds.has('exness_cents'))) {
      options.push({
        id: 'exness_cents',
        name: 'Cents Account',
        count: counts.exness_cents
      });
    }
    options.push({
      id: 'all',
      name: 'All Accounts',
      count: counts.all
    });

    return options;
  },

  /**
   * Return trades filtered strictly by the active Account Selector (without mutating stored trades)
   */
  getAccountScopedTrades(sourceTrades = null) {
    const list = Array.isArray(sourceTrades) ? sourceTrades : (this.trades || []);
    if (!this.selectedAccount || this.selectedAccount === 'all') {
      return [...list];
    }
    return list.filter((t) => {
      if (!t || typeof t !== 'object') return false;
      let accId = t.accountId;
      if (!accId && typeof StorageManager !== 'undefined' && typeof StorageManager.identifyTradeAccount === 'function') {
        accId = StorageManager.identifyTradeAccount(t).accountId;
      }
      return (accId || 'exness_standard') === this.selectedAccount;
    });
  },

  /**
   * Initialize Header Account Selector dropdown and restore saved account selection
   */
  initAccountSelector() {
    if (typeof StorageManager !== 'undefined' && typeof StorageManager.getSelectedAccount === 'function') {
      this.selectedAccount = StorageManager.getSelectedAccount() || 'all';
    } else {
      this.selectedAccount = 'all';
    }

    const labelEl = document.getElementById('headerAccountSelectorLabel');
    if (labelEl) {
      labelEl.innerText = this.getAccountLabel(this.selectedAccount);
    }

    if (this._accountSelectorBound) {
      return;
    }
    this._accountSelectorBound = true;

    const wrap = document.getElementById('headerAccountSelectorWrap');
    const btn = document.getElementById('headerAccountSelectorBtn');
    const menu = document.getElementById('headerAccountSelectorMenu');

    const closeMenu = () => {
      if (wrap) wrap.classList.remove('open');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    };

    if (btn && wrap) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = wrap.classList.contains('open');
        const dateWrap = document.getElementById('headerDateFilterWrap');
        const dateBtn = document.getElementById('headerDateRangeBtn');
        if (dateWrap) dateWrap.classList.remove('open');
        if (dateBtn) dateBtn.setAttribute('aria-expanded', 'false');
        const googleDrop = document.getElementById('googleAccountDropdown');
        if (googleDrop) googleDrop.classList.remove('active');
        if (isOpen) {
          closeMenu();
        } else {
          this.renderAccountSelector();
          wrap.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (menu) {
      menu.addEventListener('click', (e) => {
        e.stopPropagation();
      });
    }

    document.addEventListener('click', () => {
      closeMenu();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMenu();
      }
    });
  },

  /**
   * Render Header Account Selector label and dropdown menu options
   */
  renderAccountSelector() {
    const wrap = document.getElementById('headerAccountSelectorWrap');
    const btn = document.getElementById('headerAccountSelectorBtn');
    const labelEl = document.getElementById('headerAccountSelectorLabel');
    const menu = document.getElementById('headerAccountSelectorMenu');

    const options = this.getAvailableAccountOptions();
    const validIds = new Set(options.map((o) => o.id));

    if (!validIds.has(this.selectedAccount)) {
      this.selectedAccount = 'all';
      if (typeof StorageManager !== 'undefined' && typeof StorageManager.setSelectedAccount === 'function') {
        StorageManager.setSelectedAccount('all');
      }
    }

    const activeOption = options.find((o) => o.id === this.selectedAccount) || options[options.length - 1];
    if (labelEl && activeOption) {
      labelEl.innerText = activeOption.name;
    }
    if (btn && activeOption) {
      btn.setAttribute('data-selected-account', activeOption.id);
      btn.title = `Active Account: ${activeOption.name} (${activeOption.count} trades)`;
    }

    if (!menu) return;
    menu.innerHTML = '';

    options.forEach((opt) => {
      const item = document.createElement('button');
      item.type = 'button';
      const isActive = opt.id === this.selectedAccount;
      item.className = `account-selector-item${isActive ? ' active' : ''}`;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', isActive ? 'true' : 'false');
      item.setAttribute('data-account-id', opt.id);
      item.innerHTML = `
        <span class="account-selector-item-left">
          <span class="account-selector-item-dot" aria-hidden="true"></span>
          <span class="account-selector-item-name">${this.escapeHTML(opt.name)}</span>
        </span>
        <span class="account-selector-item-meta">
          <span class="account-selector-count">${opt.count}</span>
          <span class="account-selector-check" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </span>
        </span>
      `;
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (wrap) wrap.classList.remove('open');
        if (btn) btn.setAttribute('aria-expanded', 'false');
        this.setSelectedAccount(opt.id);
      });
      menu.appendChild(item);
    });
  },

  /**
   * Switch active trading account filter immediately across the entire site (no page reload)
   */
  setSelectedAccount(accountId) {
    const allowed = ['all', 'exness_standard', 'exness_cents'];
    const normalized = allowed.includes(accountId) ? accountId : 'all';
    this.selectedAccount = normalized;

    if (typeof StorageManager !== 'undefined' && typeof StorageManager.setSelectedAccount === 'function') {
      StorageManager.setSelectedAccount(normalized);
    }

    // Reset view-local pagination/focus state while preserving active dateFilter composition
    this.tradeLogState.currentPage = 1;
    const scopedTrades = this.getAccountScopedTrades();
    if (this.tradeLogState.symbol !== 'all') {
      const validSymbols = new Set(scopedTrades.map((t) => t.symbol));
      if (!validSymbols.has(this.tradeLogState.symbol)) {
        this.tradeLogState.symbol = 'all';
        const symEl = document.getElementById('tradeLogSymbolFilter');
        if (symEl) symEl.value = 'all';
      }
    }

    this._miniCalInitialized = false;
    if (this.dateFilter !== 'custom') {
      this.customStartDate = '';
      this.customEndDate = '';
    }

    if (typeof CalendarManager !== 'undefined') {
      CalendarManager._initialized = false;
    }

    if (this.reportState) {
      this.reportState._presetInitialized = false;
      this.reportState.startDate = '';
      this.reportState.endDate = '';
      this.reportState.preset = 'custom';
      const repStartEl = document.getElementById('reportStartDate');
      const repEndEl = document.getElementById('reportEndDate');
      if (repStartEl) repStartEl.value = '';
      if (repEndEl) repEndEl.value = '';
    }


    this.processTrades();
  },

  /**
   * Process & filter trades and update all UI components
   */
  processTrades() {
    if (Array.isArray(this.trades) && this.trades.length > 1 && typeof StorageManager !== 'undefined' && typeof StorageManager.deduplicateTrades === 'function') {
      const deduped = StorageManager.deduplicateTrades(this.trades);
      if (deduped.length !== this.trades.length) {
        this.trades = deduped;
      }
    }
    this.renderAccountSelector();
    this.applyDateFilter();
    this.currentMetrics = TradeAnalytics.calculateMetrics(this.filteredTrades);

    this.updateHeaderInfo();
    this.updateCustomDateBounds();
    this.updateKPICards();
    ChartManager.updateDashboardCharts(this.currentMetrics);
    this.renderWeeklyPerformance();
    this.renderPnLPerformance();
    if (typeof CalendarManager !== 'undefined') {
      if (!CalendarManager._initialized) {
        CalendarManager.init(this.currentMetrics);
      } else {
        CalendarManager.update(this.currentMetrics);
      }
    }
    this.renderRecentTradesTable();
    this.renderProfitSource();
    this.renderExitBreakdown();
    this.renderTradeLogTable();
    this.renderReportsView();
    this.renderAnalyticsView();
    this.renderInsightsView();
    this.updateStorageIndicator();
  },

  /**
   * Composed Account + Date Filter application
   */
  applyDateFilter() {
    const accountTrades = this.getAccountScopedTrades();
    if (this.dateFilter === 'all') {
      this.filteredTrades = [...accountTrades];
    } else if (this.dateFilter === 'last30') {
      const { maxDate } = this.getAvailableDateRange();
      const baseDate = maxDate ? new Date(maxDate + 'T23:59:59Z') : new Date();
      const cutoff = new Date(baseDate.getTime() - 30 * 24 * 60 * 60 * 1000);
      const cutoffStr = TradeAnalytics.formatDateIst(cutoff);
      this.filteredTrades = accountTrades.filter(t => {
        const dStr = TradeAnalytics.getTradeDate(t);
        return dStr && dStr >= cutoffStr;
      });
    } else if (this.dateFilter === 'custom') {
      const start = this.customStartDate;
      const end = this.customEndDate;
      this.filteredTrades = accountTrades.filter(t => {
        const dStr = TradeAnalytics.getTradeDate(t);
        if (!dStr) return false;
        if (start && dStr < start) return false;
        if (end && dStr > end) return false;
        return true;
      });
    } else {
      this.filteredTrades = [...accountTrades];
    }
  },

  /**
   * Determine available date boundaries according to currently selected account's trade data
   */
  getAvailableDateRange() {
    const scopedTrades = this.getAccountScopedTrades();
    if (!scopedTrades || scopedTrades.length === 0) {
      return { minDate: '', maxDate: '' };
    }
    let minDate = null;
    let maxDate = null;
    scopedTrades.forEach(t => {
      const dStr = TradeAnalytics.getTradeDate(t);
      if (dStr && dStr.length === 10) {
        if (!minDate || dStr < minDate) minDate = dStr;
        if (!maxDate || dStr > maxDate) maxDate = dStr;
      }
    });
    return { minDate: minDate || '', maxDate: maxDate || '' };
  },

  /**
   * Update date bounds and mini-calendar according to CSV data
   */
  updateCustomDateBounds() {
    const { minDate, maxDate } = this.getAvailableDateRange();
    const startInput = document.getElementById('customStartDate');
    const endInput = document.getElementById('customEndDate');
    const infoEl = document.getElementById('customRangeInfo');

    if (minDate && maxDate) {
      if (startInput) {
        startInput.min = minDate;
        startInput.max = maxDate;
        if (!this.customStartDate) {
          startInput.value = minDate;
          this.customStartDate = minDate;
        }
      }
      if (endInput) {
        endInput.min = minDate;
        endInput.max = maxDate;
        if (!this.customEndDate) {
          endInput.value = maxDate;
          this.customEndDate = maxDate;
        }
      }
      if (infoEl) {
        if (this.customRangeSelectionStep === 1 && this.customStartDate) {
          infoEl.innerHTML = `<span style="color: var(--primary); font-weight: 700;">Start: ${this.formatDateShort(this.customStartDate)}</span> — Now click End Date`;
        } else {
          infoEl.innerHTML = `Available: ${this.formatDateShort(minDate)} → ${this.formatDateShort(maxDate)} <br><span style="color: var(--text-muted); font-size: 0.72rem;">Click start date, then end date to apply</span>`;
        }
      }

      if (!this._miniCalInitialized) {
        const parts = maxDate.split('-').map(Number);
        if (parts.length >= 2) {
          this.miniCalYear = parts[0];
          this.miniCalMonth = parts[1] - 1;
          this._miniCalInitialized = true;
        }
      }
    } else {
      if (infoEl) infoEl.innerText = 'No trade data loaded in CSV yet';
    }
    this.renderMiniCalendar();
  },

  /**
   * Render Mini Calendar inside custom date popover
   */
  renderMiniCalendar() {
    const grid = document.getElementById('miniCalGrid');
    const title = document.getElementById('miniCalTitle') || document.getElementById('miniCalMonthTitle');
    if (!grid || !title) return;

    const monthNames = (typeof TradeAnalytics !== 'undefined' && TradeAnalytics.MONTH_NAMES)
      ? TradeAnalytics.MONTH_NAMES
      : [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December'
        ];
    title.innerText = `${monthNames[this.miniCalMonth]} ${this.miniCalYear}`;
    grid.innerHTML = '';

    const dayHeaders = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    dayHeaders.forEach(d => {
      const th = document.createElement('div');
      th.className = 'mini-cal-weekday';
      th.innerText = d;
      grid.appendChild(th);
    });

    const { minDate, maxDate } = this.getAvailableDateRange();
    const firstDay = new Date(this.miniCalYear, this.miniCalMonth, 1).getDay();
    const daysInMonth = new Date(this.miniCalYear, this.miniCalMonth + 1, 0).getDate();
    const prevMonthDays = new Date(this.miniCalYear, this.miniCalMonth, 0).getDate();

    const startVal = this.customStartDate;
    const endVal = this.customEndDate;

    // Previous month padding
    for (let i = firstDay - 1; i >= 0; i--) {
      const pad = document.createElement('div');
      pad.className = 'mini-cal-day disabled other-month';
      pad.innerText = prevMonthDays - i;
      grid.appendChild(pad);
    }

    // Days in current month
    const mStr = String(this.miniCalMonth + 1).padStart(2, '0');
    for (let day = 1; day <= daysInMonth; day++) {
      const dStr = String(day).padStart(2, '0');
      const dateKey = `${this.miniCalYear}-${mStr}-${dStr}`;
      const cell = document.createElement('div');
      cell.className = 'mini-cal-day';
      cell.innerText = day;

      const isAvailable = (!minDate || dateKey >= minDate) && (!maxDate || dateKey <= maxDate);

      if (!isAvailable) {
        cell.classList.add('disabled');
      } else {
        if (dateKey === startVal || dateKey === endVal) {
          cell.classList.add('endpoint');
        } else if (startVal && endVal && dateKey > startVal && dateKey < endVal) {
          cell.classList.add('in-range');
        }

        // Show trade presence dot if day has trades
        if (this.currentMetrics && this.currentMetrics.dailyMap && this.currentMetrics.dailyMap[dateKey]) {
          cell.classList.add('has-trades');
        }

        cell.addEventListener('click', (e) => {
          e.stopPropagation();
          this.handleMiniCalDayClick(dateKey);
        });
      }

      grid.appendChild(cell);
    }

    // Next month padding to complete grid row
    const totalCells = firstDay + daysInMonth;
    const remaining = (totalCells % 7 === 0) ? 0 : 7 - (totalCells % 7);
    for (let j = 1; j <= remaining; j++) {
      const pad = document.createElement('div');
      pad.className = 'mini-cal-day disabled other-month';
      pad.innerText = j;
      grid.appendChild(pad);
    }
  },

  /**
   * Handle day clicking in the mini calendar (2-click range flow)
   */
  handleMiniCalDayClick(dateKey) {
    const startInput = document.getElementById('customStartDate');
    const endInput = document.getElementById('customEndDate');
    const infoEl = document.getElementById('customRangeInfo');

    if (this.customRangeSelectionStep === 0 || !this.customStartDate) {
      // Step 1: Start date selected
      this.customStartDate = dateKey;
      this.customEndDate = '';
      this.customRangeSelectionStep = 1;

      if (startInput) startInput.value = dateKey;
      if (endInput) endInput.value = '';

      if (infoEl) {
        infoEl.innerHTML = `<span style="color: var(--primary); font-weight: 700;">Start: ${this.formatDateShort(dateKey)}</span> — Now click End Date`;
      }
      this.renderMiniCalendar();
      // Keep open for second click
    } else {
      // Step 2: End date selected -> Accept range and close!
      let start = this.customStartDate;
      let end = dateKey;

      if (end < start) {
        const temp = start;
        start = end;
        end = temp;
      }

      this.customStartDate = start;
      this.customEndDate = end;
      this.customRangeSelectionStep = 0;

      if (startInput) startInput.value = start;
      if (endInput) endInput.value = end;

      // Apply range, update UI and close popover!
      this.applyCustomDateRange(start, end);
    }
  },

  /**
   * Apply custom date range filter to trades and close popover
   */
  applyCustomDateRange(start, end) {
    this.customStartDate = start;
    this.customEndDate = end;
    this.dateFilter = 'custom';
    this.customRangeSelectionStep = 0;

    const customLabel = `Custom (${this.formatDateShort(start)} - ${this.formatDateShort(end)})`;
    [document.getElementById('headerDateRangeSelect'), document.getElementById('mobileDateRangeSelect')].forEach((sel) => {
      if (!sel) return;
      sel.value = 'custom';
      const customOpt = sel.querySelector('option[value="custom"]');
      if (customOpt) {
        customOpt.innerText = customLabel;
      }
    });
    const dateRangeLabel = document.getElementById('headerDateRangeLabel');
    if (dateRangeLabel) dateRangeLabel.innerText = customLabel;
    const dateRangeMenu = document.getElementById('headerDateRangeMenu');
    if (dateRangeMenu && typeof dateRangeMenu.querySelectorAll === 'function') {
      dateRangeMenu.querySelectorAll('.date-range-item').forEach((item) => {
        const isActive = item.getAttribute('data-range') === 'custom';
        item.classList.toggle('active', isActive);
        item.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
    }
    const dateWrap = document.getElementById('headerDateFilterWrap');
    const dateBtn = document.getElementById('headerDateRangeBtn');
    if (dateWrap) dateWrap.classList.remove('open');
    if (dateBtn) dateBtn.setAttribute('aria-expanded', 'false');

    const customPopover = document.getElementById('customDatePopover');
    if (customPopover) {
      customPopover.style.display = 'none';
    }

    this.processTrades();
    this.showToast(`Filtered: ${this.formatDateShort(start)} → ${this.formatDateShort(end)}`, 'success');
  },

  /**
   * Update top navigation bar import info and date label
   */
  updateHeaderInfo() {
    const dateFilterBtnText = document.getElementById('dateFilterBtnText');
    if (dateFilterBtnText && this.currentMetrics.firstTradeDate && this.currentMetrics.lastTradeDate) {
      dateFilterBtnText.innerText = `${this.formatDateShort(this.currentMetrics.firstTradeDate)} - ${this.formatDateShort(this.currentMetrics.lastTradeDate)}`;
    }
  },

  formatDateShort(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.slice(0, 10).split('-').map(Number);
    if (parts.length === 3) {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${monthNames[parts[1] - 1]} ${parts[2]}, ${parts[0]}`;
    }
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  },

  /**
   * Update Top KPI Performance Cards (12 Cards + V3.0 Institutional Telemetry)
   */
  updateKPICards() {
    if (!this.currentMetrics) {
      this.currentMetrics = TradeAnalytics.calculateMetrics(this.filteredTrades || []);
    }
    const m = this.currentMetrics;
    if (!m) return;

    // 1. Total P&L (supports both kpiTotalPnL and kpiNetPnL)
    const totalPnlEl = document.getElementById('kpiTotalPnL');
    if (totalPnlEl) {
      totalPnlEl.innerText = TradeAnalytics.formatCurrency(m.totalPnL);
      totalPnlEl.className = `kpi-value ${m.totalPnL >= 0 ? 'profit' : 'loss'}`;
    }
    const netPnlEl = document.getElementById('kpiNetPnL');
    if (netPnlEl) {
      netPnlEl.innerText = TradeAnalytics.formatCurrency(m.totalPnL);
      netPnlEl.className = `kpi-value ${m.totalPnL >= 0 ? 'profit' : 'loss'}`;
    }

    const tradesCountEl = document.getElementById('kpiTotalTradesCount');
    if (tradesCountEl) {
      tradesCountEl.innerText = `${m.totalTrades} trade${m.totalTrades === 1 ? '' : 's'}`;
    }
    const netPnlTagEl = document.getElementById('kpiNetPnLTag');
    if (netPnlTagEl) {
      netPnlTagEl.innerText = `${m.totalTrades} TRADE${m.totalTrades === 1 ? '' : 'S'}`;
      netPnlTagEl.className = `kpi-tag ${m.totalPnL >= 0 ? 'profit' : 'loss'}`;
    }

    // Hero Card 1 Split Bar (Wins vs Losses)
    const winsBarEl = document.getElementById('kpiWinsBar');
    const lossesBarEl = document.getElementById('kpiLossesBar');
    const winsTextEl = document.getElementById('kpiWinsCountText');
    const lossesTextEl = document.getElementById('kpiLossesCountText');
    const totalWL = (m.winnersCount || 0) + (m.losersCount || 0);
    const winRatioPct = totalWL > 0 ? Math.round((m.winnersCount / totalWL) * 100) : 50;
    const lossRatioPct = totalWL > 0 ? (100 - winRatioPct) : 50;
    if (winsBarEl) winsBarEl.style.width = `${winRatioPct}%`;
    if (lossesBarEl) lossesBarEl.style.width = `${lossRatioPct}%`;
    if (winsTextEl) winsTextEl.innerText = `${m.winnersCount || 0}W`;
    if (lossesTextEl) lossesTextEl.innerText = `${m.losersCount || 0}L`;

    // 2. Net Return
    const netReturnEl = document.getElementById('kpiNetReturn');
    const netReturnSubEl = document.getElementById('kpiNetReturnSub');
    const netReturnDisplay = document.getElementById('kpiNetReturnDisplay');
    const capitalInlineForm = document.getElementById('kpiCapitalInlineForm');
    const inlineInput = document.getElementById('kpiInlineCapitalInput');
    const inlinePrefix = document.getElementById('kpiInlineCurrencyPrefix');
    const editCapitalBtn = document.getElementById('btnEditCapital');
    const netReturnTag = document.getElementById('kpiNetReturnTag');
    const startCapLabel = document.getElementById('kpiStartingCapitalLabel');
    const endEqLabel = document.getElementById('kpiEndingEquityLabel');
    const netReturnPnlLabel = document.getElementById('kpiNetReturnPnlLabel');

    const currSym = TradeAnalytics.getCurrencySymbol();
    if (inlinePrefix) {
      inlinePrefix.innerText = currSym;
    }

    if (m.startingCapital && m.startingCapital > 0 && m.netReturnPercent !== null) {
      if (netReturnDisplay) netReturnDisplay.style.display = 'block';
      if (capitalInlineForm) capitalInlineForm.style.display = 'none';
      if (editCapitalBtn) editCapitalBtn.innerText = 'Edit';

      const endEquity = m.calculatedBalance !== null
        ? m.calculatedBalance
        : Math.round((m.startingCapital + m.totalPnL) * 100) / 100;
      const verifiedPnl = Math.round((endEquity - m.startingCapital) * 100) / 100;

      if (netReturnEl) {
        const sign = m.netReturnPercent > 0 ? '+' : (m.netReturnPercent < 0 ? '-' : '');
        netReturnEl.innerText = `${sign}${Math.abs(m.netReturnPercent).toFixed(2)}%`;
        netReturnEl.className = `kpi-value ${m.netReturnPercent > 0 ? 'profit' : (m.netReturnPercent < 0 ? 'loss' : '')}`;
      }
      if (netReturnTag) {
        netReturnTag.innerText = m.netReturnPercent >= 0 ? 'ROI POSITIVE' : 'DRAWDOWN';
        netReturnTag.className = `kpi-tag ${m.netReturnPercent >= 0 ? 'profit' : 'loss'}`;
      }
      if (startCapLabel) {
        startCapLabel.innerText = `Start: ${TradeAnalytics.formatCurrency(m.startingCapital, false)}`;
      }
      if (netReturnPnlLabel) {
        netReturnPnlLabel.innerText = `P&L: ${TradeAnalytics.formatCurrency(verifiedPnl, true)}`;
        netReturnPnlLabel.className = verifiedPnl > 0 ? 'profit-text' : (verifiedPnl < 0 ? 'loss-text' : '');
      }
      if (endEqLabel) {
        endEqLabel.innerText = `End: ${TradeAnalytics.formatCurrency(endEquity, false)}`;
      }

      if (netReturnSubEl) {
        const pnlClass = m.totalPnL >= 0 ? 'delta-pos' : 'delta-neg';
        const pnlFmt = TradeAnalytics.formatCurrency(m.totalPnL);
        const capFmt = TradeAnalytics.formatCurrency(m.startingCapital, false);
        netReturnSubEl.innerHTML = `<span class="${pnlClass}">${pnlFmt}</span> on ${capFmt} balance <button type="button" class="btn-kpi-inline-edit" id="btnInlineEditCapital" title="Edit balance">✎</button>`;
        const inlineEditBtn = document.getElementById('btnInlineEditCapital');
        if (inlineEditBtn) {
          inlineEditBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.showInlineCapitalInput();
          });
        }
      }
    } else {
      if (netReturnDisplay) netReturnDisplay.style.display = 'none';
      if (capitalInlineForm) capitalInlineForm.style.display = 'flex';
      if (editCapitalBtn) editCapitalBtn.innerText = 'Calculate';
      if (netReturnTag) {
        netReturnTag.innerText = 'ENTER BALANCE';
        netReturnTag.className = 'kpi-tag neutral';
      }
      if (inlineInput) {
        try {
          if (typeof document !== 'undefined' && document.activeElement !== inlineInput) {
            inlineInput.value = '';
          }
        } catch (e) {
          inlineInput.value = '';
        }
      }
    }

    // 3. Profit Factor
    const pfEl = document.getElementById('kpiProfitFactor');
    if (pfEl) {
      pfEl.innerText = m.profitFactor.toFixed(2);
    }
    const pfDeltaEl = document.getElementById('kpiProfitFactorDelta');
    if (pfDeltaEl) {
      pfDeltaEl.innerHTML = m.profitFactor >= 1.0 
        ? `<span class="delta-pos">▲ Healthy (>1.0)</span>`
        : `<span class="delta-neg">▼ Needs adjustment (<1.0)</span>`;
    }
    const pfTagEl = document.getElementById('kpiProfitFactorTag');
    if (pfTagEl) {
      pfTagEl.innerText = m.profitFactor >= 1.5 ? 'OPTIMAL' : (m.profitFactor >= 1.0 ? 'HEALTHY' : 'SUB-1.0');
      pfTagEl.className = `kpi-tag ${m.profitFactor >= 1.0 ? 'profit' : 'loss'}`;
    }
    const grossProfitEl = document.getElementById('kpiGrossProfit');
    if (grossProfitEl) {
      grossProfitEl.innerText = TradeAnalytics.formatCurrency(m.grossProfit || 0, true);
    }
    const grossLossEl = document.getElementById('kpiGrossLoss');
    if (grossLossEl) {
      const gl = m.grossLoss ? -Math.abs(m.grossLoss) : 0;
      grossLossEl.innerText = TradeAnalytics.formatCurrency(gl, gl < 0);
    }

    // 4. Win Rate
    const winRateEl = document.getElementById('kpiWinRate');
    if (winRateEl) {
      winRateEl.innerText = `${m.winRate.toFixed(1)}%`;
      winRateEl.className = `kpi-value ${m.winRate >= 50 ? 'profit' : (m.winRate > 0 ? 'loss' : '')}`;
    }
    const winRateSubEl = document.getElementById('kpiWinRateSub');
    if (winRateSubEl) {
      winRateSubEl.innerText = `${m.winnersCount}W / ${m.losersCount}L`;
    }
    const winRateTagEl = document.getElementById('kpiWinRateTag');
    if (winRateTagEl) {
      winRateTagEl.innerText = `${m.winnersCount}W / ${m.losersCount}L`;
      winRateTagEl.className = `kpi-tag ${m.winRate >= 50 ? 'profit' : 'loss'}`;
    }
    const winBarEl = document.getElementById('kpiWinBar');
    const beBarEl = document.getElementById('kpiBeBar');
    const lossBarEl = document.getElementById('kpiLossBar');
    const wCountEl = document.getElementById('kpiWCount');
    const beCountEl = document.getElementById('kpiBeCount');
    const lCountEl = document.getElementById('kpiLCount');
    const tot = m.totalTrades || 0;
    const beCount = m.breakEvenCount || Math.max(0, tot - (m.winnersCount || 0) - (m.losersCount || 0));
    if (winBarEl) winBarEl.style.width = tot > 0 ? `${(m.winnersCount / tot) * 100}%` : '34%';
    if (beBarEl) beBarEl.style.width = tot > 0 ? `${(beCount / tot) * 100}%` : '32%';
    if (lossBarEl) lossBarEl.style.width = tot > 0 ? `${(m.losersCount / tot) * 100}%` : '34%';
    if (wCountEl) wCountEl.innerText = `${m.winnersCount || 0}W`;
    if (beCountEl) beCountEl.innerText = `${beCount}BE`;
    if (lCountEl) lCountEl.innerText = `${m.losersCount || 0}L`;

    // 5. Average Winning Trade
    const avgWinEl = document.getElementById('kpiAvgWin');
    if (avgWinEl) {
      avgWinEl.innerText = TradeAnalytics.formatCurrency(m.avgWin, false);
      avgWinEl.className = 'kpi-value profit';
    }
    const avgWinSubEl = document.getElementById('kpiAvgWinSub');
    if (avgWinSubEl) {
      avgWinSubEl.innerHTML = `<span class="delta-pos">▲ ${m.winnersCount} winning trades</span>`;
    }

    // 6. Average Losing Trade
    const avgLossEl = document.getElementById('kpiAvgLoss');
    if (avgLossEl) {
      avgLossEl.innerText = TradeAnalytics.formatCurrency(m.avgLoss, false);
      avgLossEl.className = 'kpi-value loss';
    }
    const avgLossSubEl = document.getElementById('kpiAvgLossSub');
    if (avgLossSubEl) {
      avgLossSubEl.innerHTML = `<span class="delta-neg">▼ ${m.losersCount} losing trades</span>`;
    }

    // 7. Expectancy / Trade
    const expEl = document.getElementById('kpiExpectancy');
    const expSubEl = document.getElementById('kpiExpectancySub');
    if (expEl) {
      expEl.innerText = `${TradeAnalytics.formatCurrency(m.expectancy)} / trade`;
      expEl.className = `kpi-value ${m.expectancy > 0 ? 'profit' : (m.expectancy < 0 ? 'loss' : '')}`;
    }
    if (expSubEl) {
      if (m.expectancy > 0) {
        expSubEl.innerHTML = `<span class="delta-pos">▲ Positive expectancy</span>`;
      } else if (m.expectancy < 0) {
        expSubEl.innerHTML = `<span class="delta-neg">▼ Negative expectancy</span>`;
      } else {
        expSubEl.innerHTML = `Avg return per trade`;
      }
    }

    // 8. Max Drawdown
    const maxDdEl = document.getElementById('kpiMaxDrawdown');
    const maxDdSubEl = document.getElementById('kpiMaxDrawdownSub');
    if (maxDdEl) {
      if (m.maxDrawdownAmount > 0) {
        maxDdEl.innerText = `-${TradeAnalytics.formatCurrency(m.maxDrawdownAmount, false)}`;
        maxDdEl.className = 'kpi-value loss';
      } else {
        maxDdEl.innerText = TradeAnalytics.formatCurrency(0, false);
        maxDdEl.className = 'kpi-value';
      }
    }
    if (maxDdSubEl) {
      if (m.startingCapital && m.startingCapital > 0 && m.maxDrawdownPercent !== null) {
        maxDdSubEl.innerHTML = `<span class="delta-neg">▼ -${m.maxDrawdownPercent.toFixed(2)}%</span> from peak equity`;
      } else {
        maxDdSubEl.innerHTML = `Realized equity decline`;
      }
    }

    // 9. Best Day (Most Profitable Day of Week) — supports kpiProfitableDay & kpiBestDayVal
    const profDayEl = document.getElementById('kpiProfitableDay') || document.getElementById('kpiBestDayVal');
    const profDaySubEl = document.getElementById('kpiProfitableDaySub') || document.getElementById('kpiBestDayDate');
    const bestDayValEl = document.getElementById('kpiBestDayVal');
    const bestDayDateEl = document.getElementById('kpiBestDayDate');

    if (m.profitableDay) {
      if (profDayEl) {
        profDayEl.innerText = m.profitableDay.dayName;
        profDayEl.className = `kpi-value ${m.profitableDay.pnl >= 0 ? 'profit' : 'loss'}`;
      }
      if (bestDayValEl) {
        bestDayValEl.innerText = m.profitableDay.dayName;
        bestDayValEl.className = `kpi-value ${m.profitableDay.pnl >= 0 ? 'profit' : 'loss'}`;
      }
      const pnlFormatted = TradeAnalytics.formatCurrency(m.profitableDay.pnl);
      const icon = m.profitableDay.pnl >= 0 ? '▲' : '▼';
      const pnlClass = m.profitableDay.pnl >= 0 ? 'delta-pos' : 'delta-neg';
      const subHtml = `<span class="${pnlClass}">${icon} ${pnlFormatted}</span> • ${m.profitableDay.winRate}% win rate • ${m.profitableDay.trades} trades`;
      if (profDaySubEl) profDaySubEl.innerHTML = subHtml;
      if (bestDayDateEl) bestDayDateEl.innerHTML = subHtml;
    } else {
      if (profDayEl) {
        profDayEl.innerText = '--';
        profDayEl.className = 'kpi-value';
      }
      if (bestDayValEl) {
        bestDayValEl.innerText = '--';
        bestDayValEl.className = 'kpi-value';
      }
      const emptySub = `<span style="color: var(--text-dim);">No trades recorded</span>`;
      if (profDaySubEl) profDaySubEl.innerHTML = emptySub;
      if (bestDayDateEl) bestDayDateEl.innerHTML = emptySub;
    }

    // 10. Worst Day (Most Unprofitable Day of Week) — supports kpiLossingDay & kpiWorstDayVal
    const lossDayEl = document.getElementById('kpiLossingDay') || document.getElementById('kpiWorstDayVal');
    const lossDaySubEl = document.getElementById('kpiLossingDaySub') || document.getElementById('kpiWorstDayDate');
    const worstDayValEl = document.getElementById('kpiWorstDayVal');
    const worstDayDateEl = document.getElementById('kpiWorstDayDate');

    if (m.lossingDay) {
      if (lossDayEl) {
        lossDayEl.innerText = m.lossingDay.dayName;
        lossDayEl.className = `kpi-value ${m.lossingDay.pnl <= 0 ? 'loss' : 'profit'}`;
      }
      if (worstDayValEl) {
        worstDayValEl.innerText = m.lossingDay.dayName;
        worstDayValEl.className = `kpi-value ${m.lossingDay.pnl <= 0 ? 'loss' : 'profit'}`;
      }
      const pnlFormatted = TradeAnalytics.formatCurrency(m.lossingDay.pnl);
      const icon = m.lossingDay.pnl >= 0 ? '▲' : '▼';
      const pnlClass = m.lossingDay.pnl >= 0 ? 'delta-pos' : 'delta-neg';
      const subHtml = `<span class="${pnlClass}">${icon} ${pnlFormatted}</span> • ${m.lossingDay.winRate}% win rate • ${m.lossingDay.trades} trades`;
      if (lossDaySubEl) lossDaySubEl.innerHTML = subHtml;
      if (worstDayDateEl) worstDayDateEl.innerHTML = subHtml;
    } else {
      if (lossDayEl) {
        lossDayEl.innerText = '--';
        lossDayEl.className = 'kpi-value';
      }
      if (worstDayValEl) {
        worstDayValEl.innerText = '--';
        worstDayValEl.className = 'kpi-value';
      }
      const emptySub = `<span style="color: var(--text-dim);">No trades recorded</span>`;
      if (lossDaySubEl) lossDaySubEl.innerHTML = emptySub;
      if (worstDayDateEl) worstDayDateEl.innerHTML = emptySub;
    }

    // 11. Largest Profit Trade — supports kpiLargestProfit & kpiLargestWin
    const largestProfitEl = document.getElementById('kpiLargestProfit');
    const largestProfitSubEl = document.getElementById('kpiLargestProfitSub');
    const largestWinEl = document.getElementById('kpiLargestWin');
    const largestWinSubEl = document.getElementById('kpiLargestWinSub');

    if (m.maxWin > 0) {
      const valStr = TradeAnalytics.formatCurrency(m.maxWin, false);
      if (largestProfitEl) {
        largestProfitEl.innerText = valStr;
        largestProfitEl.className = 'kpi-value profit';
      }
      if (largestWinEl) {
        largestWinEl.innerText = valStr;
        largestWinEl.className = 'kpi-value profit';
      }
      let winSubHtml = `<span class="delta-pos">▲ Best trade</span>`;
      if (m.maxWinTrade) {
        const sym = m.maxWinTrade.symbol || 'Trade';
        const rawDate = TradeAnalytics.getTradeDate(m.maxWinTrade);
        const date = rawDate ? this.formatDateShort(rawDate) : 'Winner';
        const lotsText = m.maxWinTrade.lots ? ` • ${m.maxWinTrade.lots} lot` : '';
        winSubHtml = `<span class="delta-pos">▲ ${sym}</span> • ${date}${lotsText}`;
      }
      if (largestProfitSubEl) largestProfitSubEl.innerHTML = winSubHtml;
      if (largestWinSubEl) largestWinSubEl.innerHTML = winSubHtml;
    } else {
      const zeroStr = TradeAnalytics.formatCurrency(0, false);
      if (largestProfitEl) {
        largestProfitEl.innerText = zeroStr;
        largestProfitEl.className = 'kpi-value';
      }
      if (largestWinEl) {
        largestWinEl.innerText = zeroStr;
        largestWinEl.className = 'kpi-value';
      }
      const noWinHtml = `<span style="color: var(--text-dim);">No winning trades</span>`;
      if (largestProfitSubEl) largestProfitSubEl.innerHTML = noWinHtml;
      if (largestWinSubEl) largestWinSubEl.innerHTML = noWinHtml;
    }

    // 12. Largest Loss Trade
    const largestLossEl = document.getElementById('kpiLargestLoss');
    const largestLossSubEl = document.getElementById('kpiLargestLossSub');
    if (largestLossEl) {
      if (m.maxLoss < 0) {
        largestLossEl.innerText = TradeAnalytics.formatCurrency(m.maxLoss, false);
        largestLossEl.className = 'kpi-value loss';
        if (largestLossSubEl) {
          if (m.maxLossTrade) {
            const sym = m.maxLossTrade.symbol || 'Trade';
            const rawDate = TradeAnalytics.getTradeDate(m.maxLossTrade);
            const date = rawDate ? this.formatDateShort(rawDate) : 'Worst';
            const lotsText = m.maxLossTrade.lots ? ` • ${m.maxLossTrade.lots} lot` : '';
            largestLossSubEl.innerHTML = `<span class="delta-neg">▼ ${sym}</span> • ${date}${lotsText}`;
          } else {
            largestLossSubEl.innerHTML = `<span class="delta-neg">▼ Worst trade</span>`;
          }
        }
      } else {
        largestLossEl.innerText = TradeAnalytics.formatCurrency(0, false);
        largestLossEl.className = 'kpi-value';
        if (largestLossSubEl) {
          largestLossSubEl.innerHTML = `<span style="color: var(--text-dim);">No losing trades</span>`;
        }
      }
    }

    // Update Donut legend counts
    const winnersCountEl = document.getElementById('donutWinnersCount');
    if (winnersCountEl) winnersCountEl.innerText = `${m.winnersCount} winners`;

    const losersCountEl = document.getElementById('donutLosersCount');
    if (losersCountEl) losersCountEl.innerText = `${m.losersCount} losers`;

    const winningDaysCountEl = document.getElementById('donutWinningDaysCount');
    if (winningDaysCountEl) winningDaysCountEl.innerText = `${m.winningDaysCount} winners`;

    const losingDaysCountEl = document.getElementById('donutLosingDaysCount');
    if (losingDaysCountEl) losingDaysCountEl.innerText = `${m.losingDaysCount} losers`;

    // Update Settings view status indicators if present
    const settingsTradesCountEl = document.getElementById('settingsTradesCount');
    if (settingsTradesCountEl) {
      settingsTradesCountEl.innerText = `${this.trades ? this.trades.length : 0} Trades`;
    }
    const settingsCapEl = document.getElementById('settingsCapitalVal');
    if (settingsCapEl) {
      settingsCapEl.innerText = m.startingCapital ? TradeAnalytics.formatCurrency(m.startingCapital, false) : 'Not configured';
    }
  },

  /**
   * Render Recent Trades Table on Dashboard (plus clickable mobile cards on <=767px)
   */
  renderRecentTradesTable() {
    const tbody = document.getElementById('recentTradesTableBody');
    const mobileList = document.getElementById('recentTradesMobileList');
    if (!tbody && !mobileList) return;

    if (tbody) tbody.innerHTML = '';
    if (mobileList) mobileList.innerHTML = '';
    const recent = [...this.filteredTrades].reverse().slice(0, 7);

    if (recent.length === 0) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-dim); padding: 24px;">No trade data available</td></tr>`;
      }
      if (mobileList) {
        mobileList.innerHTML = `<div class="mobile-trade-empty">No trade data available</div>`;
      }
      return;
    }

    recent.forEach(trade => {
      const dateFormatted = trade.closeTime ? trade.closeTime.replace('T', ' ').slice(0, 16) : (trade.openTime ? trade.openTime.replace('T', ' ').slice(0, 16) : '-');
      const pnlFormatted = TradeAnalytics.formatCurrency(trade.profit);
      const pnlClass = trade.profit > 0 ? 'profit-text' : (trade.profit < 0 ? 'loss-text' : 'neutral-text');
      const pnlCardCls = trade.profit > 0 ? 'profit' : (trade.profit < 0 ? 'loss' : 'neutral');
      const pnlColor = trade.profit > 0 ? 'var(--profit)' : (trade.profit < 0 ? 'var(--loss)' : 'var(--neutral)');
      const reasonRaw = (trade.closeReason || 'USER').toUpperCase();
      const reasonClass = reasonRaw === 'TP' ? 'tp' : (reasonRaw === 'SL' ? 'sl' : (reasonRaw.includes('SO') || reasonRaw.includes('STOP') ? 'so' : 'user'));
      const typeUpper = (trade.type || 'BUY').toUpperCase();

      if (tbody) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><span class="symbol-badge">${this.escapeHTML(trade.symbol)}</span></td>
          <td><span class="type-badge ${this.escapeHTML(trade.type)}">${this.escapeHTML(typeUpper)}</span></td>
          <td style="font-family: var(--font-mono);">${this.escapeHTML(String(trade.lots))}</td>
          <td style="color: var(--text-muted); font-size: 0.78rem; font-family: var(--font-mono);">${this.escapeHTML(dateFormatted)}</td>
          <td><span class="reason-badge ${this.escapeHTML(reasonClass)}">${this.escapeHTML(reasonRaw)}</span></td>
          <td class="${pnlClass}" style="color: ${pnlColor}; font-weight: 700; font-family: var(--font-mono); text-align: right;">${this.escapeHTML(pnlFormatted)}</td>
        `;

        tr.addEventListener('click', () => this.openTradeDetailModal(trade));
        tbody.appendChild(tr);
      }

      if (mobileList) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mobile-trade-card';
        card.innerHTML = `
          <div class="mobile-trade-card-top">
            <div class="mobile-trade-card-left">
              <span class="symbol-badge">${this.escapeHTML(trade.symbol)}</span>
              <span class="type-badge ${this.escapeHTML(trade.type)}">${this.escapeHTML(typeUpper)}</span>
              <span class="reason-badge ${this.escapeHTML(reasonClass)}">${this.escapeHTML(reasonRaw)}</span>
            </div>
            <span class="mobile-trade-card-pnl ${pnlCardCls}">${this.escapeHTML(pnlFormatted)}</span>
          </div>
          <div class="mobile-trade-card-mid">
            <span class="mobile-trade-card-meta-group">${this.escapeHTML(String(trade.lots))} lots</span>
            <span>${this.escapeHTML(dateFormatted)}</span>
          </div>
        `;
        card.addEventListener('click', () => this.openTradeDetailModal(trade));
        mobileList.appendChild(card);
      }
    });
  },

  /**
   * Render Profit Source Card on Dashboard
   */
  renderProfitSource() {
    const body = document.getElementById('profitSourceBody');
    const badge = document.getElementById('profitSourceBadge');
    const sub = document.getElementById('profitSourceSub');
    if (!body) return;

    body.innerHTML = '';
    const ps = this.currentMetrics ? this.currentMetrics.symbolProfitSource : null;

    if (!ps || (!ps.all || ps.all.length === 0)) {
      if (badge) badge.innerText = '0 symbols';
      if (sub) sub.innerText = 'Realized P&L by symbol';
      body.innerHTML = `<div class="breakdown-empty-state">No trades in selected date range</div>`;
      return;
    }

    const totalSymbolsCount = ps.all.length;
    if (badge) {
      badge.innerText = `${totalSymbolsCount} symbol${totalSymbolsCount === 1 ? '' : 's'}`;
    }

    if (sub) {
      if (ps.isTotalPositive) {
        sub.innerText = 'Realized P&L & contribution by symbol';
      } else {
        sub.innerText = 'Realized P&L by symbol (total P&L ≤ 0)';
      }
    }

    // Determine max absolute P&L to scale horizontal bars proportionally
    const maxAbsPnL = Math.max(...ps.all.map(s => Math.abs(s.pnl)), 1);

    const topPositive = ps.positive.slice(0, 5);
    const topNegative = ps.negative.slice(0, 3);
    const hasZero = ps.zero.length > 0 && topPositive.length === 0 && topNegative.length === 0;

    const renderSymbolRow = (s) => {
      const itemEl = document.createElement('div');
      itemEl.className = 'breakdown-item';

      const pnlFormatted = TradeAnalytics.formatCurrency(s.pnl, true);
      const pnlColor = s.pnl > 0 ? 'var(--profit)' : (s.pnl < 0 ? 'var(--loss)' : 'var(--text-muted)');
      
      let pctText = '--';
      if (s.contributionPercent !== null && s.contributionPercent !== undefined) {
        pctText = `${s.contributionPercent}%`;
      }

      const barWidth = Math.max(4, Math.min(100, Math.round((Math.abs(s.pnl) / maxAbsPnL) * 100)));
      const fillClass = s.pnl >= 0 ? 'profit' : 'loss';

      itemEl.innerHTML = `
        <div class="breakdown-item-header">
          <div class="breakdown-item-name">
            <span class="symbol-badge">${s.symbol}</span>
            <span style="font-size: 0.72rem; color: var(--text-dim);">${s.trades} trade${s.trades === 1 ? '' : 's'} (${s.winRate}% win)</span>
          </div>
          <div class="breakdown-item-values">
            <span class="breakdown-item-pnl" style="color: ${pnlColor};">${pnlFormatted}</span>
            <span class="breakdown-item-pct" title="Contribution to positive total P&L">${pctText}</span>
          </div>
        </div>
        <div class="breakdown-bar-track">
          <div class="breakdown-bar-fill ${fillClass}" style="width: ${barWidth}%;"></div>
        </div>
      `;
      return itemEl;
    };

    // Render positive section if any
    if (topPositive.length > 0) {
      if (topNegative.length > 0) {
        const header = document.createElement('div');
        header.className = 'breakdown-section-title';
        header.innerText = 'Top Profitable Symbols';
        body.appendChild(header);
      }
      topPositive.forEach(s => {
        body.appendChild(renderSymbolRow(s));
      });
      if (ps.positive.length > 5) {
        const more = document.createElement('div');
        more.className = 'breakdown-more-text';
        more.innerText = `+ ${ps.positive.length - 5} more profitable symbol(s)`;
        body.appendChild(more);
      }
    }

    // Render negative section if any
    if (topNegative.length > 0) {
      if (topPositive.length > 0) {
        const div = document.createElement('div');
        div.className = 'breakdown-section-divider';
        body.appendChild(div);
        const header = document.createElement('div');
        header.className = 'breakdown-section-title';
        header.innerText = 'Top Loss Symbols';
        body.appendChild(header);
      }
      topNegative.forEach(s => {
        body.appendChild(renderSymbolRow(s));
      });
      if (ps.negative.length > 3) {
        const more = document.createElement('div');
        more.className = 'breakdown-more-text';
        more.innerText = `+ ${ps.negative.length - 3} more losing symbol(s)`;
        body.appendChild(more);
      }
    }

    // If only zero PnL symbols exist
    if (hasZero) {
      ps.zero.slice(0, 5).forEach(s => {
        body.appendChild(renderSymbolRow(s));
      });
    }

    // If total P&L <= 0, add subtle note about contribution %
    if (!ps.isTotalPositive && ps.all.length > 0) {
      const note = document.createElement('div');
      note.className = 'breakdown-note';
      note.innerText = '* Contribution % unavailable when total realized P&L is ≤ 0';
      body.appendChild(note);
    }
  },

  /**
   * Render Exit Breakdown Card on Dashboard
   */
  renderExitBreakdown() {
    const body = document.getElementById('exitBreakdownBody');
    const badge = document.getElementById('exitBreakdownBadge');
    const sub = document.getElementById('exitBreakdownSub');
    if (!body) return;

    body.innerHTML = '';
    const eb = this.currentMetrics ? this.currentMetrics.exitBreakdown : null;
    const totalTrades = this.currentMetrics ? this.currentMetrics.totalTrades : 0;

    if (!eb || eb.length === 0 || totalTrades === 0) {
      if (badge) badge.innerText = '0 exits';
      if (sub) sub.innerText = 'Distribution by close reason';
      body.innerHTML = `<div class="breakdown-empty-state">No exit data in selected date range</div>`;
      return;
    }

    if (badge) {
      badge.innerText = `${totalTrades} exit${totalTrades === 1 ? '' : 's'}`;
    }

    const reasonMeta = {
      'TP': { label: 'Take Profit', badgeClass: 'tp', fillClass: 'tp' },
      'SL': { label: 'Stop Loss', badgeClass: 'sl', fillClass: 'sl' },
      'USER': { label: 'Manual / Client', badgeClass: 'user', fillClass: 'user' },
      'STOP OUT': { label: 'Margin Stop Out', badgeClass: 'so', fillClass: 'so' },
      'UNKNOWN': { label: 'Unspecified', badgeClass: 'unknown', fillClass: 'unknown' }
    };

    eb.forEach(item => {
      const meta = reasonMeta[item.reason] || {
        label: item.reason,
        badgeClass: 'unknown',
        fillClass: 'unknown'
      };

      const itemEl = document.createElement('div');
      itemEl.className = 'breakdown-item';

      const pnlFormatted = TradeAnalytics.formatCurrency(item.pnl, true);
      const pnlColor = item.pnl > 0 ? 'var(--profit)' : (item.pnl < 0 ? 'var(--loss)' : 'var(--text-muted)');
      const barWidth = Math.max(item.percentage > 0 ? 3 : 0, Math.min(100, item.percentage));

      itemEl.innerHTML = `
        <div class="breakdown-item-header">
          <div class="breakdown-item-name">
            <span class="breakdown-item-badge ${meta.badgeClass}">${item.reason}</span>
            <span style="font-size: 0.72rem; color: var(--text-dim);">${meta.label}</span>
          </div>
          <div class="breakdown-item-values">
            <span class="breakdown-item-pnl" style="color: ${pnlColor};">${pnlFormatted}</span>
            <span class="breakdown-item-pct">${item.count} (${item.percentage}%)</span>
          </div>
        </div>
        <div class="breakdown-bar-track">
          <div class="breakdown-bar-fill ${meta.fillClass}" style="width: ${barWidth}%;"></div>
        </div>
      `;
      body.appendChild(itemEl);
    });
  },

  /**
   * Render Trade Log Full Table with filtering, search, pagination & 4-KPI Telemetry Strip
   */
  renderTradeLogTable() {
    const tbody = document.getElementById('tradeLogTableBody');
    const mobileList = document.getElementById('tradeLogMobileList');
    if (!tbody && !mobileList) return;

    let trades = [...this.filteredTrades];
    const { search, symbol, type, outcome, sortField, sortAsc, currentPage, pageSize } = this.tradeLogState;

    // Search filter
    if (search) {
      const q = search.toLowerCase();
      trades = trades.filter(t => 
        t.symbol.toLowerCase().includes(q) || 
        t.ticket.toLowerCase().includes(q) ||
        (t.closeReason && t.closeReason.toLowerCase().includes(q))
      );
    }

    // Symbol filter
    if (symbol !== 'all') {
      trades = trades.filter(t => t.symbol === symbol);
    }

    // Type filter
    if (type !== 'all') {
      trades = trades.filter(t => t.type === type);
    }

    // Outcome filter
    if (outcome === 'win') {
      trades = trades.filter(t => t.profit > 0);
    } else if (outcome === 'loss') {
      trades = trades.filter(t => t.profit < 0);
    }

    // Update 4-Block Trade Log Execution Telemetry Strip
    const statCountEl = document.getElementById('tradeLogStatCount');
    const statWinLossEl = document.getElementById('tradeLogStatWinLoss');
    const statNetPnlEl = document.getElementById('tradeLogStatNetPnl');
    const statAvgPnlEl = document.getElementById('tradeLogStatAvgPnl');
    const statWinRateEl = document.getElementById('tradeLogStatWinRate');
    const statPfEl = document.getElementById('tradeLogStatPf');
    const statVolEl = document.getElementById('tradeLogStatVolume');
    const statTopSymEl = document.getElementById('tradeLogStatTopSym');

    let logWins = 0, logLosses = 0, logGrossWin = 0, logGrossLoss = 0, logNetPnl = 0, logVol = 0;
    const symCounts = {};
    trades.forEach(t => {
      const p = Number(t.profit) || 0;
      const l = Number(t.lots) || 0;
      logNetPnl += p;
      logVol += l;
      if (p > 0) {
        logWins++;
        logGrossWin += p;
      } else if (p < 0) {
        logLosses++;
        logGrossLoss += Math.abs(p);
      }
      if (t.symbol) {
        symCounts[t.symbol] = (symCounts[t.symbol] || 0) + 1;
      }
    });
    const logTotal = trades.length;
    const logWr = logTotal > 0 ? (logWins / logTotal) * 100 : 0;
    const logAvg = logTotal > 0 ? logNetPnl / logTotal : 0;
    const logPf = logGrossLoss > 0 ? logGrossWin / logGrossLoss : (logGrossWin > 0 ? 99.99 : 0);
    let topPair = '--';
    let topPairCount = 0;
    Object.entries(symCounts).forEach(([s, c]) => {
      if (c > topPairCount) {
        topPair = s;
        topPairCount = c;
      }
    });

    if (statCountEl) statCountEl.innerText = String(logTotal);
    if (statWinLossEl) statWinLossEl.innerText = `${logWins} Wins / ${logLosses} Losses`;
    if (statNetPnlEl) {
      statNetPnlEl.innerText = TradeAnalytics.formatCurrency(logNetPnl, true);
      statNetPnlEl.className = `kpi-value ${logNetPnl >= 0 ? 'profit' : 'loss'}`;
    }
    if (statAvgPnlEl) statAvgPnlEl.innerText = `Avg: ${TradeAnalytics.formatCurrency(logAvg, true)} / trade`;
    if (statWinRateEl) {
      statWinRateEl.innerText = `${logWr.toFixed(1)}%`;
      statWinRateEl.className = `kpi-value ${logWr >= 50 ? 'profit' : (logTotal > 0 ? 'loss' : '')}`;
    }
    if (statPfEl) statPfEl.innerText = `Profit Factor: ${logPf.toFixed(2)}`;
    if (statVolEl) statVolEl.innerText = `${logVol.toFixed(2)}`;
    if (statTopSymEl) statTopSymEl.innerText = `Top Pair: ${topPair}${topPairCount > 0 ? ` (${topPairCount})` : ''}`;

    // Sorting
    trades.sort((a, b) => {
      let v1 = a[sortField];
      let v2 = b[sortField];
      if (typeof v1 === 'string') {
        return sortAsc ? v1.localeCompare(v2) : v2.localeCompare(v1);
      }
      return sortAsc ? (v1 - v2) : (v2 - v1);
    });

    // Populate Symbol dropdown options dynamically for active account
    const symbolSelect = document.getElementById('tradeLogSymbolFilter');
    if (symbolSelect) {
      const scopedTrades = this.getAccountScopedTrades();
      const distinctSymbols = [...new Set(scopedTrades.map(t => t.symbol).filter(Boolean))].sort();
      const sig = distinctSymbols.join('|');
      if (symbolSelect.getAttribute('data-symbols-sig') !== sig || (symbolSelect.children && symbolSelect.children.length <= 1 && distinctSymbols.length > 0)) {
        const prevVal = this.tradeLogState.symbol || 'all';
        symbolSelect.innerHTML = '<option value="all">All Symbols</option>';
        distinctSymbols.forEach(sym => {
          const opt = document.createElement('option');
          opt.value = sym;
          opt.innerText = sym;
          symbolSelect.appendChild(opt);
        });
        symbolSelect.setAttribute('data-symbols-sig', sig);
        symbolSelect.value = distinctSymbols.includes(prevVal) ? prevVal : 'all';
      }
    }

    // Pagination
    const totalRecords = trades.length;
    const totalPages = Math.ceil(totalRecords / pageSize) || 1;
    const startIdx = (currentPage - 1) * pageSize;
    const paginated = trades.slice(startIdx, startIdx + pageSize);

    if (tbody) tbody.innerHTML = '';
    if (mobileList) mobileList.innerHTML = '';

    if (paginated.length === 0) {
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: var(--text-dim); padding: 32px;">No matching trades found.</td></tr>`;
      }
      if (mobileList) {
        mobileList.innerHTML = `<div class="mobile-trade-empty">No matching trades found.</div>`;
      }
      const pageInfoEl = document.getElementById('tradeLogPageInfo');
      if (pageInfoEl) pageInfoEl.innerText = `Showing 0-0 of 0 trades`;
      return;
    }

    paginated.forEach(trade => {
      const openTimeFmt = trade.openTime ? trade.openTime.replace('T', ' ').slice(0, 16) : '-';
      const closeTimeFmt = trade.closeTime ? trade.closeTime.replace('T', ' ').slice(0, 16) : '-';
      const pnlFormatted = TradeAnalytics.formatCurrency(trade.profit);
      const pnlClass = trade.profit > 0 ? 'profit-text' : (trade.profit < 0 ? 'loss-text' : 'neutral-text');
      const pnlCardCls = trade.profit > 0 ? 'profit' : (trade.profit < 0 ? 'loss' : 'neutral');
      const pnlColor = trade.profit > 0 ? 'var(--profit)' : (trade.profit < 0 ? 'var(--loss)' : 'var(--neutral)');
      const typeUpper = (trade.type || 'BUY').toUpperCase();
      const reasonRaw = (trade.closeReason || 'USER').toUpperCase();
      const reasonClass = reasonRaw === 'TP' ? 'tp' : (reasonRaw === 'SL' ? 'sl' : (reasonRaw.includes('SO') || reasonRaw.includes('STOP') ? 'so' : 'user'));

      if (tbody) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td style="font-family: var(--font-mono); font-size: 0.8rem; color: var(--text-dim);">${this.escapeHTML(trade.ticket)}</td>
          <td><span class="symbol-badge">${this.escapeHTML(trade.symbol)}</span></td>
          <td><span class="type-badge ${this.escapeHTML(trade.type)}">${this.escapeHTML(typeUpper)}</span></td>
          <td style="font-family: var(--font-mono);">${this.escapeHTML(String(trade.lots))}</td>
          <td style="font-family: var(--font-mono);">${this.escapeHTML(String(trade.openPrice || '-'))}</td>
          <td style="font-family: var(--font-mono);">${this.escapeHTML(String(trade.closePrice || '-'))}</td>
          <td style="font-size: 0.78rem; color: var(--text-muted); font-family: var(--font-mono);">${this.escapeHTML(openTimeFmt)}</td>
          <td style="font-size: 0.78rem; color: var(--text-muted); font-family: var(--font-mono);">${this.escapeHTML(closeTimeFmt)}</td>
          <td class="${pnlClass}" style="color: ${pnlColor}; font-weight: 700; font-family: var(--font-mono);">${this.escapeHTML(pnlFormatted)}</td>
          <td><button class="btn-sample" style="padding: 3px 8px; font-size: 0.72rem;">View</button></td>
        `;

        tr.addEventListener('click', () => this.openTradeDetailModal(trade));
        tbody.appendChild(tr);
      }

      if (mobileList) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mobile-trade-card';
        card.innerHTML = `
          <div class="mobile-trade-card-top">
            <div class="mobile-trade-card-left">
              <span class="symbol-badge">${this.escapeHTML(trade.symbol)}</span>
              <span class="type-badge ${this.escapeHTML(trade.type)}">${this.escapeHTML(typeUpper)}</span>
              <span class="mobile-trade-card-ticket">#${this.escapeHTML(trade.ticket)}</span>
            </div>
            <span class="mobile-trade-card-pnl ${pnlCardCls}">${this.escapeHTML(pnlFormatted)}</span>
          </div>
          <div class="mobile-trade-card-mid">
            <span class="mobile-trade-card-meta-group">
              <span>${this.escapeHTML(String(trade.lots))} lots</span>
              <span class="reason-badge ${this.escapeHTML(reasonClass)}">${this.escapeHTML(reasonRaw)}</span>
            </span>
            <span>${this.escapeHTML(closeTimeFmt)}</span>
          </div>
          <div class="mobile-trade-card-foot">
            <span>Open: ${this.escapeHTML(openTimeFmt)}</span>
            <span class="mobile-trade-card-cta">View &rarr;</span>
          </div>
        `;
        card.addEventListener('click', () => this.openTradeDetailModal(trade));
        mobileList.appendChild(card);
      }
    });

    // Update pagination indicators
    const pageInfoEl = document.getElementById('tradeLogPageInfo');
    if (pageInfoEl) {
      pageInfoEl.innerText = `Showing ${startIdx + 1}-${Math.min(startIdx + pageSize, totalRecords)} of ${totalRecords} trades`;
    }
  },

  /**
   * Bind Event Listeners for the Trading Report Section
   */
  initReportListeners() {
    if (this.reportState && this.reportState._listenersAttached) return;

    const presetSelect = document.getElementById('reportRangePresetSelect');
    const startInput = document.getElementById('reportStartDate');
    const endInput = document.getElementById('reportEndDate');
    const applyBtn = document.getElementById('btnApplyReportDate');
    const instSelect = document.getElementById('reportInstrumentSelect');
    const downloadBtn = document.getElementById('btnDownloadReportPDF');
    const printBtn = document.getElementById('btnPrintReport');

    if (presetSelect) {
      presetSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        this.reportState.preset = val;
        this.applyReportPreset(val);
        this.renderReportsView();
      });
    }

    if (startInput) {
      startInput.addEventListener('change', (e) => {
        this.reportState.startDate = e.target.value;
        this.reportState.preset = 'custom';
        if (presetSelect) presetSelect.value = 'custom';
      });
    }

    if (endInput) {
      endInput.addEventListener('change', (e) => {
        this.reportState.endDate = e.target.value;
        this.reportState.preset = 'custom';
        if (presetSelect) presetSelect.value = 'custom';
      });
    }

    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        if (startInput) this.reportState.startDate = startInput.value;
        if (endInput) this.reportState.endDate = endInput.value;
        this.reportState.preset = 'custom';
        if (presetSelect) presetSelect.value = 'custom';
        this.renderReportsView();
        this.showToast('Report updated for selected date range', 'info');
      });
    }

    if (instSelect) {
      instSelect.addEventListener('change', (e) => {
        this.reportState.instrument = e.target.value;
        this.renderReportsView();
      });
    }

    if (downloadBtn) {
      downloadBtn.addEventListener('click', () => {
        this.downloadReportPDF();
      });
    }

    if (printBtn) {
      printBtn.addEventListener('click', () => {
        window.print();
      });
    }

    if (this.reportState) {
      this.reportState._listenersAttached = true;
    }
  },

  /**
   * Apply predefined or dynamic month date range to Report State
   */
  applyReportPreset(val) {
    const startInput = document.getElementById('reportStartDate');
    const endInput = document.getElementById('reportEndDate');
    const scopedTrades = this.getAccountScopedTrades();

    if (val === 'all') {
      const dates = scopedTrades.map(t => TradeAnalytics.getTradeDate(t)).filter(Boolean).sort();
      if (dates.length > 0) {
        this.reportState.startDate = dates[0];
        this.reportState.endDate = dates[dates.length - 1];
      } else {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        this.reportState.startDate = `${y}-${m}-01`;
        this.reportState.endDate = `${y}-${m}-28`;
      }
    } else if (val.startsWith('month:')) {
      const monthKey = val.replace('month:', ''); // 'YYYY-MM'
      const parts = monthKey.split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      this.reportState.startDate = `${monthKey}-01`;
      this.reportState.endDate = `${monthKey}-${String(daysInMonth).padStart(2, '0')}`;
    } else if (val === 'last30') {
      const dates = scopedTrades.map(t => TradeAnalytics.getTradeDate(t)).filter(Boolean).sort();
      const endD = dates.length > 0 ? new Date(dates[dates.length - 1]) : new Date();
      const startD = new Date(endD);
      startD.setDate(startD.getDate() - 30);
      this.reportState.startDate = startD.toISOString().slice(0, 10);
      this.reportState.endDate = endD.toISOString().slice(0, 10);
    } else if (val === 'last90') {
      const dates = scopedTrades.map(t => TradeAnalytics.getTradeDate(t)).filter(Boolean).sort();
      const endD = dates.length > 0 ? new Date(dates[dates.length - 1]) : new Date();
      const startD = new Date(endD);
      startD.setDate(startD.getDate() - 90);
      this.reportState.startDate = startD.toISOString().slice(0, 10);
      this.reportState.endDate = endD.toISOString().slice(0, 10);
    }

    if (startInput) startInput.value = this.reportState.startDate;
    if (endInput) endInput.value = this.reportState.endDate;
  },

  /**
   * Update Report filter dropdowns (available months and instruments)
   */
  updateReportFilterControls() {
    const presetSelect = document.getElementById('reportRangePresetSelect');
    const instSelect = document.getElementById('reportInstrumentSelect');
    const startInput = document.getElementById('reportStartDate');
    const endInput = document.getElementById('reportEndDate');
    const scopedTrades = this.getAccountScopedTrades();

    // 1. Populate Range Preset dropdown with distinct months in active account dataset
    if (presetSelect) {
      const monthMap = {};
      scopedTrades.forEach(t => {
        const dStr = TradeAnalytics.getTradeDate(t);
        if (dStr && dStr.length >= 7) {
          const mKey = dStr.slice(0, 7);
          monthMap[mKey] = (monthMap[mKey] || 0) + 1;
        }
      });

      const sortedMonths = Object.keys(monthMap).sort((a, b) => b.localeCompare(a));

      presetSelect.innerHTML = '';
      const customOpt = document.createElement('option');
      customOpt.value = 'custom';
      customOpt.innerText = 'Custom Date Range';
      presetSelect.appendChild(customOpt);

      const allOpt = document.createElement('option');
      allOpt.value = 'all';
      allOpt.innerText = 'All Available History';
      presetSelect.appendChild(allOpt);

      sortedMonths.forEach(mKey => {
        const parts = mKey.split('-').map(Number);
        const y = parts[0];
        const m = parts[1];
        const mName = TradeAnalytics.getMonthName(m, false);
        const opt = document.createElement('option');
        opt.value = `month:${mKey}`;
        opt.innerText = `${mName} ${y} (${monthMap[mKey]} trades)`;
        presetSelect.appendChild(opt);
      });

      const l30Opt = document.createElement('option');
      l30Opt.value = 'last30';
      l30Opt.innerText = 'Last 30 Days';
      presetSelect.appendChild(l30Opt);

      const l90Opt = document.createElement('option');
      l90Opt.value = 'last90';
      l90Opt.innerText = 'Last 90 Days';
      presetSelect.appendChild(l90Opt);

      // Restore value or choose initial default
      const optionsList = Array.from(presetSelect.options && presetSelect.options.length ? presetSelect.options : (presetSelect.children || []));
      if (this.reportState.preset && optionsList.some(o => o.value === this.reportState.preset) && (this.reportState._presetInitialized || this.reportState.preset !== 'custom')) {
        presetSelect.value = this.reportState.preset;
      } else if (!this.reportState._presetInitialized && sortedMonths.length > 0) {
        this.reportState.preset = `month:${sortedMonths[0]}`;
        presetSelect.value = this.reportState.preset;
        this.applyReportPreset(this.reportState.preset);
        this.reportState._presetInitialized = true;
      } else if (!this.reportState.preset) {
        this.reportState.preset = 'custom';
        presetSelect.value = 'custom';
      }
    }

    // 2. Populate Instrument select with distinct traded symbols in active account
    if (instSelect) {
      const curInst = this.reportState.instrument || 'all';
      const symbolsSet = new Set();
      scopedTrades.forEach(t => {
        if (t.symbol) symbolsSet.add(t.symbol);
      });
      const sortedSymbols = Array.from(symbolsSet).sort();

      instSelect.innerHTML = '<option value="all">All Instruments</option>';
      sortedSymbols.forEach(sym => {
        const opt = document.createElement('option');
        opt.value = sym;
        opt.innerText = sym;
        instSelect.appendChild(opt);
      });

      if (sortedSymbols.includes(curInst)) {
        instSelect.value = curInst;
      } else {
        instSelect.value = 'all';
        this.reportState.instrument = 'all';
      }
    }

    // Initialize inputs if empty
    if (!this.reportState.startDate || !this.reportState.endDate) {
      if (this.reportState.preset && this.reportState.preset !== 'custom') {
        this.applyReportPreset(this.reportState.preset);
      } else {
        const dates = scopedTrades.map(t => TradeAnalytics.getTradeDate(t)).filter(Boolean).sort();
        if (dates.length > 0) {
          this.reportState.startDate = dates[0];
          this.reportState.endDate = dates[dates.length - 1];
        } else {
          const now = new Date();
          const y = now.getFullYear();
          const m = String(now.getMonth() + 1).padStart(2, '0');
          this.reportState.startDate = `${y}-${m}-01`;
          this.reportState.endDate = `${y}-${m}-28`;
        }
      }
    }

    if (startInput && !startInput.value) startInput.value = this.reportState.startDate;
    if (endInput && !endInput.value) endInput.value = this.reportState.endDate;
  },

  /**
   * Render the publication-grade Trading Report Statement
   */
  renderReportsView() {
    this.initReportListeners();
    this.updateReportFilterControls();

    const startDate = this.reportState.startDate;
    const endDate = this.reportState.endDate;
    const instrument = this.reportState.instrument || 'all';
    const scopedTrades = this.getAccountScopedTrades();

    // Filter trades strictly within the selected account, date range & instrument
    const trades = scopedTrades.filter(t => {
      const d = TradeAnalytics.getTradeDate(t);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      if (instrument !== 'all' && t.symbol !== instrument) return false;
      return true;
    });

    // Starting capital
    const configuredCap = TradeAnalytics.getStartingCapital();
    const metrics = trades.length > 0
      ? TradeAnalytics.calculateMetrics(trades, configuredCap)
      : TradeAnalytics.getEmptyMetrics(configuredCap);

    // Compute period text & instrument badge
    const headerInstEl = document.getElementById('repHeaderInstrument');
    const mainTitleEl = document.getElementById('repMainTitle');
    const repPeriodEl = document.getElementById('repPeriod');
    const repInstEl = document.getElementById('repInstrument');

    // Check if period is a single calendar month
    let isFullMonth = false;
    let monthTitle = '';
    if (startDate && endDate && startDate.slice(0, 7) === endDate.slice(0, 7)) {
      const parts = startDate.split('-').map(Number);
      const y = parts[0];
      const m = parts[1];
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      if (Number(startDate.slice(8, 10)) === 1 && Number(endDate.slice(8, 10)) === daysInMonth) {
        isFullMonth = true;
        const mName = TradeAnalytics.getMonthName(m, false).toUpperCase();
        monthTitle = `${mName} ${y}`;
      }
    }

    const formatShortPeriod = (dStr) => {
      if (!dStr) return '';
      const [y, m, d] = dStr.split('-').map(Number);
      const mName = TradeAnalytics.getMonthShortName(m - 1, true);
      return `${d} ${mName} ${y}`;
    };

    const periodLabel = isFullMonth
      ? monthTitle
      : (startDate && endDate ? `${formatShortPeriod(startDate)} – ${formatShortPeriod(endDate)}` : 'TRADING PERIOD');

    // Header title matching screenshot
    if (mainTitleEl) {
      mainTitleEl.innerText = `${periodLabel} TRADING REPORT`;
    }
    const tableTitleEl = document.getElementById('repDailyTableTitle');
    if (tableTitleEl) tableTitleEl.innerText = periodLabel;

    // Instrument tag
    let displaySymbol = 'ALL INSTRUMENTS';
    if (instrument !== 'all') {
      displaySymbol = instrument;
    } else {
      const symbols = Array.from(new Set(trades.map(t => t.symbol).filter(Boolean)));
      if (symbols.length === 1) {
        displaySymbol = symbols[0];
      }
    }
    if (headerInstEl) headerInstEl.innerText = displaySymbol;
    if (repInstEl) repInstEl.innerText = displaySymbol;

    // Period & Specs
    if (repPeriodEl) {
      repPeriodEl.innerText = startDate && endDate ? `${formatShortPeriod(startDate)} – ${formatShortPeriod(endDate)}` : '-';
    }

    const calDays = (startDate && endDate)
      ? Math.max(1, Math.round((new Date(endDate) - new Date(startDate)) / 86400000) + 1)
      : 0;
    const avgLots = metrics.totalTrades > 0
      ? (metrics.totalLots / metrics.totalTrades).toFixed(2) + ' LOT'
      : '0.00 LOT';

    const setEl = (id, val, cls = null) => {
      const el = document.getElementById(id);
      if (el) {
        el.innerText = val;
        if (cls) el.className = cls;
      }
    };

    setEl('repLotSize', avgLots);
    setEl('repTotalTrades', metrics.totalTrades);
    setEl('repTradingDays', metrics.totalTrades > 0 ? calDays : 0);
    setEl('repActiveTradingDays', metrics.totalTradingDays);

    // Account Summary (strictly uses configured Starting Capital from Net Return Tool)
    const startingBal = configuredCap !== null && configuredCap > 0
      ? configuredCap
      : (metrics.startingCapital > 0 ? metrics.startingCapital : 0);
    const endingBal = startingBal > 0 ? Math.round((startingBal + metrics.totalPnL) * 100) / 100 : metrics.totalPnL;
    const returnPct = startingBal > 0 ? ((metrics.totalPnL / startingBal) * 100).toFixed(2) : null;
    const returnCls = metrics.totalPnL > 0
      ? 'stat-val profit'
      : (metrics.totalPnL < 0 ? 'stat-val loss' : 'stat-val');

    setEl('repStartingBalance', startingBal > 0 ? TradeAnalytics.formatCurrency(startingBal, false) : 'Not set');
    setEl('repTotalProfit', (metrics.grossProfit > 0 ? '+' : '') + TradeAnalytics.formatCurrency(metrics.grossProfit, false));
    setEl('repTotalLoss', (metrics.grossLoss > 0 ? '-' : '') + TradeAnalytics.formatCurrency(metrics.grossLoss, false));
    setEl('repNetPnL', TradeAnalytics.formatCurrency(metrics.totalPnL, true), returnCls);
    setEl('repEndingBalance', startingBal > 0 ? TradeAnalytics.formatCurrency(endingBal, false) : '--');
    setEl('repPeriodReturn', returnPct !== null ? `${metrics.totalPnL > 0 ? '+' : ''}${returnPct}%` : 'N/A', returnCls);

    // Performance Summary
    setEl('repPerfTotalTrades', metrics.totalTrades);
    setEl('repWinningTrades', metrics.winnersCount);
    setEl('repLosingTrades', metrics.losersCount);
    setEl('repTradeWinRate', `${metrics.winRate}% (${metrics.winnersCount} / ${metrics.totalTrades})`);
    setEl('repGrossProfit', (metrics.grossProfit > 0 ? '+' : '') + TradeAnalytics.formatCurrency(metrics.grossProfit, false));
    setEl('repGrossLoss', (metrics.grossLoss > 0 ? '-' : '') + TradeAnalytics.formatCurrency(metrics.grossLoss, false));
    setEl('repPerfNetPnL', TradeAnalytics.formatCurrency(metrics.totalPnL, true), returnCls);
    setEl('repAvgWinTrade', (metrics.avgWin > 0 ? '+' : '') + TradeAnalytics.formatCurrency(metrics.avgWin, false));
    setEl('repAvgLossTrade', (metrics.avgLoss > 0 ? '-' : '') + TradeAnalytics.formatCurrency(metrics.avgLoss, false));
    const winLossRatio = metrics.avgLoss > 0
      ? (metrics.avgWin / metrics.avgLoss).toFixed(2) + ' : 1'
      : (metrics.avgWin > 0 ? '∞ : 1' : '0.00 : 1');
    setEl('repWinLossRatio', winLossRatio);

    // Trading Day Performance
    setEl('repProfitableDays', metrics.winningDaysCount);
    setEl('repLosingDays', metrics.losingDaysCount);
    setEl('repBreakEvenDays', metrics.breakEvenDaysCount);
    setEl('repProfitableDayRate', `${metrics.dayWinRate}% (${metrics.winningDaysCount} / ${metrics.totalTradingDays})`);
    setEl('repPerfActiveDays', metrics.totalTradingDays);

    // Key Metrics
    setEl('repProfitFactor', metrics.profitFactor.toFixed(2));
    const avgTrade = metrics.totalTrades > 0 ? (metrics.totalPnL / metrics.totalTrades) : 0;
    setEl('repAvgPerTrade', TradeAnalytics.formatCurrency(avgTrade, true), avgTrade > 0 ? 'stat-val profit' : (avgTrade < 0 ? 'stat-val loss' : 'stat-val'));

    // Find Best & Worst Trading Days
    let bestDay = null;
    let bestPnL = -Infinity;
    let worstDay = null;
    let worstPnL = Infinity;
    Object.entries(metrics.dailyMap || {}).forEach(([dKey, dData]) => {
      if (dData.trades > 0) {
        if (dData.pnl > bestPnL) {
          bestPnL = dData.pnl;
          bestDay = dKey;
        }
        if (dData.pnl < worstPnL) {
          worstPnL = dData.pnl;
          worstDay = dKey;
        }
      }
    });

    const formatDayDetailed = (dKey, pnl) => {
      if (!dKey) return '-';
      const [y, m, d] = dKey.split('-').map(Number);
      const dateObj = new Date(Date.UTC(y, m - 1, d));
      const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      const dayPad = String(d).padStart(2, '0');
      const mName = TradeAnalytics.getMonthShortName(m - 1, true);
      const formatted = TradeAnalytics.formatCurrency(pnl, true);
      return `${dayName}, ${dayPad} ${mName} ${y} (${formatted})`;
    };

    setEl('repBestTradingDay', bestDay ? formatDayDetailed(bestDay, bestPnL) : '-');
    setEl('repWorstTradingDay', worstDay ? formatDayDetailed(worstDay, worstPnL) : '-');

    // Render Daily Results Split Tables
    this.renderReportDailyTables(startDate, endDate, metrics.dailyMap);

    // Final Verdict
    const verdictTitleEl = document.getElementById('repVerdictTitle');
    const verdictSubEl = document.getElementById('repVerdictSub');
    if (metrics.totalTrades === 0) {
      if (verdictTitleEl) {
        verdictTitleEl.innerText = 'NO DATA';
        verdictTitleEl.className = 'rep-verdict-headline';
      }
      if (verdictSubEl) verdictSubEl.innerText = 'Upload trade reports or select dates to generate your verdict.';
    } else if (metrics.totalPnL > 0) {
      if (verdictTitleEl) {
        verdictTitleEl.innerText = 'PROFITABLE ' + (isFullMonth ? 'MONTH' : 'PERIOD');
        verdictTitleEl.className = 'rep-verdict-headline profit';
      }
      if (verdictSubEl) verdictSubEl.innerText = `Net P&L for ${periodLabel} is positive. (+${TradeAnalytics.formatCurrency(metrics.totalPnL, false)})`;
    } else if (metrics.totalPnL < 0) {
      if (verdictTitleEl) {
        verdictTitleEl.innerText = 'LOSING ' + (isFullMonth ? 'MONTH' : 'PERIOD');
        verdictTitleEl.className = 'rep-verdict-headline loss';
      }
      if (verdictSubEl) verdictSubEl.innerText = `Net P&L for ${periodLabel} is negative. (-${TradeAnalytics.formatCurrency(Math.abs(metrics.totalPnL), false)})`;
    } else {
      if (verdictTitleEl) {
        verdictTitleEl.innerText = 'BREAK-EVEN ' + (isFullMonth ? 'MONTH' : 'PERIOD');
        verdictTitleEl.className = 'rep-verdict-headline';
      }
      if (verdictSubEl) verdictSubEl.innerText = `Net P&L for ${periodLabel} is neutral. (${TradeAnalytics.formatCurrency(0)})`;
    }

    // Dynamic Insights & Observations
    const insightsList = document.getElementById('repInsightsList');
    if (insightsList) {
      insightsList.innerHTML = '';
      if (metrics.totalTrades === 0) {
        const li = document.createElement('li');
        li.innerText = 'No trade executions available for this date range. Upload a CSV report to generate trading insights.';
        insightsList.appendChild(li);
      } else {
        const bullets = [];
        bullets.push(`Total ${metrics.totalTrades} trades with a ${metrics.winRate}% win rate. (${metrics.winnersCount} wins / ${metrics.losersCount} losses).`);
        bullets.push(`${metrics.winningDaysCount} out of ${metrics.totalTradingDays} active days were profitable (${metrics.dayWinRate}% profitable day rate).`);
        const netOutcomeText = metrics.totalPnL >= 0
          ? `a net profit of +${TradeAnalytics.formatCurrency(metrics.totalPnL, false)}`
          : `a net loss of -${TradeAnalytics.formatCurrency(Math.abs(metrics.totalPnL), false)}`;
        bullets.push(`Total profit ${TradeAnalytics.formatCurrency(metrics.grossProfit, false)} and total loss ${TradeAnalytics.formatCurrency(metrics.grossLoss, false)}, resulting in ${netOutcomeText} for ${periodLabel}.`);
        if (bestDay) bullets.push(`Best trading day: ${formatDayDetailed(bestDay, bestPnL)}.`);
        if (worstDay) bullets.push(`Worst trading day: ${formatDayDetailed(worstDay, worstPnL)}.`);
        bullets.push(`Profit factor is ${metrics.profitFactor.toFixed(2)} and average per trade is ${TradeAnalytics.formatCurrency(avgTrade, true)}.`);

        // Dynamic analytical observation matching screenshot style
        if (metrics.totalPnL < 0 && metrics.winRate >= 50) {
          bullets.push(`Win rate remained healthy above 50%, but larger losses on drawdowns pulled overall net returns negative. Consider tightening risk parameters.`);
        } else if (metrics.totalPnL >= 0 && metrics.winRate >= 50) {
          bullets.push(`Consistent win rate combined with positive risk-reward payoff drove steady capital appreciation across active trading sessions.`);
        } else if (metrics.totalPnL >= 0 && metrics.winRate < 50) {
          bullets.push(`Strong risk-reward asymmetry allowed profitable outcomes despite a lower trade frequency win rate.`);
        } else {
          bullets.push(`Execution discipline during drawdowns remains critical to protect capital during high-volatility sessions.`);
        }

        bullets.forEach(b => {
          const li = document.createElement('li');
          li.innerText = b;
          insightsList.appendChild(li);
        });
      }
    }
  },

  /**
   * Render Split 2-Column Daily Results Table
   */
  renderReportDailyTables(startDate, endDate, dailyMap) {
    const tbody1 = document.getElementById('repDailyTableBody1');
    const tbody2 = document.getElementById('repDailyTableBody2');
    if (!tbody1 || !tbody2) return;

    tbody1.innerHTML = '';
    tbody2.innerHTML = '';

    if (!startDate || !endDate) return;

    const startObj = new Date(startDate);
    const endObj = new Date(endDate);
    const daysList = [];

    const cur = new Date(startObj);
    while (cur <= endObj) {
      const y = cur.getUTCFullYear();
      const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
      const d = String(cur.getUTCDate()).padStart(2, '0');
      const dKey = `${y}-${m}-${d}`;
      const mShort = TradeAnalytics.getMonthShortName(cur.getUTCMonth(), true);
      const label = `${cur.getUTCDate()} ${mShort}`;
      const dData = dailyMap ? dailyMap[dKey] : null;

      daysList.push({
        key: dKey,
        label,
        trades: dData ? dData.trades : 0,
        wins: dData ? dData.wins : 0,
        losses: dData ? dData.losses : 0,
        pnl: dData ? dData.pnl : 0
      });

      cur.setUTCDate(cur.getUTCDate() + 1);
    }

    const mid = Math.ceil(daysList.length / 2);
    const half1 = daysList.slice(0, mid);
    const half2 = daysList.slice(mid);

    const makeRow = (day) => {
      const tr = document.createElement('tr');
      if (day.trades === 0) {
        tr.innerHTML = `
          <td>${day.label}</td>
          <td>-</td>
          <td>-</td>
          <td>-</td>
          <td>-</td>
        `;
      } else {
        const pnlCls = day.pnl > 0 ? 'profit' : (day.pnl < 0 ? 'loss' : '');
        const pnlStr = TradeAnalytics.formatCurrency(day.pnl, true);
        tr.innerHTML = `
          <td><strong>${day.label}</strong></td>
          <td>${day.trades}</td>
          <td>${day.wins > 0 ? day.wins : '-'}</td>
          <td>${day.losses > 0 ? day.losses : '-'}</td>
          <td class="${pnlCls}">${pnlStr}</td>
        `;
      }
      return tr;
    };

    half1.forEach(d => tbody1.appendChild(makeRow(d)));
    half2.forEach(d => tbody2.appendChild(makeRow(d)));
  },

  /**
   * Export the Trading Report Statement to PDF (Guaranteed 1-Page Fit)
   */
  downloadReportPDF() {
    const sheet = document.getElementById('tradingReportSheet');
    if (!sheet) return;

    const btn = document.getElementById('btnDownloadReportPDF');
    const originalText = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="spin">
          <circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle>
          <path d="M12 2a10 10 0 0 1 10 10"></path>
        </svg>
        <span>Exporting PDF (1 Page)...</span>
      `;
    }

    this.showToast('Generating single-page PDF trading report...', 'info');

    const start = this.reportState.startDate || 'start';
    const end = this.reportState.endDate || 'end';
    const filename = `TradeFourge_Report_${start}_to_${end}.pdf`;

    // Apply PDF single-page fit mode
    sheet.classList.add('rep-pdf-single-page');

    const cleanup = () => {
      sheet.classList.remove('rep-pdf-single-page');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalText;
      }
    };

    if (typeof html2pdf !== 'undefined') {
      const opt = {
        margin: [4, 4, 4, 4],
        filename: filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          letterRendering: true,
          logging: false
        },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: 'avoid-all' }
      };

      html2pdf().set(opt).from(sheet).save().then(() => {
        cleanup();
        this.showToast('Trading report PDF (1 page) downloaded successfully!', 'success');
      }).catch(err => {
        console.error('html2pdf generation error:', err);
        cleanup();
        this.showToast('Opening native print dialog to save as PDF...', 'info');
        window.print();
      });
    } else {
      cleanup();
      this.showToast('Opening native print dialog to save as PDF...', 'info');
      window.print();
    }
  },

  /**
   * Render Trade Analytics View (Duration & Lot Size analysis)
   */
  renderAnalyticsView() {
    const metrics = this.currentMetrics;
    const duration = metrics?.durationMetrics;
    const lot = metrics?.lotMetrics;
    const hasTrades = this.filteredTrades && this.filteredTrades.length > 0;

    const emptyEl = document.getElementById('analyticsEmptyState');
    const contentEl = document.getElementById('analyticsMainContent');
    const tradesBadge = document.getElementById('analyticsTradesCountBadge');
    const rangeBadge = document.getElementById('analyticsFilteredRangeBadge');

    if (rangeBadge) {
      if (this.dateFilter === 'all') rangeBadge.innerText = 'All Time';
      else if (this.dateFilter === 'last30') rangeBadge.innerText = 'Last 30 Days';
      else if (this.dateFilter === 'custom') rangeBadge.innerText = `${this.customStartDate || '...'} to ${this.customEndDate || '...'}`;
      else rangeBadge.innerText = 'Active Filter';
    }

    if (tradesBadge) {
      tradesBadge.innerText = `${this.filteredTrades ? this.filteredTrades.length : 0} Trades`;
    }

    if (!hasTrades) {
      if (emptyEl) emptyEl.style.display = 'block';
      if (contentEl) contentEl.style.display = 'none';
      return;
    }

    if (emptyEl) emptyEl.style.display = 'none';
    if (contentEl) contentEl.style.display = 'flex';

    // 1. DURATION METRICS
    const avgEl = document.getElementById('durationAvgVal');
    const medianEl = document.getElementById('durationMedianVal');
    const shortestEl = document.getElementById('durationShortestVal');
    const longestEl = document.getElementById('durationLongestVal');

    const winAvgEl = document.getElementById('durationWinAvgVal');
    const lossAvgEl = document.getElementById('durationLossAvgVal');
    const winCountEl = document.getElementById('durationWinCount');
    const lossCountEl = document.getElementById('durationLossCount');
    const ratioBanner = document.getElementById('durationRatioBanner');
    const ratioText = document.getElementById('durationRatioText');

    if (duration && duration.hasData) {
      if (avgEl) avgEl.innerText = TradeAnalytics.formatDuration(duration.avgDurationMs);
      if (medianEl) medianEl.innerText = TradeAnalytics.formatDuration(duration.medianDurationMs);
      if (shortestEl) shortestEl.innerText = TradeAnalytics.formatDuration(duration.shortestMs);
      if (longestEl) longestEl.innerText = TradeAnalytics.formatDuration(duration.longestMs);

      if (winAvgEl) winAvgEl.innerText = TradeAnalytics.formatDuration(duration.avgWinDurationMs);
      if (lossAvgEl) lossAvgEl.innerText = TradeAnalytics.formatDuration(duration.avgLossDurationMs);
      if (winCountEl) winCountEl.innerText = `${duration.winCount} trades`;
      if (lossCountEl) lossCountEl.innerText = `${duration.lossCount} trades`;

      if (ratioText) ratioText.innerText = duration.holdRatioText;
      if (ratioBanner) {
        ratioBanner.className = `hold-ratio-banner ${duration.holdComparisonClass}`;
      }
    } else {
      if (avgEl) avgEl.innerText = '--';
      if (medianEl) medianEl.innerText = '--';
      if (shortestEl) shortestEl.innerText = '--';
      if (longestEl) longestEl.innerText = '--';
      if (winAvgEl) winAvgEl.innerText = '--';
      if (lossAvgEl) lossAvgEl.innerText = '--';
      if (winCountEl) winCountEl.innerText = '0 trades';
      if (lossCountEl) lossCountEl.innerText = '0 trades';
      if (ratioText) ratioText.innerText = 'Not enough data to calculate trade duration.';
      if (ratioBanner) ratioBanner.className = 'hold-ratio-banner neutral';
    }

    // 2. LOT METRICS
    const lotAvgEl = document.getElementById('lotAvgVal');
    const lotMedianEl = document.getElementById('lotMedianVal');
    const lotSmallestEl = document.getElementById('lotSmallestVal');
    const lotLargestEl = document.getElementById('lotLargestVal');
    const lotVolEl = document.getElementById('lotTotalVolumeVal');

    if (lot && lot.hasData) {
      if (lotAvgEl) lotAvgEl.innerText = `${lot.avgLot} lots`;
      if (lotMedianEl) lotMedianEl.innerText = `${lot.medianLot} lots`;
      if (lotSmallestEl) lotSmallestEl.innerText = `${lot.smallestLot} lots`;
      if (lotLargestEl) lotLargestEl.innerText = `${lot.largestLot} lots`;
      if (lotVolEl) lotVolEl.innerText = `${lot.totalVolume.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} lots`;
    } else {
      if (lotAvgEl) lotAvgEl.innerText = '--';
      if (lotMedianEl) lotMedianEl.innerText = '--';
      if (lotSmallestEl) lotSmallestEl.innerText = '--';
      if (lotLargestEl) lotLargestEl.innerText = '--';
      if (lotVolEl) lotVolEl.innerText = '--';
    }

    // Render Charts
    ChartManager.updateAnalyticsCharts(metrics);

    // Render Performance by Position Size Table
    this.renderLotPerformanceTable(lot);

    // Render Pair Win Rate & Till-Date P&L Box
    this.renderPairPerformanceCard(metrics);
  },

  /**
   * Render Pair Win Rate (circular progress ring %) & Till-Date P&L (Net, Profit, Loss)
   */
  renderPairPerformanceCard(metrics) {
    const listEl = document.getElementById('analyticsPairPerfList');
    const badgeEl = document.getElementById('analyticsPairCountBadge');
    const subtitleEl = document.getElementById('analyticsPairPerfSubtitle');
    if (!listEl) return;

    if (subtitleEl) {
      subtitleEl.innerText = this.dateFilter === 'all'
        ? 'Till-date win rate, gross profit, gross loss & net P&L by pair'
        : 'Win rate, gross profit, gross loss & net P&L by pair (filtered range)';
    }

    const rawPairs = (metrics && metrics.symbolProfitSource && Array.isArray(metrics.symbolProfitSource.all))
      ? metrics.symbolProfitSource.all
      : [];

    if (badgeEl) {
      badgeEl.innerText = `${rawPairs.length} Pair${rawPairs.length === 1 ? '' : 's'}`;
    }

    if (rawPairs.length === 0) {
      listEl.innerHTML = `<div class="analytics-pair-empty">No pair performance data available</div>`;
      return;
    }

    const sortMode = this.analyticsPairSort || 'pnl';
    const sortedPairs = [...rawPairs].sort((a, b) => {
      if (sortMode === 'winrate') {
        return (b.winRate - a.winRate) || (b.pnl - a.pnl);
      }
      return (b.pnl - a.pnl) || (b.winRate - a.winRate);
    });

    const escapeHtml = (str) => String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const netLabel = this.dateFilter === 'all' ? 'TILL DATE P&amp;L' : 'NET P&amp;L';

    listEl.innerHTML = sortedPairs.map(p => {
      const safeSymbol = escapeHtml(p.symbol || 'OTHER');
      const winRateNum = Math.max(0, Math.min(100, Number(p.winRate) || 0));
      const winRateLabel = Number.isInteger(winRateNum)
        ? `${winRateNum}%`
        : `${winRateNum.toFixed(1)}%`;

      const ringTone = p.trades === 0
        ? 'is-neutral'
        : (winRateNum >= 50 ? 'is-win' : 'is-loss');
      const rowTone = p.pnl > 0 ? 'is-profit' : (p.pnl < 0 ? 'is-loss' : 'is-neutral');
      const netTone = p.pnl > 0 ? 'profit' : (p.pnl < 0 ? 'loss' : 'neutral');

      const grossProfit = Number.isFinite(p.grossProfit) ? p.grossProfit : (p.pnl > 0 ? p.pnl : 0);
      const grossLoss = Number.isFinite(p.grossLoss) ? p.grossLoss : (p.pnl < 0 ? Math.abs(p.pnl) : 0);

      const netFormatted = TradeAnalytics.formatCurrency(p.pnl, true);
      const profitFormatted = grossProfit > 0
        ? TradeAnalytics.formatCurrency(grossProfit, true)
        : TradeAnalytics.formatCurrency(0, false);
      const lossFormatted = grossLoss > 0
        ? TradeAnalytics.formatCurrency(-grossLoss, true)
        : TradeAnalytics.formatCurrency(0, false);

      const profitClass = grossProfit > 0 ? 'profit' : 'neutral';
      const lossClass = grossLoss > 0 ? 'loss' : 'neutral';

      const beSegment = p.breakEven > 0 ? `<span>· ${p.breakEven}BE</span>` : '';
      const ringRadius = 26;
      const ringCircumference = +(2 * Math.PI * ringRadius).toFixed(3);
      const clampedWinRate = Math.max(0, Math.min(100, Number(winRateNum) || 0));
      const ringOffset = +(ringCircumference * (1 - clampedWinRate / 100)).toFixed(3);

      return `
        <div class="analytics-pair-row ${rowTone}">
          <div class="analytics-pair-row-inner">
            <div
              class="pair-ring-wrapper ${ringTone}"
              role="progressbar"
              aria-label="${safeSymbol} win rate"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow="${clampedWinRate}"
              aria-valuetext="${winRateLabel}"
            >
              <svg class="pair-ring-svg" viewBox="0 0 64 64" width="62" height="62" aria-hidden="true">
                <circle
                  class="pair-ring-track"
                  cx="32"
                  cy="32"
                  r="${ringRadius}"
                ></circle>
                <circle
                  class="pair-ring-progress ${ringTone}"
                  cx="32"
                  cy="32"
                  r="${ringRadius}"
                  stroke-dasharray="${ringCircumference}"
                  stroke-dashoffset="${ringOffset}"
                  style="${clampedWinRate <= 0 ? 'opacity: 0;' : ''}"
                ></circle>
              </svg>
              <div class="pair-ring-center" aria-hidden="true">
                <span class="pair-ring-pct">${winRateLabel}</span>
                <span class="pair-ring-lbl">WIN</span>
              </div>
            </div>

            <div class="analytics-pair-details">
              <div class="analytics-pair-top">
                <div class="analytics-pair-identity">
                  <div class="analytics-pair-symbol-line">
                    <span class="analytics-pair-symbol">${safeSymbol}</span>
                    <span class="analytics-pair-trades-tag">${p.trades} trade${p.trades === 1 ? '' : 's'}</span>
                  </div>
                  <div class="analytics-pair-wl">
                    <span class="wl-win">${p.wins}W</span>
                    <span>·</span>
                    <span class="wl-loss">${p.losses}L</span>
                    ${beSegment}
                  </div>
                </div>
                <div class="analytics-pair-net">
                  <span class="analytics-pair-net-lbl">${netLabel}</span>
                  <span class="analytics-pair-net-val ${netTone}">${netFormatted}</span>
                </div>
              </div>

              <div class="analytics-pair-pl-grid">
                <div class="analytics-pair-stat">
                  <span class="analytics-pair-stat-lbl">PROFIT</span>
                  <span class="analytics-pair-stat-val ${profitClass}">${profitFormatted}</span>
                </div>
                <div class="analytics-pair-stat">
                  <span class="analytics-pair-stat-lbl">LOSS</span>
                  <span class="analytics-pair-stat-val ${lossClass}">${lossFormatted}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  },

  /**
   * Render table of performance grouped by position size
   */
  renderLotPerformanceTable(lotMetrics) {
    const tbody = document.getElementById('lotPerformanceTableBody');
    if (!tbody) return;

    if (!lotMetrics || !lotMetrics.hasData || !lotMetrics.lotBreakdown || lotMetrics.lotBreakdown.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-state-cell" style="text-align: center; color: var(--text-dim); padding: 24px;">No position size data available</td></tr>`;
      return;
    }

    tbody.innerHTML = lotMetrics.lotBreakdown.map(g => {
      const pnlSign = g.netPnL > 0 ? '+' : (g.netPnL < 0 ? '-' : '');
      const pnlClass = g.netPnL > 0 ? 'profit-text' : (g.netPnL < 0 ? 'loss-text' : 'neutral-text');
      const pnlColor = g.netPnL > 0 ? 'var(--profit)' : (g.netPnL < 0 ? 'var(--loss)' : 'var(--neutral)');
      const avgSign = g.avgPnL > 0 ? '+' : (g.avgPnL < 0 ? '-' : '');
      const avgClass = g.avgPnL > 0 ? 'profit-text' : (g.avgPnL < 0 ? 'loss-text' : 'neutral-text');
      const avgColor = g.avgPnL > 0 ? 'var(--profit)' : (g.avgPnL < 0 ? 'var(--loss)' : 'var(--neutral)');
      const winRateColor = g.winRate >= 50 ? 'var(--profit)' : (g.winRate > 0 ? 'var(--loss)' : 'var(--text-dim)');
      const winRateBarColor = g.winRate >= 50 ? 'var(--profit-chart)' : (g.winRate > 0 ? 'var(--loss-chart)' : 'var(--text-dim)');

      const sym = TradeAnalytics.getCurrencySymbol();
      return `
        <tr>
          <td style="font-weight: 700; font-family: var(--font-mono); color: var(--text-main);">${g.lotLabel} lots</td>
          <td><span class="analytics-tag" style="background: var(--bg-lowest); border: 1px solid var(--border-color); padding: 2px 8px; border-radius: 4px; font-weight: 600;">${g.trades}</span></td>
          <td>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-weight: 700; font-family: var(--font-mono); color: ${winRateColor};">${g.winRate}%</span>
              <div style="width: 48px; height: 4px; background: var(--bg-lowest); border-radius: 2px; overflow: hidden;">
                <div style="width: ${Math.min(100, g.winRate)}%; height: 100%; background: ${winRateBarColor};"></div>
              </div>
            </div>
          </td>
          <td class="${pnlClass}" style="font-weight: 800; font-family: var(--font-mono); color: ${pnlColor};">${pnlSign}${sym}${Math.abs(g.netPnL).toFixed(2)}</td>
          <td class="${avgClass}" style="font-weight: 700; font-family: var(--font-mono); color: ${avgColor};">${avgSign}${sym}${Math.abs(g.avgPnL).toFixed(2)}</td>
        </tr>
      `;
    }).join('');
  },

  /**
   * Render Insights View
   */
  renderInsightsView() {
    const m = this.currentMetrics;
    if (!m || m.totalTrades === 0) return;

    // Best symbol
    const bestSymbol = m.symbolBreakdown.length > 0 ? m.symbolBreakdown[0] : null;
    const bestSymEl = document.getElementById('insightBestSymbol');
    if (bestSymEl && bestSymbol) {
      bestSymEl.innerText = `${bestSymbol.symbol} (${TradeAnalytics.formatCurrency(bestSymbol.pnl)})`;
    }

    // Long vs Short Win rate
    const buys = m.typeBreakdown.buy;
    const sells = m.typeBreakdown.sell;
    const buyWinRate = buys.count > 0 ? ((buys.wins / buys.count) * 100).toFixed(1) : 0;
    const sellWinRate = sells.count > 0 ? ((sells.wins / sells.count) * 100).toFixed(1) : 0;

    const longShortEl = document.getElementById('insightLongShort');
    if (longShortEl) {
      longShortEl.innerText = `Long: ${buyWinRate}% | Short: ${sellWinRate}%`;
    }

    // Best Day
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    let bestDayIdx = 1;
    let bestDayPnL = -Infinity;
    for (let i = 0; i < 7; i++) {
      if (m.weekdayMap[i] > bestDayPnL) {
        bestDayPnL = m.weekdayMap[i];
        bestDayIdx = i;
      }
    }
    const bestDayEl = document.getElementById('insightBestDay');
    if (bestDayEl) {
      bestDayEl.innerText = `${dayNames[bestDayIdx]} (${TradeAnalytics.formatCurrency(bestDayPnL)})`;
    }
  },

  /**
   * Update Storage Status in Sidebar
   */
  updateStorageIndicator() {
    this.updateGatewayUserUI();
    const el = document.getElementById('storageStatusText');
    const titleEl = document.getElementById('sidebarStorageTitle');
    const dotEl = document.getElementById('sidebarStorageDot');
    const tradeLabel = this.trades.length ? `${this.trades.length} trade${this.trades.length === 1 ? '' : 's'}` : 'No trades';

    if (typeof CloudSyncManager !== 'undefined') {
      const cState = CloudSyncManager.getState();
      if (cState.isCloudActive) {
        if (titleEl) titleEl.innerText = cState.status === 'offline' ? 'DRIVE OFFLINE CACHE' : 'GOOGLE DRIVE CLOUD';
        const statusTextMap = {
          synced: 'Synced',
          syncing: 'Syncing...',
          offline: 'Offline (queued)',
          auth_expired: 'Reconnect Google',
          migration_pending: 'Migration Pending',
          sync_failed: 'Sync Error',
          conflict: 'Conflict'
        };
        if (el) el.innerText = `${tradeLabel} • ${statusTextMap[cState.status] || 'Cloud'}`;
        if (dotEl) {
          dotEl.className = `status-dot ${cState.status === 'sync_failed' ? 'error' : (cState.status === 'auth_expired' ? 'expired' : cState.status)}`;
        }
        return;
      }
    }

    if (titleEl) titleEl.innerText = 'LOCAL LEDGER ENGINE';
    if (dotEl) dotEl.className = 'status-dot';
    if (el) {
      el.innerText = this.trades.length ? `${this.trades.length} trade${this.trades.length === 1 ? '' : 's'} stored` : 'No trades loaded';
    }
  },

  /**
   * Delete trade by ticket or object identifier and persist changes
   */
  deleteTrade(identifier) {
    const label = typeof identifier === 'object' ? (identifier.ticket || identifier.symbol || 'selected') : identifier;
    this.trades = StorageManager.deleteTrade(identifier);
    this.processTrades();
    this.showToast(`Trade #${label} deleted.`, 'info');
  },

  /**
   * Resolve passed trade object/copy against live StorageManager trades when available
   */
  _resolveLiveTrade(trade) {
    if (!trade) return null;
    if (typeof StorageManager !== 'undefined' && StorageManager.findTradeIndex) {
      const idx = StorageManager.findTradeIndex(trade);
      if (idx !== -1 && Array.isArray(StorageManager.state.trades) && StorageManager.state.trades[idx]) {
        return StorageManager.state.trades[idx];
      }
    }
    return trade;
  },

  /**
   * Open Trade Detail Modal (supports Inspect, Inline Edit & Delete)
   */
  openTradeDetailModal(trade) {
    const modal = document.getElementById('tradeDetailModal');
    const content = document.getElementById('tradeDetailBody');
    if (!modal || !content || !trade) return;

    const liveTrade = this._resolveLiveTrade(trade);
    this._activeModalTrade = liveTrade;
    this._detailEditMode = false;
    this._bindTradeDetailFooterActions();
    this._renderTradeDetailInspect(liveTrade);

    modal.classList.add('active');
  },

  _bindTradeDetailFooterActions() {
    if (this._tradeDetailFooterBound) return;
    this._tradeDetailFooterBound = true;

    const delBtn = document.getElementById('btnDeleteDetailTrade');
    const editBtn = document.getElementById('btnEditDetailTrade');
    const cancelEditBtn = document.getElementById('btnCancelEditDetailTrade');
    const saveEditBtn = document.getElementById('btnSaveDetailTrade');

    if (delBtn) {
      delBtn.addEventListener('click', () => this.deleteActiveModalTrade());
    }
    if (editBtn) {
      editBtn.addEventListener('click', () => this.enterTradeDetailEditMode());
    }
    if (cancelEditBtn) {
      cancelEditBtn.addEventListener('click', () => {
        this._detailEditMode = false;
        if (this._activeModalTrade) {
          this._renderTradeDetailInspect(this._activeModalTrade);
        }
      });
    }
    if (saveEditBtn) {
      saveEditBtn.addEventListener('click', () => this.saveEditedDetailTrade());
    }
  },

  _renderTradeDetailInspect(trade) {
    const content = document.getElementById('tradeDetailBody');
    const titleEl = document.getElementById('tradeDetailModalTitle');
    const delBtn = document.getElementById('btnDeleteDetailTrade');
    const editBtn = document.getElementById('btnEditDetailTrade');
    const cancelEditBtn = document.getElementById('btnCancelEditDetailTrade');
    const saveEditBtn = document.getElementById('btnSaveDetailTrade');
    const closeBtn = document.getElementById('btnCloseDetailModal');
    if (!content || !trade) return;

    if (titleEl) titleEl.innerText = 'EXECUTION INSPECTION REPORT';
    if (delBtn) delBtn.style.display = 'inline-flex';
    if (editBtn) editBtn.style.display = 'inline-flex';
    if (closeBtn) closeBtn.style.display = 'inline-flex';
    if (cancelEditBtn) cancelEditBtn.style.display = 'none';
    if (saveEditBtn) saveEditBtn.style.display = 'none';

    const pnlFormatted = TradeAnalytics.formatCurrency(trade.profit);
    const pnlColor = trade.profit >= 0 ? 'var(--profit)' : 'var(--loss)';
    const safeSym = this.escapeHTML(trade.symbol || '-');
    const safeType = this.escapeHTML((trade.type || 'buy').toLowerCase());
    const safeTicket = this.escapeHTML(trade.ticket || '-');
    const safeReason = this.escapeHTML(trade.closeReason || 'User Closed');

    content.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; padding-bottom: 14px; border-bottom: 1px solid var(--border-light); margin-bottom: 14px;">
        <div>
          <h3 style="font-size: 1.25rem; font-weight: 700; color: var(--text-main);">${safeSym} <span class="type-badge ${safeType}">${safeType.toUpperCase()}</span></h3>
          <p style="font-size: 0.8rem; color: var(--text-dim); font-family: var(--font-mono);">Ticket: #${safeTicket}</p>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 1.5rem; font-weight: 700; color: ${pnlColor};">${pnlFormatted}</div>
          <span style="font-size: 0.75rem; color: var(--text-dim); text-transform: uppercase;">Realized Net P&L</span>
        </div>
      </div>

      <div class="trade-detail-grid">
        <div class="trade-detail-item">
          <span class="trade-detail-label">Position Volume</span>
          <span class="trade-detail-value">${Number(trade.lots || 0)} Lots</span>
        </div>
        <div class="trade-detail-item">
          <span class="trade-detail-label">Close Reason</span>
          <span class="trade-detail-value">${safeReason}</span>
        </div>
        <div class="trade-detail-item">
          <span class="trade-detail-label">Entry Price</span>
          <span class="trade-detail-value">${trade.openPrice || '-'}</span>
        </div>
        <div class="trade-detail-item">
          <span class="trade-detail-label">Exit Price</span>
          <span class="trade-detail-value">${trade.closePrice || '-'}</span>
        </div>
        <div class="trade-detail-item">
          <span class="trade-detail-label">Stop Loss (SL)</span>
          <span class="trade-detail-value">${trade.stopLoss || 'None'}</span>
        </div>
        <div class="trade-detail-item">
          <span class="trade-detail-label">Take Profit (TP)</span>
          <span class="trade-detail-value">${trade.takeProfit || 'None'}</span>
        </div>
        <div class="trade-detail-item" style="grid-column: 1 / -1;">
          <span class="trade-detail-label">Opening Time (UTC)</span>
          <span class="trade-detail-value" style="font-size: 0.85rem;">${trade.openTime ? this.escapeHTML(String(trade.openTime).replace('T', ' ')) : '-'}</span>
        </div>
        <div class="trade-detail-item" style="grid-column: 1 / -1;">
          <span class="trade-detail-label">Closing Time (UTC)</span>
          <span class="trade-detail-value" style="font-size: 0.85rem;">${trade.closeTime ? this.escapeHTML(String(trade.closeTime).replace('T', ' ')) : '-'}</span>
        </div>
      </div>
    `;
  },

  enterTradeDetailEditMode() {
    const trade = this._activeModalTrade;
    const content = document.getElementById('tradeDetailBody');
    const titleEl = document.getElementById('tradeDetailModalTitle');
    const delBtn = document.getElementById('btnDeleteDetailTrade');
    const editBtn = document.getElementById('btnEditDetailTrade');
    const cancelEditBtn = document.getElementById('btnCancelEditDetailTrade');
    const saveEditBtn = document.getElementById('btnSaveDetailTrade');
    const closeBtn = document.getElementById('btnCloseDetailModal');
    if (!trade || !content) return;

    this._detailEditMode = true;
    if (titleEl) titleEl.innerText = 'EDIT TRADE EXECUTION';
    if (delBtn) delBtn.style.display = 'none';
    if (editBtn) editBtn.style.display = 'none';
    if (closeBtn) closeBtn.style.display = 'none';
    if (cancelEditBtn) cancelEditBtn.style.display = 'inline-flex';
    if (saveEditBtn) saveEditBtn.style.display = 'inline-flex';

    const toDateTimeLocal = (iso) => {
      if (!iso) return '';
      const clean = String(iso).replace('Z', '');
      return clean.slice(0, 16);
    };

    const sym = TradeAnalytics.getCurrencySymbol();
    content.innerHTML = `
      <div class="form-grid">
        <div class="form-group">
          <label>Symbol</label>
          <input type="text" class="form-control" id="editDetailSymbol" value="${this.escapeHTML(trade.symbol || '')}">
        </div>
        <div class="form-group">
          <label>Direction</label>
          <select class="form-control" id="editDetailType">
            <option value="buy" ${(trade.type || '').toLowerCase() === 'buy' ? 'selected' : ''}>BUY (Long)</option>
            <option value="sell" ${(trade.type || '').toLowerCase() === 'sell' ? 'selected' : ''}>SELL (Short)</option>
          </select>
        </div>
        <div class="form-group">
          <label>Lot Volume</label>
          <input type="number" step="0.01" class="form-control" id="editDetailLots" value="${Number(trade.lots || 0)}">
        </div>
        <div class="form-group">
          <label>Realized Profit (${sym})</label>
          <input type="number" step="0.01" class="form-control" id="editDetailProfit" value="${Number(trade.profit || 0)}">
        </div>
        <div class="form-group">
          <label>Entry Price</label>
          <input type="number" step="any" class="form-control" id="editDetailOpenPrice" value="${trade.openPrice !== undefined && trade.openPrice !== null ? Number(trade.openPrice) : ''}">
        </div>
        <div class="form-group">
          <label>Exit Price</label>
          <input type="number" step="any" class="form-control" id="editDetailClosePrice" value="${trade.closePrice !== undefined && trade.closePrice !== null ? Number(trade.closePrice) : ''}">
        </div>
        <div class="form-group">
          <label>Stop Loss</label>
          <input type="number" step="any" class="form-control" id="editDetailStopLoss" value="${trade.stopLoss !== undefined && trade.stopLoss !== null ? Number(trade.stopLoss) : ''}">
        </div>
        <div class="form-group">
          <label>Take Profit</label>
          <input type="number" step="any" class="form-control" id="editDetailTakeProfit" value="${trade.takeProfit !== undefined && trade.takeProfit !== null ? Number(trade.takeProfit) : ''}">
        </div>
        <div class="form-group">
          <label>Open Time</label>
          <input type="datetime-local" class="form-control" id="editDetailOpenTime" value="${this.escapeHTML(toDateTimeLocal(trade.openTime))}">
        </div>
        <div class="form-group">
          <label>Close Time</label>
          <input type="datetime-local" class="form-control" id="editDetailCloseTime" value="${this.escapeHTML(toDateTimeLocal(trade.closeTime))}">
        </div>
        <div class="form-group full">
          <label>Close Reason</label>
          <select class="form-control" id="editDetailCloseReason">
            <option value="tp" ${trade.closeReason === 'tp' ? 'selected' : ''}>Take Profit (TP)</option>
            <option value="sl" ${trade.closeReason === 'sl' ? 'selected' : ''}>Stop Loss (SL)</option>
            <option value="user" ${(trade.closeReason || 'user') === 'user' ? 'selected' : ''}>Manual / User Exit</option>
            <option value="so" ${trade.closeReason === 'so' ? 'selected' : ''}>Stop Out (SO)</option>
          </select>
        </div>
      </div>
    `;
  },

  saveEditedDetailTrade() {
    if (!this._activeModalTrade) return;
    const symbolVal = (document.getElementById('editDetailSymbol')?.value || this._activeModalTrade.symbol || 'XAUUSD').toUpperCase().trim();
    const typeVal = document.getElementById('editDetailType')?.value || this._activeModalTrade.type || 'buy';
    const lotsVal = parseFloat(document.getElementById('editDetailLots')?.value);
    const profitVal = parseFloat(document.getElementById('editDetailProfit')?.value);
    const openPriceRaw = document.getElementById('editDetailOpenPrice')?.value;
    const closePriceRaw = document.getElementById('editDetailClosePrice')?.value;
    const slRaw = document.getElementById('editDetailStopLoss')?.value;
    const tpRaw = document.getElementById('editDetailTakeProfit')?.value;
    const openTimeRaw = document.getElementById('editDetailOpenTime')?.value;
    const closeTimeRaw = document.getElementById('editDetailCloseTime')?.value;
    const closeReasonVal = document.getElementById('editDetailCloseReason')?.value || this._activeModalTrade.closeReason || 'user';

    const patch = {
      symbol: symbolVal,
      type: typeVal,
      lots: Number.isFinite(lotsVal) ? lotsVal : this._activeModalTrade.lots,
      profit: Number.isFinite(profitVal) ? profitVal : this._activeModalTrade.profit,
      openPrice: openPriceRaw !== '' ? Number(openPriceRaw) : this._activeModalTrade.openPrice,
      closePrice: closePriceRaw !== '' ? Number(closePriceRaw) : this._activeModalTrade.closePrice,
      stopLoss: slRaw !== '' ? Number(slRaw) : null,
      takeProfit: tpRaw !== '' ? Number(tpRaw) : null,
      openTime: openTimeRaw || this._activeModalTrade.openTime,
      closeTime: closeTimeRaw || this._activeModalTrade.closeTime,
      closeReason: closeReasonVal
    };

    const syncKey = StorageManager.getTradeSyncKey(this._activeModalTrade);
    this.trades = StorageManager.updateTrade(this._activeModalTrade, patch);
    this.processTrades();

    const updatedTrade = this._resolveLiveTrade({ syncId: syncKey });
    this._activeModalTrade = updatedTrade || this._activeModalTrade;
    this._detailEditMode = false;
    this._renderTradeDetailInspect(this._activeModalTrade);

    // Refresh Day Drilldown Modal if open in background
    const dayTradesModal = document.getElementById('dayTradesModal');
    if (dayTradesModal && dayTradesModal.classList.contains('active') && this._activeDayKey) {
      const updatedDayData = this.currentMetrics?.dailyMap?.[this._activeDayKey];
      if (updatedDayData) {
        this.openDayTradesModal(this._activeDayKey, updatedDayData);
      } else {
        dayTradesModal.classList.remove('active');
      }
    }

    this.showToast('Trade execution updated!', 'success');
  },

  deleteActiveModalTrade() {
    if (!this._activeModalTrade) return;
    const target = this._activeModalTrade;
    const label = target.ticket && target.ticket !== 'Not provided' ? `#${target.ticket}` : target.symbol;
    if (!confirm(`Delete trade ${label} (${target.symbol})? This deletion will also sync to Google Drive if connected.`)) {
      return;
    }

    this.trades = StorageManager.deleteTrade(target);
    this._activeModalTrade = null;
    const modal = document.getElementById('tradeDetailModal');
    if (modal) modal.classList.remove('active');

    this.processTrades();

    const dayTradesModal = document.getElementById('dayTradesModal');
    if (dayTradesModal && dayTradesModal.classList.contains('active') && this._activeDayKey) {
      const updatedDayData = this.currentMetrics?.dailyMap?.[this._activeDayKey];
      if (updatedDayData && updatedDayData.tradeList.length > 0) {
        this.openDayTradesModal(this._activeDayKey, updatedDayData);
      } else {
        dayTradesModal.classList.remove('active');
      }
    }

    this.showToast(`Trade ${label} deleted.`, 'info');
  },

  /**
   * Open Day Trades Modal when clicking a calendar cell
   */
  openDayTradesModal(dateKey, dayData) {
    this._activeDayKey = dateKey;
    this._activeDayData = dayData;
    const modal = document.getElementById('dayTradesModal');
    const title = document.getElementById('dayTradesModalTitle');
    const body = document.getElementById('dayTradesModalBody');
    if (!modal || !body) return;

    const pnlFormatted = TradeAnalytics.formatCurrency(dayData.pnl);
    title.innerText = `Trades on ${dateKey} (${pnlFormatted})`;

    const totalTrades = dayData.tradeList.length;
    const profitableCount = dayData.tradeList.filter(t => t.profit > 0).length;
    const losingCount = dayData.tradeList.filter(t => t.profit < 0).length;
    const netPnLClass = dayData.pnl > 0 ? 'profit' : (dayData.pnl < 0 ? 'loss' : 'neutral');

    const calMgr = (typeof CalendarManager !== 'undefined') ? CalendarManager : null;
    const startingCap = calMgr ? calMgr.resolveStartingCapital() : TradeAnalytics.getStartingCapital();
    const dailyPct = calMgr
      ? calMgr.computeDailyReturnPercent(dayData.pnl, startingCap)
      : ((startingCap && startingCap > 0) ? ((Number(dayData.pnl) || 0) / startingCap) * 100 : null);
    const pctText = calMgr
      ? calMgr.formatPercent(dailyPct)
      : (dailyPct === null ? 'N/A' : `${dailyPct > 0 ? '+' : (dailyPct < 0 ? '-' : '')}${Math.abs(dailyPct).toFixed(2)}%`);
    const dateDisplay = calMgr ? calMgr.formatDateDisplay(dateKey) : dateKey;
    const capMeta = (startingCap && startingCap > 0)
      ? `Capital Base: <strong>${TradeAnalytics.formatCurrency(startingCap, false)}</strong>`
      : 'Starting Capital unset (set balance for exact %)';

    let cardsHtml = dayData.tradeList.map((t, idx) => {
      const timeOnly = (t.closeTime || t.openTime || '').slice(11, 16);
      const tradePnlFormatted = TradeAnalytics.formatCurrency(t.profit);
      const tradePct = (startingCap && startingCap > 0)
        ? (calMgr ? calMgr.computeDailyReturnPercent(t.profit, startingCap) : ((Number(t.profit) || 0) / startingCap) * 100)
        : null;
      const tradePctText = tradePct !== null
        ? (calMgr ? calMgr.formatPercent(tradePct) : `${tradePct > 0 ? '+' : (tradePct < 0 ? '-' : '')}${Math.abs(tradePct).toFixed(2)}%`)
        : '';
      const tradePnlClass = t.profit > 0 ? 'profit' : (t.profit < 0 ? 'loss' : 'neutral');
      const safeTrade = JSON.stringify(t).replace(/"/g, '&quot;');
      const typeLabel = (t.type || 'BUY').toUpperCase();
      const typeClass = (t.type || 'buy').toLowerCase();

      return `
        <div class="day-trade-card" onclick="App.openTradeDetailModal(${safeTrade})">
          <div class="day-trade-card-top">
            <span class="day-trade-time">${timeOnly ? timeOnly + ' UTC' : 'Trade #' + (idx + 1)}</span>
            <span class="type-badge ${typeClass}">${typeLabel}</span>
          </div>
          <div class="day-trade-card-mid">
            <div class="day-trade-symbol">${t.symbol}</div>
            <div class="day-trade-lots">${t.lots} Lot${t.lots === 1 ? '' : 's'}</div>
          </div>
          <div class="day-trade-card-bottom">
            <span class="day-trade-pnl-label">Net P&L${tradePctText ? ' (%)' : ''}</span>
            <span class="day-trade-pnl ${tradePnlClass}">${tradePnlFormatted}${tradePctText ? ` <small style="opacity:0.85;">(${tradePctText})</small>` : ''}</span>
          </div>
        </div>
      `;
    }).join('');

    body.innerHTML = `
      <div class="day-trades-modal-date-bar">
        <span>Session Date: <strong>${this.escapeHTML(dateDisplay)}</strong> (${this.escapeHTML(dateKey)})</span>
        <span>${capMeta}</span>
      </div>
      <div class="day-trades-summary-grid">
        <div class="day-summary-card">
          <div class="day-summary-label">Total Trades</div>
          <div class="day-summary-value">${totalTrades}</div>
        </div>
        <div class="day-summary-card">
          <div class="day-summary-label">Profitable</div>
          <div class="day-summary-value profit">${profitableCount}</div>
        </div>
        <div class="day-summary-card">
          <div class="day-summary-label">Losing</div>
          <div class="day-summary-value loss">${losingCount}</div>
        </div>
        <div class="day-summary-card">
          <div class="day-summary-label">Net P&L</div>
          <div class="day-summary-value ${netPnLClass}">${pnlFormatted}</div>
        </div>
        <div class="day-summary-card">
          <div class="day-summary-label">Daily P&amp;L %</div>
          <div class="day-summary-value ${dailyPct === null ? 'neutral' : netPnLClass}">${pctText}</div>
        </div>
      </div>
      <div class="day-trades-scroll-container">
        <div class="day-trades-card-grid">
          ${cardsHtml}
        </div>
      </div>
    `;

    modal.classList.add('active');
  },

  /**
   * Currency Switcher Management ($ / ₹)
   */
  initCurrency() {
    const savedCurrency = (typeof StorageManager !== 'undefined' && StorageManager.getCurrency)
      ? StorageManager.getCurrency()
      : ((typeof localStorage !== 'undefined' && localStorage.getItem('tradefourge_currency')) || 'USD');
    TradeAnalytics.setCurrency(savedCurrency, { silentSync: true, suppressEvent: true });
    this.updateCurrencyUI(savedCurrency);
  },

  setCurrency(curr) {
    const sym = TradeAnalytics.setCurrency(curr);
    this.updateCurrencyUI(curr);

    // Re-render all components with the new currency
    this.updateKPICards();
    this.renderRecentTradesTable();
    this.renderProfitSource();
    this.renderExitBreakdown();
    this.renderTradeLogTable();
    this.renderReportsView();
    this.renderAnalyticsView();
    this.renderInsightsView();

    if (typeof ChartManager !== 'undefined' && this.currentMetrics) {
      ChartManager.updateDashboardCharts(this.currentMetrics);
      ChartManager.updateAnalyticsCharts(this.currentMetrics);
      this.renderWeeklyPerformance();
      this.renderPnLPerformance();
    }
    if (typeof CalendarManager !== 'undefined') {
      CalendarManager.update(this.currentMetrics);
    }

    // If day trades modal is open, re-render it with new currency
    const dayTradesModal = document.getElementById('dayTradesModal');
    if (dayTradesModal && dayTradesModal.classList.contains('active') && this._activeDayKey && this._activeDayData) {
      this.openDayTradesModal(this._activeDayKey, this._activeDayData);
    }

    this.showToast(`Currency updated to ${curr === 'INR' ? 'INR (₹)' : 'USD ($)'}`, 'info');
  },

  updateCurrencyUI(curr) {
    const toggle = document.getElementById('currencySliderToggle');
    const btnUSD = document.getElementById('btnCurrUSD');
    const btnINR = document.getElementById('btnCurrINR');
    const sym = curr === 'INR' ? '₹' : '$';

    if (toggle) {
      toggle.setAttribute('data-currency', curr);
    }
    if (btnUSD) {
      btnUSD.classList.toggle('active', curr === 'USD');
    }
    if (btnINR) {
      btnINR.classList.toggle('active', curr === 'INR');
    }

    // Update all static currency symbol labels across all views/tables
    document.querySelectorAll('.currency-sym').forEach(el => {
      el.textContent = sym;
    });

    // Update inline currency prefix in Net Return card if present
    const inlinePrefix = document.getElementById('kpiInlineCurrencyPrefix');
    if (inlinePrefix) {
      inlinePrefix.innerText = sym;
    }
  },

  /**
   * Show inline capital input inside Net Return card
   */
  showInlineCapitalInput() {
    const netReturnDisplay = document.getElementById('kpiNetReturnDisplay');
    const capitalInlineForm = document.getElementById('kpiCapitalInlineForm');
    const inlineInput = document.getElementById('kpiInlineCapitalInput');
    const editCapitalBtn = document.getElementById('btnEditCapital');

    if (netReturnDisplay) netReturnDisplay.style.display = 'none';
    if (capitalInlineForm) capitalInlineForm.style.display = 'flex';
    if (editCapitalBtn) editCapitalBtn.innerText = 'Calculate';

    if (inlineInput) {
      const curCap = TradeAnalytics.getStartingCapital();
      if (curCap) inlineInput.value = curCap;
      setTimeout(() => {
        inlineInput.focus();
        inlineInput.select();
      }, 30);
    }
  },

  /**
   * Apply starting capital directly from the Net Return card input
   */
  applyInlineStartingCapital() {
    const input = document.getElementById('kpiInlineCapitalInput');
    const rawVal = input ? input.value.trim() : '';
    const num = (rawVal === '' || isNaN(Number(rawVal)) || Number(rawVal) <= 0) ? null : Number(rawVal);
    const saved = TradeAnalytics.setStartingCapital(num);

    this.processTrades();

    if (saved !== null) {
      this.showToast(`Starting balance set to ${TradeAnalytics.formatCurrency(saved, false)} — calculations updated`, 'success');
    } else {
      this.showToast('Starting balance cleared', 'info');
    }
  },

  /**
   * Starting Capital Modal Management
   */
  openStartingCapitalModal() {
    const modal = document.getElementById('startingCapitalModal');
    const input = document.getElementById('startingCapitalInput');
    const headerSym = document.getElementById('capitalModalHeaderSym');
    const prefixSym = document.getElementById('capitalInputCurrencyPrefix');
    const currentDisp = document.getElementById('capitalCurrentDisplay');
    const sym = TradeAnalytics.getCurrencySymbol();

    if (headerSym) headerSym.innerText = sym;
    if (prefixSym) prefixSym.innerText = sym;

    const currentCapital = TradeAnalytics.getStartingCapital();
    if (currentDisp) {
      currentDisp.innerText = currentCapital ? `Current: ${TradeAnalytics.formatCurrency(currentCapital, false)}` : 'Not set';
    }
    if (input) {
      input.value = currentCapital !== null ? currentCapital : '';
    }
    if (modal) {
      modal.classList.add('active');
      setTimeout(() => {
        if (input) {
          input.focus();
          input.select();
        }
      }, 50);
    }
  },

  closeStartingCapitalModal() {
    const modal = document.getElementById('startingCapitalModal');
    if (modal) {
      modal.classList.remove('active');
    }
  },

  saveStartingCapital() {
    const input = document.getElementById('startingCapitalInput');
    const rawVal = input ? input.value.trim() : '';
    const num = (rawVal === '' || isNaN(Number(rawVal)) || Number(rawVal) <= 0) ? null : Number(rawVal);
    const saved = TradeAnalytics.setStartingCapital(num);

    this.closeStartingCapitalModal();
    this.processTrades();

    if (saved !== null) {
      this.showToast(`Starting capital updated to ${TradeAnalytics.formatCurrency(saved, false)}`, 'success');
    } else {
      this.showToast('Starting capital cleared', 'info');
    }
  },

  resetStartingCapital() {
    TradeAnalytics.setStartingCapital(null);
    const input = document.getElementById('startingCapitalInput');
    if (input) input.value = '';

    this.closeStartingCapitalModal();
    this.processTrades();
    this.showToast('Starting capital reset', 'info');
  },

  /**
   * Switch Navigation View
   */
  switchView(viewName) {
    this.activeView = viewName;

    if (typeof CalendarManager !== 'undefined' && typeof CalendarManager.hideTooltip === 'function') {
      CalendarManager.hideTooltip();
    }

    if (typeof document !== 'undefined' && this.isMobileViewport()) {
      const contentScroll = document.querySelector('.content-scroll');
      if (contentScroll) contentScroll.scrollTop = 0;
    }

    try {
      if (window.location.hash !== `#${viewName}`) {
        history.replaceState(null, '', `#${viewName}`);
      }
    } catch (e) {}

    // Update sidebar nav buttons & mobile bottom nav buttons
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(el => {
      const v = el.getAttribute('data-view');
      const isMatch = v === viewName || 
        (viewName === 'journal' && v === 'analytics') || 
        (viewName === 'analytics' && v === 'journal');
      el.classList.toggle('active', isMatch);
    });

    // Update view sections
    document.querySelectorAll('.view-section').forEach(el => {
      const isMatch = el.id === `view-${viewName}` || 
        (viewName === 'journal' && el.id === 'view-analytics') || 
        (viewName === 'analytics' && el.id === 'view-journal');
      el.classList.toggle('active', isMatch);
    });

    // Update Header title
    const titleMap = {
      dashboard: 'Dashboard',
      analytics: 'Analytics Workstation',
      journal: 'Analytics Workstation',
      tradelog: 'Trade Log',
      reports: 'Trading Journal Report',
      settings: 'Terminal Settings'
    };
    const titleEl = document.getElementById('pageTitle');
    if (titleEl) titleEl.innerText = titleMap[viewName] || 'Dashboard';

    // If switching to reports, re-render charts to fit container
    if (viewName === 'reports') {
      this.renderReportsView();
    }

    // If switching to analytics, re-render charts to fit container
    if (viewName === 'analytics' || viewName === 'journal') {
      this.renderAnalyticsView();
    }

    // If switching to settings, refresh Theme Selector & Cloud Sync UI and auto-fetch cloud backups if signed in
    if (viewName === 'settings') {
      if (typeof ThemeManager !== 'undefined') {
        ThemeManager.updateSelectorUI();
      }
      this.updateCloudSyncUI();
      if (typeof CloudSyncManager !== 'undefined') {
        const st = CloudSyncManager.getState();
        if (st.isCloudActive && st.auth.hasValidToken && st.status !== 'migration_pending') {
          this.refreshCloudBackupsList();
        }
      }
    }
  },

  /**
   * Display modern toast notification
   */
  showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer') || document.body;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span style="font-size: 1.1rem;">${type === 'success' ? '✓' : '⚠'}</span>
      <span>${message}</span>
    `;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  },

  openUploadModal() {
    const uploadModal = typeof document !== 'undefined' ? document.getElementById('uploadModal') : null;
    if (uploadModal) uploadModal.classList.add('active');
  },

  openAddTradeModal() {
    const addTradeModal = typeof document !== 'undefined' ? document.getElementById('addTradeModal') : null;
    if (addTradeModal) addTradeModal.classList.add('active');
  },

  SIDEBAR_STORAGE_KEY: 'tradefourge_sidebar_collapsed',
  _sidebarResizeTimer: null,
  _sidebarTooltipsBound: false,
  _mobileViewportBound: false,

  isMobileViewport() {
    return typeof window !== 'undefined' && window.innerWidth <= 767;
  },

  _getSidebarTooltipEl() {
    if (typeof document === 'undefined') return null;
    let tip = document.getElementById('sidebarRailTooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'sidebarRailTooltip';
      tip.className = 'sidebar-rail-tooltip';
      tip.setAttribute('role', 'tooltip');
      tip.setAttribute('aria-hidden', 'true');
      document.body.appendChild(tip);
    }
    return tip;
  },

  _showSidebarTooltip(targetEl) {
    if (!targetEl || this.isMobileViewport()) return;
    if (typeof document === 'undefined' || !document.body.classList.contains('sidebar-collapsed')) return;
    const label = targetEl.getAttribute('data-tooltip');
    if (!label) return;
    const tip = this._getSidebarTooltipEl();
    if (!tip) return;
    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const sbEl = document.getElementById('sidebar');
    const sbRect = sbEl ? sbEl.getBoundingClientRect() : null;
    const anchorRight = sbRect && sbRect.right > rect.right ? sbRect.right : rect.right;

    tip.textContent = label;
    const midY = Math.max(20, Math.min((window.innerHeight || 900) - 20, Math.round(rect.top + rect.height / 2)));
    tip.style.left = `${Math.round(anchorRight + 10)}px`;
    tip.style.top = `${midY}px`;
    tip.setAttribute('aria-hidden', 'false');
    tip.classList.add('visible');
  },

  _hideSidebarTooltip() {
    if (typeof document === 'undefined') return;
    const tip = document.getElementById('sidebarRailTooltip');
    if (tip) {
      tip.classList.remove('visible');
      tip.setAttribute('aria-hidden', 'true');
    }
  },

  _syncSidebarToggleAria() {
    const toggleBtn = document.getElementById('sidebarToggleBtn');
    if (!toggleBtn || typeof document === 'undefined') return;
    if (this.isMobileViewport()) {
      const mobileOpen = document.body.classList.contains('sidebar-mobile-open');
      toggleBtn.setAttribute('aria-expanded', mobileOpen ? 'true' : 'false');
    } else {
      const desktopCollapsed = document.body.classList.contains('sidebar-collapsed');
      toggleBtn.setAttribute('aria-expanded', desktopCollapsed ? 'false' : 'true');
    }
  },

  setSidebarCollapsed(collapsed, options = {}) {
    const { persist = true, emitResize = true } = options;
    const isCollapsed = Boolean(collapsed);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('sidebar-collapsed', isCollapsed);
    }
    this._syncSidebarToggleAria();
    this._hideSidebarTooltip();

    if (persist && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(this.SIDEBAR_STORAGE_KEY, isCollapsed ? 'true' : 'false');
      } catch (e) {}
    }

    if (emitResize && typeof window !== 'undefined') {
      clearTimeout(this._sidebarResizeTimer);
      this._sidebarResizeTimer = setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
        if (this.activeView === 'reports' && this.currentMetrics && typeof ChartManager !== 'undefined') {
          this.renderReportsView();
        } else if ((this.activeView === 'analytics' || this.activeView === 'journal') && this.currentMetrics) {
          this.renderAnalyticsView();
        }
      }, 240);
    }
  },

  toggleSidebar() {
    if (this.isMobileViewport()) {
      const nextOpen = !document.body.classList.contains('sidebar-mobile-open');
      document.body.classList.toggle('sidebar-mobile-open', nextOpen);
      this._syncSidebarToggleAria();
      this._hideSidebarTooltip();
      return;
    }
    const isCurrentlyCollapsed = document.body.classList.contains('sidebar-collapsed');
    this.setSidebarCollapsed(!isCurrentlyCollapsed, { persist: true, emitResize: true });
  },

  initSidebarState() {
    let savedCollapsed = false;
    try {
      savedCollapsed = localStorage.getItem(this.SIDEBAR_STORAGE_KEY) === 'true';
    } catch (e) {}
    this.setSidebarCollapsed(savedCollapsed, { persist: false, emitResize: false });

    if (!this._sidebarTooltipsBound && typeof document !== 'undefined') {
      this._sidebarTooltipsBound = true;
      document.querySelectorAll('#sidebar .nav-item[data-tooltip]').forEach((item) => {
        item.addEventListener('mouseenter', () => this._showSidebarTooltip(item));
        item.addEventListener('mouseleave', () => this._hideSidebarTooltip());
        item.addEventListener('focusin', () => this._showSidebarTooltip(item));
        item.addEventListener('focusout', () => this._hideSidebarTooltip());
      });

      const navScroll = document.querySelector('#sidebar .sidebar-nav');
      if (navScroll) {
        navScroll.addEventListener('scroll', () => this._hideSidebarTooltip(), { passive: true });
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', () => {
          this._hideSidebarTooltip();
          if (!this.isMobileViewport() && document.body.classList.contains('sidebar-mobile-open')) {
            document.body.classList.remove('sidebar-mobile-open');
          }
          this._syncSidebarToggleAria();
        });
      }
    }
  },

  initMobileViewportHandling() {
    if (this._mobileViewportBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this._mobileViewportBound = true;

    const isTextInputEl = (el) => {
      if (!el || !el.tagName) return false;
      const tag = el.tagName.toUpperCase();
      if (tag === 'TEXTAREA') return true;
      if (el.isContentEditable || (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true')) {
        return true;
      }
      if (tag === 'INPUT') {
        const type = String(el.type || 'text').toLowerCase();
        return ['text', 'search', 'email', 'number', 'password', 'url', 'tel'].includes(type);
      }
      return false;
    };

    let blurTimer = null;
    const syncViewportState = () => {
      const vv = window.visualViewport;
      const vvHeight = vv && Number(vv.height) > 0 ? vv.height : window.innerHeight;
      if (vvHeight && document.documentElement && document.documentElement.style && typeof document.documentElement.style.setProperty === 'function') {
        document.documentElement.style.setProperty('--mobile-vv-height', `${Math.round(vvHeight)}px`);
      }

      if (!this.isMobileViewport()) {
        document.body.classList.remove('mobile-keyboard-open');
        return;
      }

      const activeEl = document.activeElement;
      const isInputFocused = isTextInputEl(activeEl);
      const isViewportShrunk = Boolean(vv && window.innerHeight > 0 && vv.height < window.innerHeight * 0.78);
      document.body.classList.toggle('mobile-keyboard-open', Boolean(isInputFocused || isViewportShrunk));
    };

    document.addEventListener('focusin', (e) => {
      if (!this.isMobileViewport()) return;
      if (isTextInputEl(e.target)) {
        clearTimeout(blurTimer);
        document.body.classList.add('mobile-keyboard-open');
      }
    });

    document.addEventListener('focusout', () => {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(syncViewportState, 120);
    });

    window.addEventListener('resize', syncViewportState);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', syncViewportState);
    }
    syncViewportState();
  },

  /**
   * Bind DOM Event Listeners
   */
  bindEvents() {
    // YouTube-style collapsible navigation: stationary hamburger toggle & mobile drawer
    const sidebarBackdrop = document.getElementById('sidebarBackdrop');
    const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
    const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');
    const headerBrandLogo = document.getElementById('headerBrandLogo');
    const sidebarEl = document.getElementById('sidebar');

    const closeMobileSidebar = () => {
      document.body.classList.remove('sidebar-mobile-open');
      this._syncSidebarToggleAria();
    };

    if (sidebarToggleBtn) {
      sidebarToggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.toggleSidebar();
      });
    }

    if (headerBrandLogo) {
      const goDashboardHome = () => {
        this.switchView('dashboard');
        if (this.isMobileViewport()) closeMobileSidebar();
      };
      headerBrandLogo.addEventListener('click', (e) => {
        e.preventDefault();
        goDashboardHome();
      });
      headerBrandLogo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          goDashboardHome();
        }
      });
    }

    if (sidebarCloseBtn) {
      sidebarCloseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closeMobileSidebar();
      });
    }

    if (sidebarBackdrop) {
      sidebarBackdrop.addEventListener('click', (e) => {
        e.preventDefault();
        closeMobileSidebar();
      });
    }

    // Tapping sidebar itself must NOT close it
    if (sidebarEl) {
      sidebarEl.addEventListener('click', (e) => {
        e.stopPropagation();
      });
    }

    // Navigation items (Sidebar + Mobile Bottom Nav): preserve desktop collapsed state on navigate
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(item => {
      item.addEventListener('click', (e) => {
        this._hideSidebarTooltip();
        const view = item.getAttribute('data-view');
        if (view) this.switchView(view);
        if (this.isMobileViewport()) {
          closeMobileSidebar();
        }
      });

      if (item.classList.contains('nav-item')) {
        item.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            item.click();
          }
        });
      }
    });

    // Handle URL hash changes & deep linking
    window.addEventListener('hashchange', () => {
      const hash = (window.location.hash || '').replace('#', '');
      if (hash && document.querySelector(`.nav-item[data-view="${hash}"], .mobile-nav-item[data-view="${hash}"]`)) {
        this.switchView(hash);
      }
    });
    if (window.location.hash) {
      const initialHash = window.location.hash.replace('#', '');
      if (initialHash && document.querySelector(`.nav-item[data-view="${initialHash}"], .mobile-nav-item[data-view="${initialHash}"]`)) {
        setTimeout(() => this.switchView(initialHash), 100);
      }
    }

    // Main Chart Cumulative / Daily / Weekly / Monthly toggles
    const tabCum = document.getElementById('tabCumPnL');
    const tabDaily = document.getElementById('tabDailyPnL');
    const tabWeekly = document.getElementById('tabWeeklyPnL');
    const tabMonthly = document.getElementById('tabMonthlyPnL');

    const updateChartTabState = (activeBtn) => {
      [tabCum, tabDaily, tabWeekly, tabMonthly].forEach(btn => {
        if (btn) btn.classList.remove('active');
      });
      if (activeBtn) activeBtn.classList.add('active');
    };

    if (tabCum) {
      tabCum.addEventListener('click', () => {
        updateChartTabState(tabCum);
        ChartManager.currentPnLView = 'cumulative';
        ChartManager.renderMainPnLChart(this.currentMetrics);
      });
    }

    if (tabDaily) {
      tabDaily.addEventListener('click', () => {
        updateChartTabState(tabDaily);
        ChartManager.currentPnLView = 'daily';
        ChartManager.renderMainPnLChart(this.currentMetrics);
      });
    }

    if (tabWeekly) {
      tabWeekly.addEventListener('click', () => {
        updateChartTabState(tabWeekly);
        ChartManager.currentPnLView = 'weekly';
        ChartManager.renderMainPnLChart(this.currentMetrics);
      });
    }

    if (tabMonthly) {
      tabMonthly.addEventListener('click', () => {
        updateChartTabState(tabMonthly);
        ChartManager.currentPnLView = 'monthly';
        ChartManager.renderMainPnLChart(this.currentMetrics);
      });
    }

    // Weekly Performance card controls initialization
    this.initWeeklyPerformance();

    // P&L Performance card controls initialization (Bottommost section)
    this.initPnLPerformance();

    // Starting Capital triggers & actions (Inline card input + Modal)
    const btnEditCap = document.getElementById('btnEditCapital');
    if (btnEditCap) {
      btnEditCap.addEventListener('click', (e) => {
        e.stopPropagation();
        const capitalInlineForm = document.getElementById('kpiCapitalInlineForm');
        if (capitalInlineForm && capitalInlineForm.style.display !== 'none') {
          this.applyInlineStartingCapital();
        } else {
          this.showInlineCapitalInput();
        }
      });
    }

    const btnInlineCalc = document.getElementById('btnInlineCalculateCapital');
    if (btnInlineCalc) {
      btnInlineCalc.addEventListener('click', (e) => {
        e.stopPropagation();
        this.applyInlineStartingCapital();
      });
    }

    const inlineCapInput = document.getElementById('kpiInlineCapitalInput');
    if (inlineCapInput) {
      inlineCapInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.applyInlineStartingCapital();
        }
      });
    }

    const netReturnCard = document.getElementById('kpiNetReturnCard');
    if (netReturnCard) {
      netReturnCard.addEventListener('click', (e) => {
        if (e.target.closest('.set-capital-prompt')) {
          e.stopPropagation();
          this.showInlineCapitalInput();
        }
      });
    }

    const saveCapBtn = document.getElementById('btnSaveCapital');
    if (saveCapBtn) {
      saveCapBtn.addEventListener('click', () => this.saveStartingCapital());
    }

    const resetCapBtn = document.getElementById('btnResetCapital');
    if (resetCapBtn) {
      resetCapBtn.addEventListener('click', () => this.resetStartingCapital());
    }

    const cancelCapBtn = document.getElementById('btnCancelCapital');
    if (cancelCapBtn) {
      cancelCapBtn.addEventListener('click', () => this.closeStartingCapitalModal());
    }

    const closeCapModalBtn = document.getElementById('closeCapitalModalBtn');
    if (closeCapModalBtn) {
      closeCapModalBtn.addEventListener('click', () => this.closeStartingCapitalModal());
    }

    const capInput = document.getElementById('startingCapitalInput');
    if (capInput) {
      capInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.saveStartingCapital();
        } else if (e.key === 'Escape') {
          this.closeStartingCapitalModal();
        }
      });
    }

    const capModal = document.getElementById('startingCapitalModal');
    if (capModal) {
      capModal.addEventListener('click', (e) => {
        if (e.target === capModal) {
          this.closeStartingCapitalModal();
        }
      });
    }

    // Analytics Lot Size Chart tabs (P&L vs Trades)
    const tabLotPnL = document.getElementById('tabLotPnL');
    const tabLotTrades = document.getElementById('tabLotTrades');
    if (tabLotPnL && tabLotTrades) {
      tabLotPnL.addEventListener('click', () => {
        tabLotPnL.classList.add('active');
        tabLotTrades.classList.remove('active');
        ChartManager.renderLotSizeChart(this.currentMetrics?.lotMetrics, 'pnl');
      });
      tabLotTrades.addEventListener('click', () => {
        tabLotTrades.classList.add('active');
        tabLotPnL.classList.remove('active');
        ChartManager.renderLotSizeChart(this.currentMetrics?.lotMetrics, 'trades');
      });
    }

    // Analytics Pair Win Rate & Till-Date P&L sort tabs (Net P&L vs Win %)
    const tabPairSortPnL = document.getElementById('tabPairSortPnL');
    const tabPairSortWinRate = document.getElementById('tabPairSortWinRate');
    if (tabPairSortPnL && tabPairSortWinRate) {
      tabPairSortPnL.addEventListener('click', () => {
        this.analyticsPairSort = 'pnl';
        tabPairSortPnL.classList.add('active');
        tabPairSortWinRate.classList.remove('active');
        this.renderPairPerformanceCard(this.currentMetrics);
      });
      tabPairSortWinRate.addEventListener('click', () => {
        this.analyticsPairSort = 'winrate';
        tabPairSortWinRate.classList.add('active');
        tabPairSortPnL.classList.remove('active');
        this.renderPairPerformanceCard(this.currentMetrics);
      });
    }

    // Note: Calendar Navigation buttons (calPrevBtn, calNextBtn, calThisMonthBtn)
    // are attached exclusively in CalendarManager.attachHeaderListeners() to prevent double-stepping.

    // Dynamic Currency Switcher Slider ($ / ₹)
    const btnUSD = document.getElementById('btnCurrUSD');
    const btnINR = document.getElementById('btnCurrINR');
    if (btnUSD) {
      btnUSD.addEventListener('click', () => this.setCurrency('USD'));
    }
    if (btnINR) {
      btnINR.addEventListener('click', () => this.setCurrency('INR'));
    }

    // CSV Upload modal trigger (Sidebar + Profile dropdown + Settings/Empty states)
    const uploadBtnSidebar = document.getElementById('btnSidebarUploadCSV');
    const fileInput = document.getElementById('csvFileInput');
    const dropzone = document.getElementById('csvDropzone');

    if (uploadBtnSidebar) uploadBtnSidebar.addEventListener('click', () => this.openUploadModal());

    // Close Modals
    // Universal Modal Close Handlers (Buttons, Backdrop Click, and ESC key)
    document.querySelectorAll('.modal-close-btn, .modal-cancel-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
      });
    });

    // Close modal when clicking outside modal card (on backdrop)
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.remove('active');
        }
      });
    });

    // Close active modal, mobile sidebar drawer, or custom date popover on Escape key press
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
        if (document.body && document.body.classList.contains('sidebar-mobile-open')) {
          closeMobileSidebar();
        }
        const customPop = document.getElementById('customDatePopover');
        if (customPop && customPop.style.display !== 'none') {
          customPop.style.display = 'none';
          this.customRangeSelectionStep = 0;
          if (this.dateFilter !== 'custom') {
            const ds = document.getElementById('headerDateRangeSelect');
            const mds = document.getElementById('mobileDateRangeSelect');
            if (ds) ds.value = this.dateFilter;
            if (mds) mds.value = this.dateFilter;
          }
        }
      }
    });

    // File Input & Dropzone handling (Opens preview popup)
    if (dropzone && fileInput) {
      dropzone.addEventListener('click', () => fileInput.click());

      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });

      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('dragover');
      });

      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          this.previewCSVFile(e.dataTransfer.files[0]);
        }
      });

      fileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) {
          this.previewCSVFile(e.target.files[0]);
          fileInput.value = ''; // Reset so same file can be re-selected if needed
        }
      });
    }

    // CSV Upload Preview Modal Actions
    const btnConfirmCsv = document.getElementById('btnConfirmCsvImport');
    if (btnConfirmCsv) {
      btnConfirmCsv.addEventListener('click', () => this.confirmCSVImport());
    }

    const btnCancelCsv = document.getElementById('btnCancelCsvPreview');
    if (btnCancelCsv) {
      btnCancelCsv.addEventListener('click', () => this.closeCSVPreviewModal());
    }

    const closeCsvPreviewBtn = document.getElementById('closeCsvPreviewModalBtn');
    if (closeCsvPreviewBtn) {
      closeCsvPreviewBtn.addEventListener('click', () => this.closeCSVPreviewModal());
    }

    // Radio cards toggle for import mode (Merge vs Replace)
    const optMergeCard = document.getElementById('optMergeCard');
    const optReplaceCard = document.getElementById('optReplaceCard');
    const optMergeRadio = document.getElementById('optMergeTrades');
    const optReplaceRadio = document.getElementById('optReplaceTrades');

    if (optMergeCard && optReplaceCard) {
      optMergeCard.addEventListener('click', () => {
        if (optMergeRadio) optMergeRadio.checked = true;
        optMergeCard.classList.add('selected');
        optReplaceCard.classList.remove('selected');
      });

      optReplaceCard.addEventListener('click', () => {
        if (optReplaceRadio) optReplaceRadio.checked = true;
        optReplaceCard.classList.add('selected');
        optMergeCard.classList.remove('selected');
      });
    }

    // Broker Selection Confirmation Modal Actions
    const brokerOptExnessCard = document.getElementById('brokerOptExnessCard');
    const brokerOptZuperiorCard = document.getElementById('brokerOptZuperiorCard');
    const brokerOptExnessRadio = document.getElementById('brokerOptExness');
    const brokerOptZuperiorRadio = document.getElementById('brokerOptZuperior');
    const btnConfirmBroker = document.getElementById('btnConfirmBrokerSelect');
    const btnCancelBroker = document.getElementById('btnCancelBrokerSelect');
    const closeBrokerBtn = document.getElementById('closeBrokerSelectModalBtn');

    if (brokerOptExnessCard && brokerOptZuperiorCard) {
      brokerOptExnessCard.addEventListener('click', () => {
        if (brokerOptExnessRadio) brokerOptExnessRadio.checked = true;
        brokerOptExnessCard.classList.add('selected');
        brokerOptZuperiorCard.classList.remove('selected');
      });

      brokerOptZuperiorCard.addEventListener('click', () => {
        if (brokerOptZuperiorRadio) brokerOptZuperiorRadio.checked = true;
        brokerOptZuperiorCard.classList.add('selected');
        brokerOptExnessCard.classList.remove('selected');
      });
    }

    if (btnConfirmBroker) {
      btnConfirmBroker.addEventListener('click', () => this.confirmBrokerSelection());
    }

    if (btnCancelBroker) {
      btnCancelBroker.addEventListener('click', () => this.closeBrokerSelectModal());
    }

    if (closeBrokerBtn) {
      closeBrokerBtn.addEventListener('click', () => this.closeBrokerSelectModal());
    }

    // Initialize full-window drag & drop overlay
    this.initWindowDragAndDrop();

    // Clear Data Button
    const clearDataBtn = document.getElementById('btnClearData');
    if (clearDataBtn) {
      clearDataBtn.addEventListener('click', () => {
        if (confirm('Are you sure you want to clear all stored trade data?')) {
          StorageManager.clearAll();
          this.trades = [];
          this.processTrades();
          this.showToast('All trade records cleared.', 'error');
        }
      });
    }

    // Add Trade Modal (Sidebar + Mobile Top Button + Mobile Quick Toolbar)
    const addTradeBtn = document.getElementById('btnAddTradeSidebar');
    const addTradeMobileBtn = document.getElementById('btnAddTradeMobileTop');
    const addTradeQuickMobileBtn = document.getElementById('btnAddTradeMobileQuick');
    const importCsvQuickMobileBtn = document.getElementById('btnImportCsvMobileQuick');
    const addTradeModal = document.getElementById('addTradeModal');
    const addTradeForm = document.getElementById('addTradeForm');

    if (addTradeBtn && addTradeModal) {
      addTradeBtn.addEventListener('click', () => this.openAddTradeModal());
    }
    if (addTradeMobileBtn && addTradeModal) {
      addTradeMobileBtn.addEventListener('click', () => this.openAddTradeModal());
    }
    if (addTradeQuickMobileBtn) {
      addTradeQuickMobileBtn.addEventListener('click', () => this.openAddTradeModal());
    }
    if (importCsvQuickMobileBtn) {
      importCsvQuickMobileBtn.addEventListener('click', () => this.openUploadModal());
    }

    if (addTradeForm) {
      addTradeForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const rawSymbol = (document.getElementById('formSymbol').value || 'XAUUSD').trim();
        const normalizedSymbol = (typeof TradeParser !== 'undefined' && typeof TradeParser.normalizeSymbol === 'function')
          ? TradeParser.normalizeSymbol(rawSymbol)
          : rawSymbol;
        const newTrade = {
          ticket: `M-${Date.now().toString().slice(-6)}`,
          openTime: document.getElementById('formOpenTime').value || new Date().toISOString(),
          closeTime: document.getElementById('formCloseTime').value || new Date().toISOString(),
          symbol: normalizedSymbol,
          type: document.getElementById('formType').value || 'buy',
          lots: parseFloat(document.getElementById('formLots').value) || 0.01,
          openPrice: parseFloat(document.getElementById('formOpenPrice').value) || 0,
          closePrice: parseFloat(document.getElementById('formClosePrice').value) || 0,
          stopLoss: parseFloat(document.getElementById('formStopLoss').value) || null,
          takeProfit: parseFloat(document.getElementById('formTakeProfit').value) || null,
          profit: parseFloat(document.getElementById('formProfit').value) || 0,
          closeReason: document.getElementById('formCloseReason').value || 'user'
        };

        this.trades = StorageManager.addTrade(newTrade);
        this.processTrades();
        addTradeModal.classList.remove('active');
        addTradeForm.reset();
        this.showToast('Manual trade added successfully!', 'success');
      });
    }

    // Date Range Presets Dropdown & Custom Range Handler (Desktop Custom Dropdown + Mobile Toolbar bidirectional sync)
    const dateFilterWrap = document.getElementById('headerDateFilterWrap');
    const dateRangeBtn = document.getElementById('headerDateRangeBtn');
    const dateRangeLabel = document.getElementById('headerDateRangeLabel');
    const dateRangeMenu = document.getElementById('headerDateRangeMenu');
    const dateSelect = document.getElementById('headerDateRangeSelect');
    const mobileDateSelect = document.getElementById('mobileDateRangeSelect');
    const customPopover = document.getElementById('customDatePopover');
    const closePopoverBtn = document.getElementById('closeCustomDatePopover');
    const cancelCustomBtn = document.getElementById('btnCancelCustomDate');
    const applyCustomBtn = document.getElementById('btnApplyCustomDate');
    const startInput = document.getElementById('customStartDate');
    const endInput = document.getElementById('customEndDate');
    const miniPrev = document.getElementById('miniCalPrevBtn');
    const miniNext = document.getElementById('miniCalNextBtn');

    const closeDateRangeMenu = () => {
      if (dateFilterWrap) dateFilterWrap.classList.remove('open');
      if (dateRangeBtn) dateRangeBtn.setAttribute('aria-expanded', 'false');
    };

    // Prevent any clicks inside popover from bubbling up to document outside-click handler
    if (customPopover) {
      customPopover.addEventListener('click', (e) => {
        e.stopPropagation();
      });
    }

    const getDateRangeDisplayLabel = (value, customLabelText) => {
      if (value === 'last30') return 'Last 30 Days';
      if (value === 'custom') {
        if (typeof customLabelText === 'string' && customLabelText) return customLabelText;
        if (this.customStartDate && this.customEndDate && this.dateFilter === 'custom') {
          return `Custom (${this.formatDateShort(this.customStartDate)} - ${this.formatDateShort(this.customEndDate)})`;
        }
        return 'Custom';
      }
      return 'All Time';
    };

    const syncDateSelectElements = (value, customLabelText) => {
      [dateSelect, mobileDateSelect].forEach((sel) => {
        if (!sel) return;
        sel.value = value;
        if (typeof customLabelText === 'string') {
          const customOpt = sel.querySelector('option[value="custom"]');
          if (customOpt) customOpt.innerText = customLabelText;
        }
      });
      if (dateRangeLabel) {
        dateRangeLabel.innerText = getDateRangeDisplayLabel(value, customLabelText);
      }
      if (dateRangeMenu && typeof dateRangeMenu.querySelectorAll === 'function') {
        dateRangeMenu.querySelectorAll('.date-range-item').forEach((item) => {
          const isActive = item.getAttribute('data-range') === value;
          item.classList.toggle('active', isActive);
          item.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
      }
    };

    const openCustomPopover = () => {
      closeDateRangeMenu();
      if (customPopover) {
        customPopover.style.display = 'flex';
        this.customRangeSelectionStep = 0;
        this.updateCustomDateBounds();
      }
    };

    const closeCustomPopover = () => {
      if (customPopover) {
        customPopover.style.display = 'none';
      }
      this.customRangeSelectionStep = 0;
    };

    const cancelCustomSelection = () => {
      closeCustomPopover();
      if (this.dateFilter !== 'custom') {
        syncDateSelectElements(this.dateFilter);
      }
    };

    const handleDateFilterChange = (val) => {
      closeDateRangeMenu();
      if (val === 'custom') {
        syncDateSelectElements('custom');
        openCustomPopover();
      } else {
        closeCustomPopover();
        this.dateFilter = val;
        syncDateSelectElements(val, 'Custom');
        this.processTrades();
      }
    };

    if (dateRangeBtn && dateFilterWrap) {
      dateRangeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = dateFilterWrap.classList.contains('open');
        const acctWrap = document.getElementById('headerAccountSelectorWrap');
        const acctBtn = document.getElementById('headerAccountSelectorBtn');
        if (acctWrap) acctWrap.classList.remove('open');
        if (acctBtn) acctBtn.setAttribute('aria-expanded', 'false');
        const googleDrop = document.getElementById('googleAccountDropdown');
        if (googleDrop) googleDrop.classList.remove('active');
        closeCustomPopover();
        if (isOpen) {
          closeDateRangeMenu();
        } else {
          dateFilterWrap.classList.add('open');
          dateRangeBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (dateRangeMenu) {
      dateRangeMenu.addEventListener('click', (e) => {
        e.stopPropagation();
      });
      if (typeof dateRangeMenu.querySelectorAll === 'function') {
        dateRangeMenu.querySelectorAll('.date-range-item').forEach((item) => {
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            const val = item.getAttribute('data-range') || 'all';
            handleDateFilterChange(val);
          });
        });
      }
    }

    document.addEventListener('click', () => {
      closeDateRangeMenu();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeDateRangeMenu();
      }
    });

    [dateSelect, mobileDateSelect].forEach((sel) => {
      if (!sel) return;
      sel.addEventListener('change', (e) => {
        handleDateFilterChange(e.target.value);
      });

      sel.addEventListener('click', (e) => {
        e.stopPropagation();
        if (sel.value === 'custom') {
          if (!customPopover || customPopover.style.display === 'none') {
            openCustomPopover();
          }
        }
      });
    });

    if (closePopoverBtn) {
      closePopoverBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cancelCustomSelection();
      });
    }

    if (cancelCustomBtn) {
      cancelCustomBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        cancelCustomSelection();
      });
    }

    if (startInput) {
      startInput.addEventListener('change', (e) => {
        this.customStartDate = e.target.value;
        const parts = this.customStartDate.split('-').map(Number);
        if (parts.length >= 2) {
          this.miniCalYear = parts[0];
          this.miniCalMonth = parts[1] - 1;
        }
        this.renderMiniCalendar();
      });
    }

    if (endInput) {
      endInput.addEventListener('change', (e) => {
        this.customEndDate = e.target.value;
        const parts = this.customEndDate.split('-').map(Number);
        if (parts.length >= 2) {
          this.miniCalYear = parts[0];
          this.miniCalMonth = parts[1] - 1;
        }
        this.renderMiniCalendar();
      });
    }

    if (miniPrev) {
      miniPrev.addEventListener('click', (e) => {
        e.stopPropagation();
        this.miniCalMonth--;
        if (this.miniCalMonth < 0) {
          this.miniCalMonth = 11;
          this.miniCalYear--;
        }
        this.renderMiniCalendar();
      });
    }

    if (miniNext) {
      miniNext.addEventListener('click', (e) => {
        e.stopPropagation();
        this.miniCalMonth++;
        if (this.miniCalMonth > 11) {
          this.miniCalMonth = 0;
          this.miniCalYear++;
        }
        this.renderMiniCalendar();
      });
    }

    if (applyCustomBtn) {
      applyCustomBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const s = document.getElementById('customStartDate')?.value;
        const eVal = document.getElementById('customEndDate')?.value;
        const { minDate, maxDate } = this.getAvailableDateRange();

        let start = s || minDate;
        let end = eVal || maxDate || start;

        if (start && end && start > end) {
          const temp = start;
          start = end;
          end = temp;
        }

        this.applyCustomDateRange(start, end);
      });
    }

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (customPopover && customPopover.style.display !== 'none') {
        const wrapper = document.querySelector('.date-filter-wrapper');
        const mobileFilterWrap = document.querySelector('.mobile-date-filter');
        const inDesktop = wrapper && wrapper.contains(e.target);
        const inMobile = mobileFilterWrap && mobileFilterWrap.contains(e.target);
        if (!inDesktop && !inMobile) {
          cancelCustomSelection();
        }
      }
    });

    // Trade Log Table Search & Filters
    const logSearch = document.getElementById('tradeLogSearch');
    if (logSearch) {
      logSearch.addEventListener('input', (e) => {
        this.tradeLogState.search = e.target.value;
        this.tradeLogState.currentPage = 1;
        this.renderTradeLogTable();
      });
    }

    const logSymFilter = document.getElementById('tradeLogSymbolFilter');
    if (logSymFilter) {
      logSymFilter.addEventListener('change', (e) => {
        this.tradeLogState.symbol = e.target.value;
        this.tradeLogState.currentPage = 1;
        this.renderTradeLogTable();
      });
    }

    const logTypeFilter = document.getElementById('tradeLogTypeFilter');
    if (logTypeFilter) {
      logTypeFilter.addEventListener('change', (e) => {
        this.tradeLogState.type = e.target.value;
        this.tradeLogState.currentPage = 1;
        this.renderTradeLogTable();
      });
    }

    const logOutcomeFilter = document.getElementById('tradeLogOutcomeFilter');
    if (logOutcomeFilter) {
      logOutcomeFilter.addEventListener('change', (e) => {
        this.tradeLogState.outcome = e.target.value;
        this.tradeLogState.currentPage = 1;
        this.renderTradeLogTable();
      });
    }

    // Trade Log Pagination Prev / Next
    const prevPageBtn = document.getElementById('tradeLogPrevPage');
    const nextPageBtn = document.getElementById('tradeLogNextPage');
    if (prevPageBtn && nextPageBtn) {
      prevPageBtn.addEventListener('click', () => {
        if (this.tradeLogState.currentPage > 1) {
          this.tradeLogState.currentPage--;
          this.renderTradeLogTable();
        }
      });
      nextPageBtn.addEventListener('click', () => {
        const total = this.filteredTrades.length;
        const maxPage = Math.ceil(total / this.tradeLogState.pageSize);
        if (this.tradeLogState.currentPage < maxPage) {
          this.tradeLogState.currentPage++;
          this.renderTradeLogTable();
        }
      });
    }

    // Initialize Trading Report event listeners
    this.initReportListeners();
  },

  /**
   * Export trade log data as a downloadable JSON file
   */
  exportJSON() {
    const tradesToExport = (this.trades && this.trades.length > 0) ? this.trades : StorageManager.getTrades();
    if (!tradesToExport || tradesToExport.length === 0) {
      this.showToast('No trades found in Trade Log to export.', 'error');
      return;
    }

    const dataStr = JSON.stringify(tradesToExport, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const exportFileName = `tradefourge_trades_${dateStr}.json`;
    link.download = exportFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    if (typeof CloudSyncManager !== 'undefined' && typeof CloudSyncManager.saveCloudExport === 'function') {
      CloudSyncManager.saveCloudExport(exportFileName, dataStr, 'application/json').catch(() => {});
    }

    this.showToast(`Exported ${tradesToExport.length} trades to JSON!`, 'success');
  },

  /**
   * Initialize full-window drag & drop overlay
   */
  initWindowDragAndDrop() {
    if (typeof window === 'undefined') return;

    const overlay = document.getElementById('windowDragOverlay');
    if (!overlay) return;

    let dragCounter = 0;

    window.addEventListener('dragenter', (e) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('auth-locked')) return;
      if (e.dataTransfer && e.dataTransfer.types && (Array.from(e.dataTransfer.types).includes('Files') || e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes('application/x-moz-file'))) {
        dragCounter++;
        overlay.classList.add('active');
      }
    });

    window.addEventListener('dragleave', (e) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('auth-locked')) {
        dragCounter = 0;
        overlay.classList.remove('active');
        return;
      }
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        overlay.classList.remove('active');
      }
    });

    window.addEventListener('dragover', (e) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('auth-locked')) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    });

    window.addEventListener('drop', (e) => {
      if (typeof document !== 'undefined' && document.body.classList.contains('auth-locked')) {
        dragCounter = 0;
        overlay.classList.remove('active');
        return;
      }
      e.preventDefault();
      dragCounter = 0;
      overlay.classList.remove('active');

      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        const lowerName = file.name.toLowerCase();
        if (lowerName.endsWith('.csv') || lowerName.endsWith('.html') || lowerName.endsWith('.htm') || lowerName.endsWith('.xlsx') || (file.type && (file.type.includes('csv') || file.type.includes('html') || file.type.includes('sheet')))) {
          this.previewReportFile(file);
        } else {
          this.showToast('Please drop a valid .csv, .html, or .xlsx report file.', 'error');
        }
      }
    });
  },

  /**
   * Escape HTML string safely
   */
  escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  },

  /**
   * Parse trade report file (.csv, .html, .xlsx) and open interactive preview modal
   */
  previewReportFile(file) {
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isXlsx = lowerName.endsWith('.xlsx');
    const isHtml = lowerName.endsWith('.html') || lowerName.endsWith('.htm');

    if (isXlsx) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const buffer = e.target.result;
          const report = TradeParser.parseMT5XLSX(buffer);
          if (!report || !report.trades || report.trades.length === 0) {
            throw new Error('No trade positions found in this MT5 Excel report.');
          }

          this._pendingImport = {
            file,
            fileName: file.name,
            fileSize: file.size,
            format: 'mt5_xlsx',
            broker: 'mt5',
            metadata: report.metadata,
            summary: report.summary,
            parsedTrades: report.trades
          };

          this.showCSVPreviewModal(this._pendingImport);
        } catch (err) {
          console.error(err);
          this.showToast(err.message || 'Failed to parse MT5 Excel report.', 'error');
        }
      };
      reader.onerror = () => this.showToast('Error reading the selected Excel file.', 'error');
      reader.readAsArrayBuffer(file);
      return;
    }

    if (isHtml) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const buffer = e.target.result;
          const htmlText = TradeParser.decodeTextBuffer(buffer);
          const report = TradeParser.parseMT5HTML(htmlText);
          if (!report || !report.trades || report.trades.length === 0) {
            throw new Error('No trade positions found in this MT5 HTML report.');
          }

          this._pendingImport = {
            file,
            fileName: file.name,
            fileSize: file.size,
            format: 'mt5_html',
            broker: 'mt5',
            metadata: report.metadata,
            summary: report.summary,
            parsedTrades: report.trades
          };

          this.showCSVPreviewModal(this._pendingImport);
        } catch (err) {
          console.error(err);
          this.showToast(err.message || 'Failed to parse MT5 HTML report.', 'error');
        }
      };
      reader.onerror = () => this.showToast('Error reading the selected HTML file.', 'error');
      reader.readAsArrayBuffer(file);
      return;
    }

    // Default to CSV
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const buffer = e.target.result;
        const text = TradeParser.decodeTextBuffer(buffer);

        // Check if file is secretly HTML
        if (TradeParser.detectFileType(file.name, text) === 'mt5_html') {
          const report = TradeParser.parseMT5HTML(text);
          this._pendingImport = {
            file,
            fileName: file.name,
            fileSize: file.size,
            format: 'mt5_html',
            broker: 'mt5',
            metadata: report.metadata,
            summary: report.summary,
            parsedTrades: report.trades
          };
          this.showCSVPreviewModal(this._pendingImport);
          return;
        }

        const parsedTrades = TradeParser.parseCSV(text);
        const detectedBroker = TradeParser.detectBroker(text);

        if (!parsedTrades || parsedTrades.length === 0) {
          throw new Error('No trade records found in CSV file.');
        }

        if (detectedBroker === 'exness') {
          const exnessTrades = TradeParser.parseExness(text);
          this._pendingImport = {
            file,
            fileName: file.name,
            fileSize: file.size,
            broker: 'exness',
            format: 'exness_csv',
            metadata: { title: 'Exness CSV Export', company: 'Exness', currency: 'USD' },
            parsedTrades: exnessTrades
          };
          this.showCSVPreviewModal(this._pendingImport);
        } else {
          this._pendingBrokerSelection = {
            file,
            fileName: file.name,
            fileSize: file.size,
            text,
            detectedBroker
          };
          this.openBrokerSelectModal(detectedBroker);
        }
      } catch (err) {
        console.error(err);
        this.showToast(err.message || 'Failed to parse CSV file', 'error');
      }
    };
    reader.onerror = () => this.showToast('Error reading the selected file.', 'error');
    reader.readAsArrayBuffer(file);
  },

  /**
   * Backward-compatible alias for previewReportFile
   */
  previewCSVFile(file) {
    this.previewReportFile(file);
  },

  /**
   * Open Broker Selection Modal
   */
  openBrokerSelectModal(detectedBroker) {
    const modal = document.getElementById('brokerSelectModal');
    if (!modal) return;

    // Close upload modal if open
    const uploadModal = document.getElementById('uploadModal');
    if (uploadModal) uploadModal.classList.remove('active');

    const optExness = document.getElementById('brokerOptExness');
    const optZuperior = document.getElementById('brokerOptZuperior');
    const cardExness = document.getElementById('brokerOptExnessCard');
    const cardZuperior = document.getElementById('brokerOptZuperiorCard');

    if (detectedBroker === 'zuperior') {
      if (optZuperior) optZuperior.checked = true;
      if (cardZuperior) cardZuperior.classList.add('selected');
      if (cardExness) cardExness.classList.remove('selected');
    } else {
      if (optExness) optExness.checked = true;
      if (cardExness) cardExness.classList.add('selected');
      if (cardZuperior) cardZuperior.classList.remove('selected');
    }

    modal.classList.add('active');
  },

  /**
   * Confirm Broker Selection and parse CSV
   */
  confirmBrokerSelection() {
    if (!this._pendingBrokerSelection || !this._pendingBrokerSelection.text) {
      this.closeBrokerSelectModal();
      return;
    }

    const { file, fileName, fileSize, text } = this._pendingBrokerSelection;
    const selectedBroker = document.querySelector('input[name="brokerSelection"]:checked')?.value || 'exness';

    try {
      const parsedTrades = TradeParser.parseCSV(text, selectedBroker);
      if (!parsedTrades || parsedTrades.length === 0) {
        throw new Error(`No valid trades found using ${selectedBroker.toUpperCase()} broker format.`);
      }

      this._pendingImport = {
        file,
        fileName,
        fileSize,
        broker: selectedBroker,
        parsedTrades
      };

      this.closeBrokerSelectModal();
      this.showCSVPreviewModal(this._pendingImport);
    } catch (err) {
      console.error(err);
      this.showToast(err.message || `Failed to parse file with ${selectedBroker.toUpperCase()} format.`, 'error');
    }
  },

  /**
   * Close Broker Selection Modal
   */
  closeBrokerSelectModal() {
    const modal = document.getElementById('brokerSelectModal');
    if (modal) modal.classList.remove('active');
    this._pendingBrokerSelection = null;
  },

  /**
   * Render preview data into the CSV Preview Modal
   */
  showCSVPreviewModal(pending) {
    const modal = document.getElementById('csvPreviewModal');
    if (!modal) return;

    const badgeIconEl = document.getElementById('previewBadgeIcon');
    const headerTitleEl = document.getElementById('previewModalHeaderTitle');
    const nameEl = document.getElementById('previewFileName');
    const sizeEl = document.getElementById('previewFileSize');
    const brokerBadgeEl = document.getElementById('previewBrokerBadge');
    const metaStripEl = document.getElementById('previewMetaStrip');
    const tradesEl = document.getElementById('previewMetricTrades');
    const tradesSubEl = document.getElementById('previewMetricTradesSub');
    const pnlEl = document.getElementById('previewMetricPnL');
    const winRateEl = document.getElementById('previewMetricWinRate');
    const symCountEl = document.getElementById('previewMetricSymbolsCount');
    const symListEl = document.getElementById('previewMetricSymbolsList');
    const dateRangeEl = document.getElementById('previewDateRange');
    const sampleWrap = document.getElementById('previewSampleTradesWrap');
    const tbody = document.getElementById('previewTradesTableBody');
    const sampleCountEl = document.getElementById('previewSampleCount');
    const mergeDesc = document.getElementById('previewMergeDesc');
    const optMergeCard = document.getElementById('optMergeCard');
    const optReplaceCard = document.getElementById('optReplaceCard');
    const optMerge = document.getElementById('optMergeTrades');

    // Close regular upload modal if open
    const uploadModal = document.getElementById('uploadModal');
    if (uploadModal) uploadModal.classList.remove('active');

    // Set badge icon & title
    if (badgeIconEl) {
      if (pending.format === 'mt5_xlsx') badgeIconEl.innerText = 'XLSX';
      else if (pending.format === 'mt5_html') badgeIconEl.innerText = 'HTML';
      else badgeIconEl.innerText = 'CSV';
    }
    if (headerTitleEl) {
      headerTitleEl.innerText = pending.format && pending.format.startsWith('mt5')
        ? 'PREVIEW & CONFIRM MT5 REPORT'
        : 'PREVIEW & CONFIRM IMPORT';
    }

    // Format file size
    const sizeKb = (pending.fileSize / 1024).toFixed(1);
    if (nameEl) nameEl.innerText = pending.fileName;
    if (sizeEl) sizeEl.innerText = `${sizeKb} KB • ${pending.parsedTrades.length} records`;

    // Set broker badge
    if (brokerBadgeEl) {
      if (pending.format === 'mt5_xlsx') {
        brokerBadgeEl.innerText = 'MT5 Excel';
      } else if (pending.format === 'mt5_html') {
        brokerBadgeEl.innerText = 'MT5 HTML';
      } else if (pending.broker === 'zuperior') {
        brokerBadgeEl.innerText = 'Zuperior';
      } else {
        brokerBadgeEl.innerText = 'Exness';
      }
    }

    // Populate metadata strip if available
    if (metaStripEl) {
      const meta = pending.metadata || {};
      const detectedAccounts = Array.isArray(meta.detectedAccounts) ? meta.detectedAccounts : [];
      const accountSummary = detectedAccounts.length > 0
        ? detectedAccounts.map((a) => `${a.name} (${a.count})`).join(', ')
        : (meta.account || '');
      if (accountSummary || meta.name || meta.company || meta.reportDate || meta.reviewCount) {
        let metaHtml = '';
        if (meta.company) {
          metaHtml += `<div class="preview-meta-item"><span class="preview-meta-lbl">Broker:</span> <span class="preview-meta-val">${this.escapeHTML(meta.company)}</span></div>`;
        }
        if (accountSummary) {
          metaHtml += `<div class="preview-meta-item"><span class="preview-meta-lbl">${detectedAccounts.length > 1 ? 'Accounts:' : 'Account:'}</span> <span class="preview-meta-val">${this.escapeHTML(accountSummary)}</span></div>`;
        }
        if (meta.reviewCount > 0) {
          metaHtml += `<div class="preview-meta-item"><span class="preview-meta-lbl">Review Flag:</span> <span class="preview-meta-val" style="color: var(--warning, #d29922);">${meta.reviewCount} record${meta.reviewCount === 1 ? '' : 's'} flagged for symbol/ticket check</span></div>`;
        }
        if (meta.name) {
          metaHtml += `<div class="preview-meta-item"><span class="preview-meta-lbl">Trader:</span> <span class="preview-meta-val">${this.escapeHTML(meta.name)}</span></div>`;
        }
        if (meta.reportDate) {
          metaHtml += `<div class="preview-meta-item"><span class="preview-meta-lbl">Report Date:</span> <span class="preview-meta-val">${this.escapeHTML(meta.reportDate)}</span></div>`;
        }
        metaStripEl.innerHTML = metaHtml;
        metaStripEl.style.display = metaHtml ? 'flex' : 'none';
      } else {
        metaStripEl.style.display = 'none';
      }
    }

    // Compute quick metrics on preview trades
    const metrics = TradeAnalytics.calculateMetrics(pending.parsedTrades);

    if (tradesEl) tradesEl.innerText = `${metrics.totalTrades}`;
    if (tradesSubEl) tradesSubEl.innerText = `${metrics.winnersCount} wins / ${metrics.losersCount} losses`;

    if (pnlEl) {
      pnlEl.innerText = TradeAnalytics.formatCurrency(metrics.totalPnL);
      pnlEl.className = `preview-metric-val ${metrics.totalPnL >= 0 ? 'profit' : 'loss'}`;
    }
    if (winRateEl) {
      if (pending.summary && (pending.summary.commission || pending.summary.swap)) {
        const commStr = TradeAnalytics.formatCurrency(pending.summary.commission || 0);
        winRateEl.innerText = `${metrics.winRate}% win | Comm: ${commStr}`;
      } else {
        winRateEl.innerText = `${metrics.winRate}% win rate`;
      }
    }

    // Symbols detected
    const symbols = metrics.symbolBreakdown ? metrics.symbolBreakdown.map(s => s.symbol) : [];
    if (symCountEl) symCountEl.innerText = `${symbols.length} symbol${symbols.length === 1 ? '' : 's'}`;
    if (symListEl) symListEl.innerText = symbols.slice(0, 4).join(', ') + (symbols.length > 4 ? ` +${symbols.length - 4}` : '');

    // Date range
    if (dateRangeEl) {
      if (metrics.firstTradeDate && metrics.lastTradeDate) {
        dateRangeEl.innerText = `Date range: ${this.formatDateShort(metrics.firstTradeDate)} → ${this.formatDateShort(metrics.lastTradeDate)}`;
      } else {
        dateRangeEl.innerText = `Date range: Single trade session`;
      }
    }

    // Sample Trades Preview Table
    if (sampleWrap && tbody) {
      const sampleTrades = pending.parsedTrades.slice(0, 5);
      if (sampleTrades.length > 0) {
        sampleWrap.style.display = 'block';
        if (sampleCountEl) {
          sampleCountEl.innerText = `Showing first ${sampleTrades.length} of ${pending.parsedTrades.length} records`;
        }
        tbody.innerHTML = sampleTrades.map(t => {
          const pnlClass = t.profit >= 0 ? 'pnl-win' : 'pnl-loss';
          const pnlStr = (t.profit >= 0 ? '+' : '') + TradeAnalytics.formatCurrency(t.profit);
          const typeUpper = (t.type || '').toUpperCase();
          const openDate = (t.openTime || '').split('T')[0] || t.openTime;
          const posStr = String(t.position || t.ticket || '');
          return `<tr>
            <td>${this.escapeHTML(openDate)}</td>
            <td>#${this.escapeHTML(posStr)}</td>
            <td><strong>${this.escapeHTML(t.symbol)}</strong></td>
            <td><span class="analytics-tag" style="padding: 1px 5px; font-size: 0.62rem;">${this.escapeHTML(typeUpper)}</span></td>
            <td>${Number(t.lots || 0).toFixed(2)}</td>
            <td>${Number(t.openPrice || 0).toFixed(2)}</td>
            <td>${Number(t.closePrice || 0).toFixed(2)}</td>
            <td class="${pnlClass}">${pnlStr}</td>
          </tr>`;
        }).join('');
      } else {
        sampleWrap.style.display = 'none';
      }
    }

    // Merge options description
    const existingCount = this.trades.length;
    if (existingCount > 0) {
      const seen = new Set();
      this.trades.forEach(t => {
        seen.add(StorageManager.getTradeFingerprint(t));
        seen.add(StorageManager.getTradeSyncKey(t));
      });
      let newCount = 0;
      let dupCount = 0;
      pending.parsedTrades.forEach(t => {
        const fp = StorageManager.getTradeFingerprint(t);
        const sk = t.syncId || fp;
        if (!seen.has(fp) && !seen.has(sk)) {
          seen.add(fp);
          seen.add(sk);
          newCount++;
        } else {
          dupCount++;
        }
      });

      if (mergeDesc) {
        const dupNote = dupCount > 0 ? ` (${dupCount} duplicate${dupCount === 1 ? '' : 's'} skipped)` : '';
        mergeDesc.innerText = `Keep existing ${existingCount} trades untouched and add ${newCount} new trade(s)${dupNote} (Total: ${existingCount + newCount})`;
      }
    } else {
      if (mergeDesc) {
        mergeDesc.innerText = `Import ${pending.parsedTrades.length} trades into your session`;
      }
    }

    // Default to merge (keep existing uploads untouched)
    if (optMerge) optMerge.checked = true;
    if (optMergeCard) optMergeCard.classList.add('selected');
    if (optReplaceCard) optReplaceCard.classList.remove('selected');

    modal.classList.add('active');
  },

  /**
   * Confirm and apply CSV import (merging or replacing)
   */
  confirmCSVImport() {
    if (!this._pendingImport || !this._pendingImport.parsedTrades) {
      this.closeCSVPreviewModal();
      return;
    }

    const { parsedTrades, fileName } = this._pendingImport;
    const optMerge = document.getElementById('optMergeTrades');
    const isMerge = optMerge ? optMerge.checked : true;

    let importedCount = 0;
    let dedupCount = 0;
    if (isMerge && this.trades.length > 0) {
      const res = StorageManager.mergeTrades(parsedTrades, fileName);
      this.trades = res.trades;
      importedCount = res.addedCount;
      dedupCount = res.dedupRemovedCount || 0;
    } else {
      StorageManager.saveTrades(parsedTrades, fileName);
      this.trades = StorageManager.getTrades();
      importedCount = this.trades.length;
      dedupCount = StorageManager._lastDedupCleanedCount || 0;
    }

    if (typeof CalendarManager !== 'undefined') {
      CalendarManager._initialized = false;
    }
    this.processTrades();
    this.closeCSVPreviewModal();

    if (typeof CloudSyncManager !== 'undefined' && CloudSyncManager.getState().isCloudActive) {
      CloudSyncManager.syncNow({ reason: 'csv_import' }).catch((err) => {
        console.warn('[TradeFourge] Immediate cloud sync after CSV import deferred:', err);
      });
    }

    if (dedupCount > 0) {
      this.showToast(`Cleaned ${dedupCount} duplicate trade${dedupCount > 1 ? 's' : ''} (${this.trades.length} unique synced)`, 'info');
    } else if (importedCount > 0) {
      this.showToast(`Imported ${importedCount} trades from ${fileName} and saved locally! (Total: ${this.trades.length})`, 'success');
    } else {
      this.showToast('All trades from CSV already exist in your journal.', 'info');
    }
  },

  closeCSVPreviewModal() {
    const modal = document.getElementById('csvPreviewModal');
    if (modal) modal.classList.remove('active');
    this._pendingImport = null;
  },

  /**
   * Legacy / fallback direct handler
   */
  handleCSVFile(file) {
    this.previewCSVFile(file);
  },

  /**
   * Gateway Hub & Quick App Switcher (TradeSync <-> Candlebook)
   */
  GATEWAY_ACTIVE_APP_KEY: 'tradesync_active_app',
  CANDLEBOOK_URL: 'https://candlebook-rho.vercel.app/',

  initGatewayHub() {
    if (this._gatewayBound) return;
    this._gatewayBound = true;

    const btnTradeSync = document.getElementById('btnLaunchTradeSync');
    const btnCandlebook = document.getElementById('btnLaunchCandlebook');
    const btnSignOut = document.getElementById('btnGatewaySignOut');
    const switcherBtn = document.getElementById('btnAppSwitcher');
    const switcherMenu = document.getElementById('appSwitcherMenu');
    const btnSwitchHub = document.getElementById('btnSwitchToHub');
    const btnSwitchCandlebook = document.getElementById('btnSwitchToCandlebook');

    if (btnTradeSync) {
      btnTradeSync.addEventListener('click', () => this.enterTradeSync());
    }
    if (btnCandlebook) {
      btnCandlebook.addEventListener('click', () => this.openCandlebook());
    }
    if (btnSignOut) {
      btnSignOut.addEventListener('click', async () => {
        try {
          if (typeof this.handleCloudSignOut === 'function') {
            await this.handleCloudSignOut();
          } else if (typeof AuthSessionManager !== 'undefined') {
            await AuthSessionManager.logout();
          }
        } catch (e) {}
      });
    }

    if (switcherBtn && switcherMenu) {
      switcherBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = switcherMenu.classList.toggle('open');
        switcherBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
      document.addEventListener('click', (e) => {
        if (!switcherMenu.classList.contains('open')) return;
        if (!e.target.closest('#appSwitcherWrap')) {
          switcherMenu.classList.remove('open');
          switcherBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && switcherMenu.classList.contains('open')) {
          switcherMenu.classList.remove('open');
          switcherBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    if (btnSwitchHub) {
      btnSwitchHub.addEventListener('click', () => {
        if (switcherMenu) switcherMenu.classList.remove('open');
        if (switcherBtn) switcherBtn.setAttribute('aria-expanded', 'false');
        this.openGatewayHub();
      });
    }

    if (btnSwitchCandlebook) {
      btnSwitchCandlebook.addEventListener('click', () => {
        if (switcherMenu) switcherMenu.classList.remove('open');
        if (switcherBtn) switcherBtn.setAttribute('aria-expanded', 'false');
        this.openCandlebook();
      });
    }

    // Determine initial gateway state when already authenticated on page load
    const isAuth = typeof AuthSessionManager !== 'undefined' && AuthSessionManager.isAuthenticated();
    if (isAuth) {
      const user = AuthSessionManager.getUser ? AuthSessionManager.getUser() : null;
      this.updateGatewayUserUI(user);
      let activeApp = null;
      try {
        activeApp = sessionStorage.getItem(this.GATEWAY_ACTIVE_APP_KEY);
      } catch (e) {}
      if (activeApp !== 'tradesync') {
        this.openGatewayHub();
      }
    }
  },

  updateGatewayUserUI(user) {
    const welcomeEl = document.getElementById('gatewayWelcomeTitle');
    const emailEl = document.getElementById('gatewayUserEmail');
    const avatarEl = document.getElementById('gatewayUserAvatar');
    const initialsEl = document.getElementById('gatewayUserInitials');
    const countPill = document.getElementById('gatewayTradeCountPill');

    const activeUser = user || (typeof AuthSessionManager !== 'undefined' && AuthSessionManager.getUser ? AuthSessionManager.getUser() : null);
    const name = activeUser?.name || activeUser?.given_name || '';
    const email = activeUser?.email || '';
    const picture = activeUser?.picture || '';

    if (welcomeEl) {
      const firstName = name ? String(name).trim().split(/\s+/)[0] : '';
      welcomeEl.textContent = firstName ? `Welcome back, ${firstName}` : 'Welcome back';
    }
    if (emailEl) {
      emailEl.textContent = email || name || 'Signed in';
    }
    if (avatarEl && initialsEl) {
      if (picture) {
        avatarEl.src = picture;
        avatarEl.hidden = false;
        initialsEl.hidden = true;
      } else {
        avatarEl.hidden = true;
        initialsEl.hidden = false;
        initialsEl.textContent = (name || email || 'U').trim().charAt(0).toUpperCase();
      }
    }
    if (countPill) {
      const count = Array.isArray(this.trades) ? this.trades.length : 0;
      countPill.textContent = count > 0 ? `${count.toLocaleString()} trade${count === 1 ? '' : 's'} synced` : 'Ready';
    }
  },

  openGatewayHub() {
    if (typeof document === 'undefined') return;
    try {
      sessionStorage.removeItem(this.GATEWAY_ACTIVE_APP_KEY);
    } catch (e) {}
    this.updateGatewayUserUI();
    document.body.classList.add('gateway-open');
    const hub = document.getElementById('gatewayHubView');
    if (hub) hub.setAttribute('aria-hidden', 'false');
  },

  closeGatewayHub() {
    if (typeof document === 'undefined') return;
    document.body.classList.remove('gateway-open');
    const hub = document.getElementById('gatewayHubView');
    if (hub) hub.setAttribute('aria-hidden', 'true');
  },

  enterTradeSync() {
    try {
      sessionStorage.setItem(this.GATEWAY_ACTIVE_APP_KEY, 'tradesync');
    } catch (e) {}
    this.closeGatewayHub();
    if (typeof this.switchView === 'function') {
      this.switchView(this.activeView || 'dashboard');
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('resize'));
        if (this.currentMetrics && typeof ChartManager !== 'undefined') {
          ChartManager.updateDashboardCharts(this.currentMetrics);
        }
      });
    }
  },

  openCandlebook() {
    let url = this.CANDLEBOOK_URL;
    try {
      const u = new URL(this.CANDLEBOOK_URL);
      u.searchParams.set('source', 'tradesync_labs');
      const user = (typeof AuthSessionManager !== 'undefined' && AuthSessionManager.getUser) ? AuthSessionManager.getUser() : null;
      if (user && user.email) {
        u.searchParams.set('login_hint', user.email);
      }
      url = u.toString();
    } catch (e) {}
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },

  /**
   * Initialize Progressive Web App (PWA) & Service Worker
   */
  initPWA() {
    // 1. Register Service Worker
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
          .then((reg) => {
            console.log('[PWA] Service Worker registered with scope:', reg.scope);
            if (typeof reg.update === 'function') {
              reg.update().catch(() => {});
            }
          })
          .catch((err) => {
            console.warn('[PWA] Service Worker registration failed:', err);
          });
      });
    }

  },

  /**
   * Initialize Weekly Performance Filter Dropdowns and Events
   */
  initWeeklyPerformance() {
    const modeBtn = document.getElementById('weeklyPerfModeBtn');
    const modeMenu = document.getElementById('weeklyPerfModeMenu');
    const monthBtn = document.getElementById('weeklyPerfMonthBtn');
    const monthMenu = document.getElementById('weeklyPerfMonthMenu');
    const weekBtn = document.getElementById('weeklyPerfWeekBtn');
    const weekMenu = document.getElementById('weeklyPerfWeekMenu');

    const closeAllWeeklyMenus = () => {
      if (modeMenu) modeMenu.classList.remove('active');
      if (monthMenu) monthMenu.classList.remove('active');
      if (weekMenu) weekMenu.classList.remove('active');
      if (modeBtn) modeBtn.setAttribute('aria-expanded', 'false');
      if (monthBtn) monthBtn.setAttribute('aria-expanded', 'false');
      if (weekBtn) weekBtn.setAttribute('aria-expanded', 'false');
    };

    if (modeBtn && modeMenu) {
      modeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = modeMenu.classList.contains('active');
        closeAllWeeklyMenus();
        if (!isOpen) {
          modeMenu.classList.add('active');
          modeBtn.setAttribute('aria-expanded', 'true');
        }
      });

      modeMenu.querySelectorAll('.weekly-perf-menu-item').forEach(item => {
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          const mode = item.getAttribute('data-mode') || 'all';
          this.weeklyPerfState.mode = mode;
          closeAllWeeklyMenus();
          this.renderWeeklyPerformance();
        });
      });
    }

    if (monthBtn && monthMenu) {
      monthBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = monthMenu.classList.contains('active');
        closeAllWeeklyMenus();
        if (!isOpen) {
          monthMenu.classList.add('active');
          monthBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (weekBtn && weekMenu) {
      weekBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = weekMenu.classList.contains('active');
        closeAllWeeklyMenus();
        if (!isOpen) {
          weekMenu.classList.add('active');
          weekBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    // Close menus on outside click
    document.addEventListener('click', () => {
      closeAllWeeklyMenus();
    });
  },

  /**
   * Extract unique months from trades and compute Sunday-Saturday calendar weeks
   */
  getWeeklyPerfOptions(trades) {
    const monthNames = (typeof TradeAnalytics !== 'undefined' && TradeAnalytics.MONTH_NAMES)
      ? TradeAnalytics.MONTH_NAMES
      : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const monthShortNames = (typeof TradeAnalytics !== 'undefined' && TradeAnalytics.MONTH_SHORT_NAMES)
      ? TradeAnalytics.MONTH_SHORT_NAMES
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    const monthMap = {};
    const yearSet = new Set();
    (trades || []).forEach(t => {
      const dStr = TradeAnalytics.getTradeDate(t);
      if (dStr && dStr.length >= 7) {
        const monthKey = dStr.slice(0, 7); // 'YYYY-MM'
        const parts = monthKey.split('-').map(Number);
        const y = parts[0];
        const m = parts[1];
        yearSet.add(String(y));
        if (!monthMap[monthKey]) {
          monthMap[monthKey] = {
            key: monthKey,
            year: y,
            month: m,
            label: `${monthNames[m - 1]} ${y}`,
            tradesCount: 0
          };
        }
        monthMap[monthKey].tradesCount++;
      }
    });

    // Populate all 12 months for every present year (or current year) so all 12 months are accessible in order
    const yearsToGenerate = yearSet.size > 0 ? Array.from(yearSet) : [String(new Date().getFullYear())];
    yearsToGenerate.forEach(yrStr => {
      const yr = parseInt(yrStr, 10);
      for (let m = 1; m <= 12; m++) {
        const mKey = `${yr}-${String(m).padStart(2, '0')}`;
        if (!monthMap[mKey]) {
          monthMap[mKey] = {
            key: mKey,
            year: yr,
            month: m,
            label: `${monthNames[m - 1]} ${yr}`,
            tradesCount: 0
          };
        }
      }
    });

    const months = Object.values(monthMap).sort((a, b) => b.key.localeCompare(a.key));

    return { months, monthNames, monthShortNames };
  },

  /**
   * Generate Sunday -> Saturday calendar weeks for a specific month with trade data
   */
  getWeeksForMonth(year, month, tradesInMonth) {
    const monthShortNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const pad = (n) => String(n).padStart(2, '0');
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const weeks = [];
    let currentDay = 1;
    let weekNum = 1;

    while (currentDay <= daysInMonth) {
      const d = new Date(Date.UTC(year, month - 1, currentDay));
      const dayOfWeek = d.getUTCDay(); // 0=Sunday, 6=Saturday
      const daysUntilSat = 6 - dayOfWeek;
      const endDay = Math.min(currentDay + daysUntilSat, daysInMonth);

      const startStr = `${year}-${pad(month)}-${pad(currentDay)}`;
      const endStr = `${year}-${pad(month)}-${pad(endDay)}`;
      const mStr = monthShortNames[month - 1];

      // Check if this week contains any trades
      const hasTrades = (tradesInMonth || []).some(t => {
        const td = TradeAnalytics.getTradeDate(t);
        return td && td >= startStr && td <= endStr;
      });

      if (hasTrades || (tradesInMonth || []).length === 0) {
        weeks.push({
          weekNum,
          weekKey: `${startStr}_${endStr}`,
          startStr,
          endStr,
          label: `Week ${weekNum} (${mStr} ${pad(currentDay)} - ${mStr} ${pad(endDay)})`
        });
      }

      weekNum++;
      currentDay = endDay + 1;
    }

    return weeks;
  },

  /**
   * Render and update the Weekly Performance Filter UI and Chart
   */
  renderWeeklyPerformance() {
    const trades = Array.isArray(this.filteredTrades) ? this.filteredTrades : [];
    const { months } = this.getWeeklyPerfOptions(trades);

    const modeBtn = document.getElementById('weeklyPerfModeBtn');
    const modeLabel = document.getElementById('weeklyPerfModeLabel');
    const modeMenu = document.getElementById('weeklyPerfModeMenu');
    const monthWrapper = document.getElementById('weeklyPerfMonthWrapper');
    const monthBtn = document.getElementById('weeklyPerfMonthBtn');
    const monthLabel = document.getElementById('weeklyPerfMonthLabel');
    const monthMenu = document.getElementById('weeklyPerfMonthMenu');
    const weekWrapper = document.getElementById('weeklyPerfWeekWrapper');
    const weekBtn = document.getElementById('weeklyPerfWeekBtn');
    const weekLabel = document.getElementById('weeklyPerfWeekLabel');
    const weekMenu = document.getElementById('weeklyPerfWeekMenu');
    const subtitleEl = document.getElementById('weeklyPerfSubtitle');

    const mode = this.weeklyPerfState.mode || 'all';

    // Update active state in mode dropdown
    if (modeMenu) {
      modeMenu.querySelectorAll('.weekly-perf-menu-item').forEach(item => {
        const itemMode = item.getAttribute('data-mode');
        item.classList.toggle('active', itemMode === mode);
      });
    }

    // Set default month if not selected or no longer available
    if (months.length > 0) {
      if (!this.weeklyPerfState.selectedMonth || !months.some(m => m.key === this.weeklyPerfState.selectedMonth)) {
        this.weeklyPerfState.selectedMonth = months[0].key;
      }
    } else {
      this.weeklyPerfState.selectedMonth = null;
    }

    const currentMonthObj = months.find(m => m.key === this.weeklyPerfState.selectedMonth) || (months.length > 0 ? months[0] : null);

    // Populate Month Menu
    if (monthMenu) {
      monthMenu.innerHTML = '';
      months.forEach(m => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `weekly-perf-menu-item ${m.key === this.weeklyPerfState.selectedMonth ? 'active' : ''}`;
        btn.innerText = m.label;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.weeklyPerfState.selectedMonth = m.key;
          this.weeklyPerfState.selectedWeek = null; // reset week when month changes
          if (monthMenu) monthMenu.classList.remove('active');
          this.renderWeeklyPerformance();
        });
        monthMenu.appendChild(btn);
      });
    }

    // Compute weeks for selected month
    let weeks = [];
    if (currentMonthObj) {
      const tradesInMonth = (trades || []).filter(t => {
        const dStr = TradeAnalytics.getTradeDate(t);
        return dStr && dStr.startsWith(currentMonthObj.key);
      });
      weeks = this.getWeeksForMonth(currentMonthObj.year, currentMonthObj.month, tradesInMonth);
    }

    // Set default week if not selected or no longer valid
    if (weeks.length > 0) {
      if (!this.weeklyPerfState.selectedWeek || !weeks.some(w => w.weekKey === this.weeklyPerfState.selectedWeek)) {
        this.weeklyPerfState.selectedWeek = weeks[0].weekKey;
        this.weeklyPerfState.weekStart = weeks[0].startStr;
        this.weeklyPerfState.weekEnd = weeks[0].endStr;
      }
    } else {
      this.weeklyPerfState.selectedWeek = null;
      this.weeklyPerfState.weekStart = null;
      this.weeklyPerfState.weekEnd = null;
    }

    const currentWeekObj = weeks.find(w => w.weekKey === this.weeklyPerfState.selectedWeek) || (weeks.length > 0 ? weeks[0] : null);
    if (currentWeekObj) {
      this.weeklyPerfState.weekStart = currentWeekObj.startStr;
      this.weeklyPerfState.weekEnd = currentWeekObj.endStr;
    }

    // Populate Week Menu
    if (weekMenu) {
      weekMenu.innerHTML = '';
      weeks.forEach(w => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `weekly-perf-menu-item ${w.weekKey === this.weeklyPerfState.selectedWeek ? 'active' : ''}`;
        btn.innerText = w.label;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.weeklyPerfState.selectedWeek = w.weekKey;
          this.weeklyPerfState.weekStart = w.startStr;
          this.weeklyPerfState.weekEnd = w.endStr;
          if (weekMenu) weekMenu.classList.remove('active');
          this.renderWeeklyPerformance();
        });
        weekMenu.appendChild(btn);
      });
    }

    // Update visibility and labels based on active mode
    if (mode === 'all') {
      if (modeLabel) modeLabel.innerText = 'All Data';
      if (monthWrapper) monthWrapper.style.display = 'none';
      if (weekWrapper) weekWrapper.style.display = 'none';
      if (subtitleEl) subtitleEl.innerText = 'Net P&L by day of the week (All Data)';
    } else if (mode === 'month') {
      if (modeLabel) modeLabel.innerText = 'By Month';
      if (monthWrapper) monthWrapper.style.display = 'inline-block';
      if (weekWrapper) weekWrapper.style.display = 'none';
      if (monthLabel) monthLabel.innerText = currentMonthObj ? currentMonthObj.label : 'Select Month';
      if (subtitleEl) subtitleEl.innerText = currentMonthObj ? `Net P&L by day (${currentMonthObj.label})` : 'Net P&L by day of the week';
    } else if (mode === 'week') {
      if (modeLabel) modeLabel.innerText = 'By Week';
      if (monthWrapper) monthWrapper.style.display = 'inline-block';
      if (weekWrapper) weekWrapper.style.display = 'inline-block';
      if (monthLabel) monthLabel.innerText = currentMonthObj ? currentMonthObj.label : 'Select Month';
      if (weekLabel) weekLabel.innerText = currentWeekObj ? currentWeekObj.label : 'Select Week';
      if (subtitleEl) subtitleEl.innerText = currentWeekObj ? `Net P&L by day (${currentWeekObj.label})` : 'Net P&L by day of the week';
    }

    // Trigger Chart.js render
    if (typeof ChartManager !== 'undefined') {
      ChartManager.renderWeeklyPerformanceChart(trades, {
        mode,
        monthKey: currentMonthObj ? currentMonthObj.key : null,
        weekKey: currentWeekObj ? currentWeekObj.weekKey : null,
        weekStart: this.weeklyPerfState.weekStart,
        weekEnd: this.weeklyPerfState.weekEnd
      });
    }
  },

  /**
   * Initialize P&L Performance Dropdowns, Range Selectors, and Event Listeners
   */
  initPnLPerformance() {
    const modeBtn = document.getElementById('pnlPerfModeBtn');
    const modeMenu = document.getElementById('pnlPerfModeMenu');
    const monthBtn = document.getElementById('pnlPerfMonthBtn');
    const monthMenu = document.getElementById('pnlPerfMonthMenu');
    const yearBtn = document.getElementById('pnlPerfYearBtn');
    const yearMenu = document.getElementById('pnlPerfYearMenu');
    const applyBtn = document.getElementById('pnlPerfApplyBtn');
    const cancelBtn = document.getElementById('pnlPerfCancelBtn');
    const startInput = document.getElementById('pnlPerfStartDate');
    const endInput = document.getElementById('pnlPerfEndDate');

    const closeAllPnLMenus = () => {
      if (modeMenu) modeMenu.classList.remove('active');
      if (monthMenu) monthMenu.classList.remove('active');
      if (yearMenu) yearMenu.classList.remove('active');
      if (modeBtn) modeBtn.setAttribute('aria-expanded', 'false');
      if (monthBtn) monthBtn.setAttribute('aria-expanded', 'false');
      if (yearBtn) yearBtn.setAttribute('aria-expanded', 'false');
    };

    if (modeBtn && modeMenu) {
      modeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = modeMenu.classList.contains('active');
        closeAllPnLMenus();
        if (!isOpen) {
          modeMenu.classList.add('active');
          modeBtn.setAttribute('aria-expanded', 'true');
        }
      });

      modeMenu.querySelectorAll('.pnl-perf-menu-item').forEach(item => {
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          const mode = item.getAttribute('data-mode') || 'all';
          this.pnlPerfState.mode = mode;
          closeAllPnLMenus();
          this.renderPnLPerformance();
        });
      });
    }

    if (monthBtn && monthMenu) {
      monthBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = monthMenu.classList.contains('active');
        closeAllPnLMenus();
        if (!isOpen) {
          monthMenu.classList.add('active');
          monthBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (yearBtn && yearMenu) {
      yearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = yearMenu.classList.contains('active');
        closeAllPnLMenus();
        if (!isOpen) {
          yearMenu.classList.add('active');
          yearBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }

    if (applyBtn) {
      applyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const startVal = startInput ? startInput.value : '';
        const endVal = endInput ? endInput.value : '';
        if (startVal && endVal && startVal > endVal) {
          this.showToast('Start date must be before or equal to End date', 'warning');
          return;
        }
        this.pnlPerfState.customStart = startVal || null;
        this.pnlPerfState.customEnd = endVal || null;
        this.renderPnLPerformance();
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pnlPerfState.mode = 'all';
        this.renderPnLPerformance();
      });
    }

    // Close menus on outside click
    document.addEventListener('click', () => {
      closeAllPnLMenus();
    });
  },

  /**
   * Extract dynamic months and years from trades for P&L Performance
   */
  getPnLPerfOptions(trades) {
    const monthNames = (typeof TradeAnalytics !== 'undefined' && TradeAnalytics.MONTH_NAMES)
      ? TradeAnalytics.MONTH_NAMES
      : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const monthMap = {};
    const yearSet = new Set();
    let minDate = null;
    let maxDate = null;

    (trades || []).forEach(t => {
      const dStr = TradeAnalytics.getTradeDate(t);
      if (dStr && dStr.length >= 10) {
        if (!minDate || dStr < minDate) minDate = dStr;
        if (!maxDate || dStr > maxDate) maxDate = dStr;

        const yStr = dStr.slice(0, 4);
        yearSet.add(yStr);

        const mKey = dStr.slice(0, 7);
        if (!monthMap[mKey]) {
          const parts = mKey.split('-').map(Number);
          const y = parts[0];
          const m = parts[1];
          monthMap[mKey] = {
            key: mKey,
            year: y,
            month: m,
            label: `${monthNames[m - 1]} ${y}`,
            tradesCount: 0
          };
        }
        monthMap[mKey].tradesCount++;
      }
    });

    // Populate all 12 months for every present year (or current year) so all 12 months are accessible in order
    const yearsToGenerate = yearSet.size > 0 ? Array.from(yearSet) : [String(new Date().getFullYear())];
    yearsToGenerate.forEach(yrStr => {
      const yr = parseInt(yrStr, 10);
      for (let m = 1; m <= 12; m++) {
        const mKey = `${yr}-${String(m).padStart(2, '0')}`;
        if (!monthMap[mKey]) {
          monthMap[mKey] = {
            key: mKey,
            year: yr,
            month: m,
            label: `${monthNames[m - 1]} ${yr}`,
            tradesCount: 0
          };
        }
      }
    });

    const months = Object.values(monthMap).sort((a, b) => b.key.localeCompare(a.key));
    const years = Array.from(yearSet).sort((a, b) => b.localeCompare(a));

    return { months, years, minDate, maxDate };
  },

  /**
   * Render and update the P&L Performance Filter UI, Metrics, and Chart
   */
  renderPnLPerformance() {
    const trades = Array.isArray(this.filteredTrades) ? this.filteredTrades : [];
    const { months, years, minDate, maxDate } = this.getPnLPerfOptions(trades);

    const modeBtn = document.getElementById('pnlPerfModeBtn');
    const modeLabel = document.getElementById('pnlPerfModeLabel');
    const modeMenu = document.getElementById('pnlPerfModeMenu');
    const monthWrapper = document.getElementById('pnlPerfMonthWrapper');
    const monthBtn = document.getElementById('pnlPerfMonthBtn');
    const monthLabel = document.getElementById('pnlPerfMonthLabel');
    const monthMenu = document.getElementById('pnlPerfMonthMenu');
    const yearWrapper = document.getElementById('pnlPerfYearWrapper');
    const yearBtn = document.getElementById('pnlPerfYearBtn');
    const yearLabel = document.getElementById('pnlPerfYearLabel');
    const yearMenu = document.getElementById('pnlPerfYearMenu');
    const customWrapper = document.getElementById('pnlPerfCustomWrapper');
    const startInput = document.getElementById('pnlPerfStartDate');
    const endInput = document.getElementById('pnlPerfEndDate');
    const subtitleEl = document.getElementById('pnlPerfSubtitle');

    const totalEarnedEl = document.getElementById('pnlPerfTotalEarned');
    const totalEarnedSubEl = document.getElementById('pnlPerfTotalEarnedSub');
    const totalLostEl = document.getElementById('pnlPerfTotalLost');
    const totalLostSubEl = document.getElementById('pnlPerfTotalLostSub');
    const netPnLEl = document.getElementById('pnlPerfNetPnL');
    const netPnLSubEl = document.getElementById('pnlPerfNetPnLSub');

    const mode = this.pnlPerfState.mode || 'all';

    // Update active state in mode dropdown
    if (modeMenu) {
      modeMenu.querySelectorAll('.pnl-perf-menu-item').forEach(item => {
        const itemMode = item.getAttribute('data-mode');
        item.classList.toggle('active', itemMode === mode);
      });
    }

    // Dynamic month selection state
    if (months.length > 0) {
      if (!this.pnlPerfState.selectedMonth || !months.some(m => m.key === this.pnlPerfState.selectedMonth)) {
        this.pnlPerfState.selectedMonth = months[0].key;
      }
    } else {
      this.pnlPerfState.selectedMonth = null;
    }
    const currentMonthObj = months.find(m => m.key === this.pnlPerfState.selectedMonth) || (months.length > 0 ? months[0] : null);

    // Populate Month Menu
    if (monthMenu) {
      monthMenu.innerHTML = '';
      months.forEach(m => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pnl-perf-menu-item ${m.key === this.pnlPerfState.selectedMonth ? 'active' : ''}`;
        btn.innerText = m.label;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.pnlPerfState.selectedMonth = m.key;
          if (monthMenu) monthMenu.classList.remove('active');
          this.renderPnLPerformance();
        });
        monthMenu.appendChild(btn);
      });
    }

    // Dynamic year selection state
    if (years.length > 0) {
      if (!this.pnlPerfState.selectedYear || !years.includes(String(this.pnlPerfState.selectedYear))) {
        this.pnlPerfState.selectedYear = years[0];
      }
    } else {
      this.pnlPerfState.selectedYear = null;
    }

    // Populate Year Menu
    if (yearMenu) {
      yearMenu.innerHTML = '';
      years.forEach(y => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pnl-perf-menu-item ${y === String(this.pnlPerfState.selectedYear) ? 'active' : ''}`;
        btn.innerText = y;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.pnlPerfState.selectedYear = y;
          if (yearMenu) yearMenu.classList.remove('active');
          this.renderPnLPerformance();
        });
        yearMenu.appendChild(btn);
      });
    }

    // Set default custom dates if not already set
    if (minDate && maxDate) {
      if (startInput && !startInput.value) startInput.value = minDate;
      if (endInput && !endInput.value) endInput.value = maxDate;
      if (!this.pnlPerfState.customStart && mode === 'custom') this.pnlPerfState.customStart = minDate;
      if (!this.pnlPerfState.customEnd && mode === 'custom') this.pnlPerfState.customEnd = maxDate;
    }

    // Update UI controls visibility and labels
    if (mode === 'all') {
      if (modeLabel) modeLabel.innerText = 'All Time';
      if (monthWrapper) monthWrapper.style.display = 'none';
      if (yearWrapper) yearWrapper.style.display = 'none';
      if (customWrapper) customWrapper.style.display = 'none';
      if (subtitleEl) subtitleEl.innerText = 'Realized profit & loss over all loaded trade data';
    } else if (mode === 'monthly') {
      if (modeLabel) modeLabel.innerText = 'Monthly';
      if (monthWrapper) monthWrapper.style.display = 'inline-block';
      if (yearWrapper) yearWrapper.style.display = 'none';
      if (customWrapper) customWrapper.style.display = 'none';
      if (monthLabel) monthLabel.innerText = currentMonthObj ? currentMonthObj.label : 'Select Month';
      if (subtitleEl) subtitleEl.innerText = currentMonthObj ? `Realized profit & loss for ${currentMonthObj.label}` : 'Realized profit & loss for selected month';
    } else if (mode === 'yearly') {
      if (modeLabel) modeLabel.innerText = 'Yearly';
      if (monthWrapper) monthWrapper.style.display = 'none';
      if (yearWrapper) yearWrapper.style.display = 'inline-block';
      if (customWrapper) customWrapper.style.display = 'none';
      if (yearLabel) yearLabel.innerText = this.pnlPerfState.selectedYear || 'Select Year';
      if (subtitleEl) subtitleEl.innerText = this.pnlPerfState.selectedYear ? `Realized profit & loss for year ${this.pnlPerfState.selectedYear}` : 'Realized profit & loss for selected year';
    } else if (mode === 'custom') {
      if (modeLabel) modeLabel.innerText = 'Custom';
      if (monthWrapper) monthWrapper.style.display = 'none';
      if (yearWrapper) yearWrapper.style.display = 'none';
      if (customWrapper) customWrapper.style.display = 'flex';
      const sDate = this.pnlPerfState.customStart || (startInput ? startInput.value : '');
      const eDate = this.pnlPerfState.customEnd || (endInput ? endInput.value : '');
      if (subtitleEl) subtitleEl.innerText = (sDate && eDate) ? `Realized profit & loss from ${sDate} to ${eDate}` : 'Realized profit & loss for custom date range';
    }

    // Filter scoped trades for metrics calculations
    let scopedTrades = trades || [];
    if (mode === 'monthly' && this.pnlPerfState.selectedMonth) {
      scopedTrades = (trades || []).filter(t => {
        const dStr = TradeAnalytics.getTradeDate(t).slice(0, 7);
        return dStr === this.pnlPerfState.selectedMonth;
      });
    } else if (mode === 'yearly' && this.pnlPerfState.selectedYear) {
      scopedTrades = (trades || []).filter(t => {
        const dStr = TradeAnalytics.getTradeDate(t).slice(0, 4);
        return dStr === String(this.pnlPerfState.selectedYear);
      });
    } else if (mode === 'custom') {
      const s = this.pnlPerfState.customStart || (startInput ? startInput.value : '');
      const e = this.pnlPerfState.customEnd || (endInput ? endInput.value : '');
      scopedTrades = (trades || []).filter(t => {
        const dStr = TradeAnalytics.getTradeDate(t);
        return dStr && (!s || dStr >= s) && (!e || dStr <= e);
      });
    }

    // Compute Metrics: Total Earned, Total Lost, Net P&L
    let totalEarned = 0;
    let totalLost = 0;
    let winCount = 0;
    let lossCount = 0;

    scopedTrades.forEach(t => {
      const pnl = Number(t.profit) || 0;
      if (pnl > 0) {
        totalEarned += pnl;
        winCount++;
      } else if (pnl < 0) {
        totalLost += pnl; // keeps negative value
        lossCount++;
      }
    });

    const netPnL = totalEarned + totalLost;

    // Render Metrics Numbers with Currency
    if (totalEarnedEl) {
      if (totalEarned > 0) {
        totalEarnedEl.innerText = TradeAnalytics.formatCurrency(totalEarned, true);
        totalEarnedEl.className = 'pnl-perf-metric-value profit';
      } else {
        totalEarnedEl.innerText = TradeAnalytics.formatCurrency(0, false);
        totalEarnedEl.className = 'pnl-perf-metric-value';
      }
    }
    if (totalEarnedSubEl) {
      totalEarnedSubEl.innerText = `${winCount} winning trade${winCount === 1 ? '' : 's'}`;
    }

    if (totalLostEl) {
      if (totalLost < 0) {
        totalLostEl.innerText = TradeAnalytics.formatCurrency(totalLost, true);
        totalLostEl.className = 'pnl-perf-metric-value loss';
      } else {
        totalLostEl.innerText = TradeAnalytics.formatCurrency(0, false);
        totalLostEl.className = 'pnl-perf-metric-value';
      }
    }
    if (totalLostSubEl) {
      totalLostSubEl.innerText = `${lossCount} losing trade${lossCount === 1 ? '' : 's'}`;
    }

    if (netPnLEl) {
      if (scopedTrades.length === 0) {
        netPnLEl.innerText = TradeAnalytics.formatCurrency(0, false);
        netPnLEl.className = 'pnl-perf-metric-value';
      } else {
        netPnLEl.innerText = TradeAnalytics.formatCurrency(netPnL, true);
        netPnLEl.className = `pnl-perf-metric-value ${netPnL > 0 ? 'profit' : (netPnL < 0 ? 'loss' : '')}`;
      }
    }
    if (netPnLSubEl) {
      netPnLSubEl.innerText = `${scopedTrades.length} total trade${scopedTrades.length === 1 ? '' : 's'}`;
    }

    // Trigger Chart.js Line Graph render
    if (typeof ChartManager !== 'undefined') {
      ChartManager.renderPnLPerformanceChart(trades, {
        mode,
        selectedMonth: currentMonthObj ? currentMonthObj.key : null,
        selectedYear: this.pnlPerfState.selectedYear,
        customStart: this.pnlPerfState.customStart || (startInput ? startInput.value : null),
        customEnd: this.pnlPerfState.customEnd || (endInput ? endInput.value : null)
      });
    }
  },

  /**
   * Reload active workspace cleanly from current StorageManager namespace
   */
  reloadWorkspaceFromStorage() {
    this.trades = StorageManager.getTrades();
    if (typeof StorageManager !== 'undefined' && typeof StorageManager.getSelectedAccount === 'function') {
      this.selectedAccount = StorageManager.getSelectedAccount() || 'all';
    } else {
      this.selectedAccount = 'all';
    }
    this._miniCalInitialized = false;
    this.customStartDate = '';
    this.customEndDate = '';
    if (this.reportState) {
      if (this.reportState.preset === 'custom') {
        this.reportState.startDate = '';
        this.reportState.endDate = '';
        this.reportState._presetInitialized = false;
        const repStartEl = document.getElementById('reportStartDate');
        const repEndEl = document.getElementById('reportEndDate');
        if (repStartEl) repStartEl.value = '';
        if (repEndEl) repEndEl.value = '';
      }
    }
    if (typeof CalendarManager !== 'undefined') {
      CalendarManager._initialized = false;
    }

    this.initCurrency();

    this.processTrades();
    if (this.activeView === 'analytics' || this.activeView === 'journal') {
      this.renderAnalyticsView();
    }
    if (this.activeView === 'settings') {
      this.refreshCloudBackupsList();
    }
    this.updateCloudSyncUI();
  },

  /**
   * Bind Google Auth & Google Drive Cloud Sync UI Event Listeners
   */
  bindCloudEvents() {
    if (this._cloudEventsBound) return;
    this._cloudEventsBound = true;

    const triggerBtn = document.getElementById('btnGoogleAccountTrigger');
    const dropdown = document.getElementById('googleAccountDropdown');
    const control = document.getElementById('googleAccountControl');

    const closeDropdown = () => {
      if (dropdown) dropdown.classList.remove('active');
      if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'false');
    };

    if (triggerBtn) {
      triggerBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const state = typeof CloudSyncManager !== 'undefined' ? CloudSyncManager.getState() : { isCloudActive: false };
        const hasAppSession = typeof AuthSessionManager !== 'undefined' && AuthSessionManager.isAuthenticated();
        if (!state.isCloudActive && !hasAppSession) {
          this.triggerGoogleSignIn({ selectAccount: true });
          return;
        }
        if (dropdown) {
          const acctWrap = document.getElementById('headerAccountSelectorWrap');
          const acctBtn = document.getElementById('headerAccountSelectorBtn');
          if (acctWrap) acctWrap.classList.remove('open');
          if (acctBtn) acctBtn.setAttribute('aria-expanded', 'false');
          const dateWrap = document.getElementById('headerDateFilterWrap');
          const dateBtn = document.getElementById('headerDateRangeBtn');
          if (dateWrap) dateWrap.classList.remove('open');
          if (dateBtn) dateBtn.setAttribute('aria-expanded', 'false');
          const next = !dropdown.classList.contains('active');
          dropdown.classList.toggle('active', next);
          triggerBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (dropdown && dropdown.classList.contains('active') && control && !control.contains(e.target)) {
        closeDropdown();
      }
    });

    const sidebarStorageCard = document.getElementById('sidebarStorageCard');
    if (sidebarStorageCard) {
      sidebarStorageCard.addEventListener('click', () => {
        this.switchView('settings');
        setTimeout(() => {
          const card = document.getElementById('googleCloudSettingsCard');
          if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      });
    }

    // Dropdown buttons
    const dropResolve = document.getElementById('btnGoogleDropdownResolveMig');
    const dropReconnect = document.getElementById('btnGoogleDropdownReconnect');
    const dropSync = document.getElementById('btnGoogleDropdownSync');
    const dropUploadCSV = document.getElementById('btnGoogleDropdownUploadCSV');
    const dropSwitch = document.getElementById('btnGoogleDropdownSwitch');
    const dropSettings = document.getElementById('btnGoogleDropdownSettings');
    const dropSignOut = document.getElementById('btnGoogleDropdownSignOut');

    // Graceful avatar image error fallback -> show initials
    [
      { imgId: 'googleHeaderAvatar', initId: 'googleHeaderInitials', displayMode: 'inline-flex' },
      { imgId: 'googleDropdownAvatar', initId: 'googleDropdownInitials', displayMode: 'block' },
      { imgId: 'cloudSettingsAvatar', initId: 'cloudSettingsInitials', displayMode: 'block' }
    ].forEach(({ imgId, initId, displayMode }) => {
      const imgEl = document.getElementById(imgId);
      const initEl = document.getElementById(initId);
      if (imgEl) {
        imgEl.addEventListener('error', () => {
          imgEl.style.display = 'none';
          if (initEl) initEl.style.display = displayMode;
        });
      }
    });

    if (dropResolve) {
      dropResolve.addEventListener('click', () => {
        closeDropdown();
        this.openCloudMigrationModal();
      });
    }
    if (dropReconnect) {
      dropReconnect.addEventListener('click', () => {
        closeDropdown();
        this.triggerGoogleReconnect();
      });
    }
    if (dropSync) {
      dropSync.addEventListener('click', () => {
        closeDropdown();
        this.triggerCloudSyncNow();
      });
    }
    if (dropUploadCSV) {
      dropUploadCSV.addEventListener('click', () => {
        closeDropdown();
        this.openUploadModal();
      });
    }
    if (dropSwitch) {
      dropSwitch.addEventListener('click', () => {
        closeDropdown();
        this.triggerGoogleSignIn({ selectAccount: true });
      });
    }
    if (dropSettings) {
      dropSettings.addEventListener('click', () => {
        closeDropdown();
        this.switchView('settings');
      });
    }
    if (dropSignOut) {
      dropSignOut.addEventListener('click', () => {
        closeDropdown();
        this.triggerGoogleSignOut();
      });
    }

    // Settings panel buttons
    const setSignIn = document.getElementById('btnSettingsGoogleSignIn');
    const setReconnect = document.getElementById('btnSettingsGoogleReconnect');
    const setSwitch = document.getElementById('btnSettingsGoogleSwitch');
    const setSignOut = document.getElementById('btnSettingsGoogleSignOut');
    const setResolveMig = document.getElementById('btnSettingsResolveMigration');
    const setSyncNow = document.getElementById('btnSettingsSyncNow');
    const setBackupNow = document.getElementById('btnSettingsBackupNow');
    const setRestoreCloud = document.getElementById('btnSettingsRestoreCloud');
    const setRefreshBackups = document.getElementById('btnSettingsRefreshBackups');

    if (setSignIn) setSignIn.addEventListener('click', () => this.triggerGoogleSignIn({ selectAccount: true }));
    if (setReconnect) setReconnect.addEventListener('click', () => this.triggerGoogleReconnect());
    if (setSwitch) setSwitch.addEventListener('click', () => this.triggerGoogleSignIn({ selectAccount: true }));
    if (setSignOut) setSignOut.addEventListener('click', () => this.triggerGoogleSignOut());
    if (setResolveMig) setResolveMig.addEventListener('click', () => this.openCloudMigrationModal());
    if (setSyncNow) setSyncNow.addEventListener('click', () => this.triggerCloudSyncNow());
    if (setBackupNow) setBackupNow.addEventListener('click', () => this.triggerCreateCloudBackup());
    if (setRestoreCloud) setRestoreCloud.addEventListener('click', () => this.triggerRestoreFromCloud());
    if (setRefreshBackups) setRefreshBackups.addEventListener('click', () => this.refreshCloudBackupsList());

    // Cloud Migration modal buttons
    const migCloseBtn = document.getElementById('closeCloudMigrationModalBtn');
    const migDeferBtn = document.getElementById('btnDeferCloudMigration');
    const migSignOutBtn = document.getElementById('btnSignOutFromMigration');
    const migConfirmBtn = document.getElementById('btnConfirmCloudMigration');

    if (migCloseBtn) migCloseBtn.addEventListener('click', () => this.closeCloudMigrationModal());
    if (migDeferBtn) migDeferBtn.addEventListener('click', () => this.closeCloudMigrationModal());
    if (migSignOutBtn) {
      migSignOutBtn.addEventListener('click', async () => {
        this.closeCloudMigrationModal();
        await this.triggerGoogleSignOut();
      });
    }
    if (migConfirmBtn) {
      migConfirmBtn.addEventListener('click', () => this.confirmCloudMigrationChoice());
    }
  },

  async triggerGoogleSignIn(options = { selectAccount: true }) {
    if (typeof GoogleAuthManager === 'undefined') return;
    try {
      const rememberMe = typeof AuthSessionManager !== 'undefined' ? AuthSessionManager.rememberMe : true;
      const res = await GoogleAuthManager.signIn(Object.assign({ rememberMe }, options));
      if (res && res.redirected) return;
      if (res && res.account && res.account.email) {
        this.showToast(`Signed in as ${res.account.email}`, 'success');
      }
    } catch (err) {
      this.showToast((err && err.message) || 'Google Sign-In did not complete.', 'error');
    }
  },

  async triggerGoogleReconnect() {
    if (typeof GoogleAuthManager === 'undefined') return;
    try {
      const rememberMe = typeof AuthSessionManager !== 'undefined' ? AuthSessionManager.rememberMe : true;
      const res = await GoogleAuthManager.reconnect({ selectAccount: false, rememberMe });
      if (res && res.redirected) return;
      if (res && res.account && res.account.email) {
        this.showToast(`Reconnected ${res.account.email}`, 'success');
      }
    } catch (err) {
      this.showToast((err && err.message) || 'Failed to reconnect Google session.', 'error');
    }
  },

  _handleAuthSessionEvent(authSession) {
    if (!authSession) return;
    const ev = authSession.eventType;

    if (ev === 'session_unlocked') {
      if (typeof AuthUIController !== 'undefined') {
        AuthUIController.setLocked(false);
      }
      this.updateGatewayUserUI(authSession.detail?.user);
      let activeApp = null;
      try {
        activeApp = sessionStorage.getItem(this.GATEWAY_ACTIVE_APP_KEY);
      } catch (e) {}
      if (activeApp !== 'tradesync') {
        this.openGatewayHub();
      }
      this.updateCloudSyncUI();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('resize'));
          }
          if (this.currentMetrics && typeof ChartManager !== 'undefined') {
            ChartManager.updateDashboardCharts(this.currentMetrics);
          }
        });
      }
      if (this._deferredCloudMigration) {
        this._deferredCloudMigration = false;
        setTimeout(() => this.openCloudMigrationModal(), 80);
      }
      if (authSession.detail?.user?.email && !this._suppressNextUnlockToast) {
        this.showToast(`Signed in as ${authSession.detail.user.email}`, 'success');
      }
      this._suppressNextUnlockToast = false;
    } else if (ev === 'session_locked') {
      try {
        sessionStorage.removeItem(this.GATEWAY_ACTIVE_APP_KEY);
      } catch (e) {}
      this.closeGatewayHub();
      this._deferredCloudMigration = false;
      this.closeCloudMigrationModal();
      const dropdown = document.getElementById('googleAccountDropdown');
      const triggerBtn = document.getElementById('btnGoogleAccountTrigger');
      if (dropdown) dropdown.classList.remove('active');
      if (triggerBtn) triggerBtn.setAttribute('aria-expanded', 'false');

      if (typeof AuthUIController !== 'undefined') {
        AuthUIController.setLocked(true);
        if (typeof AuthUIController.switchTab === 'function') {
          AuthUIController.switchTab('login');
        }
        AuthUIController.syncFromSessionState();
      }
      this.updateCloudSyncUI();
    }
  },

  async triggerGoogleSignOut() {
    if (this._signingOut) return;
    this._signingOut = true;

    const signOutButtons = [
      document.getElementById('btnGoogleDropdownSignOut'),
      document.getElementById('btnSettingsGoogleSignOut'),
      document.getElementById('btnSignOutFromMigration')
    ].filter(Boolean);
    const prevTexts = signOutButtons.map((btn) => btn.textContent);
    signOutButtons.forEach((btn) => {
      btn.disabled = true;
      btn.textContent = 'Signing out...';
    });

    try {
      if (typeof AuthSessionManager !== 'undefined') {
        await AuthSessionManager.signOut({ clearGoogle: true });
      } else if (typeof GoogleAuthManager !== 'undefined') {
        await GoogleAuthManager.signOut();
      }
      this.showToast('Signed out cleanly. Your Google Drive files and backups remain preserved.', 'info');
    } catch (err) {
      this.showToast((err && err.message) || 'Sign out failed. Please try again.', 'error');
    } finally {
      this._signingOut = false;
      signOutButtons.forEach((btn, idx) => {
        btn.disabled = false;
        btn.textContent = prevTexts[idx] || 'Sign Out';
      });
    }
  },

  async triggerCloudSyncNow() {
    if (typeof CloudSyncManager === 'undefined') return;
    const state = CloudSyncManager.getState();
    if (state.status === 'auth_expired') {
      await this.triggerGoogleReconnect();
      return;
    }
    try {
      const res = await CloudSyncManager.syncNow({ fullCheck: true, reason: 'manual' });
      if (res && res.skipped) {
        if (res.reason === 'migration_pending') {
          this.openCloudMigrationModal();
          return;
        }
        if (res.reason === 'auth_expired') {
          await this.triggerGoogleReconnect();
          return;
        }
        if (res.reason === 'offline') {
          this.showToast('You are offline. Changes stay saved locally and will sync when back online.', 'info');
          return;
        }
        return;
      }
      this.showToast('Synced cleanly with My Drive / TradeFourge!', 'success');
      this.refreshCloudBackupsList();
    } catch (err) {
      this.showToast((err && err.message) || 'Cloud sync failed.', 'error');
    }
  },

  async triggerCreateCloudBackup() {
    if (typeof CloudSyncManager === 'undefined') return;
    try {
      const file = await CloudSyncManager.createManualBackup('manual');
      this.showToast(`Saved backup ${file?.name || 'snapshot'} to TradeFourge / Backups!`, 'success');
      this.refreshCloudBackupsList();
    } catch (err) {
      this.showToast((err && err.message) || 'Could not create Drive backup.', 'error');
    }
  },

  async triggerRestoreFromCloud() {
    if (typeof CloudSyncManager === 'undefined') return;
    if (!confirm('Restore latest data from My Drive / TradeFourge / User Data? A safety backup of your current browser data will be saved to Backups/ first.')) {
      return;
    }
    try {
      const res = await CloudSyncManager.restoreFromCloud({ createSafetyBackupFirst: true });
      this.showToast(`Restored ${res.restoredTrades} trades from Google Drive.`, 'success');
      this.refreshCloudBackupsList();
    } catch (err) {
      this.showToast((err && err.message) || 'Failed to restore from Google Drive.', 'error');
    }
  },

  async refreshCloudBackupsList() {
    const container = document.getElementById('cloudBackupsListContainer');
    if (!container || typeof CloudSyncManager === 'undefined') return;

    const state = CloudSyncManager.getState();
    if (!state.isCloudActive || !state.auth.hasValidToken) {
      container.innerHTML = '<div class="cloud-backup-empty">Reconnect your Google session to list cloud backups.</div>';
      return;
    }

    container.innerHTML = '<div class="cloud-backup-empty">Loading backups from My Drive / TradeFourge / Backups...</div>';
    try {
      const backups = await CloudSyncManager.listCloudBackups(8);
      if (!backups || backups.length === 0) {
        container.innerHTML = '<div class="cloud-backup-empty">No backup snapshots yet in My Drive / TradeFourge / Backups.</div>';
        return;
      }

      container.innerHTML = backups.map(b => {
        const dt = b.createdTime ? new Date(b.createdTime).toLocaleString() : '';
        const sizeKb = b.size ? ` • ${(Number(b.size) / 1024).toFixed(1)} KB` : '';
        const safeId = this.escapeHTML(b.id);
        const safeName = this.escapeHTML(b.name);
        return `
          <div class="cloud-backup-item">
            <div class="cloud-backup-info">
              <div class="cloud-backup-name">${safeName}</div>
              <div class="cloud-backup-meta">${this.escapeHTML(dt)}${sizeKb}</div>
            </div>
            <div class="cloud-backup-actions">
              <button type="button" class="btn-secondary" data-backup-id="${safeId}">Restore</button>
              <button type="button" class="btn-danger-outline cloud-backup-delete-btn" data-delete-backup-id="${safeId}" data-backup-name="${safeName}" title="Delete backup ${safeName}" aria-label="Delete backup ${safeName}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                  <path d="M10 11v6"></path>
                  <path d="M14 11v6"></path>
                  <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                </svg>
              </button>
            </div>
          </div>
        `;
      }).join('');

      container.querySelectorAll('button[data-backup-id]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const fileId = btn.getAttribute('data-backup-id');
          if (!confirm('Restore from this backup snapshot? A safety backup of your current state will be saved first.')) {
            return;
          }
          const row = btn.closest('.cloud-backup-item');
          const rowButtons = row ? Array.from(row.querySelectorAll('button')) : [btn];
          rowButtons.forEach(b => { b.disabled = true; });
          btn.innerText = 'Restoring...';
          try {
            const res = await CloudSyncManager.restoreFromBackupFileId(fileId);
            this.showToast(`Restored ${res.restoredTrades} trades from selected backup.`, 'success');
            this.refreshCloudBackupsList();
          } catch (err) {
            this.showToast((err && err.message) || 'Failed to restore backup.', 'error');
            rowButtons.forEach(b => { b.disabled = false; });
            btn.innerText = 'Restore';
          }
        });
      });

      container.querySelectorAll('button[data-delete-backup-id]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const fileId = btn.getAttribute('data-delete-backup-id');
          const backupName = btn.getAttribute('data-backup-name') || 'this backup';
          if (!confirm(`Delete backup "${backupName}" permanently from My Drive / TradeFourge / Backups? This cannot be undone.`)) {
            return;
          }
          const row = btn.closest('.cloud-backup-item');
          const rowButtons = row ? Array.from(row.querySelectorAll('button')) : [btn];
          rowButtons.forEach(b => { b.disabled = true; });
          btn.classList.add('is-deleting');
          try {
            await CloudSyncManager.deleteCloudBackup(fileId);
            this.showToast(`Deleted backup ${backupName}.`, 'success');
            this.refreshCloudBackupsList();
          } catch (err) {
            this.showToast((err && err.message) || 'Failed to delete backup.', 'error');
            rowButtons.forEach(b => { b.disabled = false; });
            btn.classList.remove('is-deleting');
            if (err && (err.code === 'NOT_FOUND' || err.code === 'AUTH_EXPIRED')) {
              this.refreshCloudBackupsList();
            }
          }
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="cloud-backup-empty">${this.escapeHTML((err && err.message) || 'Could not load cloud backups.')}</div>`;
    }
  },

  _handleCloudSyncEvent(cloudState) {
    if (!cloudState) return;
    const ev = cloudState.eventType;

    if (ev === 'workspace_reloaded') {
      this.reloadWorkspaceFromStorage();
      return;
    }

    if (ev === 'migration_required') {
      this.updateCloudSyncUI();
      this.openCloudMigrationModal();
      return;
    }

    if (ev === 'conflict_resolved' && cloudState.detail?.conflicts?.length > 0) {
      this.showToast(`Resolved ${cloudState.detail.conflicts.length} cloud sync conflict(s) safely; remote snapshot backed up.`, 'info');
    } else if (ev === 'auth_expired') {
      this.showToast('Google session expired — reconnect to resume Drive sync. Changes stay queued locally.', 'info');
    } else if (ev === 'sync_error' && cloudState.lastError?.message) {
      this.showToast(cloudState.lastError.message, 'error');
    } else if (ev === 'migration_complete') {
      const cnt = cloudState.detail?.tradeCount ?? 0;
      const verified = cloudState.detail?.verified;
      this.showToast(
        verified
          ? `Migration verified! ${cnt} trade${cnt === 1 ? '' : 's'} stored safely in My Drive / TradeFourge.`
          : `Migration uploaded (${cnt} trades).`,
        'success'
      );
      this.refreshCloudBackupsList();
    } else if (ev === 'synced' && this.activeView === 'settings') {
      this.refreshCloudBackupsList();
    }

    this.updateCloudSyncUI();
    this.updateStorageIndicator();
  },

  openCloudMigrationModal() {
    if (typeof AuthSessionManager !== 'undefined' && !AuthSessionManager.isAuthenticated()) {
      this._deferredCloudMigration = true;
      return;
    }
    if (typeof CloudSyncManager === 'undefined' || !CloudSyncManager.pendingMigration) return;
    const modal = document.getElementById('cloudMigrationModal');
    if (!modal) return;

    const mig = CloudSyncManager.pendingMigration;
    const { scenario, stats, account } = mig;

    const titleEl = document.getElementById('cloudMigrationModalTitle');
    const emailEl = document.getElementById('cloudMigrationAccountEmail');
    const subtitleEl = document.getElementById('cloudMigrationSubtitle');
    const pillEl = document.getElementById('cloudMigrationScenarioPill');
    const localCountEl = document.getElementById('migLocalCount');
    const cloudCountEl = document.getElementById('migCloudCount');
    const dupCountEl = document.getElementById('migDupCount');
    const dupSubEl = document.getElementById('migDupSub');
    const optBox = document.getElementById('cloudMigrationOptionsBox');

    if (emailEl) emailEl.innerText = account.email || 'Google Account';
    if (localCountEl) localCountEl.innerText = String(stats.localTradeCount || 0);
    if (cloudCountEl) cloudCountEl.innerText = String(stats.remoteTradeCount || 0);
    if (dupCountEl) dupCountEl.innerText = String(stats.duplicateCount || 0);
    if (dupSubEl) {
      dupSubEl.innerText = scenario === 'MIGRATE_LOCAL'
        ? `${stats.localTradeCount} new record(s) to upload`
        : `${stats.newFromLocalCount} new + ${stats.duplicateCount} matched`;
    }

    if (scenario === 'MIGRATE_LOCAL') {
      if (titleEl) titleEl.innerText = 'MIGRATE LOCAL JOURNAL TO GOOGLE DRIVE';
      if (subtitleEl) subtitleEl.innerText = 'Your Google Drive has no TradeFourge data yet. Choose whether to upload your existing browser journal.';
      if (pillEl) pillEl.innerText = 'FIRST CLOUD SETUP';

      if (optBox) {
        optBox.innerHTML = `
          <label class="import-mode-option selected">
            <input type="radio" name="cloudMigChoice" value="migrate_local" checked>
            <div>
              <div class="mode-title">Upload Local Data to Google Drive (Recommended)</div>
              <div class="mode-desc">Copies ${stats.localTradeCount} trade(s), notes, rules, currency &amp; settings to <code>My Drive / TradeFourge / User Data</code> and verifies upload integrity.</div>
            </div>
          </label>
          <label class="import-mode-option">
            <input type="radio" name="cloudMigChoice" value="start_empty">
            <div>
              <div class="mode-title">Start Empty Cloud Journal for This Google Account</div>
              <div class="mode-desc">Creates an empty cloud database on Drive. Your existing local browser data stays untouched when signed out.</div>
            </div>
          </label>
        `;
      }
    } else {
      if (titleEl) titleEl.innerText = 'MERGE OR CHOOSE GOOGLE DRIVE DATA';
      if (subtitleEl) subtitleEl.innerText = 'Both this browser and your Google Drive have existing data. Choose how to proceed safely.';
      if (pillEl) pillEl.innerText = 'CLOUD + LOCAL FOUND';

      if (optBox) {
        optBox.innerHTML = `
          <label class="import-mode-option selected">
            <input type="radio" name="cloudMigChoice" value="merge" checked>
            <div>
              <div class="mode-title">Merge Local &amp; Google Drive Data (Recommended)</div>
              <div class="mode-desc">Combines both datasets (${stats.mergedTotalCount} total trades after skipping ${stats.duplicateCount} duplicate(s)) and creates a safety backup on Drive first.</div>
            </div>
          </label>
          <label class="import-mode-option">
            <input type="radio" name="cloudMigChoice" value="use_cloud">
            <div>
              <div class="mode-title">Load Google Drive Data Only</div>
              <div class="mode-desc">Loads your ${stats.remoteTradeCount} cloud trade(s) cleanly. Anonymous local data stays preserved in offline mode.</div>
            </div>
          </label>
          <label class="import-mode-option">
            <input type="radio" name="cloudMigChoice" value="replace_cloud">
            <div>
              <div class="mode-title">Backup Drive &amp; Replace With Local Data</div>
              <div class="mode-desc">Saves your current Drive database into <code>Backups/</code> first, then writes your local browser data to Drive.</div>
            </div>
          </label>
        `;
      }
    }

    if (optBox) {
      optBox.querySelectorAll('.import-mode-option').forEach(label => {
        label.addEventListener('click', () => {
          optBox.querySelectorAll('.import-mode-option').forEach(l => l.classList.remove('selected'));
          label.classList.add('selected');
          const radio = label.querySelector('input[type="radio"]');
          if (radio) radio.checked = true;
        });
      });
    }

    modal.classList.add('active');
  },

  closeCloudMigrationModal() {
    const modal = document.getElementById('cloudMigrationModal');
    if (modal) modal.classList.remove('active');
  },

  async confirmCloudMigrationChoice() {
    if (typeof CloudSyncManager === 'undefined' || !CloudSyncManager.pendingMigration) {
      this.closeCloudMigrationModal();
      return;
    }

    const selected = document.querySelector('input[name="cloudMigChoice"]:checked')?.value || 'merge';
    const confirmBtn = document.getElementById('btnConfirmCloudMigration');
    const prevText = confirmBtn ? confirmBtn.innerText : 'Confirm & Sync';
    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.innerText = 'Syncing & Verifying...';
    }

    try {
      await CloudSyncManager.resolveMigration(selected);
      this.closeCloudMigrationModal();
    } catch (err) {
      this.showToast((err && err.message) || 'Migration could not be completed.', 'error');
    } finally {
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerText = prevText;
      }
    }
  },

  updateCloudSyncUI() {
    if (typeof CloudSyncManager === 'undefined') return;
    const state = CloudSyncManager.getState();
    const acct = state.account;
    const isSignedIn = Boolean(acct && acct.sub);

    const statusBadgeMap = {
      local_only: { text: 'LOCAL ONLY', cls: 'local' },
      synced: state.hasDirtyChanges
        ? { text: 'SAVED LOCALLY', cls: 'local' }
        : { text: 'SYNCED', cls: 'synced' },
      syncing: { text: 'SYNCING...', cls: 'syncing' },
      offline: { text: state.hasDirtyChanges ? 'OFFLINE (SAVED LOCALLY)' : 'OFFLINE', cls: 'offline' },
      auth_expired: { text: 'RECONNECT NEEDED', cls: 'auth_expired' },
      migration_pending: { text: 'MIGRATION PENDING', cls: 'migration_pending' },
      sync_failed: { text: 'SYNC ERROR', cls: 'sync_failed' },
      conflict: { text: 'CONFLICT', cls: 'auth_expired' }
    };
    const statusInfo = statusBadgeMap[state.status] || statusBadgeMap.local_only;
    const lastSyncFmt = state.lastSyncedAt ? `Last cloud sync: ${new Date(state.lastSyncedAt).toLocaleString()}` : 'Not synced with Drive yet';
    const weeklyScheduleNote = state.hasDirtyChanges
      ? 'Latest changes saved locally • Auto cloud backup runs weekly (or click Sync Now / Backup Now)'
      : 'Weekly auto cloud backup enabled • Manual Sync Now & Backup Now available anytime';

    // 1. Header Trigger & Dropdown
    const triggerBtn = document.getElementById('btnGoogleAccountTrigger');
    const gIcon = document.getElementById('googleTriggerGIcon');
    const hAvatar = document.getElementById('googleHeaderAvatar');
    const hInitials = document.getElementById('googleHeaderInitials');
    const hLabel = document.getElementById('googleHeaderLabel');
    const hDot = document.getElementById('googleHeaderSyncDot');
    const dAvatar = document.getElementById('googleDropdownAvatar');
    const dInitials = document.getElementById('googleDropdownInitials');
    const dName = document.getElementById('googleDropdownName');
    const dEmail = document.getElementById('googleDropdownEmail');
    const dStatus = document.getElementById('googleDropdownStatusBadge');
    const dLastSync = document.getElementById('googleDropdownLastSync');
    const dropResolve = document.getElementById('btnGoogleDropdownResolveMig');
    const dropReconnect = document.getElementById('btnGoogleDropdownReconnect');
    const dropSync = document.getElementById('btnGoogleDropdownSync');

    const initials = acct && acct.name
      ? acct.name.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase()
      : 'G';

    if (isSignedIn) {
      if (triggerBtn) {
        triggerBtn.classList.add('is-signed-in');
        triggerBtn.title = acct.name ? `${acct.name} (${acct.email})` : (acct.email || 'Account');
        triggerBtn.setAttribute('aria-label', `Account menu for ${acct.name || acct.email || 'Google user'}`);
      }
      if (gIcon) gIcon.style.display = 'none';
      if (hLabel) {
        hLabel.innerText = '';
        hLabel.style.display = 'none';
      }
      if (hDot) {
        hDot.style.display = 'inline-block';
        hDot.className = `cloud-sync-dot ${state.status}`;
      }
      if (acct.picture && hAvatar && dAvatar) {
        hAvatar.src = acct.picture;
        hAvatar.alt = acct.name || 'Google Profile';
        hAvatar.style.display = 'inline-block';
        if (hInitials) {
          hInitials.innerText = initials;
          hInitials.style.display = 'none';
        }
        dAvatar.src = acct.picture;
        dAvatar.alt = acct.name || 'Google Profile';
        dAvatar.style.display = 'block';
        if (dInitials) {
          dInitials.innerText = initials;
          dInitials.style.display = 'none';
        }
      } else {
        if (hAvatar) hAvatar.style.display = 'none';
        if (hInitials) {
          hInitials.innerText = initials;
          hInitials.style.display = 'inline-flex';
        }
        if (dAvatar) dAvatar.style.display = 'none';
        if (dInitials) {
          dInitials.innerText = initials;
          dInitials.style.display = 'block';
        }
      }
      if (dName) dName.innerText = acct.name || acct.email;
      if (dEmail) dEmail.innerText = acct.email;
      if (dStatus) {
        dStatus.innerText = statusInfo.text;
        dStatus.className = `cloud-status-pill ${statusInfo.cls}`;
      }
      if (dLastSync) dLastSync.innerText = state.lastError?.message || (state.hasDirtyChanges ? `${weeklyScheduleNote}` : lastSyncFmt);
      if (dropResolve) dropResolve.style.display = state.status === 'migration_pending' ? 'block' : 'none';
      if (dropReconnect) dropReconnect.style.display = state.status === 'auth_expired' ? 'block' : 'none';
      if (dropSync) dropSync.style.display = state.status === 'auth_expired' ? 'none' : 'block';
      const dropSwitchBtn = document.getElementById('btnGoogleDropdownSwitch');
      if (dropSwitchBtn) dropSwitchBtn.innerText = 'Switch Google Account';
    } else {
      const appUser = (typeof AuthSessionManager !== 'undefined' && AuthSessionManager.isAuthenticated())
        ? AuthSessionManager.getState().user
        : null;
      const appInitials = appUser && appUser.name
        ? appUser.name.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase()
        : 'U';
      const dropSwitchBtn = document.getElementById('btnGoogleDropdownSwitch');

      if (appUser) {
        if (triggerBtn) {
          triggerBtn.classList.add('is-signed-in');
          triggerBtn.title = appUser.name ? `${appUser.name} (${appUser.email})` : (appUser.email || 'Account');
          triggerBtn.setAttribute('aria-label', `Account menu for ${appUser.name || appUser.email || 'User'}`);
        }
        if (gIcon) gIcon.style.display = 'none';
        if (appUser.picture && hAvatar && dAvatar) {
          hAvatar.src = appUser.picture;
          hAvatar.alt = appUser.name || 'Profile';
          hAvatar.style.display = 'inline-block';
          if (hInitials) {
            hInitials.innerText = appInitials;
            hInitials.style.display = 'none';
          }
          dAvatar.src = appUser.picture;
          dAvatar.style.display = 'block';
          if (dInitials) {
            dInitials.innerText = appInitials;
            dInitials.style.display = 'none';
          }
        } else {
          if (hAvatar) hAvatar.style.display = 'none';
          if (hInitials) {
            hInitials.innerText = appInitials;
            hInitials.style.display = 'inline-flex';
          }
          if (dAvatar) dAvatar.style.display = 'none';
          if (dInitials) {
            dInitials.innerText = appInitials;
            dInitials.style.display = 'block';
          }
        }
        if (hDot) {
          hDot.style.display = 'inline-block';
          hDot.className = 'cloud-sync-dot local';
        }
        if (hLabel) {
          hLabel.innerText = '';
          hLabel.style.display = 'none';
        }
        if (dName) dName.innerText = appUser.name || appUser.email;
        if (dEmail) dEmail.innerText = appUser.email;
        if (dStatus) {
          dStatus.innerText = 'LOCAL ONLY';
          dStatus.className = 'cloud-status-pill local';
        }
        if (dLastSync) dLastSync.innerText = 'Connect Google Drive to sync across devices';
        if (dropResolve) dropResolve.style.display = 'none';
        if (dropReconnect) dropReconnect.style.display = 'none';
        if (dropSync) dropSync.style.display = 'none';
        if (dropSwitchBtn) dropSwitchBtn.innerText = 'Connect Google Drive';
      } else {
        if (triggerBtn) {
          triggerBtn.classList.remove('is-signed-in');
          triggerBtn.title = 'Google Account & Drive Sync';
          triggerBtn.setAttribute('aria-label', 'Continue with Google');
        }
        if (gIcon) gIcon.style.display = 'inline-flex';
        if (hAvatar) hAvatar.style.display = 'none';
        if (hInitials) hInitials.style.display = 'none';
        if (hDot) hDot.style.display = 'none';
        if (hLabel) {
          hLabel.style.display = '';
          hLabel.innerText = 'Continue with Google';
        }
        if (dropSwitchBtn) dropSwitchBtn.innerText = 'Switch Google Account';
      }
    }

    // 2. Settings Panel Card
    const sBadge = document.getElementById('cloudSettingsStatusBadge');
    const sAvatar = document.getElementById('cloudSettingsAvatar');
    const sInitials = document.getElementById('cloudSettingsInitials');
    const sTitle = document.getElementById('cloudSettingsAccountTitle');
    const sSub = document.getElementById('cloudSettingsAccountSubtitle');
    const sDetail = document.getElementById('cloudSettingsSyncDetail');
    const btnSignIn = document.getElementById('btnSettingsGoogleSignIn');
    const btnReconnect = document.getElementById('btnSettingsGoogleReconnect');
    const btnSwitch = document.getElementById('btnSettingsGoogleSwitch');
    const btnSignOut = document.getElementById('btnSettingsGoogleSignOut');
    const btnResolve = document.getElementById('btnSettingsResolveMigration');
    const btnSync = document.getElementById('btnSettingsSyncNow');
    const btnBackup = document.getElementById('btnSettingsBackupNow');
    const btnRestore = document.getElementById('btnSettingsRestoreCloud');
    const backupsRow = document.getElementById('cloudBackupsRow');

    if (sBadge) {
      sBadge.innerText = statusInfo.text;
      sBadge.className = `cloud-status-pill ${statusInfo.cls}`;
    }

    if (isSignedIn) {
      if (acct.picture && sAvatar) {
        sAvatar.src = acct.picture;
        sAvatar.style.display = 'block';
        if (sInitials) sInitials.style.display = 'none';
      } else {
        if (sAvatar) sAvatar.style.display = 'none';
        if (sInitials) {
          sInitials.innerText = initials;
          sInitials.style.display = 'block';
        }
      }
      if (sTitle) sTitle.innerText = `${acct.name || acct.email} (${acct.email})`;
      if (sSub) sSub.innerText = `Account isolated via Google ID (${acct.sub.slice(0, 8)}...). Folder: My Drive / TradeFourge`;
      if (sDetail) {
        sDetail.innerText = state.lastError?.message
          ? `${state.lastError.message} • ${lastSyncFmt}`
          : `${lastSyncFmt} • ${weeklyScheduleNote}`;
      }

      if (btnSignIn) btnSignIn.style.display = 'none';
      if (btnReconnect) btnReconnect.style.display = state.status === 'auth_expired' ? 'inline-flex' : 'none';
      if (btnSwitch) btnSwitch.style.display = 'inline-flex';
      if (btnSignOut) btnSignOut.style.display = 'inline-flex';
      if (btnResolve) btnResolve.style.display = state.status === 'migration_pending' ? 'inline-flex' : 'none';
      if (btnSync) btnSync.style.display = state.auth.hasValidToken && state.status !== 'migration_pending' ? 'inline-flex' : 'none';
      if (btnBackup) btnBackup.style.display = state.auth.hasValidToken && state.status !== 'migration_pending' ? 'inline-flex' : 'none';
      if (btnRestore) btnRestore.style.display = state.auth.hasValidToken && state.status !== 'migration_pending' ? 'inline-flex' : 'none';
      if (backupsRow) backupsRow.style.display = 'flex';
    } else {
      const appUser = (typeof AuthSessionManager !== 'undefined' && AuthSessionManager.isAuthenticated())
        ? AuthSessionManager.getState().user
        : null;
      const appInitials = appUser && appUser.name
        ? appUser.name.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase()
        : 'G';

      if (sAvatar) sAvatar.style.display = 'none';
      if (sInitials) {
        sInitials.innerText = appUser ? appInitials : 'G';
        sInitials.style.display = 'block';
      }
      if (sTitle) {
        sTitle.innerText = appUser
          ? `${appUser.name || appUser.email} (${appUser.email})`
          : 'Not signed in to Google';
      }
      if (sSub) {
        sSub.innerHTML = appUser
          ? 'Signed in with account credentials. Connect Google Drive anytime to sync <code>My Drive / TradeFourge</code>.'
          : 'Sign in with your Google account to create &amp; sync your journal in <code>My Drive / TradeFourge</code> across devices.';
      }
      if (sDetail) {
        sDetail.innerHTML = 'Folder path: <code>My Drive / TradeFourge / User Data/</code>, <code>Backups/</code> &amp; <code>Exports/</code> (drive.file permission)';
      }

      if (btnSignIn) btnSignIn.style.display = 'inline-flex';
      if (btnReconnect) btnReconnect.style.display = 'none';
      if (btnSwitch) btnSwitch.style.display = 'none';
      if (btnSignOut) btnSignOut.style.display = appUser ? 'inline-flex' : 'none';
      if (btnResolve) btnResolve.style.display = 'none';
      if (btnSync) btnSync.style.display = 'none';
      if (btnBackup) btnBackup.style.display = 'none';
      if (btnRestore) btnRestore.style.display = 'none';
      if (backupsRow) backupsRow.style.display = 'none';
    }
  }
};

// Initialize application on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});

if (typeof window !== 'undefined') {
  window.App = App;
}
