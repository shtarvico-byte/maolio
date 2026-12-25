/* Write-tab extras for Maolio:
   - stroke-order guide (vendored Hanzi Writer + lazily fetched, locally cached
     per-character stroke data from hanzi-writer-data on jsDelivr)
   - on-demand "how to remember" mnemonics via the Mistral API, using the user's
     own API key; the model is picked automatically from the account's model list
     (Explain button in both the Write and the Cards sub-modes).
   Loaded as a classic script after vendor/hanzi-writer.min.js; index.html calls
   into WriteExtras (guide mode / card changes) and the global wrappers below. */
"use strict";

var STROKE_DATA_KEY = "zht-vocab-stroke-data-v1";
var STROKE_DATA_VERSION = "2.0.1";
var STROKE_DATA_MAX = 1500;
var MISTRAL_KEY_STORAGE = "zht-vocab-mistral-key";
var MISTRAL_MODEL_STORAGE = "zht-vocab-mistral-model";
var MNEMONIC_CACHE_KEY = "zht-vocab-mnemonics-v1";
var MISTRAL_API_BASE = "https://api.mistral.ai/v1";

/* ---------- Mistral model auto-detection ---------- */

function pickMistralModel(ids) {
  var preference = ["mistral-small-latest", "ministral-8b-latest", "ministral-3b-latest",
    "mistral-medium-latest", "mistral-large-latest", "open-mistral-7b", "mistral-7b-latest", "codestral-latest"];
  var chat = (ids || []).filter(function (id) {
    return !/embed|ocr|moderation|classifier/i.test(id);
  });
  for (var i = 0; i < preference.length; i++) {
    if (chat.indexOf(preference[i]) >= 0) return preference[i];
  }
  return chat.length ? chat[0] : null;
}

function buildMnemonicMessages(hanzi, pinyin, en) {
  return [
    { role: "system", content: "You are a Mandarin Chinese memory coach. The user gives a Chinese word with its pinyin and English meaning. Reply with only a short, vivid mnemonic (2-4 sentences) that helps remember how the characters look and what they mean, in plain English. No headings, no bullet lists." },
    { role: "user", content: "Word: " + hanzi + "\nPinyin: " + (pinyin || "?") + "\nEnglish: " + (en || "?") + "\n\nHow can I remember this?" }
  ];
}

function mistralKey() {
  try { return localStorage.getItem(MISTRAL_KEY_STORAGE) || ""; } catch (e) { return ""; }
}

