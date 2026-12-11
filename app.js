(function () {
  "use strict";

  /* ---------- تنظیمات ---------- */
  var TGJU_URL = "https://api.tgju.org/v1/widget/tmp?keys=";
  var BITBARG_URL = "https://api.bitbarg.com/api/v1/currencies";
  var REFRESH_MS = 60 * 1000;
  var TIMEOUT_MS = 10 * 1000;
  var CACHE_KEY = "getprices.cache.v2";
  var UNIT_KEY = "getprices.unit";

  // unit: واحد اصلی داده‌ی API  ->  rial | toman | usd
  // (قیمت‌های tgju برای دلار، لیر، طلا و سکه به «ریال» است؛ تتر در bitbarg به «تومان»)
  var ITEMS = [
    { id: "137203", name: "دلار آمریکا", img: "137203", unit: "rial", group: "ارز" },
    { id: "usdt", name: "تتر", img: "tether", unit: "toman", group: "ارز", noChange: true },
    { id: "137225", name: "لیر ترکیه", img: "137225", unit: "rial", group: "ارز" },
    { id: "137121", name: "طلای ۱۸ عیار (گرم)", img: "137121", unit: "rial", group: "طلا و سکه" },
    { id: "137138", name: "سکه امامی", img: "137138", unit: "rial", group: "طلا و سکه" },
    { id: "137139", name: "نیم سکه", img: "137139", unit: "rial", group: "طلا و سکه" },
    { id: "137140", name: "ربع سکه", img: "137140", unit: "rial", group: "طلا و سکه" },
    { id: "137119", name: "اونس طلا", img: "137119", unit: "usd", group: "طلا و سکه" },
    { id: "398096", name: "بیت‌کوین", img: "398096", unit: "usd", group: "بازار جهانی" },
    { id: "131400", name: "نفت WTI", img: "131400", unit: "usd", group: "بازار جهانی" },
  ];
  // آیتم‌هایی که در لیست بالا نیستند اما API برمی‌گرداند (عنوان از خود API گرفته می‌شود)
  var EXTRA_IDS = ["524691", "527833", "527834"];
  var EXTRA_GROUP = "سایر";

  var TGJU_IDS = ITEMS.filter(function (i) { return i.id !== "usdt"; })
    .map(function (i) { return i.id; })
    .concat(EXTRA_IDS);

  /* ---------- ابزارها ---------- */
  var nf0 = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });
  var nf2 = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });
  var nfPct = new Intl.NumberFormat("fa-IR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : NaN;
    if (typeof v === "string") return parseFloat(v.replace(/[,٬\s]/g, ""));
    return NaN;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }
  function getJSON(url, ms) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || TIMEOUT_MS);
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (d) { clearTimeout(timer); return d; }, function (e) { clearTimeout(timer); throw e; });
  }

  /* ---------- وضعیت ---------- */
  var unit = load(UNIT_KEY) === "rial" ? "rial" : "toman";
  var data = {}; // id -> {p, dp, dt, title}
  var rows = {}; // id -> {root, price, chg, name}
  var updatedAt = null;
  var busy = false;

  var app = document.getElementById("app");
  var statusEl = document.getElementById("status");
  var refreshBtn = document.getElementById("refresh");

  /* ---------- ساخت صفحه ---------- */
  function ensureGroup(title, map) {
    if (map[title]) return map[title];
    var sec = el("section", "group");
    sec.appendChild(el("h2", null, title));
    var list = el("div", "list");
    sec.appendChild(list);
    app.appendChild(sec);
    map[title] = list;
    return list;
  }

  function makeRow(def) {
    var root = el("article", "item loading" + (def.extra ? " extra" : ""));
    var img = el("img");
    img.src = "images/" + def.img + ".webp";
    img.alt = "";
    img.width = 40;
    img.height = 40;
    img.decoding = "async";
    var name = el("div", "name", def.name);
    var price = el("div", "price", "۰");
    var chg = el("div", "chg", def.noChange ? "" : "۰");
    root.appendChild(img);
    root.appendChild(name);
    root.appendChild(price);
    root.appendChild(chg);
    rows[def.id] = { root: root, price: price, chg: chg, name: name, def: def };
    return root;
  }

  var groups = {};
  ITEMS.forEach(function (def) {
    ensureGroup(def.group, groups).appendChild(makeRow(def));
  });

  function addExtra(id, title) {
    if (rows[id]) return;
    var def = { id: id, name: title || "—", img: "other", unit: "rial", group: EXTRA_GROUP, extra: true };
    ensureGroup(EXTRA_GROUP, groups).appendChild(makeRow(def));
  }

  /* ---------- نمایش ---------- */
  function fmtPrice(def, v) {
    if (def.unit === "usd") return { t: nf2.format(v), u: "$" };
    var toman = def.unit === "rial" ? v / 10 : v;
    if (unit === "rial") return { t: nf0.format(toman * 10), u: "ریال" };
    return { t: nf0.format(toman), u: "تومان" };
  }

  function paint(id) {
    var r = rows[id];
    var d = data[id];
    if (!r || !d) return;
    var p = num(d.p);
    if (isNaN(p)) return;
    var f = fmtPrice(r.def, p);
    r.price.textContent = f.t;
    r.price.appendChild(el("small", null, f.u));
    r.root.classList.remove("loading");

    r.root.classList.remove("up", "down");
    if (!r.def.noChange) {
      var dp = num(d.dp);
      if (!isNaN(dp)) {
        var up = d.dt ? d.dt === "high" : dp >= 0;
        var flat = dp === 0;
        if (!flat) r.root.classList.add(up ? "up" : "down");
        r.chg.textContent = (flat ? "" : up ? "▲ " : "▼ ") + nfPct.format(Math.abs(dp)) + "٪";
      } else {
        r.chg.textContent = "";
      }
    }
    if (r.def.extra && d.title) r.name.textContent = d.title;
  }

  function paintAll() {
    Object.keys(data).forEach(paint);
  }

  function setStatus(msg, err) {
    statusEl.textContent = msg;
    statusEl.className = "status" + (err ? " err" : "");
  }

  function timeText() {
    if (!updatedAt) return "";
    try {
      return new Date(updatedAt).toLocaleTimeString("fa-IR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Tehran",
      });
    } catch (e) {
      return "";
    }
  }

  /* ---------- دریافت داده ---------- */
  function applyTgju(res) {
    var list = res && res.response && res.response.indicators;
    if (!Array.isArray(list)) throw new Error("bad tgju data");
    list.forEach(function (it) {
      var id = String(it.item_id);
      if (EXTRA_IDS.indexOf(id) !== -1) addExtra(id, it.title);
      data[id] = { p: it.p, dp: it.dp, dt: it.dt, title: it.title };
    });
  }
  // قیمت تتر را از ساختارهای مختلف پاسخ bitbarg پیدا می‌کند
  function findUsdt(node, depth) {
    if (!node || typeof node !== "object" || depth > 6) return null;
    var keys = Object.keys(node), i, k, v;
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      if (/^(usdt|tether)[_-]?price(_?(toman|irt))?$/i.test(k) && !isNaN(num(node[k]))) return num(node[k]);
    }
    var sym = String(node.symbol || node.slug || node.code || node.name || "").toLowerCase();
    if (sym === "usdt" || sym === "tether") {
      var f = ["priceToman", "price_toman", "toman", "price", "last", "lastPrice"];
      for (i = 0; i < f.length; i++) if (!isNaN(num(node[f[i]]))) return num(node[f[i]]);
    }
    for (i = 0; i < keys.length; i++) {
      v = findUsdt(node[keys[i]], depth + 1);
      if (v != null) return v;
    }
    return null;
  }
  function parseBitbarg(res) {
    var p = findUsdt(res, 0);
    if (p == null) throw new Error("bad bitbarg data");
    return p; // تومان
  }
  function parseNobitex(res) {
    var p = num(res && res.lastTradePrice);
    if (isNaN(p)) throw new Error("bad nobitex data");
    return p / 10; // ریال -> تومان
  }
  function viaProxy(proxy) {
    return function () { return proxy + encodeURIComponent(BITBARG_URL); };
  }

  // اگر bitbarg از دامنه‌ی سایت شما CORS را مسدود کند، به ترتیب منبع‌های بعدی امتحان می‌شوند.
  var TETHER_SOURCES = [
    { name: "bitbarg", url: function () { return BITBARG_URL; }, parse: parseBitbarg },
    { name: "nobitex", url: function () { return "https://api.nobitex.ir/v3/orderbook/USDTIRT"; }, parse: parseNobitex },
    { name: "proxy1", url: viaProxy("https://api.allorigins.win/raw?url="), parse: parseBitbarg },
    { name: "proxy2", url: viaProxy("https://corsproxy.io/?url="), parse: parseBitbarg },
  ];
  var TETHER_PREF = "getprices.tsrc";

  function fetchTether() {
    var start = 0;
    try { start = Math.max(0, TETHER_SOURCES.map(function (s) { return s.name; }).indexOf(localStorage.getItem(TETHER_PREF))); } catch (e) {}
    var order = TETHER_SOURCES.slice(start).concat(TETHER_SOURCES.slice(0, start));
    var i = 0;
    function next() {
      if (i >= order.length) return Promise.reject(new Error("tether: all sources failed"));
      var src = order[i++];
      return getJSON(src.url(), 8000).then(src.parse).then(function (p) {
        data.usdt = { p: p };
        try { localStorage.setItem(TETHER_PREF, src.name); } catch (e) {}
      }, function (e) {
        if (window.console) console.warn("[getprices] تتر از " + src.name + " دریافت نشد:", e && e.message);
        return next();
      });
    }
    return next();
  }

  function refresh() {
    if (busy) return;
    busy = true;
    refreshBtn.classList.add("spin");
    if (!updatedAt) setStatus("در حال دریافت…");

    var jobs = [
      getJSON(TGJU_URL + TGJU_IDS.join(",")).then(applyTgju),
      fetchTether(),
    ].map(function (p) {
      return p.then(function () { return true; }, function (e) {
        if (window.console) console.warn("[getprices] خطا در دریافت:", e && e.message);
        return false;
      });
    });

    Promise.all(jobs).then(function (ok) {
      busy = false;
      refreshBtn.classList.remove("spin");
      var okAny = ok[0] || ok[1];
      if (okAny) {
        updatedAt = Date.now();
        save(CACHE_KEY, { t: updatedAt, data: data });
      }
      paintAll();
      if (!ok[1] && !data.usdt && rows.usdt) {
        rows.usdt.root.classList.remove("loading");
        rows.usdt.price.textContent = "—";
      }
      Object.keys(rows).forEach(function (id) {
        // داده‌ی قدیمی (کش) کمرنگ می‌ماند تا زمانی که بروزرسانی موفق شود
        var failed = (id === "usdt" && !ok[1]) || (id !== "usdt" && !ok[0]);
        rows[id].root.classList.toggle("stale", failed && !!data[id]);
      });
      if (ok[0] && ok[1]) setStatus("آخرین بروزرسانی: " + timeText());
      else if (okAny) setStatus(ok[0] ? "قیمت تتر دریافت نشد" : "قیمت‌های tgju دریافت نشد", true);
      else if (updatedAt) setStatus("اتصال برقرار نشد · آخرین داده: " + timeText(), true);
      else setStatus("اتصال برقرار نشد. دوباره تلاش کنید.", true);
    });
  }

  /* ---------- رویدادها ---------- */
  Array.prototype.forEach.call(document.querySelectorAll(".seg button"), function (b) {
    b.setAttribute("aria-pressed", String(b.dataset.unit === unit));
    b.addEventListener("click", function () {
      unit = b.dataset.unit;
      save(UNIT_KEY, unit);
      Array.prototype.forEach.call(document.querySelectorAll(".seg button"), function (x) {
        x.setAttribute("aria-pressed", String(x === b));
      });
      paintAll();
    });
  });
  refreshBtn.addEventListener("click", refresh);

  var themeBtn = document.getElementById("theme");
  var THEME_KEY = "getprices.theme";
  var THEME_LABEL = { auto: "خودکار", light: "روشن", dark: "تیره" };
  function themeNow() {
    var t = document.documentElement.getAttribute("data-theme");
    return t === "light" || t === "dark" ? t : "auto";
  }
  function showTheme() {
    var m = themeNow();
    themeBtn.setAttribute("data-mode", m);
    themeBtn.setAttribute("aria-label", "تم: " + THEME_LABEL[m]);
    themeBtn.title = "تم: " + THEME_LABEL[m];
  }
  themeBtn.addEventListener("click", function () {
    var next = { auto: "light", light: "dark", dark: "auto" }[themeNow()];
    if (next === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    showTheme();
  });
  showTheme();

  var timer = setInterval(refresh, REFRESH_MS);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      clearInterval(timer);
    } else {
      refresh();
      clearInterval(timer);
      timer = setInterval(refresh, REFRESH_MS);
    }
  });

  /* ---------- شروع: ابتدا کش، سپس شبکه ---------- */
  var cached = load(CACHE_KEY);
  if (cached && cached.data) {
    data = cached.data;
    updatedAt = cached.t;
    EXTRA_IDS.forEach(function (id) { if (data[id]) addExtra(id, data[id].title); });
    paintAll();
    Object.keys(rows).forEach(function (id) { if (data[id]) rows[id].root.classList.add("stale"); });
    setStatus("آخرین داده: " + timeText() + " · در حال بروزرسانی…");
  }
  refresh();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
