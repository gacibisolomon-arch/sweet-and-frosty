/**
 * Sweet & Frosty Gateux — Shared Data & Persistence Adapter
 * Works offline via localStorage and optionally syncs with Supabase REST when configured.
 * Zero secrets stored in source code.
 */
(function (root) {
  "use strict";

  var KEYS = {
    ORDERS: "sf_orders",
    EVENTS: "sf_events",
    SETTINGS: "sf_settings",
    SUPA: "sf_supa_cfg",
    SESSION: "sf_session_id"
  };

  // Optional Supabase configuration. Leave blank for offline-first localStorage mode,
  // or configure at runtime inside admin.html -> Settings.
  var SUPABASE_URL = "";
  var SUPABASE_ANON_KEY = "";

  var DEFAULT_SETTINGS = {
    readyToday: 3,
    weekendSlots: 4,
    cutoffHour: 14,
    hoursLabel: "Mon–Sat, 8:00 AM – 7:00 PM",
    blockedDates: [],
    standardPerKg: 2500,
    weddingPerKg: 3000
  };

  function lsRead(key, fallback) {
    try {
      var raw = root.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_e) {
      return fallback;
    }
  }

  function lsWrite(key, value) {
    try {
      root.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function cleanStr(val, max) {
    return String(val == null ? "" : val).replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max || 240);
  }

  function getSessionId() {
    var existing = "";
    try {
      existing = root.sessionStorage.getItem(KEYS.SESSION) || "";
    } catch (_e) {
      existing = "";
    }
    if (existing) return existing;
    var generated = "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    try {
      root.sessionStorage.setItem(KEYS.SESSION, generated);
    } catch (_e) {}
    return generated;
  }

  function calcDeposit70(totalKes) {
    var n = Math.max(0, Number(totalKes) || 0);
    return Math.round(n * 0.7);
  }

  function isValidSupaUrl(url) {
    if (!url || typeof url !== "string") return false;
    try {
      var u = new URL(url.trim());
      return u.protocol === "https:" && /\.supabase\.co$/i.test(u.hostname);
    } catch (_e) {
      return false;
    }
  }

  function getSupabaseConfig() {
    var saved = lsRead(KEYS.SUPA, null);
    var url = cleanStr((saved && saved.url) || SUPABASE_URL, 200).replace(/\/+$/, "");
    var anonKey = cleanStr((saved && saved.anonKey) || SUPABASE_ANON_KEY, 400);
    return {
      url: url,
      anonKey: anonKey,
      enabled: isValidSupaUrl(url) && anonKey.length > 20
    };
  }

  function setSupabaseConfig(url, anonKey) {
    var cleanUrl = cleanStr(url, 200).replace(/\/+$/, "");
    var cleanKey = cleanStr(anonKey, 400);
    if (cleanUrl && !isValidSupaUrl(cleanUrl)) {
      throw new Error("Supabase URL must start with https:// and end with .supabase.co");
    }
    lsWrite(KEYS.SUPA, { url: cleanUrl, anonKey: cleanKey });
    return getSupabaseConfig();
  }

  async function supaFetch(path, options) {
    var cfg = getSupabaseConfig();
    if (!cfg.enabled || typeof root.fetch !== "function") return null;
    var headers = Object.assign({
      apikey: cfg.anonKey,
      Authorization: "Bearer " + cfg.anonKey,
      "Content-Type": "application/json"
    }, (options && options.headers) || {});
    try {
      var res = await root.fetch(cfg.url + "/rest/v1/" + path, Object.assign({}, options, { headers: headers }));
      if (!res.ok) return null;
      var text = await res.text();
      return text ? JSON.parse(text) : [];
    } catch (_e) {
      return null;
    }
  }

  function normalizeOrder(input) {
    var total = Math.max(0, Math.round(Number(input.total_kes) || 2500));
    var depReq = Math.max(0, Math.round(Number(input.deposit_required_kes) || calcDeposit70(total)));
    var depPaid = Math.max(0, Math.round(Number(input.deposit_paid_kes) || 0));
    var paymentStatus = cleanStr(input.payment_status || "Unpaid", 40);
    if (paymentStatus !== "70% Paid" && paymentStatus !== "100% Paid" && paymentStatus !== "Unpaid") {
      paymentStatus = depPaid >= total && total > 0 ? "100% Paid" : (depPaid >= depReq && depReq > 0 ? "70% Paid" : "Unpaid");
    }
    return {
      id: cleanStr(input.id || ("SF-" + Date.now().toString(36).toUpperCase().slice(-6)), 40),
      created_at: cleanStr(input.created_at || new Date().toISOString(), 40),
      updated_at: cleanStr(input.updated_at || new Date().toISOString(), 40),
      customer_name: cleanStr(input.customer_name || "Guest", 120),
      phone: cleanStr(input.phone || "", 40),
      occasion: cleanStr(input.occasion || "Birthday", 80),
      flavour: cleanStr(input.flavour || "Black Forest", 120),
      weight_kg: Number(input.weight_kg) || 1.5,
      tiers: Math.max(1, parseInt(input.tiers, 10) || 1),
      design_notes: cleanStr(input.design_notes || "", 500),
      piping_message: cleanStr(input.piping_message || "", 120),
      edible_print: Boolean(input.edible_print),
      fulfillment: cleanStr(input.fulfillment || "Delivery", 40),
      area: cleanStr(input.area || "", 120),
      delivery_date: cleanStr(input.delivery_date || "", 30),
      delivery_time: cleanStr(input.delivery_time || "", 20),
      total_kes: total,
      deposit_required_kes: depReq,
      deposit_paid_kes: depPaid,
      payment_status: paymentStatus,
      stage: cleanStr(input.stage || "New", 40),
      source: cleanStr(input.source || "Website", 40),
      policy_accepted: Boolean(input.policy_accepted)
    };
  }

  function getOrders() {
    var list = lsRead(KEYS.ORDERS, []);
    return Array.isArray(list) ? list : [];
  }

  async function saveOrder(rawOrder) {
    var order = normalizeOrder(rawOrder || {});
    var list = getOrders();
    var idx = list.findIndex(function (x) { return x && x.id === order.id; });
    if (idx >= 0) list[idx] = order;
    else list.unshift(order);
    lsWrite(KEYS.ORDERS, list.slice(0, 300));
    await supaFetch("sf_orders", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(order)
    });
    return order;
  }

  async function updateOrder(id, patch) {
    var list = getOrders();
    var idx = list.findIndex(function (x) { return x && x.id === id; });
    if (idx < 0) return null;
    var merged = normalizeOrder(Object.assign({}, list[idx], patch, { id: id, updated_at: new Date().toISOString() }));
    list[idx] = merged;
    lsWrite(KEYS.ORDERS, list);
    await supaFetch("sf_orders?id=eq." + encodeURIComponent(id), {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(merged)
    });
    return merged;
  }

  async function deleteOrder(id) {
    var list = getOrders().filter(function (x) { return x && x.id !== id; });
    lsWrite(KEYS.ORDERS, list);
    await supaFetch("sf_orders?id=eq." + encodeURIComponent(id), { method: "DELETE" });
    return list;
  }

  function getSettings() {
    var saved = lsRead(KEYS.SETTINGS, null);
    return Object.assign({}, DEFAULT_SETTINGS, saved && typeof saved === "object" ? saved : {});
  }

  async function saveSettings(next) {
    var merged = Object.assign({}, DEFAULT_SETTINGS, getSettings(), next || {});
    merged.readyToday = Math.max(0, Math.min(30, parseInt(merged.readyToday, 10) || 0));
    merged.weekendSlots = Math.max(0, Math.min(40, parseInt(merged.weekendSlots, 10) || 0));
    merged.cutoffHour = Math.max(8, Math.min(18, parseInt(merged.cutoffHour, 10) || 14));
    merged.standardPerKg = Math.max(500, parseInt(merged.standardPerKg, 10) || 2500);
    merged.weddingPerKg = Math.max(500, parseInt(merged.weddingPerKg, 10) || 3000);
    merged.blockedDates = Array.isArray(merged.blockedDates)
      ? merged.blockedDates.map(function (d) { return cleanStr(d, 20); }).filter(Boolean).slice(0, 60)
      : [];
    lsWrite(KEYS.SETTINGS, merged);
    await supaFetch("sf_settings", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key: "availability", value: merged, updated_at: new Date().toISOString() })
    });
    return merged;
  }

  function getEvents() {
    var list = lsRead(KEYS.EVENTS, []);
    return Array.isArray(list) ? list : [];
  }

  function logEvent(eventType, label, meta) {
    var ev = {
      created_at: new Date().toISOString(),
      session_id: getSessionId(),
      event_type: cleanStr(eventType || "view", 60),
      label: cleanStr(label || "", 120),
      meta: meta && typeof meta === "object" ? meta : {}
    };
    var list = getEvents();
    list.unshift(ev);
    lsWrite(KEYS.EVENTS, list.slice(0, 1000));
    supaFetch("sf_events", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(ev)
    });
    return ev;
  }

  async function syncAllFromRemote() {
    var cfg = getSupabaseConfig();
    if (!cfg.enabled) return { synced: false, reason: "offline" };
    var orders = await supaFetch("sf_orders?select=*&order=created_at.desc&limit=300", { method: "GET" });
    if (Array.isArray(orders)) {
      lsWrite(KEYS.ORDERS, orders.map(normalizeOrder));
    }
    var events = await supaFetch("sf_events?select=*&order=created_at.desc&limit=1000", { method: "GET" });
    if (Array.isArray(events)) {
      lsWrite(KEYS.EVENTS, events);
    }
    var settings = await supaFetch("sf_settings?key=eq.availability&select=value", { method: "GET" });
    if (Array.isArray(settings) && settings[0] && settings[0].value) {
      lsWrite(KEYS.SETTINGS, Object.assign({}, DEFAULT_SETTINGS, settings[0].value));
    }
    return { synced: true };
  }

  function safeCsvCell(val) {
    var s = String(val == null ? "" : val).replace(/\r?\n/g, " ");
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportOrdersCsv(orders) {
    var cols = [
      "id", "created_at", "customer_name", "phone", "occasion", "flavour",
      "weight_kg", "tiers", "fulfillment", "area", "delivery_date", "delivery_time",
      "total_kes", "deposit_required_kes", "deposit_paid_kes", "payment_status", "stage", "source"
    ];
    var rows = [cols.map(safeCsvCell).join(",")];
    (orders || getOrders()).forEach(function (o) {
      rows.push(cols.map(function (c) { return safeCsvCell(o[c]); }).join(","));
    });
    return rows.join("\r\n");
  }

  root.SFStore = {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    calcDeposit70: calcDeposit70,
    getOrders: getOrders,
    saveOrder: saveOrder,
    updateOrder: updateOrder,
    deleteOrder: deleteOrder,
    getSettings: getSettings,
    saveSettings: saveSettings,
    getEvents: getEvents,
    logEvent: logEvent,
    getSupabaseConfig: getSupabaseConfig,
    setSupabaseConfig: setSupabaseConfig,
    syncAllFromRemote: syncAllFromRemote,
    exportOrdersCsv: exportOrdersCsv
  };
})(typeof window !== "undefined" ? window : globalThis);