function ensureMistralModel(key) {
  try {
    var stored = localStorage.getItem(MISTRAL_MODEL_STORAGE);
    if (stored) return Promise.resolve(stored);
  } catch (e) { /* ignore */ }
  return fetch(MISTRAL_API_BASE + "/models", { headers: { "Authorization": "Bearer " + key } })
    .then(function (r) {
      if (r.status === 401 || r.status === 403) throw new Error("API key rejected (HTTP " + r.status + ")");
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (d) {
      var ids = (d && d.data || []).map(function (m) { return m.id; });
      var model = pickMistralModel(ids);
      if (!model) throw new Error("no chat model available on this account");
      try { localStorage.setItem(MISTRAL_MODEL_STORAGE, model); } catch (e) { /* ignore */ }
      return model;
    });
}

function syncMistralMenuItem(busyLabel) {
  var btn = document.getElementById("menu-mistral");
  if (!btn) return;
  if (busyLabel) { btn.textContent = busyLabel; return; }
  var key = mistralKey();
  if (!key) { btn.textContent = "🤖 Mistral key: Not set"; return; }
  var model = "";
  try { model = localStorage.getItem(MISTRAL_MODEL_STORAGE) || ""; } catch (e) { /* ignore */ }
  btn.textContent = "🤖 Mistral key: Set" + (model ? " · model " + model : " · model auto");
}

function configureMistral() {
  var current = mistralKey();
  var input = prompt("Mistral API key (stored only in this browser's localStorage; used to pick a model automatically and to explain hanzi in the Write tab).\n\nLeave empty to keep the current key. Type clear to remove it.", current ? "•••• set ••••" : "");
  if (input === null) return;
  input = input.trim();
  if (input.toLowerCase() === "clear") {
    try { localStorage.removeItem(MISTRAL_KEY_STORAGE); localStorage.removeItem(MISTRAL_MODEL_STORAGE); } catch (e) { /* ignore */ }
    syncMistralMenuItem();
    return;
  }
  if (input && input !== "•••• set ••••") {
    try { localStorage.setItem(MISTRAL_KEY_STORAGE, input); localStorage.removeItem(MISTRAL_MODEL_STORAGE); } catch (e) { /* ignore */ }
  }
  var key = mistralKey();
  syncMistralMenuItem();
  if (!key) { alert("No Mistral API key set."); return; }
  syncMistralMenuItem("🤖 Mistral: detecting model…");
  ensureMistralModel(key)
    .then(function (model) {
      syncMistralMenuItem();
      alert("Mistral connected. Model chosen automatically: " + model + "\n(Re-run this menu item any time to re-detect.)");
    })
    .catch(function (e) {
      syncMistralMenuItem();
      alert("Could not list models with this key: " + (e && e.message ? e.message : e) + "\nThe key is saved — check it and your connection, then try again.");
    });
}

/* ---------- Mnemonic cache ---------- */

function mnemonicCacheRead() {
  try { return JSON.parse(localStorage.getItem(MNEMONIC_CACHE_KEY) || "{}") || {}; } catch (e) { return {}; }
}

function mnemonicCacheSet(hanzi, text) {
  try {
    var map = mnemonicCacheRead();
    map[hanzi] = { text: text, ts: Date.now() };
    var keys = Object.keys(map);
    if (keys.length > 500) { for (var i = 0; i < keys.length - 500; i++) delete map[keys[i]]; }
    localStorage.setItem(MNEMONIC_CACHE_KEY, JSON.stringify(map));
  } catch (e) { /* ignore */ }
}

/* ---------- Explain button (Write tab) ---------- */

function showMnemonic(panel, hanzi, text) {
  panel.innerHTML = "";
  var head = document.createElement("div");
  head.style.fontWeight = "700";
  head.textContent = "💡 " + hanzi;
  var body = document.createElement("div");
  body.style.marginTop = "4px";
  body.textContent = text;
  var note = document.createElement("div");
  note.style.cssText = "color:var(--muted);font-size:0.78rem;margin-top:6px;";
  note.textContent = "Generated by Mistral with your own API key — only this word was sent to api.mistral.ai.";
  panel.appendChild(head);
  panel.appendChild(body);
  panel.appendChild(note);
}

function requestMnemonic(hanzi, pinyin, en, panel) {
  panel.hidden = false;
  var cached = mnemonicCacheRead()[hanzi];
  if (cached && cached.text) { showMnemonic(panel, hanzi, cached.text); return; }

  var key = mistralKey();
  if (!key) {
    panel.textContent = "Set your Mistral API key first: ☰ Menu → 🤖 Mistral key. Only the word you tap is sent to api.mistral.ai.";
    return;
  }
  panel.textContent = "Asking Mistral for a memory tip…";
  ensureMistralModel(key)
    .then(function (model) {
      return fetch(MISTRAL_API_BASE + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({
          model: model,
          messages: buildMnemonicMessages(hanzi, pinyin, en),
          temperature: 0.7,
          max_tokens: 220
        })
      }).then(function (r) {
        if (r.status === 401 || r.status === 403) throw new Error("Mistral rejected the API key — check it in ☰ Menu → 🤖 Mistral key.");
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      });
    })
    .then(function (d) {
      var text = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
      if (!text) throw new Error("empty reply from Mistral");
      text = String(text).trim();
      mnemonicCacheSet(hanzi, text);
      showMnemonic(panel, hanzi, text);
    })
    .catch(function (e) {
      panel.textContent = "Could not get a mnemonic: " + (e && e.message ? e.message : e);
    });
}

function explainWriteHanzi() {
  var panel = document.getElementById("write-mnemonic");
  if (!panel) return;
  var row = null;
  try {
    var list = writeRows();
    row = list[getWriteCardIndex()] || null;
  } catch (e) { row = null; }
  var hanziEl = document.getElementById("write-hanzi");
  var hanzi = row ? (row.hanzi || "").trim() : (hanziEl ? hanziEl.textContent.trim() : "");
  if (!hanzi) return;
  var pinyin = row ? (row.pinyin || "") : ((document.getElementById("write-pinyin") || {}).textContent || "");
  var en = row ? (row.en || "") : "";
  requestMnemonic(hanzi, pinyin, en, panel);
}

