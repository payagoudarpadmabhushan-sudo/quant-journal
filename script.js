(() => {
  "use strict";

  // =========================================
  // GLOBAL CONFIGURATION
  // =========================================

  const $ = (id) => document.getElementById(id);

  const requiredConfig = window.QUANT_CONFIG || {};

  const configured =
    requiredConfig.SUPABASE_URL &&
    requiredConfig.SUPABASE_PUBLISHABLE_KEY &&
    !requiredConfig.SUPABASE_URL.includes("PASTE_") &&
    !requiredConfig.SUPABASE_PUBLISHABLE_KEY.includes("PASTE_");

  const db =
    configured && window.supabase
      ? window.supabase.createClient(
          requiredConfig.SUPABASE_URL,
          requiredConfig.SUPABASE_PUBLISHABLE_KEY
        )
      : null;

  let trades = [];
  let capitalRows = [];
  let currentUser = null;

  let selectedDate = new Date();

  let calendarMonth = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    1
  );

  let charts = {};


  // =========================================
  // HELPER FUNCTIONS
  // =========================================

  const money = (n) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2
    }).format(Number(n) || 0);


  const num = (n) => Number(n || 0);


  const safe = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));


  const dateOnly = (v) =>
    v
      ? new Date(v).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric"
        })
      : "—";


  const localDateKey = (v) => {
    const d = new Date(v);

    return `${d.getFullYear()}-${String(
      d.getMonth() + 1
    ).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  };


  const todayKey = () => localDateKey(new Date());


  const dateTimeLocal = (d = new Date()) => {
    const x = new Date(
      d.getTime() - d.getTimezoneOffset() * 60000
    );

    return x.toISOString().slice(0, 19);
  };


  function toast(message) {
    const el = $("toast");

    el.textContent = message;

    el.classList.add("show");

    setTimeout(() => {
      el.classList.remove("show");
    }, 2600);
  }


  // =========================================
  // P&L CALCULATIONS
  // =========================================

  function grossPnl(t) {

    if (
      t.status !== "closed" ||
      t.exit_price === null ||
      t.exit_price === undefined ||
      t.exit_price === ""
    ) {
      return 0;
    }

    const diff =
      t.side === "SELL"
        ? num(t.entry_price) - num(t.exit_price)
        : num(t.exit_price) - num(t.entry_price);

    return diff * num(t.quantity);
  }


  function netPnl(t) {

    return (
      grossPnl(t) -
      num(t.brokerage) -
      num(t.other_charges)
    );

  }


  function closedTrades() {

    return trades.filter(
      (t) =>
        t.record_type === "trade" &&
        t.status === "closed"
    );

  }


  function formatPnl(v) {

    return `
      <span class="${
        v > 0
          ? "positive"
          : v < 0
          ? "negative"
          : "neutral"
      }">
        ${money(v)}
      </span>
    `;

  }


  function statusPill(s) {

    return `
      <span class="pill ${
        s === "open" ? "open" : "closed"
      }">
        ${safe(s)}
      </span>
    `;

  }


  // =========================================
  // PAGE NAVIGATION
  // =========================================

  function showPage(page) {

    document.querySelectorAll(".page").forEach((p) => {
      p.classList.remove("active-page");
    });

    $(`page-${page}`)?.classList.add("active-page");

    document
      .querySelectorAll(".nav-link[data-page]")
      .forEach((b) => {
        b.classList.toggle(
          "active",
          b.dataset.page === page
        );
      });

    const labels = {
      dashboard: "Dashboard",
      journal: "Trade Journal",
      calendar: "Calendar",
      investments: "Investments",
      capital: "Capital Management",
      analytics: "Analytics"
    };

    $("pageTitle").textContent =
      labels[page] || "Dashboard";

    $("sidebar").classList.remove("open");

    if (page === "analytics") {
      renderAnalytics();
    }

    if (page === "dashboard") {
      renderDashboard();
    }

  }


  // =========================================
  // LIVE CLOCK
  // =========================================

  function updateClock() {

    const now = new Date();

    $("liveClock").textContent =
      now.toLocaleTimeString("en-IN", {
        hour12: false
      });

    $("liveDate").textContent =
      now.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        year: "numeric"
      });

  }


  // =========================================
  // LOAD DATABASE RECORDS
  // =========================================

  async function loadData() {

    if (!db || !currentUser) return;

    const [tr, cap] = await Promise.all([

      db
        .from("trades")
        .select("*")
        .order("entry_time", {
          ascending: false
        }),

      db
        .from("capital_transactions")
        .select("*")
        .order("transaction_date", {
          ascending: false
        })

    ]);


    if (tr.error) {
      throw tr.error;
    }

    if (cap.error) {
      throw cap.error;
    }


    trades = tr.data || [];

    capitalRows = cap.data || [];


    renderEverything();

  }


  function renderEverything() {

    renderDashboard();

    renderJournal();

    renderCalendar();

    renderInvestments();

    renderCapital();

    renderAnalytics();

  }


  // =========================================
  // AVAILABLE CAPITAL
  // =========================================

  function availableCapital() {

    const deposits = capitalRows
      .filter(
        (x) => x.transaction_type === "deposit"
      )
      .reduce(
        (s, x) => s + num(x.amount),
        0
      );


    const withdrawals = capitalRows
      .filter(
        (x) => x.transaction_type === "withdrawal"
      )
      .reduce(
        (s, x) => s + num(x.amount),
        0
      );


    const realisedPnl = closedTrades()
      .reduce(
        (s, t) => s + netPnl(t),
        0
      );


    return deposits - withdrawals + realisedPnl;

  }


  // =========================================
  // DASHBOARD
  // =========================================

  function renderDashboard() {

    const allTrades = trades.filter(
      (t) => t.record_type === "trade"
    );

    const closed = closedTrades();

    const wins = closed.filter(
      (t) => netPnl(t) > 0
    ).length;

    const losses = closed.filter(
      (t) => netPnl(t) < 0
    ).length;

    const pnl = closed.reduce(
      (s, t) => s + netPnl(t),
      0
    );


    $("statTrades").textContent =
      allTrades.length;

    $("statPnl").innerHTML =
      formatPnl(pnl);

    $("statWinRate").textContent =
      `${
        closed.length
          ? (wins / closed.length * 100).toFixed(1)
          : "0.0"
      }%`;

    $("statQuantity").textContent =
      allTrades
        .reduce(
          (s, t) => s + num(t.quantity),
          0
        )
        .toLocaleString("en-IN");

    $("statOpen").textContent =
      allTrades.filter(
        (t) => t.status === "open"
      ).length;

    $("statWins").textContent =
      `${wins} / ${losses}`;

    $("statCapital").textContent =
      money(availableCapital());


    // Recent trades

    $("recentTable").innerHTML =
      allTrades
        .slice(0, 7)
        .map(
          (t) => `
            <tr>

              <td>
                <b>${safe(t.instrument)}</b>
              </td>

              <td>
                ${safe(t.category)}
              </td>

              <td>
                ${money(t.entry_price)}
              </td>

              <td>
                ${
                  t.exit_price == null
                    ? "—"
                    : money(t.exit_price)
                }
              </td>

              <td>
                ${formatPnl(netPnl(t))}
              </td>

              <td>
                ${statusPill(t.status)}
              </td>

            </tr>
          `
        )
        .join("") ||
      `
        <tr>
          <td colspan="6" class="empty-state">
            No trades recorded yet.
          </td>
        </tr>
      `;


    renderEquityChart();

    renderDistributionChart();

  }


  // =========================================
  // CHART CONFIGURATION
  // =========================================

  function chartDefaults() {

    return {

      responsive: true,

      maintainAspectRatio: false,

      plugins: {

        legend: {

          labels: {
            color: "#aab6c6",
            boxWidth: 9,
            font: {
              size: 10
            }
          }

        }

      },

      scales: {

        x: {
          ticks: {
            color: "#8290a4"
          },

          grid: {
            color: "#202b39"
          }
        },

        y: {
          ticks: {
            color: "#8290a4"
          },

          grid: {
            color: "#202b39"
          }
        }

      }

    };

  }


  function makeChart(id, type, data, options = {}) {

    const canvas = $(id);

    if (!canvas || !window.Chart) {
      return;
    }

    if (charts[id]) {
      charts[id].destroy();
    }

    charts[id] = new Chart(canvas, {

      type,

      data,

      options: {
        ...chartDefaults(),
        ...options
      }

    });

  }


  // =========================================
  // EQUITY CURVE
  // =========================================

  function renderEquityChart() {

    const ordered = [...closedTrades()].sort(
      (a, b) =>
        new Date(a.exit_time || a.entry_time) -
        new Date(b.exit_time || b.entry_time)
    );


    let running = 0;


    const points = ordered.map((t) => ({

      label: dateOnly(
        t.exit_time || t.entry_time
      ),

      value: (
        running += netPnl(t)
      )

    }));


    makeChart(
      "equityChart",
      "line",
      {

        labels: points.map((p) => p.label),

        datasets: [

          {

            label: "Cumulative P&L",

            data: points.map((p) => p.value),

            borderColor: "#35a8ff",

            backgroundColor: "#35a8ff22",

            fill: true,

            tension: 0.28,

            pointRadius: 2

          }

        ]

      },
      {
        plugins: {
          legend: {
            display: false
          }
        }
      }
    );

  }


  // =========================================
  // TRADE DISTRIBUTION DONUT
  // =========================================

  function renderDistributionChart() {

    const c = closedTrades();

    const wins = c.filter(
      (t) => netPnl(t) > 0
    ).length;

    const losses = c.filter(
      (t) => netPnl(t) < 0
    ).length;

    const flat = c.length - wins - losses;


    makeChart(
      "distributionChart",
      "doughnut",
      {

        labels: [
          "Wins",
          "Losses",
          "Breakeven"
        ],

        datasets: [

          {

            data: [
              wins,
              losses,
              flat
            ],

            backgroundColor: [
              "#20d99a",
              "#ff5574",
              "#f6d34a"
            ],

            borderColor: "#10151f",

            borderWidth: 3

          }

        ]

      },
      {

        cutout: "70%",

        plugins: {
          legend: {
            display: false
          }
        }

      }
    );


    $("distributionLegend").innerHTML = [

      ["Wins", wins, "#20d99a"],

      ["Losses", losses, "#ff5574"],

      ["Breakeven", flat, "#f6d34a"]

    ]
      .map(
        (x) => `
          <span style="--dot:${x[2]}">
            ${x[0]} ${x[1]}
          </span>
        `
      )
      .join("");

  }


  // =========================================
  // EDIT AND DELETE BUTTONS
  // =========================================

  function actionButtons(t) {

    return `

      <button
        class="action-btn"
        data-edit="${t.id}"
      >
        Edit
      </button>

      <button
        class="action-btn delete"
        data-delete="${t.id}"
      >
        Delete
      </button>

    `;

  }


  // =========================================
  // TRADE JOURNAL
  // =========================================

  function renderJournal() {

    const search =
      ($("journalSearch").value || "")
        .toLowerCase();

    const filter =
      $("journalFilter").value;

    const category =
      $("journalCategory").value;


    const rows = trades.filter((t) =>

      (filter === "all" || t.status === filter) &&

      (category === "all" || t.category === category) &&

      `${t.instrument} ${t.strategy || ""}`
        .toLowerCase()
        .includes(search)

    );


    $("journalTable").innerHTML =
      rows
        .map(
          (t) => `

            <tr>

              <td>
                ${dateOnly(t.entry_time)}
              </td>

              <td>

                <b>${safe(t.instrument)}</b>

                ${
                  t.option_type
                    ? `<small>
                        ${safe(t.option_type)}
                        ${safe(t.strike_price)}
                       </small>`
                    : ""
                }

              </td>

              <td>
                ${safe(t.category)}
              </td>

              <td>
                ${safe(t.side)}
              </td>

              <td>
                ${num(t.quantity)}
              </td>

              <td>
                ${money(t.entry_price)}
              </td>

              <td>
                ${
                  t.exit_price == null
                    ? "—"
                    : money(t.exit_price)
                }
              </td>

              <td>
                ${formatPnl(netPnl(t))}
              </td>

              <td>
                ${statusPill(t.status)}
              </td>

              <td>
                ${actionButtons(t)}
              </td>

            </tr>

          `
        )
        .join("") ||
      `
        <tr>
          <td colspan="10" class="empty-state">
            No matching records found.
          </td>
        </tr>
      `;

  }


  // =========================================
  // INVESTMENTS
  // =========================================

  function renderInvestments() {

    const rows = trades.filter(
      (t) => t.record_type === "investment"
    );


    $("investmentTable").innerHTML =
      rows
        .map(
          (t) => `

            <tr>

              <td>
                ${dateOnly(t.entry_time)}
              </td>

              <td>
                <b>${safe(t.instrument)}</b>
              </td>

              <td>
                ${safe(t.side)}
              </td>

              <td>
                ${num(t.quantity)}
              </td>

              <td>
                ${money(t.entry_price)}
              </td>

              <td>
                ${
                  t.exit_price == null
                    ? "—"
                    : money(t.exit_price)
                }
              </td>

              <td>
                ${formatPnl(netPnl(t))}
              </td>

              <td>
                ${statusPill(t.status)}
              </td>

              <td>
                ${actionButtons(t)}
              </td>

            </tr>

          `
        )
        .join("") ||
      `
        <tr>
          <td colspan="9" class="empty-state">
            No investments recorded. Add one to get started.
          </td>
        </tr>
      `;

  }


  // =========================================
  // TRADING CALENDAR
  // =========================================

  function renderCalendar() {

    const year = calendarMonth.getFullYear();

    const month = calendarMonth.getMonth();


    $("calendarMonth").textContent =
      calendarMonth.toLocaleDateString(
        "en-IN",
        {
          month: "long",
          year: "numeric"
        }
      );


    const first =
      new Date(year, month, 1).getDay();

    const days =
      new Date(year, month + 1, 0).getDate();

    const prevDays =
      new Date(year, month, 0).getDate();


    const html = [];


    for (let i = 0; i < 42; i++) {

      let date;

      let dim = false;


      if (i < first) {

        date = new Date(
          year,
          month - 1,
          prevDays - first + i + 1
        );

        dim = true;

      } else if (i >= first + days) {

        date = new Date(
          year,
          month + 1,
          i - first - days + 1
        );

        dim = true;

      } else {

        date = new Date(
          year,
          month,
          i - first + 1
        );

      }


      const key = localDateKey(date);


      const dayRows = trades.filter(
        (t) => localDateKey(t.entry_time) === key
      );


      const pnl = dayRows.reduce(
        (s, t) => s + netPnl(t),
        0
      );


      html.push(`

        <button

          class="calendar-day
            ${dim ? "dim" : ""}
            ${
              key === localDateKey(selectedDate)
                ? "selected"
                : ""
            }
            ${
              key === todayKey()
                ? "today"
                : ""
            }
            ${
              pnl < 0
                ? "has-loss"
                : ""
            }"

          data-date="${key}"

        >

          <span class="day-num">
            ${date.getDate()}
          </span>

          ${
            dayRows.length
              ? `
                <span class="day-count">
                  ${dayRows.length}
                  record${dayRows.length > 1 ? "s" : ""}
                </span>
              `
              : ""
          }

        </button>

      `);

    }


    $("calendarGrid").innerHTML =
      html.join("");


    renderSelectedDay();

  }


  // =========================================
  // SELECTED CALENDAR DAY
  // =========================================

  function renderSelectedDay() {

    const key = localDateKey(selectedDate);


    const rows = trades.filter(
      (t) => localDateKey(t.entry_time) === key
    );


    $("selectedDateTitle").textContent =
      selectedDate.toLocaleDateString(
        "en-IN",
        {
          weekday: "long",
          day: "2-digit",
          month: "long",
          year: "numeric"
        }
      );


    $("selectedDateSummary").textContent =
      rows.length
        ? `${rows.length} record(s) · Net P&L ${
            money(
              rows.reduce(
                (s, t) => s + netPnl(t),
                0
              )
            )
          }`
        : "No trades taken on this day.";


    $("dayRecords").innerHTML =

      rows.length

        ? `

          <div class="table-scroll">

            <table>

              <thead>

                <tr>
                  <th>INSTRUMENT</th>
                  <th>CATEGORY</th>
                  <th>ENTRY</th>
                  <th>NET P&L</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>

              </thead>

              <tbody>

                ${
                  rows.map(
                    (t) => `

                      <tr>

                        <td>
                          ${safe(t.instrument)}
                        </td>

                        <td>
                          ${safe(t.category)}
                        </td>

                        <td>
                          ${money(t.entry_price)}
                        </td>

                        <td>
                          ${formatPnl(netPnl(t))}
                        </td>

                        <td>
                          ${statusPill(t.status)}
                        </td>

                        <td>
                          ${actionButtons(t)}
                        </td>

                      </tr>

                    `
                  ).join("")
                }

              </tbody>

            </table>

          </div>

        `

        : `

          <div class="empty-state">
            No trades taken on this day.
          </div>

        `;

  }


  // =========================================
  // CAPITAL MANAGEMENT
  // =========================================

  function renderCapital() {

    const deposits = capitalRows
      .filter(
        (x) => x.transaction_type === "deposit"
      )
      .reduce(
        (s, x) => s + num(x.amount),
        0
      );


    const withdrawals = capitalRows
      .filter(
        (x) => x.transaction_type === "withdrawal"
      )
      .reduce(
        (s, x) => s + num(x.amount),
        0
      );


    $("capitalDeposits").textContent =
      money(deposits);

    $("capitalWithdrawals").textContent =
      money(withdrawals);

    $("capitalAvailable").textContent =
      money(availableCapital());


    $("capitalTable").innerHTML =
      capitalRows
        .map(
          (x) => `

            <tr>

              <td>
                ${dateOnly(x.transaction_date)}
              </td>

              <td>
                ${safe(x.transaction_type)}
              </td>

              <td class="${
                x.transaction_type === "deposit"
                  ? "positive"
                  : "negative"
              }">

                ${money(x.amount)}

              </td>

              <td>
                ${safe(x.description || "—")}
              </td>

              <td>

                <button
                  class="action-btn delete"
                  data-cap-delete="${x.id}"
                >
                  Delete
                </button>

              </td>

            </tr>

          `
        )
        .join("") ||
      `
        <tr>
          <td colspan="5" class="empty-state">
            No capital transactions yet.
          </td>
        </tr>
      `;

  }


  // =========================================
  // ANALYTICS
  // =========================================

  function renderAnalytics() {

    const c = closedTrades();


    const wins = c.filter(
      (t) => netPnl(t) > 0
    );

    const losses = c.filter(
      (t) => netPnl(t) < 0
    );


    const grossWins = wins.reduce(
      (s, t) => s + netPnl(t),
      0
    );

    const grossLossAbs = Math.abs(
      losses.reduce(
        (s, t) => s + netPnl(t),
        0
      )
    );


    $("analyticPF").textContent =
      grossLossAbs
        ? (grossWins / grossLossAbs).toFixed(2)
        : grossWins > 0
          ? "∞"
          : "0.00";


    $("analyticAvgWin").textContent =
      money(
        wins.length
          ? grossWins / wins.length
          : 0
      );


    $("analyticAvgLoss").textContent =
      money(
        losses.length
          ? losses.reduce(
              (s, t) => s + netPnl(t),
              0
            ) / losses.length
          : 0
      );


    $("analyticClosed").textContent =
      c.length;


    // Daily P&L grouping

    const grouped = {};


    c.forEach((t) => {

      const k = localDateKey(
        t.exit_time || t.entry_time
      );

      grouped[k] =
        (grouped[k] || 0) + netPnl(t);

    });


    const dates = Object.keys(grouped).sort();


    makeChart(
      "dailyChart",
      "bar",
      {

        labels: dates,

        datasets: [

          {

            label: "Daily net P&L",

            data: dates.map(
              (k) => grouped[k]
            ),

            backgroundColor: dates.map(
              (k) =>
                grouped[k] >= 0
                  ? "#20d99a"
                  : "#ff5574"
            ),

            borderRadius: 4

          }

        ]

      },
      {
        plugins: {
          legend: {
            display: false
          }
        }
      }
    );


    // P&L by category

    const cats = {};


    c.forEach((t) => {

      cats[t.category] =
        (cats[t.category] || 0) + netPnl(t);

    });


    makeChart(
      "categoryChart",
      "bar",
      {

        labels: Object.keys(cats),

        datasets: [

          {

            label: "Net P&L",

            data: Object.values(cats),

            backgroundColor: [
              "#35a8ff",
              "#20d99a",
              "#ed6bff",
              "#f6d34a"
            ],

            borderRadius: 4

          }

        ]

      },
      {
        indexAxis: "y",

        plugins: {
          legend: {
            display: false
          }
        }
      }
    );


    const total = c.reduce(
      (s, t) => s + netPnl(t),
      0
    );


    const rate = c.length
      ? wins.length / c.length * 100
      : 0;


    $("reviewSummary").textContent =

      c.length

        ? `You have closed ${c.length} trades with a net result of ${money(total)} and a win rate of ${rate.toFixed(1)}%. Your average winning trade is ${money(wins.length ? grossWins / wins.length : 0)} and your average losing trade is ${money(losses.length ? losses.reduce((s, t) => s + netPnl(t), 0) / losses.length : 0)}. Review your entry reason, exit reason and psychology notes regularly. Profit factor is ${grossLossAbs ? (grossWins / grossLossAbs).toFixed(2) : "not meaningful yet"}.`

        : "Add and close trades to build your performance review.";

  }


  // =========================================
  // OPEN ADD / EDIT TRADE MODAL
  // =========================================

  function openTradeModal(type = "trade", row = null) {

    $("tradeForm").reset();


    $("recordId").value =
      row?.id || "";


    $("recordType").value =
      row?.record_type || type;


    $("modalTitle").textContent =
      row
        ? "Edit record"
        : type === "investment"
          ? "Add investment"
          : "Add trade";


    $("tradeCategory").value =
      row?.category ||
      (type === "investment" ? "Investment" : "Scalping");


    $("marketType").value =
      row?.market_type || "Equity";


    $("instrument").value =
      row?.instrument || "";


    $("tradeSide").value =
      row?.side || "BUY";


    $("tradeStatus").value =
      row?.status || "closed";


    $("optionType").value =
      row?.option_type || "CE";


    $("strikePrice").value =
      row?.strike_price ?? "";


    $("expiryDate").value =
      row?.expiry_date || "";


    $("lots").value =
      row?.lots || 1;


    $("lotSize").value =
      row?.lot_size || 1;


    $("quantity").value =
      row?.quantity ?? "";


    $("entryPrice").value =
      row?.entry_price ?? "";


    $("exitPrice").value =
      row?.exit_price ?? "";


    $("stopLoss").value =
      row?.stop_loss ?? "";


    $("targetPrice").value =
      row?.target_price ?? "";


    $("breakEven").value =
      row?.break_even ?? "";


    $("entryTime").value =
      row?.entry_time
        ? dateTimeLocal(new Date(row.entry_time))
        : dateTimeLocal();


    $("exitTime").value =
      row?.exit_time
        ? dateTimeLocal(new Date(row.exit_time))
        : "";


    $("strategy").value =
      row?.strategy || "";


    $("brokerage").value =
      row?.brokerage ?? 0;


    $("otherCharges").value =
      row?.other_charges ?? 0;


    $("entryReason").value =
      row?.entry_reason || "";


    $("exitReason").value =
      row?.exit_reason || "";


    $("psychologyNotes").value =
      row?.psychology_notes || "";


    $("formMessage").textContent = "";


    updateOptionFields();

    updatePnlPreview();


    $("tradeModal").classList.remove("hidden");

  }


  function closeTradeModal() {

    $("tradeModal").classList.add("hidden");

  }


  // =========================================
  // OPTION FIELDS
  // =========================================

  function updateOptionFields() {

    const isOpt = [
      "Stock Option",
      "Index Option"
    ].includes($("marketType").value);


    $("optionFields").classList.toggle(
      "hidden",
      !isOpt
    );

  }


  // =========================================
  // LIVE P&L PREVIEW
  // =========================================

  function updatePnlPreview() {

    const entry =
      num($("entryPrice").value);

    const exit =
      num($("exitPrice").value);

    const qty =
      num($("quantity").value);


    const diff =
      $("tradeSide").value === "SELL"
        ? entry - exit
        : exit - entry;


    const result =
      exit
        ? diff * qty -
          num($("brokerage").value) -
          num($("otherCharges").value)
        : 0;


    $("pnlPreview").textContent =
      money(result);


    $("pnlPreview").className =
      result > 0
        ? "positive"
        : result < 0
          ? "negative"
          : "";

  }


  // =========================================
  // SAVE NEW OR UPDATED TRADE
  // =========================================

  async function saveTrade(event) {

    event.preventDefault();


    if (!db || !currentUser) {
      return;
    }


    const status =
      $("tradeStatus").value;

    const exit =
      $("exitPrice").value;


    if (
      status === "closed" &&
      exit === ""
    ) {

      $("formMessage").textContent =
        "Enter an exit price for a closed record.";

      return;

    }


    const isOption = [
      "Stock Option",
      "Index Option"
    ].includes($("marketType").value);


    const payload = {

      user_id: currentUser.id,

      record_type: $("recordType").value,

      category: $("tradeCategory").value,

      market_type: $("marketType").value,

      instrument: $("instrument").value.trim(),

      side: $("tradeSide").value,

      option_type:
        isOption
          ? $("optionType").value
          : null,

      strike_price:
        isOption && $("strikePrice").value
          ? num($("strikePrice").value)
          : null,

      expiry_date:
        isOption && $("expiryDate").value
          ? $("expiryDate").value
          : null,

      lots:
        isOption
          ? num($("lots").value)
          : null,

      lot_size:
        isOption
          ? num($("lotSize").value)
          : null,

      quantity:
        num($("quantity").value),

      entry_price:
        num($("entryPrice").value),

      exit_price:
        exit === ""
          ? null
          : num(exit),

      stop_loss:
        $("stopLoss").value
          ? num($("stopLoss").value)
          : null,

      target_price:
        $("targetPrice").value
          ? num($("targetPrice").value)
          : null,

      break_even:
        $("breakEven").value
          ? num($("breakEven").value)
          : null,

      entry_time:
        new Date(
          $("entryTime").value
        ).toISOString(),

      exit_time:
        $("exitTime").value
          ? new Date(
              $("exitTime").value
            ).toISOString()
          : null,

      status,

      strategy:
        $("strategy").value.trim(),

      brokerage:
        num($("brokerage").value),

      other_charges:
        num($("otherCharges").value),

      entry_reason:
        $("entryReason").value.trim(),

      exit_reason:
        $("exitReason").value.trim(),

      psychology_notes:
        $("psychologyNotes").value.trim()

    };


    if (
      !payload.instrument ||
      payload.quantity <= 0 ||
      payload.entry_price < 0
    ) {

      $("formMessage").textContent =
        "Enter a valid instrument, quantity and entry price.";

      return;

    }


    $("saveTradeBtn").disabled = true;

    $("saveTradeBtn").textContent =
      "Saving…";


    try {

      const id =
        $("recordId").value;


      const result = id

        ? await db
            .from("trades")
            .update(payload)
            .eq("id", id)
            .eq("user_id", currentUser.id)

        : await db
            .from("trades")
            .insert(payload);


      if (result.error) {
        throw result.error;
      }


      closeTradeModal();

      await loadData();


      toast(
        id
          ? "Record updated successfully"
          : "Record saved successfully"
      );


    } catch (err) {

      $("formMessage").textContent =
        err.message || "Unable to save record.";

    } finally {

      $("saveTradeBtn").disabled = false;

      $("saveTradeBtn").textContent =
        "Save trade";

    }

  }


  // =========================================
  // DELETE TRADE
  // =========================================

  async function deleteTrade(id) {

    const row = trades.find(
      (t) => t.id === id
    );


    if (!row) {
      return;
    }


    if (
      !confirm(
        `Delete ${row.instrument}? This cannot be undone.`
      )
    ) {
      return;
    }


    const { error } = await db
      .from("trades")
      .delete()
      .eq("id", id)
      .eq("user_id", currentUser.id);


    if (error) {

      toast(error.message);

      return;

    }


    await loadData();

    toast("Record deleted");

  }


  // =========================================
  // DELETE CAPITAL TRANSACTION
  // =========================================

  async function deleteCapital(id) {

    if (
      !confirm(
        "Delete this capital transaction?"
      )
    ) {
      return;
    }


    const { error } = await db
      .from("capital_transactions")
      .delete()
      .eq("id", id)
      .eq("user_id", currentUser.id);


    if (error) {

      toast(error.message);

      return;

    }


    await loadData();

    toast("Capital transaction deleted");

  }


  // =========================================
  // SAVE CAPITAL TRANSACTION
  // =========================================

  async function saveCapital(e) {

    e.preventDefault();


    const amount =
      num($("capitalAmount").value);


    if (amount <= 0) {

      $("capitalMessage").textContent =
        "Enter an amount greater than zero.";

      return;

    }


    const payload = {

      user_id: currentUser.id,

      transaction_type:
        $("capitalType").value,

      amount,

      transaction_date:
        $("capitalDate").value,

      description:
        $("capitalDescription").value.trim()

    };


    const { error } = await db
      .from("capital_transactions")
      .insert(payload);


    if (error) {

      $("capitalMessage").textContent =
        error.message;

      return;

    }


    $("capitalForm").reset();

    $("capitalDate").value = todayKey();

    $("capitalMessage").textContent = "";


    await loadData();

    toast("Capital transaction saved");

  }


  // =========================================
  // LOGIN
  // =========================================

  async function login(e) {

    e.preventDefault();

    $("authMessage").textContent = "";


    if (!db) {

      $("authMessage").textContent =
        "Set your Supabase URL and publishable/anon key in config.js first.";

      return;

    }


    const { data, error } =
      await db.auth.signInWithPassword({

        email:
          $("loginEmail").value.trim(),

        password:
          $("loginPassword").value

      });


    if (error) {

      $("authMessage").textContent =
        error.message;

      return;

    }


    currentUser = data.user;

    await enterApp();

  }


  async function enterApp() {

    $("authScreen").classList.add("hidden");

    $("appScreen").classList.remove("hidden");


    try {

      await loadData();

    } catch (err) {

      toast(`Database error: ${err.message}`);

    }

  }


  // =========================================
  // LOGOUT
  // =========================================

  async function logout() {

    if (db) {
      await db.auth.signOut();
    }


    currentUser = null;

    trades = [];

    capitalRows = [];


    $("appScreen").classList.add("hidden");

    $("authScreen").classList.remove("hidden");

    $("loginPassword").value = "";

  }


  // =========================================
  // EVENT LISTENERS
  // =========================================

  function bindEvents() {

    // Login

    $("loginForm").addEventListener(
      "submit",
      login
    );


    $("togglePassword").addEventListener(
      "click",
      () => {

        const p = $("loginPassword");

        p.type =
          p.type === "password"
            ? "text"
            : "password";

        $("togglePassword").textContent =
          p.type === "password"
            ? "SHOW"
            : "HIDE";

      }
    );


    // Logout

    $("logoutBtn").addEventListener(
      "click",
      logout
    );

    $("topLogoutBtn").addEventListener(
      "click",
      logout
    );


    // Refresh

    $("refreshBtn").addEventListener(
      "click",
      async () => {

        try {

          await loadData();

          toast("Data refreshed");

        } catch (e) {

          toast(e.message);

        }

      }
    );


    // Mobile sidebar

    $("menuBtn").addEventListener(
      "click",
      () => {
        $("sidebar").classList.toggle("open");
      }
    );


    // Navigation

    document
      .querySelectorAll(".nav-link[data-page]")
      .forEach((b) => {

        b.addEventListener(
          "click",
          () => showPage(b.dataset.page)
        );

      });


    document
      .querySelectorAll("[data-goto]")
      .forEach((b) => {

        b.addEventListener(
          "click",
          () => showPage(b.dataset.goto)
        );

      });


    // Add trade

    $("addTradeTop").addEventListener(
      "click",
      () => openTradeModal("trade")
    );

    $("addTradeBtn").addEventListener(
      "click",
      () => openTradeModal("trade")
    );


    // Add investment

    $("addInvestmentBtn").addEventListener(
      "click",
      () => openTradeModal("investment")
    );


    // Close modal

    $("closeModal").addEventListener(
      "click",
      closeTradeModal
    );

    $("cancelTrade").addEventListener(
      "click",
      closeTradeModal
    );

    document
      .querySelector("[data-close-modal]")
      .addEventListener(
        "click",
        closeTradeModal
      );


    // Trade form

    $("tradeForm").addEventListener(
      "submit",
      saveTrade
    );


    // Live P&L preview

    [
      "marketType",
      "entryPrice",
      "exitPrice",
      "quantity",
      "tradeSide",
      "brokerage",
      "otherCharges"
    ].forEach((id) => {

      $(id).addEventListener(
        "input",
        () => {

          if (id === "marketType") {
            updateOptionFields();
          }

          updatePnlPreview();

        }
      );

    });


    // Journal filters

    [
      "journalSearch",
      "journalFilter",
      "journalCategory"
    ].forEach((id) => {

      $(id).addEventListener(
        "input",
        renderJournal
      );

    });


    // Edit and delete trade actions

    $("journalTable").addEventListener(
      "click",
      handleRecordAction
    );

    $("investmentTable").addEventListener(
      "click",
      handleRecordAction
    );

    $("dayRecords").addEventListener(
      "click",
      handleRecordAction
    );


    // Delete capital

    $("capitalTable").addEventListener(
      "click",
      (e) => {

        const b =
          e.target.closest("[data-cap-delete]");

        if (b) {
          deleteCapital(b.dataset.capDelete);
        }

      }
    );


    // Capital form

    $("capitalForm").addEventListener(
      "submit",
      saveCapital
    );


    // Calendar navigation

    $("prevMonth").addEventListener(
      "click",
      () => {

        calendarMonth = new Date(
          calendarMonth.getFullYear(),
          calendarMonth.getMonth() - 1,
          1
        );

        renderCalendar();

      }
    );


    $("nextMonth").addEventListener(
      "click",
      () => {

        calendarMonth = new Date(
          calendarMonth.getFullYear(),
          calendarMonth.getMonth() + 1,
          1
        );

        renderCalendar();

      }
    );


    // Select calendar date

    $("calendarGrid").addEventListener(
      "click",
      (e) => {

        const b =
          e.target.closest("[data-date]");

        if (!b) {
          return;
        }


        selectedDate = new Date(
          `${b.dataset.date}T12:00:00`
        );


        calendarMonth = new Date(
          selectedDate.getFullYear(),
          selectedDate.getMonth(),
          1
        );


        renderCalendar();

      }
    );

  }


  // =========================================
  // HANDLE EDIT AND DELETE BUTTONS
  // =========================================

  function handleRecordAction(e) {

    const edit =
      e.target.closest("[data-edit]");

    const del =
      e.target.closest("[data-delete]");


    if (edit) {

      const row = trades.find(
        (t) => t.id === edit.dataset.edit
      );

      if (row) {

        openTradeModal(
          row.record_type,
          row
        );

      }

    }


    if (del) {

      deleteTrade(
        del.dataset.delete
      );

    }

  }


  // =========================================
  // START APPLICATION
  // =========================================

  bindEvents();


  updateClock();


  setInterval(
    updateClock,
    1000
  );


  $("capitalDate").value = todayKey();


  // Restore authenticated session

  if (db) {

    db.auth.getSession().then(
      ({ data }) => {

        if (data.session) {

          currentUser = data.session.user;

          enterApp();

        }

      }
    );

  } else {

    $("authMessage").textContent =
      "Setup required: enter your Supabase project URL and publishable/anon key in config.js.";

  }

})();