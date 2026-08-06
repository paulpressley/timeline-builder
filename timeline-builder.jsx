import React, { useState, useMemo, useRef, useEffect } from "react";

/* ---------------- constants ---------------- */

const DAY_MS = 86400000;
const AXIS_H = 54;
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const MONTHS_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const ICONS = [
  "📍","⚔️","🛡️","🏹","💥","💣","🔥","🎖️","🏴",
  "👑","🏰","🏛️","🏺","🗿","📜","✒️","⚖️","🗳️","🤝","🕊️",
  "💀","⚰️","🦠","🌊","🌋","❄️","🌪️",
  "🌾","💰","🪙","🏭","⛏️","🚂","🚢","⚓","✈️","🚀","📡","💡",
  "⚗️","🔬","🧭","🗺️","🌍",
  "⛪","🕌","🕍","⛩️","🛕","✝️","☪️","✡️","🕉️","☸️","☯️","🌳","🪶",
  "🎨","🎭","📖","🎓","📰","🐎","🐫","📯","👥",
];

const COLORS = ["#C62828","#E65100","#F0A020","#2E7D32","#00796B","#1565C0","#283593","#6A1B9A","#AD1457","#5D4037","#37474F","#00838F"];

const UNITS = [
  { id: "day",        label: "Days",       ms: DAY_MS },
  { id: "week",       label: "Weeks",      ms: 7 * DAY_MS },
  { id: "month",      label: "Months",     ms: 30.44 * DAY_MS },
  { id: "year",       label: "Years",      ms: 365.25 * DAY_MS },
  { id: "decade",     label: "Decades",    ms: 3652.5 * DAY_MS },
  { id: "century",    label: "Centuries",  ms: 36525 * DAY_MS },
  { id: "millennium", label: "Millennia",  ms: 365250 * DAY_MS },
];
const unitById = (id) => UNITS.find((u) => u.id === id);

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;

/* ---------------- date helpers (astronomical years: 1 BCE = year 0) ---------------- */

const toAstro = (year, era) => (era === "BCE" ? -(year - 1) : year);
const fromAstro = (ay) => (ay <= 0 ? { year: 1 - ay, era: "BCE" } : { year: ay, era: "CE" });

function fieldsToDate(f) {
  const d = new Date(Date.UTC(2000, (f.month || 1) - 1, f.day || 1));
  d.setUTCFullYear(toAstro(f.year, f.era));
  return d;
}

// Inclusive end: an end date of "1918" stretches through Dec 31, 1918.
function fieldsToEndBoundary(f) {
  const d = new Date(Date.UTC(2000, 0, 1));
  if (f.month && f.day) {
    d.setUTCFullYear(toAstro(f.year, f.era), f.month - 1, f.day);
    d.setUTCDate(d.getUTCDate() + 1);
  } else if (f.month) {
    d.setUTCFullYear(toAstro(f.year, f.era), f.month - 1, 1);
    d.setUTCMonth(d.getUTCMonth() + 1);
  } else {
    d.setUTCFullYear(toAstro(f.year, f.era) + 1, 0, 1);
  }
  return d;
}

function fmtAstroYear(ay, forceEra) {
  const { year, era } = fromAstro(ay);
  if (era === "BCE") return `${year} BCE`;
  return forceEra ? `${year} CE` : `${year}`;
}

function fmtFields(f, forceEra) {
  const yr = fmtAstroYear(toAstro(f.year, f.era), forceEra);
  if (f.month && f.day) return `${MONTHS[f.month - 1]} ${f.day}, ${yr}`;
  if (f.month) return `${MONTHS[f.month - 1]} ${yr}`;
  return yr;
}

function fmtRange(ev, forceEra) {
  return ev.end ? `${fmtFields(ev.start, forceEra)} – ${fmtFields(ev.end, forceEra)}` : fmtFields(ev.start, forceEra);
}

function toRoman(n) {
  const table = [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]];
  let out = "";
  for (const [v, s] of table) while (n >= v) { out += s; n -= v; }
  return out;
}