function explainLearnHanzi() {
  var panel = document.getElementById("learn-mnemonic");
  if (!panel) return;
  var row = null;
  try {
    var list = learnRows();
    row = list[getCurrentCardIndex()] || null;
  } catch (e) { row = null; }
  var hanzi = row ? (row.hanzi || "").trim() : "";
  if (!hanzi) {
    panel.hidden = false;
    panel.textContent = "No hanzi on this card.";
    return;
  }
  requestMnemonic(hanzi, row.pinyin || "", row.en || "", panel);
}

/* ---------- Stroke-order guide ---------- */

var strokeWriters = [];
var strokeChars = [];
var charStrokeCounts = {};
var strokeStep = 0;
var STEP_MODE_KEY = "zht-vocab-stroke-step";

function strokeStepModeOn() {
  try { return localStorage.getItem(STEP_MODE_KEY) === "1"; } catch (e) { return false; }
}

function updateStrokeStepBtn() {
  var btn = document.getElementById("write-step-btn");
  if (btn) btn.textContent = "👆 Step: " + (strokeStepModeOn() ? "On" : "Off");
}

function toggleStrokeStepMode() {
  var on = !strokeStepModeOn();
  try { localStorage.setItem(STEP_MODE_KEY, on ? "1" : "0"); } catch (e) { /* ignore */ }
  updateStrokeStepBtn();
  if (on) {
    strokeWriters.forEach(function (w) { try { w.cancelAnimation(); w.hideCharacter(); } catch (e) { /* ignore */ } });
    strokeStep = 0;
  } else {
    playStrokeOrder();
  }
}

function strokeCacheRead() {
  try { return JSON.parse(localStorage.getItem(STROKE_DATA_KEY) || "{}") || {}; } catch (e) { return {}; }
}

function strokeCharDataLoader(ch, onLoad, onError) {
  var map = strokeCacheRead();
  if (map[ch] && map[ch].strokes && map[ch].strokes.length) {
    charStrokeCounts[ch] = map[ch].strokes.length;
    onLoad(map[ch]);
    return;
  }
  fetch("https://cdn.jsdelivr.net/npm/hanzi-writer-data@" + STROKE_DATA_VERSION + "/" + encodeURIComponent(ch) + ".json")
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (d) {
      if (!d || !d.strokes || !d.strokes.length) throw new Error("no stroke data for " + ch);
      map[ch] = d;
      var keys = Object.keys(map);
      if (keys.length > STROKE_DATA_MAX) { for (var i = 0; i < keys.length - STROKE_DATA_MAX; i++) delete map[keys[i]]; }
      try { localStorage.setItem(STROKE_DATA_KEY, JSON.stringify(map)); } catch (e) { /* ignore */ }
      charStrokeCounts[ch] = d.strokes.length;
      onLoad(d);
    })
    .catch(function (err) { onError(err); });
}

function currentGuideMode() {
  return (typeof writeGuideMode !== "undefined") ? writeGuideMode : "trace";
}

function currentWriteHanzi() {
  var el = document.getElementById("write-hanzi");
  return el ? (el.textContent || "").trim() : "";
}

function clearStrokes() {
  strokeWriters.forEach(function (w) { try { w.cancelAnimation(); } catch (e) { /* ignore */ } });
  strokeWriters = [];
  strokeChars = [];
  strokeStep = 0;
  var wrap = document.getElementById("write-strokes");
  if (wrap) wrap.innerHTML = "";
}

function totalStrokes() {
  var n = 0;
  strokeChars.forEach(function (ch) { n += charStrokeCounts[ch] || 0; });
  return n;
}

