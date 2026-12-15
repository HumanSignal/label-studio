(function () {
  "use strict";
  // Do not duplicate on /lst/* pages which render their own native topbar
  if (window.location.pathname.startsWith("/lst/")) {
    return;
  }

  let studioState = null;
  let currentTaskId = null;
  let currentExample = null;
  let drawerOpen = false;
  let lastAutoZoomKey = null;

  async function api(url, opts) {
    const resp = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(opts && opts.headers ? opts.headers : {}) },
      ...opts,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.ok === false) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    return data;
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Zossen, Signaltabelle 2, Ausgabe 01.02, Blätter 1–6.
  // Only apply the checked notation to the exact PDFs that carry this legend.
  const zossenSignalTableHashes = new Set([
    "c8a560c1a570d67e9273063c594823c391af1a04db534346e5f5048cfb844c98",
    "8ba429f010d4796fb0d290b934c9c9bbf62d6359eb2484c06ca33ca6ba893693",
    "4fbdbfe2227788183422ee16e85f1f497ecb0dfec18bf46fde45d80f3985f3d6",
    "193ee6fcf037613a93e89386daa6f96cebf7bf8e30b4a2bba7b38a9d958bb818",
    "0cb8a575a5404f504f616816ce5beee99a780fa6d31ffd982913ba26b7128ba3",
    "ce92db5cec112b156e068f2a87707e8af5cd0ec560ad394ffc8239506da24fc3",
  ]);

  function hasZossenTableNotation(example, tableRow) {
    const item = example.images?.[tableRow.evidence?.image];
    const source = item?.original || item?.source;
    return source?.page === 0 && zossenSignalTableHashes.has(source.sha256);
  }

  function zossenEndpointLabels(value, kindLabel) {
    const text = (value || "").trim();
    if (!text) return [];
    const detour = text.endsWith("[U]");
    const endpoint = text.replace(/\s*\[U\]$/, "");
    const bracketed = endpoint.startsWith("(") && endpoint.endsWith(")");
    const name = (bracketed ? endpoint.slice(1, -1) : endpoint).trim();
    const signal = /^15(?:N[1235]|P[1235]|ZR2)$/.test(name);
    const location = /^(?:15)?(?:DA|ZOWU)G?$/.test(name);
    const labels = [
      `${kindLabel}: ${signal ? "Signal" : location ? "Ortskennzeichen" : "offen"}`,
    ];
    if (bracketed && signal) labels.push("(x) Halt erwarten");
    if (bracketed && location) labels.push("(x) Streckenziel ohne Signal");
    if (detour) labels.push("[U] Mit Umfahrstraße");
    if (location && name.endsWith("G")) labels.push("G Gegengleis");
    return labels;
  }

  function renderZossenLabels(value, heading) {
    return zossenEndpointLabels(value, heading)
      .map((label) => `<span class="rt-insp-notation-label">${esc(label)}</span>`)
      .join("");
  }

  const notationFields = [
    ["kind", "Zielart", [["signal", "Signal"], ["location_marker", "Ortskennzeichen"]]],
    ["expect_stop", "(x) Halt erwarten"],
    ["via_detour", "[U] Mit Umfahrstraße"],
    ["opposite_track", "G Gegengleis"],
  ];
  const notationTextFields = { intermediate_signal: "intermediate_notation", target_signal: "target_notation" };

  function notationBadges(notation) {
    return notationFields.flatMap(([key, label, options]) => {
      const value = notation?.[key];
      if (value == null) return [];
      const text = options ? options.find(([id]) => id === value)?.[1] : (value ? label : label + ": Nein");
      return text ? [`<span class="rt-insp-notation-label">${esc(text)}</span>`] : [];
    }).join("");
  }

  function renderTableNotation(tableRow, key, zossenNotation) {
    const notationKey = notationTextFields[key];
    if (!notationKey) return "";
    const notation = tableRow[notationKey];
    const title = key === "target_signal" ? "Zielangaben" : "Zwischenzielangaben";
    const hints = zossenNotation
      ? `<div class="rt-insp-notation rt-insp-notation-hints" aria-label="Lesart des Zelltexts">${renderZossenLabels(tableRow[key], "Lesart")}</div>`
      : "";
    return `
      <details class="rt-trow-notation" data-key="${notationKey}">
        <summary><strong>${title}</strong><span class="rt-insp-notation">${notationBadges(notation)}</span></summary>
        ${hints}
        ${notationFields.map(([field, label, options = [["true", "Ja"], ["false", "Nein"]]]) => `
          <label class="rt-insp-row">
            <span>${esc(label)}</span>
            <select data-notation-field="${field}">
              <option value="">Offen</option>
              ${options.map(([id, text]) => `<option value="${id}" ${String(notation?.[field]) === id ? "selected" : ""}>${esc(text)}</option>`).join("")}
            </select>
          </label>
        `).join("")}
      </details>`;
  }

  function readTableNotation(container) {
    const fields = {};
    container.querySelectorAll("[data-notation-field]").forEach((input) => {
      const key = input.dataset.notationField;
      if (input.value) fields[key] = key === "kind" ? input.value : input.value === "true";
    });
    return Object.keys(fields).length ? fields : null;
  }

  function formatAttrVal(val, ftype) {
    if (val === null || val === undefined) return "";
    if (ftype === "bool") return val === true ? "Ja" : val === false ? "Nein" : "";
    if ((ftype === "str_list" || ftype === "int_list") && Array.isArray(val)) return val.join(", ");
    return String(val);
  }

  function parseAttrVal(raw, ftype) {
    const text = String(raw == null ? "" : raw).trim();
    if (!text) return null;
    if (ftype === "bool") {
      const low = text.toLowerCase();
      if (low === "ja" || low === "true" || low === "1") return true;
      if (low === "nein" || low === "false" || low === "0") return false;
      return null;
    }
    if (ftype === "int") {
      const n = parseInt(text, 10);
      return Number.isFinite(n) ? n : null;
    }
    if (ftype === "float") {
      const n = parseFloat(text.replace(",", "."));
      return Number.isFinite(n) ? n : null;
    }
    if (ftype === "int_list") {
      const nums = text
        .split(/[,;/]+/)
        .map((p) => parseInt(p.replace(/Hz/gi, "").trim(), 10))
        .filter((n) => Number.isFinite(n));
      return nums.length ? nums : null;
    }
    if (ftype === "str_list") {
      const arr = text
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      return arr.length ? arr : null;
    }
    return text;
  }

  function detectTaskIdFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const tid = params.get("task");
    if (tid && /^\d+$/.test(tid)) return parseInt(tid, 10);
    return null;
  }

  // -------------------------------------------------------------------------
  // Prevent Label Studio's SPA AsyncPage router from hijacking /lst/* links
  // (which caused `Cannot read properties of null (reading 'innerHTML')` in StaticContent.jsx)
  // -------------------------------------------------------------------------
  function initExternalLstLinkGuard() {
    document.addEventListener(
      "click",
      (ev) => {
        if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) {
          return;
        }
        const a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
        if (!a || a.target === "_blank") return;
        const hrefAttr = a.getAttribute("href") || "";
        if (hrefAttr === "/lst" || hrefAttr.startsWith("/lst/")) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          window.location.assign(a.href);
        }
      },
      true
    );
  }

  function mountShell() {
    if (document.getElementById("rt-ls-topbar")) return;
    document.body.classList.add("rt-ls-enhanced");

    const bar = document.createElement("div");
    bar.id = "rt-ls-topbar";
    bar.innerHTML = `
      <div class="rt-ls-nav">
        <a class="rt-ls-brand" href="/lst/"><img src="/lst/logo.svg" width="24" height="24" alt="">RailTwin LST <span class="rt-ls-badge">Label Studio</span></a>
        <a href="/lst/">📂 Datensatz & Beispiele</a>
        <a href="/lst/snipping/">✂ PDF-Snipping</a>
        <a id="rt-nav-plan" href="/projects/">🏷 Plan</a>
        <a id="rt-nav-table" href="/projects/">📋 Tabelle</a>
        <a id="rt-nav-qa" href="/projects/">❓ QA</a>
        <a href="/lst/training/">🚀 Training & Auswertung</a>
        <a href="/lst/help/">📖 Anleitung</a>
      </div>
      <div class="rt-ls-right">
        <div id="rt-zoom-controls" class="rt-zoom-group" title="Original-PDF Navigation (Strg + Mausrad: Zoom · Rechtsklick: Verschieben)">
          <button id="rt-zoom-crop" class="rt-zoom-btn" type="button" title="Auf Trainingsausschnitt zoomen">🎯 Ausschnitt</button>
          <button id="rt-zoom-fit" class="rt-zoom-btn" type="button" title="Ganze Original-PDF-Seite einpassen">⤢ Seite</button>
          <button id="rt-zoom-out" class="rt-zoom-btn" type="button" title="Herauszoomen">−</button>
          <button id="rt-zoom-reset" class="rt-zoom-btn" type="button" title="Zoom zurücksetzen (100 %)">100%</button>
          <button id="rt-zoom-in" class="rt-zoom-btn" type="button" title="Hineinzoomen">+</button>
        </div>
        <span id="rt-sync-pill" class="rt-ls-pill">Lade…</span>
        <button id="rt-inspector-toggle" type="button">⚙ LST / PlanPro-Inspektor</button>
      </div>
    `;
    document.body.prepend(bar);

    const drawer = document.createElement("aside");
    drawer.id = "rt-inspector-drawer";
    drawer.innerHTML = `
      <div class="rt-insp-head">
        <h3 id="rt-insp-title">⚙ LST & PlanPro-Inspektor</h3>
        <button id="rt-insp-close" class="rt-insp-btn" type="button">✕</button>
      </div>
      <div id="rt-insp-body" class="rt-insp-body">
        <p style="color:#546e6b;">Wähle in Label Studio eine Aufgabe (Task) aus, um Beispieldaten, PlanPro-Attribute, Zusatzzeichen und Trainingsausschnitt zu bearbeiten.</p>
      </div>
      <div class="rt-insp-foot">
        <button id="rt-insp-reload" class="rt-insp-btn" type="button">↻ Neu laden</button>
        <button id="rt-insp-save" class="rt-insp-btn primary" type="button">💾 In JSONL & Label Studio speichern</button>
      </div>
    `;
    document.body.appendChild(drawer);

    const selBar = document.createElement("div");
    selBar.id = "rt-selection-bar";
    selBar.innerHTML = `
      <div class="rt-sel-info" id="rt-sel-info"></div>
      <button id="rt-sel-edit-btn" class="rt-sel-btn" type="button">✎ Bezeichnung & PlanPro bearbeiten</button>
      <button id="rt-sel-dismiss" class="rt-sel-close" type="button" title="Hinweis ausblenden">✕</button>
    `;
    document.body.appendChild(selBar);

    document.getElementById("rt-inspector-toggle").addEventListener("click", () => {
      drawerOpen = !drawerOpen;
      drawer.classList.toggle("open", drawerOpen);
      if (drawerOpen) {
        refreshCurrentTask(true);
      }
    });
    document.getElementById("rt-insp-close").addEventListener("click", () => {
      drawerOpen = false;
      drawer.classList.remove("open");
    });
    document.getElementById("rt-insp-reload").addEventListener("click", () => refreshCurrentTask(true));
    document.getElementById("rt-insp-save").addEventListener("click", saveInspectorChanges);
  }

  function updateTopbarLinks() {
    if (!studioState) return;
    const p = studioState.projects || {};
    const path = window.location.pathname;
    const setLink = (id, pid) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (pid) {
        el.href = `/projects/${pid}/data`;
        el.classList.toggle("rt-active", path.startsWith(`/projects/${pid}`));
      }
    };
    setLink("rt-nav-plan", p.plan);
    setLink("rt-nav-table", p.table);
    setLink("rt-nav-qa", p.qa);

    const pill = document.getElementById("rt-sync-pill");
    if (pill) {
      if (studioState.last_sync_error) {
        pill.className = "rt-ls-pill err";
        pill.textContent = "⚠ Sync-Fehler";
        pill.title = studioState.last_sync_error;
      } else {
        const pending = studioState.pending_crops || 0;
        pill.className = "rt-ls-pill ok";
        pill.textContent =
          `✓ ${studioState.manifest_name} (${studioState.rows.length})` +
          (pending > 0 ? ` · ✂ ${pending}` : "");
        pill.title =
          studioState.manifest_path +
          (pending > 0 ? `\n${pending} Ausschnitt(e) werden beim Trainingsstart automatisch geschnitten.` : "");
      }
    }
  }

  async function loadStudioState() {
    try {
      studioState = await api("/lst/api/state/");
      updateTopbarLinks();
    } catch (_e) {
      const pill = document.getElementById("rt-sync-pill");
      if (pill) {
        pill.className = "rt-ls-pill err";
        pill.textContent = "⚠ Studio-API";
      }
    }
  }

  function showMsg(text, isErr) {
    const body = document.getElementById("rt-insp-body");
    if (!body) return;
    let box = body.querySelector("#rt-insp-msg-box");
    if (!box) {
      box = document.createElement("div");
      box.id = "rt-insp-msg-box";
      body.prepend(box);
    }
    box.className = "rt-insp-msg " + (isErr ? "err" : "ok");
    box.textContent = text;
  }

  function renderInspector() {
    const body = document.getElementById("rt-insp-body");
    const title = document.getElementById("rt-insp-title");
    if (!body || !currentExample || !studioState) return;
    const row = currentExample.row;
    const target = row.target;
    const task = target.task;
    const schema = studioState.schema;
    title.textContent = `⚙ ${row.id}`;

    let html = `<div id="rt-insp-msg-box"></div>`;

    html += `
      <div class="rt-insp-tip">
        <strong>Original-PDF Editor:</strong>
        <kbd>Rechtsklick</kbd> + Ziehen = Verschieben · <kbd>Strg</kbd> + Mausrad = Zoom (8 %–3500 %, Vektor-Nachschärfung) ·
        Türkiser Rahmen = <strong>Trainingsausschnitt</strong> (Taste <kbd>A</kbd>, direkt ziehbar — wird beim Trainingsstart automatisch geschnitten) ·
        Objekte: Taste <kbd>1</kbd>–<kbd>9</kbd> &amp; Rechteck ziehen.
      </div>
    `;

    if (row.needs_review) {
      html += `
        <div class="rt-insp-section" style="background:#fff7ed;border-color:#fdba74;">
          <div style="font-weight:700;color:#9a3412;margin-bottom:6px;">⚠ Importierter Entwurf (vom Training ausgeschlossen)</div>
          <button id="rt-btn-approve" class="rt-insp-btn primary" type="button" style="width:100%;">✓ Importiertes Beispiel als geprüft freigeben</button>
        </div>
      `;
    }

    const imgObj = getActiveImageObj();
    const activeIdx = imgObj && typeof imgObj.currentImage === "number" ? imgObj.currentImage : 0;
    const activeInfo = (currentExample.images_info && currentExample.images_info[activeIdx]) || (currentExample.images_info && currentExample.images_info[0]);

    let rectDesc = "";
    if (activeInfo && Array.isArray(activeInfo.original_rect) && activeInfo.original_rect.length === 4) {
      const r = activeInfo.original_rect;
      const unit = activeInfo.original_is_pdf ? "pt" : "px";
      rectDesc = `Ausschnitt: ${Math.round(r[2] - r[0])} × ${Math.round(r[3] - r[1])} ${unit}`;
    }

    html += `
      <div class="rt-insp-section">
        <h4>1. Beispieldaten & Trainingsausschnitt</h4>
        <div class="rt-insp-row">
          <label>Quellgruppe</label>
          <input id="rt-meta-group" value="${esc(row.group || "")}"/>
        </div>
        <div class="rt-insp-row">
          <label>Aufteilung</label>
          <select id="rt-meta-split">
            <option value="train" ${row.split === "train" ? "selected" : ""}>Training</option>
            <option value="validation" ${row.split === "validation" ? "selected" : ""}>Validierung</option>
            <option value="test" ${row.split === "test" ? "selected" : ""}>Test</option>
          </select>
        </div>
        ${
          row.catalog_reference
            ? `<div style="font-size:11px;color:#46615e;margin:6px 0;">📚 Katalog: <strong>${esc(row.catalog_reference.title)}</strong> (${esc(row.catalog_reference.edition)})</div>`
            : ""
        }
        ${
          activeInfo && activeInfo.has_original
            ? `<div style="font-size:11px;color:#46615e;margin:4px 0;">
                 📄 Original-Quelle: <strong>${esc(activeInfo.display_source_name || activeInfo.original_filename)}</strong> · Seite ${(activeInfo.original_page || 0) + 1}
                 ${rectDesc ? `<br/>✂ ${esc(rectDesc)}` : ""}
                 ${activeInfo.crop_stale ? `<br/><span style="color:#0a6e63;font-weight:600;">⏳ Geänderter Ausschnitt wird beim Trainingsstart automatisch geschnitten.</span>` : ""}
               </div>`
            : ""
        }
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
          <button id="rt-btn-zoom-crop" class="rt-insp-btn primary" type="button">🎯 Auf Ausschnitt zoomen</button>
          <button id="rt-btn-zoom-fit" class="rt-insp-btn" type="button">⤢ Ganze Seite zeigen</button>
          ${
            activeInfo && activeInfo.has_original
              ? `<button id="rt-btn-fullpage" class="rt-insp-btn" type="button" title="Trainingsausschnitt auf die gesamte Original-PDF-Seite setzen">↺ Ganze Seite als Ausschnitt</button>`
              : ""
          }
          <a class="rt-insp-btn" href="/lst/snipping/?example=${encodeURIComponent(row.id)}&mode=new" style="text-decoration:none;">➕ Neuer Ausschnitt</a>
        </div>
      </div>
    `;

    if (task === "plan") {
      const kindsMap = {};
      for (const k of schema.kinds) kindsMap[k.key] = k;

      html += `<div class="rt-insp-section"><h4>2. LST-Objekte & PlanPro-Attribute (${(target.objects || []).length})</h4>`;
      if (!target.objects || !target.objects.length) {
        html += `<div style="color:#546e6b;font-size:12px;">Wähle links unten eine Objektklasse (z. B. Taste <strong>1</strong> für Signal), ziehe auf der Original-PDF ein Rechteck auf und klicke auf <strong>Update / Submit</strong>.</div>`;
      } else {
        target.objects.forEach((obj, idx) => {
          const kdef = kindsMap[obj.kind] || schema.kinds[0];
          const box = (obj.evidence && obj.evidence.box) || [0, 0, 100, 100];
          html += `
            <div class="rt-insp-item" data-obj-idx="${idx}">
              <div class="rt-insp-item-head">
                <span><span class="rt-swatch" style="background:${esc(kdef.color)};"></span>#${idx + 1} ${esc(kdef.icon)} ${esc(kdef.label)} ${obj.label ? "· " + esc(obj.label) : ""}</span>
                <span style="color:#6b8480;font-weight:400;font-size:11px;">Bild ${(obj.evidence.image || 0) + 1} · [${box.join(",")}]</span>
              </div>
              <div class="rt-insp-row">
                <label>Objektklasse</label>
                <select class="rt-obj-kind" data-idx="${idx}">
                  ${schema.kinds
                    .map((k) => `<option value="${esc(k.key)}" ${k.key === obj.kind ? "selected" : ""}>${esc(k.label)}</option>`)
                    .join("")}
                </select>
              </div>
              <div class="rt-insp-row">
                <label>Bezeichnung</label>
                <input class="rt-obj-label" data-idx="${idx}" value="${esc(obj.label || "")}" placeholder="z. B. P1, N3, W20, 401"/>
              </div>
              ${(kdef.fields || [])
                .map((f) => {
                  const val = formatAttrVal(obj[f.key], f.type);
                  if (f.options && (f.type === "bool" || f.key.startsWith("signal_") || ["mounting", "operation", "location_side", "mileage_direction", "track_usage"].includes(f.key))) {
                    return `
                      <div class="rt-insp-row">
                        <label>${esc(f.label)}</label>
                        <select class="rt-pp-field" data-idx="${idx}" data-key="${esc(f.key)}" data-type="${esc(f.type)}">
                          ${f.options
                            .map((opt) => `<option value="${esc(opt)}" ${opt === val ? "selected" : ""}>${esc(opt || "—")}</option>`)
                            .join("")}
                        </select>
                      </div>
                    `;
                  }
                  const dlId = f.options ? `dl-${idx}-${f.key}` : "";
                  return `
                    <div class="rt-insp-row">
                      <label>${esc(f.label)}</label>
                      <input class="rt-pp-field" data-idx="${idx}" data-key="${esc(f.key)}" data-type="${esc(f.type)}" value="${esc(val)}" ${dlId ? `list="${dlId}"` : ""}/>
                      ${
                        dlId
                          ? `<datalist id="${dlId}">${f.options.filter(Boolean).map((o) => `<option value="${esc(o)}"></option>`).join("")}</datalist>`
                          : ""
                      }
                    </div>
                  `;
                })
                .join("")}
            </div>
          `;
        });
      }
      html += `</div>`;

      const addons = target.signal_addons;
      const addonMode = Array.isArray(addons) ? (addons.length ? "present" : "empty") : "none";
      const signalOptions = (target.objects || [])
        .map((o, i) => ({ i, o }))
        .filter((x) => x.o.kind === "signal");
      html += `
        <div class="rt-insp-section">
          <h4>3. Zusatzzeichen (${Array.isArray(addons) ? addons.length : "nicht bewertet"})</h4>
          <div class="rt-insp-row">
            <label>Zusatz-Modus</label>
            <select id="rt-addon-mode">
              <option value="none" ${addonMode === "none" ? "selected" : ""}>Zusätze nicht bewerten (null)</option>
              <option value="empty" ${addonMode === "empty" ? "selected" : ""}>Keine Zusätze sichtbar ([])</option>
              <option value="present" ${addonMode === "present" ? "selected" : ""}>Zusatzzeichen erfasst</option>
            </select>
          </div>
          ${(addons || [])
            .map((a, aidx) => `
              <div class="rt-insp-item" data-addon-idx="${aidx}">
                <div class="rt-insp-item-head">
                  <span><span class="rt-swatch" style="background:#773db0;"></span>Zusatz #${aidx + 1}</span>
                  <span style="color:#6b8480;font-weight:400;font-size:11px;">[${(a.evidence.box || []).join(",")}]</span>
                </div>
                <div class="rt-insp-row">
                  <label>Typ / Code</label>
                  <input class="rt-addon-type" data-aidx="${aidx}" value="${esc(a.addon_type || "")}"/>
                </div>
                <div class="rt-insp-row">
                  <label>Aufschrift</label>
                  <input class="rt-addon-insc" data-aidx="${aidx}" value="${esc(a.inscription || "")}"/>
                </div>
                <div class="rt-insp-row">
                  <label>Gehört zu Signal</label>
                  <select class="rt-addon-parent" data-aidx="${aidx}">
                    <option value="" ${a.parent === null || a.parent === undefined ? "selected" : ""}>Offen / Platzhalter</option>
                    ${signalOptions
                      .map(
                        (s) =>
                          `<option value="${s.i}" ${a.parent === s.i ? "selected" : ""}>Signal #${s.i + 1} · ${esc(s.o.label || "ohne Kennung")}</option>`
                      )
                      .join("")}
                  </select>
                </div>
              </div>
            `)
            .join("")}
        </div>
      `;
    } else if (task === "table") {
      html += `<div class="rt-insp-section"><h4>2. Tabellenzeilen (${(target.rows || []).length})</h4>`;
      (target.rows || []).forEach((tr, idx) => {
        const sw = tr.switch_settings;
        const zossenNotation = hasZossenTableNotation(row, tr);
        html += `
          <div class="rt-insp-item" data-trow-idx="${idx}">
            <div class="rt-insp-item-head">
              <span>Zeile ${esc(tr.row || "?")}</span>
              <span style="color:#6b8480;font-weight:400;font-size:11px;">[${(tr.evidence.box || []).join(",")}]</span>
            </div>
            ${schema.table_fields
              .map((f) => {
                const title = f.key === "target_signal" && (zossenNotation || tr.target_notation) ? "Zieltext" : f.label;
                return `
              <div class="rt-insp-row">
                <label for="rt-trow-${idx}-${esc(f.key)}">${esc(title)}</label>
                <input id="rt-trow-${idx}-${esc(f.key)}" class="rt-trow-field" data-idx="${idx}" data-key="${esc(f.key)}" value="${esc(tr[f.key] || "")}"/>
              </div>
              ${renderTableNotation(tr, f.key, zossenNotation)}
            `;
              })
              .join("")}
            <div class="rt-insp-row">
              <label>Weichenstellungen</label>
              <input class="rt-trow-switches" data-idx="${idx}" value="${esc(
                Array.isArray(sw) ? sw.map((s) => `${s.switch}=${s.configuration_label}`).join("; ") : ""
              )}" placeholder="z. B. W100=+; W101=-"/>
            </div>
            <div style="font-size:11px;color:#546e6b;margin-left:134px;">
              <label><input type="checkbox" class="rt-trow-sw-empty" data-idx="${idx}" ${Array.isArray(sw) && sw.length === 0 ? "checked" : ""}/> Leere Weichenliste ausdrücklich belegt</label>
            </div>
          </div>
        `;
      });
      html += `</div>`;
    } else if (task === "qa") {
      html += `
        <div class="rt-insp-section">
          <h4>2. Frage & Antwort</h4>
          <div class="rt-insp-row">
            <label>Frage (Pflicht)</label>
            <textarea id="rt-qa-question" rows="2">${esc(row.question || "")}</textarea>
          </div>
          <div class="rt-insp-row">
            <label>Antwort</label>
            <textarea id="rt-qa-answer" rows="2" placeholder="Leer lassen, wenn im Bild unbelegt">${esc(target.answer || "")}</textarea>
          </div>
          <div style="font-size:11px;color:#546e6b;">Markierte Belegstellen: ${(target.evidence || []).length}</div>
        </div>
      `;
    }

    body.innerHTML = html;

    body.querySelectorAll(".rt-trow-notation").forEach((container) => {
      const hints = container.querySelector(".rt-insp-notation-hints");
      if (hints) {
        const input = container.previousElementSibling.querySelector("input");
        input.addEventListener("input", () => {
          hints.innerHTML = renderZossenLabels(input.value, "Lesart");
        });
      }
      container.addEventListener("change", () => {
        container.querySelector("summary .rt-insp-notation").innerHTML = notationBadges(readTableNotation(container));
      });
    });

    const zoomCropBtn = document.getElementById("rt-btn-zoom-crop");
    if (zoomCropBtn) {
      zoomCropBtn.addEventListener("click", () => zoomCanvasToCrop(2.2));
    }
    const zoomFitBtn = document.getElementById("rt-btn-zoom-fit");
    if (zoomFitBtn) {
      zoomFitBtn.addEventListener("click", resetCanvasZoom);
    }

    const approveBtn = document.getElementById("rt-btn-approve");
    if (approveBtn) {
      approveBtn.addEventListener("click", async () => {
        try {
          currentExample = await api(`/lst/api/examples/${encodeURIComponent(row.id)}/approve/`, { method: "POST" });
          renderInspector();
          showMsg("✓ Beispiel als geprüft freigegeben und gespeichert.", false);
          loadStudioState();
        } catch (e) {
          showMsg(e.message, true);
        }
      });
    }

    const fullBtn = document.getElementById("rt-btn-fullpage");
    if (fullBtn) {
      fullBtn.addEventListener("click", async () => {
        if (!confirm("Trainingsausschnitt auf die gesamte Original-PDF-Seite setzen? Bestehende Boxen werden automatisch umgerechnet.")) return;
        try {
          currentExample = await api(`/lst/api/examples/${encodeURIComponent(row.id)}/reset-full-page/`, {
            method: "POST",
            body: JSON.stringify({ image_index: activeIdx }),
          });
          showMsg("✓ Ganzer Seiten-Ausschnitt gespeichert. Ansicht wird aktualisiert…", false);
          setTimeout(() => window.location.reload(), 500);
        } catch (e) {
          showMsg(e.message, true);
        }
      });
    }

    body.querySelectorAll(".rt-obj-kind").forEach((sel) => {
      sel.addEventListener("change", () => {
        const idx = parseInt(sel.dataset.idx, 10);
        currentExample.row.target.objects[idx].kind = sel.value;
        renderInspector();
      });
    });
  }

  async function saveInspectorChanges() {
    if (!currentExample) return;
    const row = JSON.parse(JSON.stringify(currentExample.row));
    const target = row.target;
    const task = target.task;
    const body = document.getElementById("rt-insp-body");
    try {
      const groupVal = (document.getElementById("rt-meta-group")?.value || "").trim();
      const splitVal = document.getElementById("rt-meta-split")?.value || row.split;

      if (task === "plan") {
        (target.objects || []).forEach((obj, idx) => {
          const kindEl = body.querySelector(`.rt-obj-kind[data-idx="${idx}"]`);
          const labelEl = body.querySelector(`.rt-obj-label[data-idx="${idx}"]`);
          if (kindEl) obj.kind = kindEl.value;
          if (labelEl) obj.label = labelEl.value.trim() || null;
          const allowedFields = new Set();
          body.querySelectorAll(`.rt-pp-field[data-idx="${idx}"]`).forEach((inp) => {
            const k = inp.dataset.key;
            const ft = inp.dataset.type;
            allowedFields.add(k);
            const parsed = parseAttrVal(inp.value, ft);
            if (parsed === null) delete obj[k];
            else obj[k] = parsed;
          });
          for (const kdef of studioState.schema.kinds) {
            for (const f of kdef.fields) {
              if (!allowedFields.has(f.key)) delete obj[f.key];
            }
          }
        });
        const modeVal = document.getElementById("rt-addon-mode")?.value || "none";
        if (Array.isArray(target.signal_addons) && target.signal_addons.length > 0) {
          target.signal_addons.forEach((a, aidx) => {
            const tEl = body.querySelector(`.rt-addon-type[data-aidx="${aidx}"]`);
            const iEl = body.querySelector(`.rt-addon-insc[data-aidx="${aidx}"]`);
            const pEl = body.querySelector(`.rt-addon-parent[data-aidx="${aidx}"]`);
            if (tEl) a.addon_type = tEl.value.trim() || "Zusatzzeichen";
            if (iEl) a.inscription = iEl.value.trim() || null;
            if (pEl) a.parent = pEl.value === "" ? null : parseInt(pEl.value, 10);
          });
        } else if (modeVal === "empty") {
          target.signal_addons = [];
        } else if (modeVal === "none") {
          delete target.signal_addons;
        }
      } else if (task === "table") {
        (target.rows || []).forEach((tr, idx) => {
          body.querySelectorAll(`.rt-trow-field[data-idx="${idx}"]`).forEach((inp) => {
            const k = inp.dataset.key;
            const v = inp.value.trim();
            tr[k] = k === "row" ? v || tr.row : v || null;
          });
          body.querySelectorAll(`[data-trow-idx="${idx}"] .rt-trow-notation`).forEach((container) => {
            const key = container.dataset.key;
            const notation = readTableNotation(container);
            if (notation || key in tr) tr[key] = notation;
          });
          const swText = (body.querySelector(`.rt-trow-switches[data-idx="${idx}"]`)?.value || "").trim();
          const swEmpty = Boolean(body.querySelector(`.rt-trow-sw-empty[data-idx="${idx}"]`)?.checked);
          if (swText) {
            tr.switch_settings = swText
              .split(";")
              .map((part) => part.trim())
              .filter(Boolean)
              .map((part) => {
                const eq = part.indexOf("=");
                if (eq < 1) throw new Error(`Weichenstellung "${part}" muss das Format "W100=+" haben.`);
                return { switch: part.slice(0, eq).trim(), configuration_label: part.slice(eq + 1).trim() };
              });
          } else {
            tr.switch_settings = swEmpty ? [] : null;
          }
        });
      } else if (task === "qa") {
        row.question = (document.getElementById("rt-qa-question")?.value || "").trim();
        const ans = (document.getElementById("rt-qa-answer")?.value || "").trim();
        target.answer = ans || null;
      }

      if (groupVal !== row.group || splitVal !== row.split) {
        await api(`/lst/api/examples/${encodeURIComponent(row.id)}/`, {
          method: "PATCH",
          body: JSON.stringify({ group: groupVal, split: splitVal, sync_group_split: true }),
        });
      }
      currentExample = await api(`/lst/api/examples/${encodeURIComponent(row.id)}/target/`, {
        method: "POST",
        body: JSON.stringify({ target, question: row.question }),
      });
      renderInspector();
      showMsg("✓ Erfolgreich in JSONL & Label Studio gespeichert!", false);
      loadStudioState();
    } catch (e) {
      showMsg(e.message, true);
    }
  }

  function getEffectiveTaskId() {
    const fromUrl = detectTaskIdFromUrl();
    if (fromUrl) return fromUrl;
    try {
      const htxTid = window.Htx && window.Htx.task && window.Htx.task.id;
      if (htxTid != null && /^\d+$/.test(String(htxTid))) return parseInt(String(htxTid), 10);
    } catch (_e) {}
    return null;
  }

  function getActiveImageInfo(item) {
    if (!currentExample || !currentExample.images_info || !currentExample.images_info.length) return null;
    const idx = item && typeof item.currentImage === "number" ? item.currentImage : 0;
    return currentExample.images_info[idx] || currentExample.images_info[0];
  }

  function updateTaskTopbarControls() {
    const zoomGroup = document.getElementById("rt-zoom-controls");
    const imgObj = getActiveImageObj();
    if (zoomGroup) {
      zoomGroup.classList.toggle("visible", Boolean(imgObj));
      if (imgObj) {
        const zBtn = document.getElementById("rt-zoom-reset");
        if (zBtn) zBtn.textContent = `${Math.round((imgObj.zoomScale || 1) * 100)}%`;
        const cropBtn = document.getElementById("rt-zoom-crop");
        const info = getActiveImageInfo(imgObj);
        if (cropBtn) {
          cropBtn.style.display = info && info.use_original ? "inline-flex" : "none";
        }
      }
    }
  }

  async function refreshCurrentTask(force) {
    const tid = getEffectiveTaskId();
    if (!tid) {
      currentTaskId = null;
      currentExample = null;
      lastAutoZoomKey = null;
      clearPdfDetailOverlay();
      updateTaskTopbarControls();
      const body = document.getElementById("rt-insp-body");
      if (body) {
        body.innerHTML = `<p style="color:#546e6b;">Öffne eine Aufgabe (Task) in der Projektansicht, um hier alle RailTwin LST & PlanPro-Attribute direkt zu bearbeiten.</p>`;
      }
      return;
    }
    if (!force && tid === currentTaskId && currentExample) {
      updateTaskTopbarControls();
      return;
    }
    const taskChanged = tid !== currentTaskId;
    currentTaskId = tid;
    if (taskChanged) {
      lastAutoZoomKey = null;
      clearPdfDetailOverlay();
    }
    try {
      if (!studioState) await loadStudioState();
      currentExample = await api(`/lst/api/task/${tid}/example/`);
      updateTaskTopbarControls();
      renderInspector();
      syncSelectedRegionHighlight(false);
      maybeAutoZoomToCrop();
    } catch (e) {
      updateTaskTopbarControls();
      const body = document.getElementById("rt-insp-body");
      if (body) {
        body.innerHTML = `<div class="rt-insp-msg err">${esc(e.message)}</div>`;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 1. Native Label Studio Canvas: Right-Click Pan, Unrestricted Ctrl+Wheel Zoom,
  //    Auto-Zoom to Trainingsausschnitt & Vector-Sharp PDF Detail Rendering
  // -------------------------------------------------------------------------
  const LS_MIN_ZOOM = 0.08;
  const LS_MAX_ZOOM = 35.0;
  let detailTileTimer = null;
  let detailTileSeq = 0;

  function clampNum(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function getActiveImageObj() {
    try {
      const ann = window.Htx && window.Htx.annotationStore && window.Htx.annotationStore.selected;
      if (!ann || !ann.names) return null;
      const direct = typeof ann.names.get === "function" ? ann.names.get("image") : null;
      if (direct && direct.stageRef && direct.currentImageEntity) return direct;
      if (typeof ann.names.values === "function") {
        for (const obj of ann.names.values()) {
          if (obj && obj.type === "image" && obj.stageRef && obj.currentImageEntity) return obj;
        }
      }
    } catch (_e) {}
    return null;
  }

  function getStageBaseSize(item) {
    const cw = item.containerWidth || (item.canvasSize && item.canvasSize.width) || 800;
    const ch = item.containerHeight || (item.canvasSize && item.canvasSize.height) || 600;
    const sw = (item.stageComponentSize && item.stageComponentSize.width) || item.stageWidth || cw;
    const sh = (item.stageComponentSize && item.stageComponentSize.height) || item.stageHeight || ch;
    return { cw, ch, sw, sh };
  }

  function clampCanvasPan(item, zoomScale, rawX, rawY) {
    const { cw, ch, sw: baseW, sh: baseH } = getStageBaseSize(item);
    const sw = baseW * zoomScale;
    const sh = baseH * zoomScale;
    const alignX = (item.alignmentOffset && item.alignmentOffset.x) || 0;
    const alignY = (item.alignmentOffset && item.alignmentOffset.y) || 0;
    const keepX = Math.min(72, Math.max(24, sw * 0.35));
    const keepY = Math.min(72, Math.max(24, sh * 0.35));
    const minStageX = keepX - sw;
    const maxStageX = cw - keepX;
    const minStageY = keepY - sh;
    const maxStageY = ch - keepY;
    const clampedStageX = clampNum(rawX + alignX, minStageX, maxStageX);
    const clampedStageY = clampNum(rawY + alignY, minStageY, maxStageY);
    return [clampedStageX - alignX, clampedStageY - alignY];
  }

  function applyCanvasZoomAndPos(item, nextScale, nextX, nextY) {
    const entity = item && item.currentImageEntity;
    if (!entity) return;
    const clampedScale = clampNum(nextScale, LS_MIN_ZOOM, LS_MAX_ZOOM);
    const [cx, cy] = clampCanvasPan(item, clampedScale, nextX, nextY);
    entity.setZoomScale(clampedScale);
    entity.setCurrentZoom(clampedScale);
    entity.setZoomingPositionX(cx);
    entity.setZoomingPositionY(cy);
    try {
      item.stageRef && item.stageRef.batchDraw();
    } catch (_e) {}
    updateTaskTopbarControls();
    schedulePdfDetailTile(item);
  }

  function zoomCanvasAt(item, factor, ptrX, ptrY) {
    if (!item || !item.currentImageEntity) return;
    const oldScale = item.zoomScale || 1;
    const nextScale = clampNum(oldScale * factor, LS_MIN_ZOOM, LS_MAX_ZOOM);
    const alignX = (item.alignmentOffset && item.alignmentOffset.x) || 0;
    const alignY = (item.alignmentOffset && item.alignmentOffset.y) || 0;
    const stageX = (item.zoomingPositionX || 0) + alignX;
    const stageY = (item.zoomingPositionY || 0) + alignY;
    const worldX = (ptrX - stageX) / oldScale;
    const worldY = (ptrY - stageY) / oldScale;
    const newStageX = ptrX - worldX * nextScale;
    const newStageY = ptrY - worldY * nextScale;
    applyCanvasZoomAndPos(item, nextScale, newStageX - alignX, newStageY - alignY);
  }

  function resetCanvasZoom() {
    const item = getActiveImageObj();
    if (!item || !item.currentImageEntity) return;
    const { cw, ch, sw, sh } = getStageBaseSize(item);
    const alignX = (item.alignmentOffset && item.alignmentOffset.x) || 0;
    const alignY = (item.alignmentOffset && item.alignmentOffset.y) || 0;
    const cx = (cw - sw) / 2 - alignX;
    const cy = (ch - sh) / 2 - alignY;
    applyCanvasZoomAndPos(item, 1, cx, cy);
  }

  function getActiveCropNormalized(item) {
    if (!item) return null;
    const imgIdx = typeof item.currentImage === "number" ? item.currentImage : 0;
    // Prefer live Trainingsausschnitt region drawn on the Konva stage
    try {
      const regs = item.regs || [];
      for (let i = regs.length - 1; i >= 0; i--) {
        const reg = regs[i];
        if (!reg) continue;
        const rIdx = typeof reg.item_index === "number" ? reg.item_index : 0;
        if (rIdx !== imgIdx) continue;
        const labels =
          (reg.labeling && reg.labeling.selectedLabels && reg.labeling.selectedLabels.map((l) => l.value)) || [];
        if (labels[0] === "Trainingsausschnitt") {
          const x = Number(reg.x || 0) / 100;
          const y = Number(reg.y || 0) / 100;
          const w = Number(reg.width || 0) / 100;
          const h = Number(reg.height || 0) / 100;
          if (w > 0.001 && h > 0.001) {
            return [clampNum(x, 0, 1), clampNum(y, 0, 1), clampNum(x + w, 0, 1), clampNum(y + h, 0, 1)];
          }
        }
      }
    } catch (_e) {}

    // Fallback to persisted original_rect / page_size
    const info = getActiveImageInfo(item);
    if (
      info &&
      info.use_original &&
      Array.isArray(info.original_rect) &&
      info.original_rect.length === 4 &&
      Array.isArray(info.page_size) &&
      info.page_size[0] > 0 &&
      info.page_size[1] > 0
    ) {
      const [l, t, r, b] = info.original_rect;
      const [pw, ph] = info.page_size;
      return [
        clampNum(l / pw, 0, 1),
        clampNum(t / ph, 0, 1),
        clampNum(r / pw, 0, 1),
        clampNum(b / ph, 0, 1),
      ];
    }
    return null;
  }

  function zoomCanvasToCrop(contextMultiplier) {
    const item = getActiveImageObj();
    if (!item || !item.currentImageEntity || !item.stageRef) return false;
    const norm = getActiveCropNormalized(item);
    if (!norm) {
      resetCanvasZoom();
      return false;
    }
    const [fx0, fy0, fx1, fy1] = norm;
    const fw = fx1 - fx0;
    const fh = fy1 - fy0;
    if (fw >= 0.88 && fh >= 0.88) {
      resetCanvasZoom();
      return true;
    }
    const { cw, ch, sw, sh } = getStageBaseSize(item);
    if (sw < 10 || sh < 10 || cw < 10 || ch < 10) return false;
    const rw = Math.max(8, fw * sw);
    const rh = Math.max(8, fh * sh);
    const rcx = ((fx0 + fx1) / 2) * sw;
    const rcy = ((fy0 + fy1) / 2) * sh;
    const mult = contextMultiplier || 2.2;
    const targetScale = clampNum(
      Math.min((cw - 48) / (rw * mult), (ch - 48) / (rh * mult)),
      0.4,
      LS_MAX_ZOOM
    );
    const alignX = (item.alignmentOffset && item.alignmentOffset.x) || 0;
    const alignY = (item.alignmentOffset && item.alignmentOffset.y) || 0;
    const stageX = cw / 2 - rcx * targetScale;
    const stageY = ch / 2 - rcy * targetScale;
    applyCanvasZoomAndPos(item, targetScale, stageX - alignX, stageY - alignY);
    return true;
  }

  function maybeAutoZoomToCrop() {
    const item = getActiveImageObj();
    if (!item || !item.imageIsLoaded || !item.currentImageEntity || !item.currentImageEntity.naturalWidth) return;
    const info = getActiveImageInfo(item);
    if (!info || !info.use_original) return;
    const tid = getEffectiveTaskId();
    const imgIdx = typeof item.currentImage === "number" ? item.currentImage : 0;
    const key = `${tid || "none"}:${imgIdx}`;
    if (lastAutoZoomKey === key) return;
    const { sw, sh } = getStageBaseSize(item);
    if (sw < 30 || sh < 30) return;
    lastAutoZoomKey = key;
    setTimeout(() => {
      const freshItem = getActiveImageObj();
      if (freshItem && freshItem.imageIsLoaded) {
        zoomCanvasToCrop(2.2);
      }
    }, 80);
  }

  function clearPdfDetailOverlay() {
    clearTimeout(detailTileTimer);
    detailTileSeq += 1;
    try {
      const item = getActiveImageObj();
      const stage = item && item.stageRef;
      const imgLayer = stage && stage.getLayers && stage.getLayers()[0];
      if (!imgLayer) return;
      const existing = imgLayer.findOne(".rt-pdf-detail-tile");
      if (existing) {
        existing.visible(false);
        imgLayer.batchDraw();
      }
    } catch (_e) {}
  }

  function schedulePdfDetailTile(item) {
    clearTimeout(detailTileTimer);
    if (!item || !item.stageRef || !item.currentImageEntity) return;
    const info = getActiveImageInfo(item);
    if (!info || !info.use_original || !info.original_is_pdf || !info.detail_url || !Array.isArray(info.page_size)) {
      return;
    }
    const entity = item.currentImageEntity;
    const natW = entity.naturalWidth || 0;
    const natH = entity.naturalHeight || 0;
    const pageW = Number(info.page_size[0] || 0);
    const pageH = Number(info.page_size[1] || 0);
    if (!natW || !natH || !pageW || !pageH) return;

    const zoomScale = item.zoomScale || 1;
    const stageZoom = item.stageZoom || 1;
    const effectiveScale = zoomScale * stageZoom;

    // Only request vector detail tile when zoomed past the 2800px base full-page render
    if (effectiveScale <= 1.25) {
      clearPdfDetailOverlay();
      return;
    }

    const seq = ++detailTileSeq;
    detailTileTimer = setTimeout(() => {
      const curItem = getActiveImageObj();
      if (!curItem || !curItem.stageRef || seq !== detailTileSeq) return;
      const stage = curItem.stageRef;
      const imgLayer = stage.getLayers && stage.getLayers()[0];
      if (!imgLayer) return;
      const baseNode = imgLayer.findOne("Image");
      if (!baseNode) return;

      const { cw, ch, sw, sh } = getStageBaseSize(curItem);
      const z = curItem.zoomScale || 1;
      const alignX = (curItem.alignmentOffset && curItem.alignmentOffset.x) || 0;
      const alignY = (curItem.alignmentOffset && curItem.alignmentOffset.y) || 0;
      const stageX = (curItem.zoomingPositionX || 0) + alignX;
      const stageY = (curItem.zoomingPositionY || 0) + alignY;

      const vx0 = clampNum((0 - stageX) / z, 0, sw);
      const vy0 = clampNum((0 - stageY) / z, 0, sh);
      const vx1 = clampNum((cw - stageX) / z, 0, sw);
      const vy1 = clampNum((ch - stageY) / z, 0, sh);
      if (vx1 - vx0 < 4 || vy1 - vy0 < 4) return;

      const rawL = (vx0 / sw) * pageW;
      const rawT = (vy0 / sh) * pageH;
      const rawR = (vx1 / sw) * pageW;
      const rawB = (vy1 / sh) * pageH;
      const padX = (rawR - rawL) * 0.05;
      const padY = (rawB - rawT) * 0.05;
      const l = clampNum(rawL - padX, 0, pageW);
      const t = clampNum(rawT - padY, 0, pageH);
      const r = clampNum(rawR + padX, 0, pageW);
      const b = clampNum(rawB + padY, 0, pageH);
      if (r - l < 1.5 || b - t < 1.5) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const maxSide = Math.min(2400, Math.max(900, Math.round(Math.max(cw, ch) * dpr)));
      const url = `${info.detail_url}?box=${l.toFixed(2)},${t.toFixed(2)},${r.toFixed(2)},${b.toFixed(2)}&max_side=${maxSide}`;

      const tileImg = new window.Image();
      tileImg.onload = () => {
        if (seq !== detailTileSeq) return;
        const liveItem = getActiveImageObj();
        if (!liveItem || !liveItem.stageRef) return;
        const liveLayer = liveItem.stageRef.getLayers && liveItem.stageRef.getLayers()[0];
        if (!liveLayer) return;
        const liveBase = liveLayer.findOne("Image");
        if (!liveBase) return;
        let detailNode = liveLayer.findOne(".rt-pdf-detail-tile");
        if (!detailNode) {
          detailNode = new liveBase.constructor({
            name: "rt-pdf-detail-tile",
            listening: false,
            perfectDrawEnabled: false,
          });
          liveLayer.add(detailNode);
        }
        detailNode.setAttrs({
          image: tileImg,
          x: (l / pageW) * natW,
          y: (t / pageH) * natH,
          width: ((r - l) / pageW) * natW,
          height: ((b - t) / pageH) * natH,
          visible: true,
        });
        detailNode.moveToTop();
        liveLayer.batchDraw();
      };
      tileImg.src = url;
    }, 150);
  }

  function isInsideLsImageStage(target) {
    if (!target || !target.closest) return false;
    if (target.closest("#rt-inspector-drawer") || target.closest("#rt-ls-topbar") || target.closest("#rt-selection-bar")) {
      return false;
    }
    return Boolean(target.closest(".konvajs-content"));
  }

  function initCanvasNavigation() {
    let panState = null;

    document.addEventListener(
      "wheel",
      (ev) => {
        if (!ev.ctrlKey && !ev.metaKey) return;
        if (!isInsideLsImageStage(ev.target)) return;
        const item = getActiveImageObj();
        if (!item || !item.stageRef) return;
        ev.preventDefault();
        ev.stopPropagation();
        const container = item.stageRef.container();
        const rect = container.getBoundingClientRect();
        const ptrX = ev.clientX - rect.left;
        const ptrY = ev.clientY - rect.top;
        const rawFactor = Math.exp(-ev.deltaY * 0.0024);
        const factor = clampNum(rawFactor, 0.72, 1.38);
        zoomCanvasAt(item, factor, ptrX, ptrY);
      },
      { passive: false, capture: true }
    );

    document.addEventListener(
      "mousedown",
      (ev) => {
        if (ev.button !== 2) return;
        if (!isInsideLsImageStage(ev.target)) return;
        const item = getActiveImageObj();
        if (!item || !item.stageRef || !item.currentImageEntity) return;
        ev.preventDefault();
        ev.stopPropagation();
        const container = item.stageRef.container();
        panState = {
          item,
          container,
          prevCursor: container.style.cursor,
          startX: ev.clientX,
          startY: ev.clientY,
          origX: item.zoomingPositionX || 0,
          origY: item.zoomingPositionY || 0,
        };
        container.style.cursor = "grabbing";
      },
      true
    );

    window.addEventListener(
      "mousemove",
      (ev) => {
        if (!panState) return;
        ev.preventDefault();
        ev.stopPropagation();
        const dx = ev.clientX - panState.startX;
        const dy = ev.clientY - panState.startY;
        const item = panState.item;
        applyCanvasZoomAndPos(item, item.zoomScale || 1, panState.origX + dx, panState.origY + dy);
      },
      true
    );

    const endPan = () => {
      if (!panState) return;
      try {
        panState.container.style.cursor = panState.prevCursor || "";
      } catch (_e) {}
      const item = panState.item;
      panState = null;
      schedulePdfDetailTile(item);
    };

    window.addEventListener("mouseup", endPan, true);
    window.addEventListener("blur", endPan);

    document.addEventListener(
      "contextmenu",
      (ev) => {
        if (isInsideLsImageStage(ev.target) || panState) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      },
      true
    );

    document.getElementById("rt-zoom-crop").addEventListener("click", () => zoomCanvasToCrop(2.2));
    document.getElementById("rt-zoom-fit").addEventListener("click", resetCanvasZoom);
    document.getElementById("rt-zoom-in").addEventListener("click", () => {
      const item = getActiveImageObj();
      if (!item || !item.stageRef) return;
      const r = item.stageRef.container().getBoundingClientRect();
      zoomCanvasAt(item, 1.35, r.width / 2, r.height / 2);
    });
    document.getElementById("rt-zoom-out").addEventListener("click", () => {
      const item = getActiveImageObj();
      if (!item || !item.stageRef) return;
      const r = item.stageRef.container().getBoundingClientRect();
      zoomCanvasAt(item, 1 / 1.35, r.width / 2, r.height / 2);
    });
    document.getElementById("rt-zoom-reset").addEventListener("click", resetCanvasZoom);
  }

  // -------------------------------------------------------------------------
  // 2. Selected-Region Quick-Edit Bar & PlanPro-Inspector Sync
  // -------------------------------------------------------------------------
  let lastSelectedRegionKey = null;
  let dismissedSelectionKey = null;

  function getSelectedLsRegion() {
    try {
      const ann = window.Htx && window.Htx.annotationStore && window.Htx.annotationStore.selected;
      if (!ann || !ann.regionStore) return null;
      const sel = ann.regionStore.selection;
      const list = sel && sel.list;
      if (list && list.length > 0) return list[0];
      if (ann.highlightedNode && ann.highlightedNode.isRegion) return ann.highlightedNode;
    } catch (_e) {}
    return null;
  }

  function matchRegionToExample(region) {
    if (!region || !currentExample || !currentExample.row) return null;
    const rawId = String(region.cleanId || region.id || "");
    const cleanId = rawId.split("#")[0];
    const labels =
      (region.labeling && region.labeling.selectedLabels && region.labeling.selectedLabels.map((l) => l.value)) || [];
    if (labels[0] === "Trainingsausschnitt" || /^crop-\d+$/.test(cleanId)) {
      return { kind: "crop", region };
    }
    const target = currentExample.row.target;
    const task = target.task;

    if (task === "plan") {
      const mObj = /^obj-(\d+)$/.exec(cleanId);
      if (mObj) {
        const idx = parseInt(mObj[1], 10);
        if (target.objects && target.objects[idx]) return { kind: "obj", index: idx, data: target.objects[idx] };
      }
      const mAddon = /^addon-(\d+)$/.exec(cleanId);
      if (mAddon) {
        const idx = parseInt(mAddon[1], 10);
        if (target.signal_addons && target.signal_addons[idx]) {
          return { kind: "addon", index: idx, data: target.signal_addons[idx] };
        }
      }
    } else if (task === "table") {
      const mRow = /^row-(\d+)$/.exec(cleanId);
      if (mRow) {
        const idx = parseInt(mRow[1], 10);
        if (target.rows && target.rows[idx]) return { kind: "row", index: idx, data: target.rows[idx] };
      }
    }
    return { kind: "unsaved", region };
  }

  function focusInspectorItem(match, focusInput) {
    const body = document.getElementById("rt-insp-body");
    if (!body) return;
    body.querySelectorAll(".rt-insp-item.rt-selected-item").forEach((el) => el.classList.remove("rt-selected-item"));
    if (!match || match.kind === "unsaved" || match.kind === "crop") return;

    let selector = null;
    if (match.kind === "obj") selector = `.rt-insp-item[data-obj-idx="${match.index}"]`;
    else if (match.kind === "addon") selector = `.rt-insp-item[data-addon-idx="${match.index}"]`;
    else if (match.kind === "row") selector = `.rt-insp-item[data-trow-idx="${match.index}"]`;
    if (!selector) return;

    const card = body.querySelector(selector);
    if (!card) return;
    card.classList.add("rt-selected-item");
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    if (focusInput) {
      const inp = card.querySelector(".rt-obj-label, .rt-addon-type, .rt-trow-field");
      if (inp) {
        setTimeout(() => {
          inp.focus();
          if (typeof inp.select === "function") inp.select();
        }, 120);
      }
    }
  }

  function triggerLsSaveButton() {
    const selectors = [
      'button[aria-label="Update"]',
      'button[aria-label="Submit"]',
      ".lsf-controls button.lsf-submit-btn",
      'button[data-testid="submit-button"]',
    ];
    for (const sel of selectors) {
      const btn = document.querySelector(sel);
      if (btn && !btn.disabled) {
        btn.click();
        return true;
      }
    }
    const buttons = Array.from(document.querySelectorAll("button"));
    const fallback = buttons.find((b) => /^(Update|Submit|Aktualisieren|Speichern)$/i.test((b.textContent || "").trim()));
    if (fallback && !fallback.disabled) {
      fallback.click();
      return true;
    }
    return false;
  }

  function syncSelectedRegionHighlight(shouldFocusInput) {
    const bar = document.getElementById("rt-selection-bar");
    const infoEl = document.getElementById("rt-sel-info");
    const editBtn = document.getElementById("rt-sel-edit-btn");
    if (!bar || !infoEl || !editBtn) return;

    const region = getSelectedLsRegion();
    if (!region) {
      lastSelectedRegionKey = null;
      bar.classList.remove("visible");
      return;
    }
    const key = String(region.id || region.cleanId || "");
    const match = matchRegionToExample(region);
    if (key !== lastSelectedRegionKey) {
      lastSelectedRegionKey = key;
      dismissedSelectionKey = null;
      if (drawerOpen && match && match.kind !== "unsaved" && match.kind !== "crop") {
        focusInspectorItem(match, Boolean(shouldFocusInput));
      }
    }
    if (dismissedSelectionKey === key) {
      bar.classList.remove("visible");
      return;
    }

    const labels = (region.labeling && region.labeling.selectedLabels && region.labeling.selectedLabels.map((l) => l.value)) || [];
    const labelName = labels[0] || "Region";

    if (match && match.kind === "crop") {
      infoEl.innerHTML =
        `<strong>✂ Trainingsausschnitt</strong>` +
        `<span class="rt-sel-meta">Ecken/Kanten auf der Original-PDF ziehen &amp; Update/Submit klicken — beim Trainingsstart wird der Snippet automatisch geschnitten.</span>`;
      editBtn.textContent = "💾 Ausschnitt übernehmen";
      editBtn.dataset.mode = "crop";
    } else if (match && match.kind === "obj") {
      const o = match.data;
      const metaParts = [o.signal_system, o.signal_kind, o.mounting, o.type_label].filter(Boolean);
      infoEl.innerHTML =
        `<strong>🎯 #${match.index + 1} ${esc(labelName)}${o.label ? " · " + esc(o.label) : ""}</strong>` +
        (metaParts.length ? `<span class="rt-sel-meta">(${esc(metaParts.join(" · "))})</span>` : `<span class="rt-sel-meta">(Bezeichnung & PlanPro im Inspektor oder rechts im Panel)</span>`);
      editBtn.textContent = "✎ Bezeichnung & PlanPro bearbeiten";
      editBtn.dataset.mode = "saved";
    } else if (match && match.kind === "addon") {
      const a = match.data;
      infoEl.innerHTML =
        `<strong>🎯 Zusatz #${match.index + 1} · ${esc(a.addon_type || "Zusatzzeichen")}${a.inscription ? " (" + esc(a.inscription) + ")" : ""}</strong>` +
        `<span class="rt-sel-meta">Relation zu Signal mit Taste R oder im Inspektor</span>`;
      editBtn.textContent = "✎ Zusatzzeichen bearbeiten";
      editBtn.dataset.mode = "saved";
    } else if (match && match.kind === "row") {
      const r = match.data;
      infoEl.innerHTML = `<strong>🎯 Tabellenzeile ${esc(r.row || match.index + 1)}</strong><span class="rt-sel-meta">${esc(r.start_signal || "")} → ${esc(r.target_signal || "")}</span>`;
      editBtn.textContent = "✎ Tabellenfelder bearbeiten";
      editBtn.dataset.mode = "saved";
    } else {
      infoEl.innerHTML =
        `<strong>🆕 Neue Region (${esc(labelName)})</strong>` +
        `<span class="rt-sel-meta">Erst in Label Studio übernehmen (Update/Submit), danach sind alle PlanPro-Felder bearbeitbar.</span>`;
      editBtn.textContent = "💾 Übernehmen & im Inspektor bearbeiten";
      editBtn.dataset.mode = "unsaved";
    }
    bar.classList.add("visible");
  }

  function initRegionSelectionSync() {
    document.getElementById("rt-sel-dismiss").addEventListener("click", () => {
      dismissedSelectionKey = lastSelectedRegionKey;
      document.getElementById("rt-selection-bar").classList.remove("visible");
    });

    document.getElementById("rt-sel-edit-btn").addEventListener("click", async () => {
      const btn = document.getElementById("rt-sel-edit-btn");
      const mode = btn.dataset.mode;
      if (mode === "crop") {
        btn.disabled = true;
        btn.textContent = "Speichere…";
        triggerLsSaveButton();
        setTimeout(async () => {
          btn.disabled = false;
          btn.textContent = "💾 Ausschnitt übernehmen";
          await refreshCurrentTask(true);
          loadStudioState();
        }, 650);
        return;
      }
      const drawer = document.getElementById("rt-inspector-drawer");
      if (mode === "unsaved") {
        btn.disabled = true;
        btn.textContent = "Speichere…";
        triggerLsSaveButton();
        setTimeout(async () => {
          btn.disabled = false;
          drawerOpen = true;
          drawer.classList.add("open");
          await refreshCurrentTask(true);
          const objs = (currentExample && currentExample.row && currentExample.row.target && currentExample.row.target.objects) || [];
          if (objs.length) {
            focusInspectorItem({ kind: "obj", index: objs.length - 1 }, true);
          }
          syncSelectedRegionHighlight(false);
        }, 700);
        return;
      }
      const region = getSelectedLsRegion();
      drawerOpen = true;
      drawer.classList.add("open");
      await refreshCurrentTask(true);
      const match = matchRegionToExample(region);
      focusInspectorItem(match, true);
    });
  }

  function init() {
    initExternalLstLinkGuard();
    mountShell();
    initCanvasNavigation();
    initRegionSelectionSync();
    loadStudioState();
    refreshCurrentTask(false);

    // Watch SPA URL navigation, image load, auto-zoom to Trainingsausschnitt & region selection
    let lastHref = window.location.href;
    let lastTid = getEffectiveTaskId();
    setInterval(() => {
      const nowTid = getEffectiveTaskId();
      if (window.location.href !== lastHref || nowTid !== lastTid) {
        lastHref = window.location.href;
        lastTid = nowTid;
        updateTopbarLinks();
        refreshCurrentTask(true);
      }
      updateTaskTopbarControls();
      maybeAutoZoomToCrop();
      syncSelectedRegionHighlight(false);
    }, 280);

    setInterval(loadStudioState, 8000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