function toAlpha(n) {
  let s = "";
  n += 1;
  while (n > 0) {
    n -= 1;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

/* ---------------- save / load / share helpers ---------------- */

function serializeTimeline(events, scale, title, layers, assignment) {
  return JSON.stringify(
    {
      app: "timeline-builder",
      version: 3,
      savedAt: new Date().toISOString(),
      title: title || "",
      scale,
      assignment: assignment || null,
      layers: layers || [],
      events,
    },
    null, 2
  );
}

function sanitizeDate(f) {
  if (!f || !f.year) return null;
  const year = parseInt(f.year, 10);
  if (!(year >= 1)) return null;
  const out = { year, era: f.era === "BCE" ? "BCE" : "CE" };
  const m = parseInt(f.month, 10);
  if (m >= 1 && m <= 12) {
    out.month = m;
    const d = parseInt(f.day, 10);
    if (d >= 1 && d <= 31) {
      out.day = d;
      // Drop days that don't exist in the month (e.g. Feb 30) rather than letting them roll over
      if (fieldsToDate(out).getUTCMonth() !== m - 1) delete out.day;
    }
  }
  return out;
}

function sanitizeAssignment(a) {
  if (!a || typeof a !== "object") return null;
  const num = (v) => {
    const n = parseInt(v, 10);
    return n >= 1 && n <= 50 ? n : 0;
  };
  const out = {
    layersRequired: num(a.layersRequired),
    eventsPerLayer: num(a.eventsPerLayer),
    notesRequired: a.notesRequired === true,
    sourcesRequired: a.sourcesRequired === true,
  };
  if (!out.layersRequired && !out.eventsPerLayer && !out.notesRequired && !out.sourcesRequired) return null;
  return out;
}

function parseTimeline(text) {
  const data = JSON.parse(text);
  const raw = Array.isArray(data) ? data : data.events;
  if (!Array.isArray(raw)) throw new Error("no events");

  // Layers (may be absent in files from older versions)
  const rawLayers = Array.isArray(data.layers) ? [...data.layers] : [];
  rawLayers.sort((a, b) => ((a && a.order) || 0) - ((b && b.order) || 0));
  const layers = [];
  const seenIds = new Set();
  rawLayers.forEach((l, i) => {
    if (!l || typeof l.name !== "string" || !l.name.trim()) return;
    let id = typeof l.id === "string" && l.id && !seenIds.has(l.id) ? l.id : "L" + i + "_" + Date.now();
    seenIds.add(id);
    layers.push({
      id,
      name: l.name.trim().slice(0, 80),
      notes: typeof l.notes === "string" ? l.notes.slice(0, 2000) : "",
      notesDisplay: l.notesDisplay === "show" ? "show" : "hover",
      color: typeof l.color === "string" && /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : COLORS[10],
      order: layers.length,
    });
  });
  const layerIds = new Set(layers.map((l) => l.id));

  const events = [];
  raw.forEach((e, i) => {
    if (!e || typeof e.name !== "string" || !e.name.trim()) return;
    const start = sanitizeDate(e.start);
    if (!start) return;
    const end = sanitizeDate(e.end);
    events.push({
      id: "imp" + i + "_" + Date.now(),
      name: e.name.trim().slice(0, 120),
      start,
      end: end && fieldsToEndBoundary(end).getTime() > fieldsToDate(start).getTime() ? end : null,
      color: typeof e.color === "string" && /^#[0-9a-fA-F]{6}$/.test(e.color) ? e.color : COLORS[5],
      icon: typeof e.icon === "string" && e.icon.length <= 8 ? e.icon : "📍",
      notes: typeof e.notes === "string" ? e.notes.slice(0, 2000) : "",
      notesDisplay: e.notesDisplay === "show" ? "show" : "hover",
      source: typeof e.source === "string" ? e.source.trim().slice(0, 300) : "",
      layerId: typeof e.layerId === "string" && layerIds.has(e.layerId) ? e.layerId : "",
    });
  });
  if (events.length === 0 && layers.length === 0 && !sanitizeAssignment(data.assignment)) throw new Error("no valid content");
  const scale = data.scale === "auto" || UNITS.some((u) => u.id === data.scale) ? data.scale : "auto";
  const title = typeof data.title === "string" ? data.title.trim().slice(0, 120) : "";
  const assignment = sanitizeAssignment(data.assignment);
  return { events, scale, title, layers, assignment };
}

/* ---------------- multi-timeline workspace helpers ---------------- */

const blankData = () => ({ events: [], layers: [], title: "", scale: "auto", assignment: null });

// Tolerant sanitizer for a slot's stored data: full validation when possible, blank on garbage
function sanitizeSlotData(d) {
  try {
    return parseTimeline(JSON.stringify(d));
  } catch {
    return { ...blankData(), title: d && typeof d.title === "string" ? d.title.trim().slice(0, 120) : "" };
  }
}

const MAX_SLOTS = 30;

function downloadFile(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function buildOutlineHtml(sections, anyBCE, title, hasLayers) {
  const body = sections
    .map((sec, si) => {
      const items = sec.events
        .map((ev, i) => {
          const num = hasLayers ? toAlpha(i) : toRoman(i + 1);
          const notes = ev.notes ? `<div class="notes">${escapeHtml(ev.notes)}</div>` : "";
          const src = ev.source ? `<div class="source">Source: ${escapeHtml(ev.source)}</div>` : "";
          const iconHtml = ev.icon ? `<span class="icon">${escapeHtml(ev.icon)}</span> ` : "";
          return `<li><div class="head"><span class="num">${num}.</span> ${iconHtml}<span class="name">${escapeHtml(ev.name)}</span></div><div class="date">${escapeHtml(fmtRange(ev, anyBCE))}</div>${notes}${src}</li>`;
        })
        .join("\n");
      const heading = hasLayers
        ? `<h2 style="border-left:5px solid ${escapeHtml(sec.color)};padding-left:10px"><span class="num">${toRoman(si + 1)}.</span> ${escapeHtml(sec.name)}</h2>` +
          (sec.notes ? `<div class="layernotes">${escapeHtml(sec.notes)}</div>` : "")
        : "";
      return `${heading}<ul>${items}</ul>`;
    })
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title || "Timeline Outline")}</title><style>
  body{font-family:Georgia,'Times New Roman',serif;color:#1e293b;max-width:680px;margin:40px auto;padding:0 20px}
  h1{font-size:24px;border-bottom:2px solid #B99A54;padding-bottom:8px}
  h2{font-size:18px;margin:26px 0 4px}
  .layernotes{font-size:13px;font-family:Arial,Helvetica,sans-serif;color:#475569;margin:0 0 8px 15px;line-height:1.45}
  .sub{color:#64748b;font-size:13px;font-family:Arial,Helvetica,sans-serif;margin-bottom:24px}
  ul{list-style:none;padding:0;margin:8px 0 0 ${hasLayers ? "18px" : "0"}}
  li{margin-bottom:18px;padding-left:12px;border-left:3px solid #B99A54}
  .head{font-weight:bold;font-size:16px}
  .num{color:#8A6D2F;margin-right:2px}
  .date{color:#475569;font-size:13px;font-family:Arial,Helvetica,sans-serif;margin:2px 0 0 26px}
  .notes{font-size:13px;font-family:Arial,Helvetica,sans-serif;color:#334155;margin:4px 0 0 26px;line-height:1.45}
  .source{font-size:12px;font-family:Arial,Helvetica,sans-serif;color:#64748b;font-style:italic;margin:3px 0 0 26px}
  </style></head><body><h1>${escapeHtml(title || "Timeline Outline")}</h1><div class="sub">${sections.reduce((n, s) => n + s.events.length, 0)} events · printed ${new Date().toLocaleDateString()}</div>${body}</body></html>`;
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

/* ---------------- assignment progress ---------------- */

function computeProgress(events, layers, asg) {
  if (!asg) return null;
  const items = [];
  if (asg.layersRequired) {
    items.push({
      label: `Create ${asg.layersRequired} layer${asg.layersRequired === 1 ? "" : "s"}`,
      done: layers.length >= asg.layersRequired,
      detail: `${layers.length} of ${asg.layersRequired}`,
    });
  }
  if (asg.eventsPerLayer) {
    const ordered = [...layers].sort((a, b) => a.order - b.order);
    if (ordered.length === 0) {
      items.push({ label: `Add ${asg.eventsPerLayer} events to each layer`, done: false, detail: "no layers yet" });
    } else {
      ordered.forEach((l) => {
        const n = events.filter((e) => e.layerId === l.id).length;
        items.push({
          label: `${l.name}: ${asg.eventsPerLayer} events`,
          done: n >= asg.eventsPerLayer,
          detail: `${n} of ${asg.eventsPerLayer}`,
        });
      });
    }
  }
  if (asg.notesRequired) {
    const missing = events.filter((e) => !e.notes).length;
    items.push({
      label: "Note on every event",
      done: events.length > 0 && missing === 0,
      detail: events.length === 0 ? "no events yet" : missing ? `${missing} missing` : "all set",
    });
  }
  if (asg.sourcesRequired) {
    const missing = events.filter((e) => !e.source).length;
    items.push({
      label: "Source on every event",
      done: events.length > 0 && missing === 0,
      detail: events.length === 0 ? "no events yet" : missing ? `${missing} missing` : "all set",
    });
  }
  return items;
}

/* ---------------- timeline layout ---------------- */

function pickAutoUnit(spanMs) {
  for (const u of UNITS) if (spanMs / u.ms <= 18) return u.id;
  return "millennium";
}

function generateTicks(t0, t1, unitId, forceEra) {
  const ticks = [];
  const push = (d, label) => ticks.push({ t: d.getTime(), label });
  const cap = 620;

  if (unitId === "day" || unitId === "week") {
    const step = unitId === "week" ? 7 : 1;
    const d = new Date(t0);
    d.setUTCHours(0, 0, 0, 0);
    while (ticks.length < cap) {
      push(new Date(d), `${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}, ${fmtAstroYear(d.getUTCFullYear(), forceEra)}`);
      if (d.getTime() > t1) break;
      d.setUTCDate(d.getUTCDate() + step);
    }
  } else if (unitId === "month") {
    const d = new Date(t0);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(1);
    while (ticks.length < cap) {
      push(new Date(d), `${MONTHS_SHORT[d.getUTCMonth()]} ${fmtAstroYear(d.getUTCFullYear(), forceEra)}`);
      if (d.getTime() > t1) break;
      d.setUTCMonth(d.getUTCMonth() + 1);
    }
  } else {
    const n = { year: 1, decade: 10, century: 100, millennium: 1000 }[unitId];
    let y = Math.floor(new Date(t0).getUTCFullYear() / n) * n;
    while (ticks.length < cap) {
      const d = new Date(Date.UTC(2000, 0, 1));
      d.setUTCFullYear(y);
      push(d, fmtAstroYear(y, forceEra));
      if (d.getTime() > t1) break;
      y += n;
    }
  }
  return ticks;
}

// Pack one band's events into non-overlapping rows
function packBand(bandEvents, x, anyBCE) {
  const laneEnds = [];
  const placed = bandEvents.map((e) => {
    const x0 = x(e.t0);
    const x1 = e.isBar ? Math.max(x(e.t1), x0 + 10) : x0;
    const nameW = 24 + Math.min(e.name.length, 34) * 7.2 + 12;
    const dateW = fmtRange(e, anyBCE).length * 6.4;
    const notesW = e.notes && e.notesDisplay === "show" ? 235 : 0;
    let occEnd;
    if (e.isBar) {
      // Narrow bars draw their name label to the right of the bar
      const labelExtent = x1 - x0 > 90 ? x1 : x1 + 6 + nameW;
      occEnd = Math.max(labelExtent, x0 + dateW, x0 + notesW);
    } else {
      occEnd = x0 + Math.max(nameW + 20, dateW + 20, notesW + 20);
    }
    let lane = laneEnds.findIndex((end) => end + 14 < x0);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(occEnd);
    } else {
      laneEnds[lane] = occEnd;
    }
    return { ...e, x0, x1, lane };
  });
  const anyShownNotes = placed.some((e) => e.notes && e.notesDisplay === "show");
  return { placed, laneCount: Math.max(laneEnds.length, 1), laneH: anyShownNotes ? 104 : 66 };
}

function buildLayout(events, layers, scaleSetting, fitHeight, zoom) {
  if (events.length === 0) return null;
  const zoomF = Math.min(Math.max(zoom || 1, ZOOM_MIN), ZOOM_MAX);

  const anyBCE = events.some((e) => e.start.era === "BCE" || (e.end && e.end.era === "BCE"));

  const enriched = events.map((e) => {
    const t0 = fieldsToDate(e.start).getTime();
    const t1 = e.end ? fieldsToEndBoundary(e.end).getTime() : t0;
    return { ...e, t0, t1: Math.max(t0, t1), isBar: !!e.end };
  });

  let min = Math.min(...enriched.map((e) => e.t0));
  let max = Math.max(...enriched.map((e) => e.t1));
  if (max - min < DAY_MS) {
    min -= 182 * DAY_MS;
    max += 182 * DAY_MS;
  }

  const span = max - min;
  let unitId = scaleSetting === "auto" ? pickAutoUnit(span) : scaleSetting;
  let adjusted = false;

  while (span / unitById(unitId).ms > 550 && unitId !== "millennium") {
    unitId = UNITS[UNITS.findIndex((u) => u.id === unitId) + 1].id;
    adjusted = true;
  }

  const unit = unitById(unitId);
  const pad = Math.max(unit.ms * 0.6, span * 0.04);
  const ticks = generateTicks(min - pad, max + pad, unitId, anyBCE);

  const basePxPerTick = (unitId === "day" || unitId === "week" || unitId === "month" ? 112 : 96) * zoomF;
  const T0 = ticks[0].t;
  const T1 = ticks[ticks.length - 1].t;

  const ceStart = new Date(Date.UTC(2000, 0, 1));
  ceStart.setUTCFullYear(1);

  const sorted = [...enriched].sort((a, b) => a.t0 - b.t0 || b.t1 - a.t1);

  // ---- bands: one per layer (in order), plus "Other events" for unassigned, or a single band with no layers ----
  const hasLayers = layers.length > 0;
  const orderedLayers = [...layers].sort((a, b) => a.order - b.order);
  const layerIdSet = new Set(orderedLayers.map((l) => l.id));

  const defs = hasLayers
    ? [
        ...orderedLayers.map((l) => ({ key: l.id, layer: l })),
        ...(sorted.some((e) => !layerIdSet.has(e.layerId)) ? [{ key: "__other", layer: null }] : []),
      ]
    : [{ key: "__all", layer: null }];

  const buildRawBands = (x) =>
    defs.map((def) => {
      const evs = hasLayers
        ? sorted.filter((e) => (def.key === "__other" ? !layerIdSet.has(e.layerId) : e.layerId === def.key))
        : sorted;
      const pack = packBand(evs, x, anyBCE);
      return {
        key: def.key,
        layer: def.layer,
        name: def.layer ? def.layer.name : def.key === "__other" ? "Other events" : "",
        color: def.layer ? def.layer.color : "#64748B",
        notes: def.layer ? def.layer.notes : "",
        notesDisplay: def.layer ? def.layer.notesDisplay : "hover",
        headerH: hasLayers ? 32 : 0,
        placed: pack.placed,
        laneCount: pack.laneCount,
        laneH: pack.laneH,
      };
    });

  // With 3 or fewer layers, fit all layers into one view: first spread the timeline
  // wider (fewer stacked rows), then compress row heights as far as stays readable.
  const fitActive = !!(fitHeight && hasLayers && orderedLayers.length <= 3);
  const widthFor = (m) => Math.max(Math.round((ticks.length - 1) * basePxPerTick * m), 640);
  const multipliers = fitActive ? [1, 1.4, 1.9, 2.6, 3.4] : [1];

  let width, x, rawBands, rawScaleF = 1;
  for (const m of multipliers) {
    width = widthFor(m);
    const xm = (t) => ((t - T0) / (T1 - T0)) * width;
    rawBands = buildRawBands(xm);
    x = xm;
    rawScaleF = 1;
    if (fitActive) {
      const fixed = AXIS_H + rawBands.reduce((n, b) => n + b.headerH + 12, 0) + 16;
      const flex = rawBands.reduce((n, b) => n + b.laneCount * b.laneH, 0);
      const availableFlex = fitHeight - fixed;
      if (availableFlex > 0 && flex > availableFlex) rawScaleF = availableFlex / flex;
    }
    if (rawScaleF >= 0.62) break; // readable at this width — stop widening
  }
  const scaleF = Math.max(Math.min(rawScaleF, 1), 0.55);
  const density = scaleF >= 0.85 ? "normal" : "compact";
  const showDateLine = scaleF >= 0.72;

  const eraBoundaryX = anyBCE && ceStart.getTime() > T0 && ceStart.getTime() < T1 ? x(ceStart.getTime()) : null;

  let yCursor = AXIS_H;
  const bands = rawBands.map((b) => {
    const laneH = Math.max(34, Math.round(b.laneH * scaleF));
    const bodyH = b.laneCount * laneH + (density === "normal" ? 18 : 8);
    const band = { ...b, laneH, yTop: yCursor, height: b.headerH + bodyH };
    yCursor += band.height;
    return band;
  });

  const totalHeight = yCursor + 16;
  const sections = bands.filter((b) => b.placed.length > 0).map((b) => ({ name: b.name, color: b.color, notes: b.notes, events: b.placed }));

  return { ticks, x, width, unit, adjusted, anyBCE, eraBoundaryX, bands, totalHeight, hasLayers, sections, density, showDateLine, chrono: sorted };
}

/* ---------------- small UI pieces ---------------- */

function Field({ label, required, children, hint }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold tracking-wide text-slate-600 mb-1 uppercase">
        {label} {required && <span className="text-red-600">*</span>}
        {hint && <span className="normal-case font-normal text-slate-400 ml-1">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

const inputCls =
  "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700";

function ModalShell({ title, onClose, children, maxW }) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center p-4 overflow-y-auto modal-layer"
      style={{ background: "rgba(15,23,42,0.55)" }}
      onMouseDown={onClose}
    >
      <div
        className={"w-full rounded-xl bg-white shadow-2xl border border-slate-200 my-6 " + (maxW || "max-w-lg")}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-800" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl leading-none px-1" aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ColorPicker({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {COLORS.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className="rounded-full border-2"
          style={{ width: 28, height: 28, background: c, borderColor: value === c ? "#1f2937" : "transparent", boxShadow: value === c ? "0 0 0 2px white inset" : "none" }}
          aria-label={"Choose color " + c}
        />
      ))}
    </div>
  );
}

function NotesDisplayChoice({ value, onChange, subject, groupName }) {
  return (
    <div>
      <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">Show notes…</div>
      <div className="flex flex-wrap gap-4 text-sm text-slate-700">
        <label className="flex items-center gap-1.5">
          <input type="radio" name={groupName} checked={value === "hover"} onChange={() => onChange("hover")} />
          Only in the pop-up box (hover or tap)
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" name={groupName} checked={value === "show"} onChange={() => onChange("show")} />
          Always, on the {subject}
        </label>
      </div>
    </div>
  );
}

function DateFields({ value, onChange, requiredYear }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-4 gap-2">
      <Field label="Year" required={requiredYear}>
        <input type="number" min="1" className={inputCls} value={value.year} placeholder="1492" onChange={(e) => set("year", e.target.value)} />
      </Field>
      <Field label="Era">
        <select className={inputCls} value={value.era} onChange={(e) => set("era", e.target.value)}>
          <option value="CE">CE</option>
          <option value="BCE">BCE</option>
        </select>
      </Field>
      <Field label="Month">
        <select
          className={inputCls}
          value={value.month}
          onChange={(e) => {
            const m = e.target.value;
            onChange({ ...value, month: m, day: m ? value.day : "" });
          }}
        >
          <option value="">—</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>{m}</option>
          ))}
        </select>
      </Field>
      <Field label="Day">
        <input
          type="number" min="1" max="31"
          className={inputCls + (value.month ? "" : " opacity-50")}
          value={value.day}
          disabled={!value.month}
          onChange={(e) => set("day", e.target.value)}
        />
      </Field>
    </div>
  );
}

/* ---------------- event modal ---------------- */

const emptyDate = { year: "", era: "CE", month: "", day: "" };

function EventModal({ initial, layers, onSave, onDelete, onClose }) {
  const [name, setName] = useState(initial ? initial.name : "");
  const [start, setStart] = useState(initial ? { ...emptyDate, ...initial.start } : { ...emptyDate });
  const [end, setEnd] = useState(initial && initial.end ? { ...emptyDate, ...initial.end } : { ...emptyDate });
  const [color, setColor] = useState(initial ? initial.color : COLORS[5]);
  const [icon, setIcon] = useState(initial ? initial.icon : ICONS[0]);
  const [notes, setNotes] = useState(initial ? initial.notes : "");
  const [notesDisplay, setNotesDisplay] = useState(initial ? initial.notesDisplay : "hover");
  const [source, setSource] = useState(initial ? initial.source || "" : "");
  const [layerId, setLayerId] = useState(initial ? initial.layerId || "" : "");
  const [error, setError] = useState("");

  const orderedLayers = [...layers].sort((a, b) => a.order - b.order);

  const cleanDate = (d) => {
    if (!d.year) return null;
    const f = { year: parseInt(d.year, 10), era: d.era };
    if (d.month) f.month = parseInt(d.month, 10);
    if (d.month && d.day) f.day = parseInt(d.day, 10);
    return f;
  };

  const dayExists = (f) => !f.day || fieldsToDate(f).getUTCMonth() === f.month - 1;

  const save = () => {
    if (!name.trim()) return setError("Please give the event a name.");
    const s = cleanDate(start);
    if (!s || !(s.year >= 1)) return setError("Please enter a start year (1 or greater, with BCE or CE).");
    if (s.day && (s.day < 1 || s.day > 31)) return setError("The start day must be between 1 and 31.");
    if (s.day && !dayExists(s)) return setError(`${MONTHS[s.month - 1]} doesn't have ${s.day} days in that year.`);
    const e = cleanDate(end);
    if (end.year && (!e || !(e.year >= 1))) return setError("The end date needs a valid year (1 or greater).");
    if (e && e.day && (e.day < 1 || e.day > 31)) return setError("The end day must be between 1 and 31.");
    if (e && e.day && !dayExists(e)) return setError(`${MONTHS[e.month - 1]} doesn't have ${e.day} days in that year.`);
    if (e && fieldsToEndBoundary(e).getTime() <= fieldsToDate(s).getTime()) {
      return setError("The end date must come after the start date.");
    }
    onSave({
      name: name.trim(),
      start: s,
      end: e,
      color,
      icon,
      notes: notes.trim(),
      notesDisplay,
      source: source.trim().slice(0, 300),
      layerId: layers.some((l) => l.id === layerId) ? layerId : "",
    });
  };

  return (
    <ModalShell title={initial ? "Edit Event" : "Add Event"} onClose={onClose}>
      <div className="px-5 py-4 space-y-4">
        <Field label="Name" required>
          <input className={inputCls} value={name} placeholder="e.g. Fall of Constantinople" onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>

        <div>
          <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">
            Start Date <span className="text-red-600">*</span>
          </div>
          <DateFields value={start} onChange={setStart} requiredYear />
        </div>

        <div>
          <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">
            End Date <span className="normal-case font-normal text-slate-400">(optional — adds a bar instead of a point)</span>
          </div>
          <DateFields value={end} onChange={setEnd} />
        </div>

        <div>
          <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">Color</div>
          <ColorPicker value={color} onChange={setColor} />
        </div>

        <div>
          <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">Icon</div>
          <div className="flex flex-wrap gap-1">
            <button
              onClick={() => setIcon("")}
              className={"rounded-md flex items-center justify-center border " + (icon === "" ? "border-emerald-700 bg-emerald-50" : "border-slate-200 hover:bg-slate-100")}
              style={{ width: 36, height: 36 }}
              aria-label="No icon"
            >
              <span className="font-semibold text-slate-500" style={{ fontSize: 9, letterSpacing: 0.5 }}>NONE</span>
            </button>
            {ICONS.map((ic) => (
              <button
                key={ic}
                onClick={() => setIcon(ic)}
                className={"rounded-md text-lg flex items-center justify-center border " + (icon === ic ? "border-emerald-700 bg-emerald-50" : "border-transparent hover:bg-slate-100")}
                style={{ width: 36, height: 36 }}
              >
                {ic}
              </button>
            ))}
          </div>
        </div>

        <Field label="Notes">
          <textarea
            className={inputCls}
            style={{ minHeight: 80 }}
            value={notes}
            placeholder="What should someone know about this event?"
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        <NotesDisplayChoice value={notesDisplay} onChange={setNotesDisplay} subject="timeline" groupName="event-nd" />

        <Field label="Source" hint="(optional — where did this information come from?)">
          <input
            className={inputCls}
            value={source}
            placeholder="e.g. textbook p. 214, britannica.com, class notes 3/12"
            onChange={(e) => setSource(e.target.value)}
          />
        </Field>

        <Field label="Layer">
          <select className={inputCls} value={layerId} onChange={(e) => setLayerId(e.target.value)}>
            {orderedLayers.length === 0 ? (
              <option value="">No layers yet — use “Add Layer” to create one</option>
            ) : (
              <option value="">No layer</option>
            )}
            {orderedLayers.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </Field>

        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}
      </div>

      <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between">
        {initial ? (
          <button onClick={onDelete} className="text-sm text-red-700 hover:text-red-900 font-medium">Delete event</button>
        ) : <span />}
        <div className="flex gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
          <button onClick={save} className="px-4 py-1.5 text-sm rounded-md bg-emerald-800 text-white font-semibold hover:bg-emerald-900">
            {initial ? "Save changes" : "Add to timeline"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------------- layer modal ---------------- */

function LayerModal({ initial, layerCount, onSave, onDelete, onClose }) {
  const [name, setName] = useState(initial ? initial.name : "");
  const [notes, setNotes] = useState(initial ? initial.notes : "");
  const [notesDisplay, setNotesDisplay] = useState(initial ? initial.notesDisplay : "hover");
  const [color, setColor] = useState(initial ? initial.color : COLORS[10]);
  const totalPositions = initial ? layerCount : layerCount + 1;
  const [position, setPosition] = useState(initial ? initial.order + 1 : totalPositions);
  const [error, setError] = useState("");

  const save = () => {
    if (!name.trim()) return setError("Please give the layer a name.");
    onSave({ name: name.trim().slice(0, 80), notes: notes.trim(), notesDisplay, color }, parseInt(position, 10));
  };

  const posLabel = (i) => `${i}${i === 1 ? " (top)" : i === totalPositions ? " (bottom)" : ""}`;

  return (
    <ModalShell title={initial ? "Edit Layer" : "Add Layer"} onClose={onClose} maxW="max-w-md">
      <div className="px-5 py-4 space-y-4">
        <p className="text-xs text-slate-500 -mt-1">
          Layers split the timeline into stacked rows that share the same dates — for example one layer per country, theme, or civilization — so topics stay organized but can be compared side by side.
        </p>

        <Field label="Name" required>
          <input className={inputCls} value={name} placeholder="e.g. Roman Empire, Politics, Home Front" onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>

        <Field label="Notes">
          <textarea
            className={inputCls}
            style={{ minHeight: 70 }}
            value={notes}
            placeholder="What does this layer cover?"
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        <NotesDisplayChoice value={notesDisplay} onChange={setNotesDisplay} subject="layer name" groupName="layer-nd" />

        <div>
          <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">Color</div>
          <ColorPicker value={color} onChange={setColor} />
        </div>

        <Field label="Layer Order" hint={totalPositions <= 1 ? "(only one layer so far)" : ""}>
          <select className={inputCls} value={position} onChange={(e) => setPosition(e.target.value)} disabled={totalPositions <= 1}>
            {Array.from({ length: totalPositions }, (_, i) => (
              <option key={i + 1} value={i + 1}>{posLabel(i + 1)}</option>
            ))}
          </select>
        </Field>

        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}
      </div>

      <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between">
        {initial ? (
          <button onClick={onDelete} className="text-sm text-red-700 hover:text-red-900 font-medium text-left">
            Delete layer
            <span className="block text-xs font-normal text-slate-400">Its events stay, moved to “Other events.”</span>
          </button>
        ) : <span />}
        <div className="flex gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100">Cancel</button>
          <button onClick={save} className="px-4 py-1.5 text-sm rounded-md bg-emerald-800 text-white font-semibold hover:bg-emerald-900">
            {initial ? "Save changes" : "Add layer"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ---------------- settings modal ---------------- */

function SettingsModal({ scale, onChange, assignment, onAssignmentChange, onClose, activeUnit }) {
  const a = assignment || { layersRequired: 0, eventsPerLayer: 0, notesRequired: false, sourcesRequired: false };
  const setA = (patch) => onAssignmentChange(sanitizeAssignment({ ...a, ...patch }));

  return (
    <ModalShell title="Settings" onClose={onClose} maxW="max-w-sm">
      <div className="px-5 py-4">
        <Field label="Scale">
          <select className={inputCls} value={scale} onChange={(e) => onChange(e.target.value)}>
            <option value="auto">Automatic</option>
            {UNITS.map((u) => (
              <option key={u.id} value={u.id}>{u.label}</option>
            ))}
          </select>
        </Field>
        <p className="text-xs text-slate-500 mt-2">
          Automatic picks the best fit for your dates{scale === "auto" && activeUnit ? ` — currently showing ${activeUnit.label.toLowerCase()}.` : "."}
        </p>

        <div className="mt-4 pt-4 border-t border-slate-200">
          <div className="text-xs font-semibold tracking-wide text-slate-600 uppercase mb-1">Assignment checklist <span className="normal-case font-normal text-slate-400">(teacher tools)</span></div>
          <p className="text-xs text-slate-500 mb-3">
            Set requirements and a live checklist appears above the timeline. To make a class template: set these, add starter layers, then Save → Download timeline file and post it for students to load.
          </p>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <Field label="Layers">
              <input type="number" min="0" max="50" className={inputCls} value={a.layersRequired || ""} placeholder="e.g. 3"
                onChange={(e) => setA({ layersRequired: e.target.value })} />
            </Field>
            <Field label="Events / layer">
              <input type="number" min="0" max="50" className={inputCls} value={a.eventsPerLayer || ""} placeholder="e.g. 6"
                onChange={(e) => setA({ eventsPerLayer: e.target.value })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700 mb-1">
            <input type="checkbox" checked={a.notesRequired} onChange={(e) => setA({ notesRequired: e.target.checked })} />
            Require a note on every event
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-700 mb-2">
            <input type="checkbox" checked={a.sourcesRequired} onChange={(e) => setA({ sourcesRequired: e.target.checked })} />
            Require a source on every event
          </label>
          {assignment && (
            <button onClick={() => onAssignmentChange(null)} className="text-xs text-red-700 hover:text-red-900 font-medium">
              Clear requirements
            </button>
          )}
        </div>
      </div>
      <div className="px-5 py-3 border-t border-slate-200 text-right">
        <button onClick={onClose} className="px-4 py-1.5 text-sm rounded-md bg-emerald-800 text-white font-semibold hover:bg-emerald-900">Done</button>
      </div>
    </ModalShell>
  );
}

/* ---------------- save modal ---------------- */

function SaveModal({ onDownload, onLoadFile, onReset, autosaveStatus, storageAvailable, hasEvents, hasAnything, onClose }) {
  const fileRef = useRef(null);
  const [msg, setMsg] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const statusLine = storageAvailable === false
    ? "⚠️ No automatic saving here — the downloaded file below is your ONLY saved copy. Download it every time you finish working."
    : {
        saved: "✓ Auto-save is on — your timeline is saved on this device and will be here next time.",
        saving: "Saving…",
        unavailable: "Auto-save isn't available right now, so use “Download timeline file” to keep your work.",
        idle: "Your timeline auto-saves on this device as you work.",
      }[autosaveStatus];

  return (
    <ModalShell title="Save" onClose={onClose} maxW="max-w-sm">
      <div className="px-5 py-4 space-y-3">
        <p className="text-xs text-slate-500">{statusLine}</p>
        <button
          onClick={() => {
            if (!hasEvents) return setMsg("Add at least one event first.");
            onDownload();
            setMsg("Timeline file downloaded.");
          }}
          className="w-full px-4 py-2.5 rounded-md bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 text-left"
        >
          ⬇ Download timeline file
          <span className="block font-normal text-emerald-100 text-xs mt-0.5">Save a .json file to turn in or move to another device.</span>
        </button>
        <button
          onClick={() => fileRef.current && fileRef.current.click()}
          className="w-full px-4 py-2.5 rounded-md border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-100 text-left"
        >
          ⬆ Load timeline file
          <span className="block font-normal text-slate-500 text-xs mt-0.5">Opens as a new timeline in My Timelines — nothing on screen gets replaced.</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files && e.target.files[0];
            e.target.value = "";
            if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
              const ok = onLoadFile(String(reader.result));
              setMsg(ok ? "Timeline loaded." : "That file doesn't look like a saved timeline. Nothing was changed.");
            };
            reader.readAsText(f);
          }}
        />
        {msg && <div className="text-sm text-slate-700 bg-slate-100 border border-slate-200 rounded-md px-3 py-2">{msg}</div>}

        <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 leading-relaxed">
          <div className="font-semibold text-slate-700 mb-1">Taking a break? Here's how to pick up where you left off:</div>
          <div>1. Click <b>Download timeline file</b> above — a small .json file saves to your device (usually the Downloads folder).</div>
          <div>2. When you come back, open this app again from the same link.</div>
          <div>3. Click <b>Load timeline file</b> and choose that file — your whole timeline comes right back.</div>
          <div className="mt-1 text-slate-500">
            {storageAvailable === false
              ? "Without a sign-in, this app can't remember anything between visits — that downloaded file is your save. It works on any computer."
              : "If you're signed in, auto-save usually restores your work on its own — but the downloaded file always works, on any computer."}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200">
          {!confirmReset ? (
            <button
              onClick={() => {
                if (!hasAnything) return setMsg("Your timeline is already blank.");
                setConfirmReset(true);
              }}
              className="w-full px-4 py-2.5 rounded-md border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50 text-left"
            >
              ⟲ Start over
              <span className="block font-normal text-red-400 text-xs mt-0.5">Erase everything and begin a blank timeline.</span>
            </button>
          ) : (
            <div className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-md px-3 py-2">
              <p className="mb-2">
                This erases everything in <b>this timeline</b> — events, layers, and title, including its auto-saved copy. Other timelines in My Timelines aren't affected. It can't be undone.
                Want to keep a copy? Use “Download timeline file” first.
              </p>
              <div className="flex gap-2">
                <button onClick={onReset} className="px-3 py-1.5 text-xs rounded-md bg-red-700 text-white font-semibold hover:bg-red-800">
                  Yes, erase everything
                </button>
                <button onClick={() => setConfirmReset(false)} className="px-3 py-1.5 text-xs rounded-md border border-red-300 text-red-800 font-semibold hover:bg-red-100">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="px-5 py-3 border-t border-slate-200 text-right">
        <button onClick={onClose} className="px-4 py-1.5 text-sm rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100">Close</button>
      </div>
    </ModalShell>
  );
}

/* ---------------- share modal ---------------- */

function ShareModal({ hasEvents, storageAvailable, onPrint, onCreateLink, onOpenShared, onClose }) {
  const [createdCode, setCreatedCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [openCode, setOpenCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const createLink = async () => {
    setError("");
    if (!hasEvents) return setError("Add at least one event before sharing.");
    setBusy(true);
    try {
      const code = await onCreateLink();
      setCreatedCode(code);
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
      } catch { setCopied(false); }
    } catch {
      setError("Sharing isn't available right now. You can still use Save → Download timeline file and send that instead.");
    }
    setBusy(false);
  };

  const openShared = async () => {
    setError("");
    const code = openCode.trim().toUpperCase();
    if (code.length !== 6) return setError("Share codes are 6 characters, like K7PW3M.");
    setBusy(true);
    const res = await onOpenShared(code);
    setBusy(false);
    if (res === "notfound") {
      setError("No timeline was found for that code. Check it and try again.");
    }
  };

  return (
    <ModalShell title="Share" onClose={onClose} maxW="max-w-md">
      <div className="px-5 py-4 space-y-4">
        <button
          onClick={() => {
            if (!hasEvents) return setError("Add at least one event before printing.");
            onPrint();
          }}
          className="w-full px-4 py-2.5 rounded-md bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 text-left"
        >
          🖨 Print
          <span className="block font-normal text-emerald-100 text-xs mt-0.5">Print the visual timeline, or a vertical outline of every event.</span>
        </button>

        {storageAvailable === false ? (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 leading-relaxed">
            <div className="font-semibold text-slate-700 mb-1">🔗 Share codes aren't available here</div>
            Share codes need saving to work, which isn't available without a sign-in. To share your timeline instead:
            use <b>Save → Download timeline file</b> and send that file — the other person opens it with <b>Save → Load timeline file</b>. It works exactly the same.
          </div>
        ) : (
          <>
            <div className="rounded-md border border-slate-200 p-3">
              <button
                onClick={createLink}
                disabled={busy}
                className="w-full px-4 py-2.5 rounded-md bg-amber-500 text-slate-900 text-sm font-bold hover:bg-amber-400 text-left disabled:opacity-60"
              >
                🔗 Share Link
                <span className="block font-normal text-xs mt-0.5" style={{ color: "#57430a" }}>Creates a share code so someone else can open your timeline here.</span>
              </button>
              {createdCode && (
                <div className="mt-3 text-sm text-slate-700">
                  <div className="text-xs text-slate-500 mb-1">Your share code{copied ? " (copied to clipboard)" : ""}:</div>
                  <div
                    className="text-center font-bold tracking-widest rounded-md border border-amber-300 bg-amber-50 py-2 select-all"
                    style={{ fontSize: 22, fontFamily: "Georgia, serif", letterSpacing: 6 }}
                  >
                    {createdCode}
                  </div>
                  <p className="text-xs text-slate-500 mt-2">
                    Send the other person a link to this app along with this code. They open the app, choose <b>Share → Open a shared timeline</b>, and enter the code to see your timeline. The code shares a snapshot — later edits won't change what they see.
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-sm font-semibold text-slate-700 mb-1.5">📬 Open a shared timeline</div>
              <div className="flex gap-2">
                <input
                  className={inputCls + " uppercase tracking-widest"}
                  value={openCode}
                  maxLength={6}
                  placeholder="Enter code"
                  onChange={(e) => setOpenCode(e.target.value)}
                />
                <button onClick={openShared} disabled={busy} className="px-4 py-1.5 text-sm rounded-md border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100 disabled:opacity-60">
                  Open
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-1.5">Opens as a new timeline in My Timelines — your own work stays put.</p>
            </div>
          </>
        )}

        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</div>}
      </div>
      <div className="px-5 py-3 border-t border-slate-200 text-right">
        <button onClick={onClose} className="px-4 py-1.5 text-sm rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100">Close</button>
      </div>
    </ModalShell>
  );
}

/* ---------------- shared timeline canvas (used on screen and in print) ---------------- */

function TimelineCanvas({ layout, D, interactive, eventProps, layerProps }) {
  const evProps = interactive && eventProps ? eventProps : () => ({});
  const lyProps = interactive && layerProps ? layerProps : () => ({});
  const cursorCls = interactive ? " cursor-pointer group" : "";

  return (
    <div className="relative" style={{ width: layout.width + 48, height: layout.totalHeight, minWidth: interactive ? "100%" : undefined }}>
      {/* ruler band */}
      <div className="absolute left-0 right-0 top-0" style={{ height: AXIS_H, background: "linear-gradient(#FBF7EC, #F3ECD9)", borderBottom: "2px solid #B99A54" }} />

      {/* layer band backgrounds + headers */}
      {layout.hasLayers &&
        layout.bands.map((band) => (
          <React.Fragment key={"bg" + band.key}>
            <div
              className="absolute left-0"
              style={{ top: band.yTop, width: "100%", height: band.height, background: band.color + "0A", borderTop: "1px solid #E2E8F0" }}
            />
            <div className="absolute left-0" style={{ top: band.yTop, width: "100%", height: band.headerH }}>
              <div
                {...lyProps(band)}
                className="inline-flex items-center gap-2"
                style={{
                  position: "sticky",
                  left: 12,
                  marginTop: 4,
                  padding: "3px 10px",
                  borderRadius: 6,
                  background: "white",
                  border: "1.5px solid " + band.color,
                  cursor: interactive && band.layer ? "pointer" : "default",
                  maxWidth: 520,
                }}
              >
                <span style={{ width: 9, height: 9, borderRadius: "50%", background: band.color, flexShrink: 0 }} />
                <span className="font-bold text-slate-800 truncate" style={{ fontFamily: "Georgia, serif", fontSize: 13 }}>{band.name}</span>
                {band.notes && band.notesDisplay === "show" && (
                  <span className="text-slate-500 truncate" style={{ fontSize: 11, maxWidth: 320 }}>— {band.notes}</span>
                )}
              </div>
            </div>
          </React.Fragment>
        ))}

      {/* ticks + grid lines */}
      {layout.ticks.map((tk, i) => {
        const left = layout.x(tk.t) + 24;
        return (
          <React.Fragment key={i}>
            <div className="absolute" style={{ left, top: AXIS_H - 12, width: 1, height: 12, background: "#8A6D2F" }} />
            <div className="absolute text-slate-700 font-medium" style={{ left, top: 10, transform: "translateX(-50%)", whiteSpace: "nowrap", fontSize: 11 }}>
              {tk.label}
            </div>
            <div className="absolute" style={{ left, top: AXIS_H, bottom: 0, width: 1, background: "#E8EBEF" }} />
          </React.Fragment>
        );
      })}

      {/* BCE / CE divider */}
      {layout.eraBoundaryX !== null && (
        <>
          <div className="absolute" style={{ left: layout.eraBoundaryX + 24, top: 0, bottom: 0, width: 2, background: "#B45309" }} />
          <div
            className="absolute font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded"
            style={{ left: layout.eraBoundaryX + 24, bottom: 8, transform: "translateX(-50%)", fontSize: 10, padding: "2px 6px", whiteSpace: "nowrap" }}
          >
            BCE ◂ ▸ CE
          </div>
        </>
      )}

      {/* events, band by band */}
      {layout.bands.map((band) =>
        band.placed.map((ev) => {
          const top = band.yTop + band.headerH + D.topPad + ev.lane * band.laneH;
          const showNotes = ev.notes && ev.notesDisplay === "show";
          const clampStyle = { display: "-webkit-box", WebkitLineClamp: D.clamp, WebkitBoxOrient: "vertical", overflow: "hidden" };

          if (!ev.isBar) {
            return (
              <div key={ev.id} className={"absolute" + cursorCls} style={{ left: ev.x0 + 24, top }} {...evProps(ev)}>
                <div className="flex items-start gap-2" style={{ transform: `translateX(${D.shift}px)` }}>
                  <div
                    className={"rounded-full flex items-center justify-center flex-shrink-0" + (interactive ? " group-hover:scale-110 transition-transform" : "")}
                    style={{ width: D.badge, height: D.badge, fontSize: D.badgeFs, background: "white", border: "3px solid " + ev.color, boxShadow: "0 1px 3px rgba(0,0,0,.2)" }}
                  >
                    {ev.icon || <span style={{ width: D.dot, height: D.dot, borderRadius: "50%", background: ev.color, display: "block" }} />}
                  </div>
                  <div className="pt-0.5">
                    <div className="font-bold leading-tight text-slate-800" style={{ fontFamily: "Georgia, serif", fontSize: D.nameFs }}>{ev.name}</div>
                    {layout.showDateLine && (
                      <div className="text-slate-500" style={{ fontSize: D.dateFs }}>{fmtFields(ev.start, layout.anyBCE)}</div>
                    )}
                    {showNotes && (
                      <div className="text-slate-600 mt-0.5" style={{ ...clampStyle, maxWidth: 220, fontSize: D.dateFs }}>{ev.notes}</div>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          const barW = Math.max(ev.x1 - ev.x0, 10);
          const labelInside = barW > 90;
          return (
            <div key={ev.id} className={"absolute" + cursorCls} style={{ left: ev.x0 + 24, top }} {...evProps(ev)}>
              <div
                className="rounded-md flex items-center gap-1.5 px-2"
                style={{ width: barW, height: D.bar, background: ev.color + "26", border: "2px solid " + ev.color, boxShadow: "0 1px 2px rgba(0,0,0,.12)" }}
              >
                {labelInside && (
                  <>
                    {ev.icon && <span className="leading-none" style={{ fontSize: D.nameFs + 1 }}>{ev.icon}</span>}
                    <span className="font-bold text-slate-800 truncate" style={{ fontFamily: "Georgia, serif", fontSize: D.nameFs - 1 }}>{ev.name}</span>
                  </>
                )}
              </div>
              {!labelInside && (
                <div className="absolute top-0 flex items-center gap-1.5" style={{ left: barW + 6, height: D.bar, whiteSpace: "nowrap" }}>
                  {ev.icon && <span className="leading-none" style={{ fontSize: D.nameFs + 1 }}>{ev.icon}</span>}
                  <span className="font-bold text-slate-800" style={{ fontFamily: "Georgia, serif", fontSize: D.nameFs - 1 }}>{ev.name}</span>
                </div>
              )}
              {layout.showDateLine && (
                <div className="text-slate-500 mt-0.5" style={{ fontSize: D.dateFs, whiteSpace: "nowrap" }}>
                  {fmtFields(ev.start, layout.anyBCE)} – {fmtFields(ev.end, layout.anyBCE)}
                </div>
              )}
              {showNotes && (
                <div className="text-slate-600 mt-0.5" style={{ ...clampStyle, maxWidth: Math.max(barW, 220), fontSize: D.dateFs }}>{ev.notes}</div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

/* ---------------- assignment progress panel ---------------- */

function ProgressPanel({ items }) {
  const [open, setOpen] = useState(true);
  const done = items.filter((i) => i.done).length;
  const allDone = done === items.length && items.length > 0;
  return (
    <div className={"rounded-md border px-3 py-2 mb-3 text-sm " + (allDone ? "bg-emerald-50 border-emerald-300" : "bg-white border-slate-300")}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 text-left">
        <span className="font-semibold text-slate-800">{allDone ? "🎉 Assignment checklist complete!" : "📋 Assignment checklist"}</span>
        <span className="text-xs text-slate-500">{done} of {items.length} done</span>
        <span className="ml-auto text-slate-400 text-xs">{open ? "▲ hide" : "▼ show"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {items.map((it, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              <span className={it.done ? "text-emerald-700" : "text-slate-400"}>{it.done ? "✅" : "⬜"}</span>
              <span className={it.done ? "text-slate-700" : "text-slate-600"}>{it.label}</span>
              <span className="text-slate-400 ml-auto">{it.detail}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- event list view ---------------- */

function EventListView({ layout, layers, anyBCE, onEdit }) {
  const [sortBy, setSortBy] = useState("date");
  const layerName = (id) => {
    const l = layers.find((L) => L.id === id);
    return l ? l.name : "—";
  };
  const rows = useMemo(() => {
    const all = [...layout.chrono];
    if (sortBy === "name") all.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === "layer") all.sort((a, b) => layerName(a.layerId).localeCompare(layerName(b.layerId)) || a.t0 - b.t0);
    return all;
  }, [layout, sortBy, layers]);

  const sortBtn = (id, label) => (
    <button
      onClick={() => setSortBy(id)}
      className={"px-2 py-0.5 rounded text-xs font-semibold " + (sortBy === id ? "bg-emerald-800 text-white" : "text-slate-600 hover:bg-slate-200")}
    >
      {label}
    </button>
  );

  return (
    <div className="rounded-xl bg-white border border-slate-200 shadow-sm">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-200 text-xs text-slate-500">
        Sort by: {sortBtn("date", "Date")} {sortBtn("name", "Name")} {layout.hasLayers && sortBtn("layer", "Layer")}
        <span className="ml-auto">{rows.length} event{rows.length === 1 ? "" : "s"}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth: 640 }}>
          <thead>
            <tr className="text-left text-xs text-slate-500 uppercase tracking-wide border-b border-slate-200">
              <th className="px-4 py-2">#</th>
              <th className="px-2 py-2">Event</th>
              <th className="px-2 py-2">Date(s)</th>
              {layout.hasLayers && <th className="px-2 py-2">Layer</th>}
              <th className="px-2 py-2">Note</th>
              <th className="px-2 py-2">Source</th>
              <th className="px-2 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((ev, i) => (
              <tr key={ev.id} className="border-b border-slate-100 hover:bg-slate-50 align-top">
                <td className="px-4 py-2 text-slate-400 text-xs">{i + 1}</td>
                <td className="px-2 py-2">
                  <span className="mr-1">{ev.icon}</span>
                  <span className="font-semibold text-slate-800" style={{ fontFamily: "Georgia, serif" }}>{ev.name}</span>
                </td>
                <td className="px-2 py-2 text-slate-600 text-xs" style={{ whiteSpace: "nowrap" }}>{fmtRange(ev, anyBCE)}</td>
                {layout.hasLayers && (
                  <td className="px-2 py-2 text-xs">
                    <span className="inline-flex items-center gap-1">
                      {ev.layerId && <span style={{ width: 8, height: 8, borderRadius: "50%", background: (layers.find((l) => l.id === ev.layerId) || {}).color || "#94A3B8", display: "inline-block" }} />}
                      <span className="text-slate-600">{layerName(ev.layerId)}</span>
                    </span>
                  </td>
                )}
                <td className="px-2 py-2 text-xs text-slate-600" style={{ maxWidth: 240 }}>
                  {ev.notes ? <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{ev.notes}</span> : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-2 py-2 text-xs text-slate-500 italic" style={{ maxWidth: 160 }}>
                  {ev.source ? <span className="truncate block">{ev.source}</span> : <span className="text-slate-300 not-italic">—</span>}
                </td>
                <td className="px-2 py-2 text-right">
                  <button onClick={() => onEdit(ev.id)} className="px-2.5 py-1 text-xs rounded-md border border-slate-300 text-slate-700 font-semibold hover:bg-slate-100">
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- print view ---------------- */

function PrintView({ sections, layout, D, anyBCE, title, hasLayers, onClose }) {
  const [note, setNote] = useState("");
  const [mode, setMode] = useState("visual");

  const doPrint = () => {
    try {
      window.print();
    } catch {
      setNote("Printing was blocked here — use “Download printable file” below and print that instead.");
    }
  };

  const totalEvents = sections.reduce((n, s) => n + s.events.length, 0);
  const visualScale = Math.min(1, 980 / (layout.width + 48));

  return (
    <div className="fixed inset-0 z-50 bg-white overflow-y-auto print-overlay">
      <div className={mode === "visual" ? "px-6 py-8" : "max-w-2xl mx-auto px-6 py-8"}>
        <div className="flex flex-wrap items-center gap-2 mb-4 no-print">
          <div className="flex rounded-md border border-slate-300 overflow-hidden">
            <button onClick={() => setMode("visual")} className={"px-3 py-2 text-sm font-semibold " + (mode === "visual" ? "bg-emerald-800 text-white" : "text-slate-700 hover:bg-slate-100")}>
              Visual timeline
            </button>
            <button onClick={() => setMode("outline")} className={"px-3 py-2 text-sm font-semibold " + (mode === "outline" ? "bg-emerald-800 text-white" : "text-slate-700 hover:bg-slate-100")}>
              Outline
            </button>
          </div>
          <button onClick={doPrint} className="px-4 py-2 rounded-md bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900">🖨 Print</button>
          {mode === "outline" && (
            <button
              onClick={() => downloadFile("timeline-outline.html", buildOutlineHtml(sections, anyBCE, title, hasLayers), "text/html")}
              className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-100"
            >
              ⬇ Download printable file
            </button>
          )}
          <button onClick={onClose} className="ml-auto px-4 py-2 rounded-md border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-100">← Back to timeline</button>
        </div>
        {mode === "visual" && (
          <p className="text-xs text-slate-500 mb-4 no-print">Tip: choose <b>landscape</b> orientation in the print dialog for the best result. Hover-only notes aren't printed — switch important notes to "always show" first, or print the Outline instead.</p>
        )}
        {note && <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-4 no-print">{note}</div>}

        <h1 className="text-2xl font-bold text-slate-800 pb-2 mb-1" style={{ fontFamily: "Georgia, 'Times New Roman', serif", borderBottom: "2px solid #B99A54" }}>
          {title || (mode === "visual" ? "Timeline" : "Timeline Outline")}
        </h1>
        <div className="text-xs text-slate-500 mb-6">
          {totalEvents} event{totalEvents === 1 ? "" : "s"}{hasLayers ? `, in ${sections.length} layer${sections.length === 1 ? "" : "s"}` : ""}{mode === "outline" ? ", in chronological order" : ""}
        </div>

        {mode === "visual" ? (
          <div style={{ width: (layout.width + 48) * visualScale, height: layout.totalHeight * visualScale, overflow: "hidden" }}>
            <div style={{ transform: `scale(${visualScale})`, transformOrigin: "top left" }}>
              <TimelineCanvas layout={layout} D={D} interactive={false} />
            </div>
          </div>
        ) : (
          sections.map((sec, si) => (
            <div key={si} className="mb-6">
              {hasLayers && (
                <>
                  <h2 className="text-lg font-bold text-slate-800 mb-1" style={{ fontFamily: "Georgia, serif", borderLeft: "5px solid " + sec.color, paddingLeft: 10 }}>
                    <span style={{ color: "#8A6D2F" }}>{toRoman(si + 1)}.</span> {sec.name}
                  </h2>
                  {sec.notes && <div className="text-sm text-slate-600 mb-2" style={{ marginLeft: 15 }}>{sec.notes}</div>}
                </>
              )}
              <ol style={{ marginLeft: hasLayers ? 18 : 0 }}>
                {sec.events.map((ev, i) => (
                  <li key={ev.id} className="mb-5 pl-3" style={{ borderLeft: "3px solid " + ev.color }}>
                    <div className="font-bold text-slate-800" style={{ fontFamily: "Georgia, serif", fontSize: 16 }}>
                      <span style={{ color: "#8A6D2F" }}>{hasLayers ? toAlpha(i) : toRoman(i + 1)}.</span> {ev.icon ? ev.icon + " " : ""}{ev.name}
                    </div>
                    <div className="text-slate-600 text-sm" style={{ marginLeft: 26 }}>{fmtRange(ev, anyBCE)}</div>
                    {ev.notes && <div className="text-slate-700 text-sm mt-1 leading-snug" style={{ marginLeft: 26 }}>{ev.notes}</div>}
                    {ev.source && <div className="text-slate-500 text-xs italic mt-1" style={{ marginLeft: 26 }}>Source: {ev.source}</div>}
                  </li>
                ))}
              </ol>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------------- my timelines modal ---------------- */

function MyTimelinesModal({ slots, activeId, storageAvailable, onOpen, onNew, onDuplicate, onDelete, onClose }) {
  const [deletingId, setDeletingId] = useState(null);
  const [msg, setMsg] = useState("");
  const atCap = slots.length >= MAX_SLOTS;

  const fmtWhen = (iso) => {
    if (iso === "now") return "current";
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  };

  return (
    <ModalShell title="My Timelines" onClose={onClose} maxW="max-w-md">
      <div className="px-5 py-4 space-y-2">
        <p className="text-xs text-slate-500">
          Each timeline saves separately — switch between assignments without losing anything.
        </p>
        {storageAvailable === false && (
          <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            ⚠️ Without a sign-in, these timelines only last while this tab is open. Download a file for each one you want to keep (open it, then Save → Download timeline file).
          </div>
        )}
        {slots.map((s) => {
          const isActive = s.id === activeId;
          const evN = s.data.events.length;
          const lyN = s.data.layers.length;
          return (
            <div key={s.id} className={"rounded-md border px-3 py-2 " + (isActive ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white")}>
              <div className="flex items-center gap-2">
                <div className="flex-1" style={{ minWidth: 0 }}>
                  <div className="font-bold text-slate-800 text-sm truncate" style={{ fontFamily: "Georgia, serif" }}>
                    {s.data.title || "Untitled timeline"}
                  </div>
                  <div className="text-xs text-slate-500">
                    {evN} event{evN === 1 ? "" : "s"} · {lyN} layer{lyN === 1 ? "" : "s"}
                    {s.data.assignment ? " · 📋 checklist" : ""} · {isActive ? "open now" : "updated " + fmtWhen(s.updatedAt)}
                  </div>
                </div>
                {isActive ? (
                  <span className="text-xs font-semibold text-emerald-800 px-2">✓ Open</span>
                ) : (
                  <button onClick={() => onOpen(s.id)} className="px-3 py-1 text-xs rounded-md bg-emerald-800 text-white font-semibold hover:bg-emerald-900">
                    Open
                  </button>
                )}
                <button
                  onClick={() => { if (atCap) return setMsg("You've reached the limit of " + MAX_SLOTS + " timelines — delete one first."); onDuplicate(s.id); }}
                  className="px-2 py-1 text-xs rounded-md border border-slate-300 text-slate-600 font-semibold hover:bg-slate-100"
                  title="Duplicate"
                >
                  ⧉
                </button>
                <button
                  onClick={() => setDeletingId(s.id)}
                  className="px-2 py-1 text-xs rounded-md border border-red-200 text-red-600 font-semibold hover:bg-red-50"
                  title="Delete"
                >
                  🗑
                </button>
              </div>
              {deletingId === s.id && (
                <div className="mt-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md px-2 py-2">
                  <p className="mb-1.5">Delete “{s.data.title || "Untitled timeline"}” permanently? If you might need it, download its file first.</p>
                  <div className="flex gap-2">
                    <button onClick={() => { setDeletingId(null); onDelete(s.id); }} className="px-2.5 py-1 rounded-md bg-red-700 text-white font-semibold hover:bg-red-800">
                      Delete
                    </button>
                    <button onClick={() => setDeletingId(null)} className="px-2.5 py-1 rounded-md border border-red-300 text-red-800 font-semibold hover:bg-red-100">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <button
          onClick={() => { if (atCap) return setMsg("You've reached the limit of " + MAX_SLOTS + " timelines — delete one first."); onNew(); }}
          className="w-full px-4 py-2.5 rounded-md border-2 border-dashed border-slate-300 text-slate-600 text-sm font-semibold hover:border-emerald-600 hover:text-emerald-800"
        >
          + New blank timeline
        </button>
        {msg && <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">{msg}</div>}
      </div>
      <div className="px-5 py-3 border-t border-slate-200 text-right">
        <button onClick={onClose} className="px-4 py-1.5 text-sm rounded-md border border-slate-300 text-slate-700 hover:bg-slate-100">Close</button>
      </div>
    </ModalShell>
  );
}

/* ---------------- main app ---------------- */

export default function TimelineBuilder() {
  const [events, setEvents] = useState([]);
  const [layers, setLayers] = useState([]);
  const [scale, setScale] = useState("auto");
  const [title, setTitle] = useState("");
  const [assignment, setAssignment] = useState(null);
  const [slots, setSlots] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [showTimelines, setShowTimelines] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState("timeline");
  const [modal, setModal] = useState(null);
  const [layerModal, setLayerModal] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showSave, setShowSave] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showPrint, setShowPrint] = useState(false);
  const [tooltip, setTooltip] = useState(null); // {x, y, ...payload, pinned?}
  const [banner, setBanner] = useState("");
  const [undoState, setUndoState] = useState(null); // {events, layers, label}
  const [autosaveStatus, setAutosaveStatus] = useState("idle");
  const [storageOk, setStorageOk] = useState(null); // null = checking, true/false once probed
  const [storageNoticeDismissed, setStorageNoticeDismissed] = useState(false);
  const [sinceDownload, setSinceDownload] = useState(0);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const idRef = useRef(1);
  const readyRef = useRef(false);
  const dirtyRef = useRef(false);
  const ptrRef = useRef("mouse");

  // Available vertical space for the timeline, so 1–3 layers can be fit into one view
  const [fitH, setFitH] = useState(null);
  useEffect(() => {
    const measure = () => setFitH(Math.max(window.innerHeight - 310, 360));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // If another tab of this app saves (possible when saves live in this browser's own
  // storage), warn — two tabs will overwrite each other's work.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key && e.key.indexOf("timeline:workspace") !== -1 && e.newValue) {
        setBanner("⚠️ This app looks open in another tab or window. Keep it open in only ONE tab — otherwise the tabs will overwrite each other's saved work.");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const layout = useMemo(() => buildLayout(events, layers, scale, fitH, zoom), [events, layers, scale, fitH, zoom]);
  const progress = useMemo(() => computeProgress(events, layers, assignment), [events, layers, assignment]);

  /* ---- multi-timeline workspace ---- */
  const genSlotId = () => "s" + idRef.current++ + "_" + Date.now();
  const currentDataObj = () => ({ title, scale, assignment, layers, events });

  const loadDataIntoState = (d) => {
    setEvents(d.events || []);
    setLayers(d.layers || []);
    setTitle(d.title || "");
    setScale(d.scale || "auto");
    setAssignment(d.assignment || null);
    setZoom(1);
    setUndoState(null);
    setSinceDownload(0);
    setNudgeDismissed(false);
    setTooltip(null);
  };

  // Write the current live state back into its slot entry
  const commitCurrent = (list) =>
    list.map((s) => (s.id === activeId ? { ...s, updatedAt: new Date().toISOString(), data: currentDataObj() } : s));

  const openSlot = (id) => {
    if (id === activeId) return setShowTimelines(false);
    const target = slots.find((s) => s.id === id);
    if (!target) return;
    setSlots((prev) => commitCurrent(prev));
    loadDataIntoState(target.data);
    setActiveId(id);
    setShowTimelines(false);
    setBanner(`Opened “${target.data.title || "Untitled timeline"}”.`);
  };

  const newSlot = (data, bannerMsg) => {
    const id = genSlotId();
    const d = data || blankData();
    setSlots((prev) => [...commitCurrent(prev), { id, updatedAt: new Date().toISOString(), data: d }]);
    loadDataIntoState(d);
    setActiveId(id);
    setShowTimelines(false);
    if (bannerMsg) setBanner(bannerMsg);
    return id;
  };

  const duplicateSlot = (id) => {
    const src = id === activeId ? { data: currentDataObj() } : slots.find((s) => s.id === id);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src.data));
    copy.title = (copy.title || "Untitled timeline").slice(0, 110) + " (copy)";
    newSlot(copy, `Duplicated as “${copy.title}”.`);
  };

  const deleteSlot = (id) => {
    const remaining = slots.filter((s) => s.id !== id);
    if (id === activeId) {
      if (remaining.length) {
        const next = remaining[0];
        setSlots(remaining);
        loadDataIntoState(next.data);
        setActiveId(next.id);
        setBanner(`Deleted. Now showing “${next.data.title || "Untitled timeline"}”.`);
      } else {
        const nid = genSlotId();
        setSlots([{ id: nid, updatedAt: new Date().toISOString(), data: blankData() }]);
        loadDataIntoState(blankData());
        setActiveId(nid);
        setBanner("Deleted — you're starting with a fresh blank timeline.");
      }
    } else {
      setSlots(remaining);
      setBanner("Timeline deleted.");
    }
  };

  // Slots as shown in the My Timelines list: the active one reflects live, unsaved state
  const displaySlots = slots.map((s) => (s.id === activeId ? { ...s, updatedAt: "now", data: currentDataObj() } : s));

  /* ---- auto-restore + auto-save (per-device, all timelines in one workspace) ---- */
  useEffect(() => {
    (async () => {
      // Probe whether saving works at all (it may not for visitors without an account)
      let ok = false;
      try {
        if (window.storage) {
          const probe = await window.storage.set("timeline:probe", "ok");
          ok = !!probe;
        }
      } catch { ok = false; }
      setStorageOk(ok);

      let restored = false;
      try {
        const r = await window.storage.get("timeline:workspace");
        if (r && r.value) {
          const ws = JSON.parse(r.value);
          const rawSlots = Array.isArray(ws.slots) ? ws.slots : [];
          const cleaned = rawSlots.slice(0, MAX_SLOTS).map((s, i) => ({
            id: typeof s.id === "string" && s.id ? s.id : "sr" + i + "_" + Date.now(),
            updatedAt: typeof s.updatedAt === "string" ? s.updatedAt : new Date().toISOString(),
            data: sanitizeSlotData(s && s.data ? s.data : {}),
          }));
          if (cleaned.length) {
            const act = cleaned.find((s) => s.id === ws.activeId) || cleaned[0];
            if (dirtyRef.current) {
              // The person started working before restore finished — keep their work as its own timeline
              const id = genSlotId();
              setSlots([...cleaned, { id, updatedAt: new Date().toISOString(), data: blankData() }]);
              setActiveId(id);
            } else {
              setSlots(cleaned);
              setActiveId(act.id);
              loadDataIntoState(act.data);
              if (act.data.events.length || act.data.layers.length) setBanner("Welcome back — your saved work was restored.");
            }
            restored = true;
          }
        }
      } catch { /* no workspace yet, or storage unavailable */ }
      if (!restored) {
        // Migrate a save from the older single-timeline version, if present
        try {
          const legacy = await window.storage.get("timeline:autosave");
          if (legacy && legacy.value) {
            const data = parseTimeline(legacy.value);
            const id = genSlotId();
            if (dirtyRef.current) {
              setSlots((prev) => [...prev, { id, updatedAt: new Date().toISOString(), data }]);
            } else {
              setSlots([{ id, updatedAt: new Date().toISOString(), data }]);
              setActiveId(id);
              loadDataIntoState(data);
              setBanner("Welcome back — your saved timeline was restored.");
            }
            restored = true;
          }
        } catch { /* no legacy save either */ }
      }
      if (!restored) {
        const id = genSlotId();
        setSlots((prev) => (prev.length ? prev : [{ id, updatedAt: new Date().toISOString(), data: blankData() }]));
        setActiveId((prev) => prev || id);
      }
      readyRef.current = true;
    })();
  }, []);

  useEffect(() => {
    if (!readyRef.current || !activeId) return;
    if (storageOk === false) {
      setAutosaveStatus("unavailable");
      return;
    }
    setAutosaveStatus("saving");
    const t = setTimeout(async () => {
      try {
        const ws = {
          version: 1,
          activeId,
          slots: slots.map((s) =>
            s.id === activeId
              ? { id: s.id, updatedAt: new Date().toISOString(), data: currentDataObj() }
              : { id: s.id, updatedAt: s.updatedAt, data: s.data }
          ),
        };
        await window.storage.set("timeline:workspace", JSON.stringify(ws));
        setAutosaveStatus("saved");
      } catch {
        setAutosaveStatus("unavailable");
      }
    }, 700);
    return () => clearTimeout(t);
  }, [events, layers, scale, title, assignment, activeId, slots, storageOk]);

  /* ---- tooltip / pinned info card ---- */
  const tipPayloadForEvent = (ev) => {
    const l = layers.find((L) => L.id === ev.layerId);
    return {
      kind: "event",
      id: ev.id,
      icon: ev.icon,
      title: ev.name,
      sub: fmtRange(ev, true) + (layout && layout.hasLayers && l ? " · " + l.name : ""),
      notes: ev.notes,
      source: ev.source,
      empty: "No notes yet — edit the event to add some.",
    };
  };

  const tipPayloadForBand = (band) => ({
    kind: "layer",
    id: band.layer ? band.layer.id : null,
    title: band.name,
    sub: `Layer · ${band.placed.length} event${band.placed.length === 1 ? "" : "s"}`,
    notes: band.notes,
    empty: band.layer ? "No notes yet — edit the layer to add some." : "Events not assigned to any layer.",
  });

  const hoverTip = (payload) => (e) => {
    const pos = { x: Math.min(e.clientX + 14, window.innerWidth - 290), y: Math.min(e.clientY + 16, window.innerHeight - 200) };
    setTooltip((t) => (t && t.pinned ? t : { ...pos, ...payload }));
  };
  const hoverEnd = () => setTooltip((t) => (t && t.pinned ? t : null));
  const pinTip = (payload, e) => {
    setTooltip({
      x: Math.min(e.clientX + 14, window.innerWidth - 290),
      y: Math.min(e.clientY + 16, window.innerHeight - 240),
      ...payload,
      pinned: true,
    });
  };

  const activateEvent = (ev, e) => {
    if (ptrRef.current === "touch") {
      pinTip(tipPayloadForEvent(ev), e);
    } else {
      setTooltip(null);
      setModal({ id: ev.id });
    }
  };

  const activateBand = (band, e) => {
    if (!band.layer) {
      if (ptrRef.current === "touch") pinTip(tipPayloadForBand(band), e);
      return;
    }
    if (ptrRef.current === "touch") {
      pinTip(tipPayloadForBand(band), e);
    } else {
      setTooltip(null);
      setLayerModal({ id: band.layer.id });
    }
  };

  const eventProps = (ev) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": "Open event: " + ev.name,
    onPointerDown: (e) => { ptrRef.current = e.pointerType || "mouse"; },
    onMouseMove: hoverTip(tipPayloadForEvent(ev)),
    onMouseLeave: hoverEnd,
    onClick: (e) => activateEvent(ev, e),
    onKeyDown: (ke) => {
      if (ke.key === "Enter" || ke.key === " ") {
        ke.preventDefault();
        setTooltip(null);
        setModal({ id: ev.id });
      }
    },
  });

  const layerProps = (band) => ({
    role: band.layer ? "button" : undefined,
    tabIndex: band.layer ? 0 : undefined,
    "aria-label": band.layer ? "Open layer: " + band.name : undefined,
    onPointerDown: (e) => { ptrRef.current = e.pointerType || "mouse"; },
    onMouseMove: hoverTip(tipPayloadForBand(band)),
    onMouseLeave: hoverEnd,
    onClick: (e) => activateBand(band, e),
    onKeyDown: band.layer
      ? (ke) => {
          if (ke.key === "Enter" || ke.key === " ") {
            ke.preventDefault();
            setTooltip(null);
            setLayerModal({ id: band.layer.id });
          }
        }
      : undefined,
  });

  /* ---- event CRUD ---- */
  const saveEvent = (data) => {
    dirtyRef.current = true;
    if (modal && modal.id) {
      setEvents((evs) => evs.map((e) => (e.id === modal.id ? { ...data, id: modal.id } : e)));
    } else {
      setEvents((evs) => [...evs, { ...data, id: "e" + idRef.current++ + "_" + Date.now() }]);
    }
    setSinceDownload((n) => n + 1);
    setModal(null);
  };

  const deleteEvent = () => {
    const ev = events.find((e) => e.id === modal.id);
    setUndoState({ events, layers, label: ev ? `Deleted “${ev.name}”` : "Event deleted" });
    setEvents((evs) => evs.filter((e) => e.id !== modal.id));
    setSinceDownload((n) => n + 1);
    setModal(null);
  };

  const editing = modal && modal.id ? events.find((e) => e.id === modal.id) : null;

  /* ---- layer CRUD ---- */
  const editingLayer = layerModal && layerModal.id ? layers.find((l) => l.id === layerModal.id) : null;

  const saveLayer = (data, position) => {
    dirtyRef.current = true;
    setLayers((prev) => {
      const editId = layerModal && layerModal.id;
      const list = editId ? [...prev].sort((a, b) => a.order - b.order).filter((l) => l.id !== editId) : [...prev].sort((a, b) => a.order - b.order);
      const layer = { ...data, id: editId || "L" + idRef.current++ + "_" + Date.now() };
      const idx = Math.min(Math.max((position || 1) - 1, 0), list.length);
      list.splice(idx, 0, layer);
      return list.map((l, i) => ({ ...l, order: i }));
    });
    setSinceDownload((n) => n + 1);
    setLayerModal(null);
  };

  const deleteLayer = () => {
    const id = layerModal.id;
    const l = layers.find((L) => L.id === id);
    setUndoState({ events, layers, label: l ? `Deleted layer “${l.name}”` : "Layer deleted" });
    setLayers((prev) => prev.filter((L) => L.id !== id).sort((a, b) => a.order - b.order).map((L, i) => ({ ...L, order: i })));
    setEvents((evs) => evs.map((e) => (e.layerId === id ? { ...e, layerId: "" } : e)));
    setSinceDownload((n) => n + 1);
    setLayerModal(null);
  };

  const undo = () => {
    if (!undoState) return;
    setEvents(undoState.events);
    setLayers(undoState.layers);
    setUndoState(null);
    setBanner("Restored.");
  };

  /* ---- save / load ---- */
  const downloadTimeline = (fromNudge) => {
    const slug = title ? title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) : "";
    downloadFile((slug || "my-timeline") + ".json", serializeTimeline(events, scale, title, layers, assignment), "application/json");
    setSinceDownload(0);
    if (fromNudge) {
      setBanner("Timeline file downloaded — look in your Downloads folder. To reopen it later: come back to this app, click Save → Load timeline file, and choose that file.");
    }
  };

  const loadTimelineText = (text) => {
    try {
      const data = parseTimeline(text);
      newSlot(data, `Loaded “${data.title || "Untitled timeline"}” as a new timeline in My Timelines.`);
      setShowSave(false);
      return true;
    } catch {
      return false;
    }
  };

  /* ---- reset (clears the current timeline only) ---- */
  const resetTimeline = () => {
    loadDataIntoState(blankData());
    setShowSave(false);
    setBanner("This timeline was reset — you're starting fresh. Your other timelines are untouched.");
  };

  /* ---- sharing via shared storage ---- */
  const createShareLink = async () => {
    const code = makeCode();
    const result = await window.storage.set("shared:" + code, serializeTimeline(events, scale, title, layers, assignment), true);
    if (!result) throw new Error("share failed");
    return code;
  };

  const openShared = async (code) => {
    try {
      const r = await window.storage.get("shared:" + code, true);
      if (!r || !r.value) return "notfound";
      const data = parseTimeline(r.value);
      setShowShare(false);
      newSlot(data, `Opened shared timeline “${data.title || code}” as a new timeline in My Timelines — it's yours to explore and edit.`);
      return "ok";
    } catch {
      return "notfound";
    }
  };

  const zoomStep = (dir) => setZoom((z) => {
    const next = dir > 0 ? z * 1.25 : z / 1.25;
    return Math.min(Math.max(Math.round(next * 100) / 100, ZOOM_MIN), ZOOM_MAX);
  });

  // Sizing that tightens up when the layout is fitting all layers into one view
  const D = layout && layout.density === "compact"
    ? { badge: 26, badgeFs: 13, shift: -13, bar: 22, nameFs: 12, dateFs: 10, clamp: 1, topPad: 6, dot: 8 }
    : { badge: 34, badgeFs: 16, shift: -17, bar: 30, nameFs: 13, dateFs: 11, clamp: 2, topPad: 14, dot: 10 };

  const headerBtn = "px-3 py-2 rounded-md border text-sm font-semibold hover:bg-white hover:bg-opacity-10";
  const headerBtnStyle = { borderColor: "rgba(167,243,208,0.4)", color: "#ECFDF5" };
  const zoomBtn = "px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700 font-bold hover:bg-slate-100 disabled:opacity-40";

  return (
    <div style={{ background: "#EEF1EE", fontFamily: "ui-sans-serif, system-ui, sans-serif" }} className="min-h-screen">
      <style>{`
        @media print {
          .app-main, .modal-layer, .no-print { display: none !important; }
          .print-overlay { position: static !important; overflow: visible !important; }
        }
        .hidden { display: none; }
      `}</style>

      <div className="app-main">
        {/* header */}
        <header style={{ background: "#12362B", borderBottom: "1px solid #0C271F" }}>
          <div className="max-w-6xl mx-auto px-5 py-4 flex flex-wrap items-center gap-2">
            <div className="mr-auto">
              <h1 className="text-2xl font-bold text-white tracking-tight" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
                Timeline Builder
              </h1>
              <p className="text-xs mt-1" style={{ color: "rgba(209,250,229,0.8)" }}>Plot the events of history — from millennia BCE to today.</p>
            </div>
            <button onClick={() => setModal({})} className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-900 text-sm font-bold shadow-sm">
              + Add Event
            </button>
            <button onClick={() => setLayerModal({})} className={headerBtn} style={headerBtnStyle}>+ Add Layer</button>
            <button onClick={() => setShowTimelines(true)} className={headerBtn} style={headerBtnStyle}>📁 My Timelines</button>
            <button onClick={() => setShowSave(true)} className={headerBtn} style={headerBtnStyle}>💾 Save</button>
            <button onClick={() => setShowShare(true)} className={headerBtn} style={headerBtnStyle}>📤 Share</button>
            <button onClick={() => setShowSettings(true)} className={headerBtn} style={headerBtnStyle}>⚙ Settings</button>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-5 py-6">
          {undoState && (
            <div className="flex items-center gap-2 text-sm text-slate-800 bg-white border border-slate-300 rounded-md px-3 py-2 mb-3 shadow-sm">
              <span className="flex-1">{undoState.label}</span>
              <button onClick={undo} className="px-3 py-1 rounded-md bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900">↩ Undo</button>
              <button onClick={() => setUndoState(null)} className="text-slate-400 hover:text-slate-700 font-bold px-1" aria-label="Dismiss">×</button>
            </div>
          )}

          {banner && (
            <div className="flex items-start gap-2 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 mb-3">
              <span className="flex-1">{banner}</span>
              <button onClick={() => setBanner("")} className="text-emerald-700 hover:text-emerald-900 font-bold px-1" aria-label="Dismiss">×</button>
            </div>
          )}

          {storageOk === false && !storageNoticeDismissed && (
            <div className="flex flex-wrap items-start gap-2 text-sm text-amber-900 bg-amber-50 border-2 border-amber-400 rounded-md px-3 py-2.5 mb-3">
              <span className="text-lg leading-none">⚠️</span>
              <span className="flex-1" style={{ minWidth: 240 }}>
                <b>Your work does NOT save automatically here.</b> When you're done (or taking a break), click <b>💾 Save → Download timeline file</b> — that file IS your saved work.
                To continue later, come back and click <b>Save → Load timeline file</b>.
              </span>
              <button onClick={() => setShowSave(true)} className="px-3 py-1 rounded-md bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700">
                Open Save menu
              </button>
              <button onClick={() => setStorageNoticeDismissed(true)} className="text-amber-700 hover:text-amber-900 font-bold px-1" aria-label="Dismiss">×</button>
            </div>
          )}

          <input
            className="w-full bg-transparent text-slate-800 font-bold mb-2 border-b border-transparent hover:border-slate-300 focus:border-emerald-700 focus:outline-none placeholder-slate-400"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 22 }}
            value={title}
            maxLength={120}
            placeholder="Untitled timeline — click to add a title and your name"
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Timeline title"
          />

          {progress && <ProgressPanel items={progress} />}

          {layout && (
            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs text-slate-600">
              <span className="inline-block px-2 py-0.5 rounded-full bg-white border border-slate-300 font-semibold">
                Scale: {layout.unit.label}{scale === "auto" ? " (automatic)" : ""}
              </span>
              <span className="inline-flex items-center gap-1">
                <button onClick={() => zoomStep(-1)} disabled={zoom <= ZOOM_MIN} className={zoomBtn} aria-label="Zoom out">−</button>
                <button onClick={() => setZoom(1)} className="px-1.5 py-0.5 rounded text-slate-500 hover:bg-slate-200" title="Reset zoom">{Math.round(zoom * 100)}%</button>
                <button onClick={() => zoomStep(1)} disabled={zoom >= ZOOM_MAX} className={zoomBtn} aria-label="Zoom in">+</button>
              </span>
              <span className="inline-flex rounded-md border border-slate-300 overflow-hidden">
                <button onClick={() => setView("timeline")} className={"px-2.5 py-0.5 font-semibold " + (view === "timeline" ? "bg-emerald-800 text-white" : "bg-white text-slate-600 hover:bg-slate-100")}>Timeline</button>
                <button onClick={() => setView("list")} className={"px-2.5 py-0.5 font-semibold " + (view === "list" ? "bg-emerald-800 text-white" : "bg-white text-slate-600 hover:bg-slate-100")}>List</button>
              </span>
              {layout.adjusted && (
                <span className="text-amber-800">That scale would create too many intervals for this range, so a larger one is shown.</span>
              )}
              {layout.density === "compact" && view === "timeline" && (
                <span className="inline-block px-2 py-0.5 rounded-full bg-white border border-slate-300">Compact view — fitting all layers on screen</span>
              )}
              <span className="ml-auto text-slate-400">
                {events.length} event{events.length === 1 ? "" : "s"}
                {layers.length > 0 ? ` in ${layers.length} layer${layers.length === 1 ? "" : "s"}` : ""}
                {autosaveStatus === "saved" ? " · saved ✓" : autosaveStatus === "saving" ? " · saving…" : ""}
                {autosaveStatus === "unavailable" && <span className="text-amber-700 font-semibold"> · not auto-saved — download your file!</span>}
              </span>
            </div>
          )}

          {layout && sinceDownload >= (storageOk === false ? 1 : 3) && !nudgeDismissed && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-3">
              <span className="flex-1" style={{ minWidth: 260 }}>
                💾 {storageOk === false
                  ? <><b>This work isn't saved yet!</b> Download your file before closing this tab. To reopen it later: <b>Save → Load timeline file</b>.</>
                  : <><b>Don't forget to download your file before you leave.</b> To reopen it later, come back to this app and click <b>Save → Load timeline file</b>.</>}
              </span>
              <button
                onClick={() => downloadTimeline(true)}
                className="px-3 py-1 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700"
              >
                ⬇ Download now
              </button>
              <button
                onClick={() => { if (storageOk === false) setSinceDownload(0); else setNudgeDismissed(true); }}
                className="text-amber-700 hover:text-amber-900 font-bold px-1"
                aria-label="Dismiss reminder"
              >
                ×
              </button>
            </div>
          )}

          {!layout ? (
            <div className="rounded-xl border-2 border-dashed border-slate-300 p-12 text-center" style={{ background: "rgba(255,255,255,0.7)" }}>
              <div className="text-4xl mb-3">🏛️</div>
              <h2 className="text-xl font-bold text-slate-700 mb-1" style={{ fontFamily: "Georgia, serif" }}>Your timeline is empty</h2>
              <p className="text-sm text-slate-500 mb-5 max-w-md mx-auto">
                Add your first historical event — a single date appears as a point, and a date range appears as a bar.
                {layers.length > 0 ? ` You have ${layers.length} layer${layers.length === 1 ? "" : "s"} ready — events will appear inside them.` : storageOk === false ? " Coming back to finish earlier work? Click Save → Load timeline file and choose your downloaded file." : " Have a share code from someone? Open it under Share."}
              </p>
              <button onClick={() => setModal({})} className="px-5 py-2 rounded-md bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900">
                + Add Event
              </button>
            </div>
          ) : view === "list" ? (
            <EventListView layout={layout} layers={layers} anyBCE={layout.anyBCE} onEdit={(id) => { setTooltip(null); setModal({ id }); }} />
          ) : (
            <div className="rounded-xl bg-white border border-slate-200 shadow-sm overflow-x-auto">
              <TimelineCanvas layout={layout} D={D} interactive eventProps={eventProps} layerProps={layerProps} />
            </div>
          )}
        </main>

        {/* hover tooltip / pinned info card */}
        {tooltip && (
          <div
            className="fixed z-50 rounded-lg bg-white border border-slate-300 shadow-xl p-3"
            style={{ left: tooltip.x, top: tooltip.y, width: 270, pointerEvents: tooltip.pinned ? "auto" : "none" }}
          >
            <div className="flex items-center gap-2 mb-1">
              {tooltip.icon && <span className="text-lg">{tooltip.icon}</span>}
              <span className="font-bold text-slate-800 text-sm" style={{ fontFamily: "Georgia, serif" }}>{tooltip.title}</span>
              {tooltip.pinned && (
                <button onClick={() => setTooltip(null)} className="ml-auto text-slate-400 hover:text-slate-700 font-bold px-1" aria-label="Close">×</button>
              )}
            </div>
            {tooltip.sub && <div className="text-xs text-slate-500 mb-1">{tooltip.sub}</div>}
            {tooltip.notes ? (
              <div className="text-xs text-slate-700 leading-snug">{tooltip.notes}</div>
            ) : tooltip.empty ? (
              <div className="text-xs text-slate-400 italic">{tooltip.empty}</div>
            ) : null}
            {tooltip.source && <div className="text-xs text-slate-500 italic mt-1">Source: {tooltip.source}</div>}
            {tooltip.pinned && (
              <div className="mt-2 pt-2 border-t border-slate-200 text-right">
                <button
                  onClick={() => {
                    const isEvent = tooltip.kind === "event";
                    const id = tooltip.id;
                    setTooltip(null);
                    if (isEvent) setModal({ id });
                    else if (id) setLayerModal({ id });
                  }}
                  className="px-3 py-1 rounded-md bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
                >
                  ✎ Edit {tooltip.kind === "event" ? "event" : "layer"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* modals */}
      {modal && <EventModal initial={editing} layers={layers} onSave={saveEvent} onDelete={deleteEvent} onClose={() => setModal(null)} />}
      {layerModal && (
        <LayerModal
          initial={editingLayer}
          layerCount={layers.length}
          onSave={saveLayer}
          onDelete={deleteLayer}
          onClose={() => setLayerModal(null)}
        />
      )}
      {showTimelines && (
        <MyTimelinesModal
          slots={displaySlots}
          activeId={activeId}
          storageAvailable={storageOk}
          onOpen={openSlot}
          onNew={() => newSlot(null, "New blank timeline created.")}
          onDuplicate={duplicateSlot}
          onDelete={deleteSlot}
          onClose={() => setShowTimelines(false)}
        />
      )}
      {showSettings && (
        <SettingsModal
          scale={scale}
          onChange={setScale}
          assignment={assignment}
          onAssignmentChange={setAssignment}
          onClose={() => setShowSettings(false)}
          activeUnit={layout ? layout.unit : null}
        />
      )}
      {showSave && (
        <SaveModal
          onDownload={downloadTimeline}
          onLoadFile={loadTimelineText}
          onReset={resetTimeline}
          autosaveStatus={autosaveStatus}
          storageAvailable={storageOk}
          hasEvents={events.length > 0}
          hasAnything={events.length > 0 || layers.length > 0 || title.trim().length > 0}
          onClose={() => setShowSave(false)}
        />
      )}
      {showShare && (
        <ShareModal
          hasEvents={events.length > 0}
          storageAvailable={storageOk}
          onPrint={() => { setShowShare(false); setShowPrint(true); }}
          onCreateLink={createShareLink}
          onOpenShared={openShared}
          onClose={() => setShowShare(false)}
        />
      )}
      {showPrint && layout && (
        <PrintView
          sections={layout.sections}
          layout={layout}
          D={D}
          anyBCE={layout.anyBCE}
          title={title.trim()}
          hasLayers={layout.hasLayers}
          onClose={() => setShowPrint(false)}
        />
      )}
    </div>
  );
}