function renderStrokes() {
  var wrap = document.getElementById("write-strokes");
  if (!wrap) return;
  clearStrokes();
  var btns = document.getElementById("write-stroke-btns");
  var chars = Array.from(currentWriteHanzi()).filter(function (c) { return /[一-鿿]/.test(c); });
  if (currentGuideMode() !== "strokes" || !chars.length || typeof HanziWriter === "undefined") {
    wrap.hidden = true;
    if (btns) btns.hidden = true;
    return;
  }
  wrap.hidden = false;
  if (btns) btns.hidden = false;
  var w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) {
    wrap.hidden = true;
    if (btns) btns.hidden = true;
    return;
  }
  var size = Math.floor(Math.min(h * 0.8, (w * 0.92) / chars.length));
  if (size < 30) size = 30;
  chars.forEach(function (ch) {
    var cell = document.createElement("div");
    cell.style.cssText = "width:" + size + "px;height:" + size + "px;flex:0 0 auto;";
    wrap.appendChild(cell);
    var writer = null;
    try {
      writer = HanziWriter.create(cell, ch, {
        width: size,
        height: size,
        padding: 4,
        showOutline: true,
        outlineColor: "rgba(43,22,8,0.15)",
        strokeColor: "#b45309",
        highlightColor: "#e88504",
        strokeAnimationSpeed: 1,
        delayBetweenStrokes: 250,
        charDataLoader: strokeCharDataLoader,
        onLoadCharDataError: function () {
          cell.textContent = ch;
          cell.style.cssText += "font-size:" + Math.floor(size * 0.7) + "px;display:flex;align-items:center;justify-content:center;color:rgba(43,22,8,0.35);";
        }
      });
    } catch (e) {
      cell.textContent = ch;
      return;
    }
    strokeWriters.push(writer);
    strokeChars.push(ch);
  });
  if (strokeStepModeOn()) {
    strokeWriters.forEach(function (w) { try { w.hideCharacter(); } catch (e) { /* ignore */ } });
    strokeStep = 0;
  } else {
    playStrokeOrder();
  }
}

function playStrokeOrder() {
  if (!strokeWriters.length) return;
  strokeWriters.forEach(function (w) { try { w.cancelAnimation(); } catch (e) { /* ignore */ } });
  strokeStep = 0;
  var i = 0;
  function next() {
    if (i >= strokeWriters.length) { strokeStep = totalStrokes(); return; }
    var w = strokeWriters[i++];
    var advanced = false;
    function adv() { if (!advanced) { advanced = true; next(); } }
    try {
      var p = w.animateCharacter({ onComplete: adv });
      if (p && p.then) p.then(adv, adv);
    } catch (e) { adv(); }
  }
  next();
}

/* ---------- Hooks called from index.html ---------- */

var WriteExtras = {
  onGuideMode: function (mode) {
    if (mode === "strokes") renderStrokes();
    else clearStrokes();
    var wrap = document.getElementById("write-strokes");
    var btns = document.getElementById("write-stroke-btns");
    if (mode !== "strokes") {
      if (wrap) wrap.hidden = true;
      if (btns) btns.hidden = true;
    }
  },
  onWriteCard: function () {
    var panel = document.getElementById("write-mnemonic");
    if (panel) { panel.hidden = true; panel.textContent = ""; }
    if (currentGuideMode() === "strokes") renderStrokes();
  }
};

/* Global wrappers for inline onclick handlers in index.html. */
function replayStrokeOrder() {
  if (!strokeWriters.length) {
    if (currentGuideMode() === "strokes") renderStrokes();
    return;
  }
  playStrokeOrder();
}
function stepStroke() {
  if (!strokeWriters.length && currentGuideMode() === "strokes") renderStrokes();
  if (!strokeWriters.length) return;
  var flat = [];
  strokeChars.forEach(function (ch, i) {
    var n = charStrokeCounts[ch] || 0;
    for (var s = 0; s < n; s++) flat.push([i, s]);
  });
  if (!flat.length) return;
  if (strokeStep >= flat.length) {
    strokeStep = 0;
    strokeWriters.forEach(function (w) { try { w.hideCharacter(); } catch (e) { /* ignore */ } });
  }
  var pair = flat[strokeStep];
  try { strokeWriters[pair[0]].animateStroke(pair[1]); } catch (e) { /* ignore */ }
  strokeStep++;
}

var strokeResizeTimer = null;
window.addEventListener("resize", function () {
  clearTimeout(strokeResizeTimer);
  strokeResizeTimer = setTimeout(function () {
    if (currentGuideMode() === "strokes") renderStrokes();
  }, 200);
});

document.addEventListener("DOMContentLoaded", function () {
  syncMistralMenuItem();
  updateStrokeStepBtn();
});
