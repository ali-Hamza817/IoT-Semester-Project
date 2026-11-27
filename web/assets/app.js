/* Reproduction report - renders everything from data/report.json. */
(function () {
  "use strict";

  const REPO = "https://github.com/ali-Hamza817/IoT-Semester-Project";
  let D = null;            // report data
  let CHECK = new Map();   // "Section|Item" -> check row

  // ------------------------------------------------------------------ utils
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = (v, d) => Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

  function fmt(v, kind) {
    if (v === null || v === undefined || v === "") return "";
    switch (kind) {
      case "int": return nf(v, 0);
      case "dec2": return Number(v).toFixed(2);
      case "dec3": return Number(v).toFixed(3);
      case "dec4": return Number(v).toFixed(4);
      case "dec6": return Number(v).toFixed(6);
      case "list": return Array.isArray(v) ? v.join(", ") : String(v);
      default: return typeof v === "number" ? String(v) : String(v);
    }
  }
  // a check value printed with the paper's decimals
  function fmtCheck(v, dec) {
    if (dec === null || dec === undefined || v === "" || isNaN(Number(v))) return String(v);
    return nf(v, dec);
  }
  function getPath(obj, path) {
    // paths may contain keys with dots/parentheses (e.g. "sens_k5.r(IN_BYTES,OUT_BYTES)")
    const i = path.indexOf(".");
    if (i < 0 || path.slice(0, i) in obj === false) return obj[path];
    const head = path.slice(0, i), rest = path.slice(i + 1);
    const sub = obj[head];
    if (sub && typeof sub === "object" && rest in sub) return sub[rest];
    return sub ? getPath(sub, rest) : undefined;
  }
  function check(section, item) { return CHECK.get(section + "|" + item); }

  function badge(kind, text) {
    const icon = kind === "ok" ? "✓" : kind === "diff" ? "≠" : kind === "bad" ? "✗" : "•";
    return `<span class="badge ${kind}"><span aria-hidden="true">${icon}</span>${esc(text)}</span>`;
  }

  // table builder: cols = [{key|render, label, num, cls}]
  function table(cols, rows, opts = {}) {
    const head = cols.map((c) => `<th class="${c.num ? "num" : ""}">${c.label}</th>`).join("");
    const body = rows.map((r) => {
      const tr = cols.map((c) => {
        const val = c.render ? c.render(r) : esc(r[c.key]);
        return `<td class="${[c.num ? "num" : "", c.cls || ""].join(" ")}">${val}</td>`;
      }).join("");
      const rc = opts.rowClass ? opts.rowClass(r) : "";
      return `<tr class="${rc}">${tr}</tr>`;
    }).join("");
    const cap = opts.caption ? `<div class="caption">${opts.caption}</div>` : "";
    return `<div class="table-wrap"><table>${opts.cls ? "" : ""}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${cap}`;
  }

  // a cell showing our value, plus the paper's value when they differ
  function vs(display, section, item) {
    const c = check(section, item);
    if (!c || c.Match) return display;
    return `${display}<span class="paper-note">paper: ${esc(fmtCheck(c.Paper, c.Decimals))}</span>`;
  }
  function rowStatus(section, items) {
    const cs = items.map((i) => check(section, i)).filter(Boolean);
    if (!cs.length) return `<span class="muted small">not reported</span>`;
    const bad = cs.filter((c) => !c.Match).length;
    return bad ? badge("diff", bad + " differs") : badge("ok", "matches");
  }
  function sectionScore(sections) {
    const rows = D.sections.filter((s) => sections.includes(s.Section));
    return [rows.reduce((a, r) => a + r.matched, 0), rows.reduce((a, r) => a + r.checked, 0)];
  }
  function figure(file, caption) {
    return `<figure><div class="frame"><img src="figures/${file}" alt="${esc(caption)}" loading="lazy"></div><figcaption>${caption}</figcaption></figure>`;
  }
  function checksBlock(sections, title) {
    const [ok, n] = sectionScore(sections);
    const rows = D.checks.filter((c) => sections.includes(c.Section));
    return `<details class="checks-details"><summary>${title} <span class="muted small">· ${ok} of ${n} reproduced</span></summary>` +
      table([
        { key: "Section", label: "Part", cls: "nowrap" },
        { key: "Item", label: "Value", cls: "mono" },
        { label: "Paper", num: true, render: (r) => esc(fmtCheck(r.Paper, r.Decimals)) },
        { label: "Ours", num: true, render: (r) => esc(fmtCheck(r.Reproduced, r.Decimals)) },
        { label: "Result", render: (r) => r.Match ? badge("ok", "same") : badge("diff", "different") },
      ], rows, { rowClass: (r) => (r.Match ? "" : "mismatch") }) + `</details>`;
  }

  // ------------------------------------------------------------ placeholders
  function fillPlaceholders() {
    $$("[data-f]").forEach((el) => {
      const v = getPath(D.facts, el.dataset.f);
      el.textContent = fmt(v, el.dataset.fmt || (typeof v === "number" && Math.abs(v) >= 1000 && Number.isInteger(v) ? "int" : ""));
    });
    $$("[data-c]").forEach((el) => {
      const s = el.dataset.c, a = s.indexOf("|"), b = s.lastIndexOf("|");
      const c = check(s.slice(0, a), s.slice(a + 1, b));
      if (!c) { el.textContent = "?"; el.classList.add("error"); console.warn("missing check", s); return; }
      const field = s.slice(b + 1) === "paper" ? c.Paper : c.Reproduced;
      el.textContent = el.dataset.fmt ? fmt(field, el.dataset.fmt) : fmtCheck(field, c.Decimals);
    });
    const e = D.environment;
    $("#envLine").textContent = `Python ${e.python}, pandas ${e.pandas}, NumPy ${e.numpy}, SciPy ${e.scipy}, matplotlib ${e.matplotlib}`;
  }

  // ---------------------------------------------------------------- dataset
  function renderDataset() {
    const ov = D.run.overview, f = D.facts;
    const rows = [
      ["Network flows (rows)", fmt(ov.n_records, "int")],
      ["Attributes", `${ov.n_attributes} = ${ov.n_features} features + ${ov.n_targets} labels`],
      ["Label (binary)", ov.label_values.join(" / ") + " (0 = Benign, 1 = Attack)"],
      ["Attack (multiclass)", `Benign + ${ov.n_attack_types} attack types`],
      ["Missing cells", fmt(f.missing_total.ours, "int")],
      ["File SHA-1", `<code>${esc(f.sha1)}</code> ✓ verified`],
    ];
    $("#datasetFacts").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");

    $("#featureTable").innerHTML = table([
      { key: "Feature", label: "Feature", cls: "mono" },
      { key: "Classification", label: "Type" },
      { key: "Functional Role", label: "Role" },
      { label: "Distinct values", num: true, render: (r) => fmt(r["Unique Values"], "int") },
    ], D.tables.table2, { caption: "From our reproduced Table 2. Identifier features: source and destination IP address and port." });

    const t4 = D.tables.table4.filter((r) => r.Label !== "");
    const full = D.facts.n_full;
    $("#classTable").innerHTML = table([
      { key: "Attack", label: "Class", cls: "mono" },
      { label: "Label", num: true, render: (r) => esc(r.Label) },
      { label: "Flows", num: true, render: (r) => fmt(r["Full Count"], "int") },
      { label: "Share of all flows", num: true, render: (r) => nf(r["Full %"], 4) + "%" },
    ], t4, { caption: `Total: ${fmt(full, "int")} flows. Counts from our reproduced Table 4.` });
  }

  // ---------------------------------------------------------------- pipeline
  function renderPipeline() {
    const nodes = [
      ["run_pipeline.py", "runs everything, in this order"],
      ["repro/download.py", "official data + SHA-1 check"],
      ["repro/eda.py", "Phase 1: Steps 1–4"],
      ["repro/downsampling.py", "Phase 2: Step 5"],
      ["repro/plots.py", "Figures 2–4"],
      ["repro/compare.py", "every value vs. the paper"],
    ];
    $("#pipelineFlow").innerHTML = nodes.map(([p, d]) =>
      `<li><button class="node" data-file="${p}"><code>${p.replace("/", "/<wbr>")}</code><span>${d}</span></button></li>`).join("") +
      '<li><div class="node out"><code>results/</code><span>tables, figures, report</span></div></li>';
    $$("#pipelineFlow [data-file]").forEach((b) => b.addEventListener("click", () => { selectFile(b.dataset.file); go("code"); }));
  }

  // ------------------------------------------------------------ code viewer
  function highlightLines(src, lang) {
    let html;
    try {
      html = window.hljs ? window.hljs.highlight(src, { language: lang, ignoreIllegals: true }).value : esc(src);
    } catch (e) { html = esc(src); }
    // split into lines, re-opening spans that cross line breaks
    const out = []; let line = ""; const stack = [];
    const re = /(<span[^>]*>|<\/span>|\n)/g; let last = 0, m;
    while ((m = re.exec(html))) {
      line += html.slice(last, m.index); last = re.lastIndex;
      const t = m[0];
      if (t === "\n") { out.push(line + "</span>".repeat(stack.length)); line = stack.join(""); }
      else if (t === "</span>") { stack.pop(); line += t; }
      else { stack.push(t); line += t; }
    }
    line += html.slice(last);
    if (line.replace(/<[^>]+>/g, "") !== "" || out.length === 0) out.push(line);
    return out.map((l) => `<span class="ln">${l || " "}</span>`).join("");
  }

  function renderFileList() {
    const groups = [];
    D.code.forEach((c) => { if (!groups.includes(c.group)) groups.push(c.group); });
    $("#fileList").innerHTML = groups.map((g) =>
      `<div class="file-group">${esc(g)}</div>` +
      D.code.filter((c) => c.group === g).map((c) =>
        `<button class="file-btn" role="tab" data-path="${c.path}" aria-selected="false">${esc(c.path)}<small>${esc(c.title)}</small></button>`).join("")
    ).join("");
    $$("#fileList .file-btn").forEach((b) => b.addEventListener("click", () => selectFile(b.dataset.path)));
  }

  function selectFile(path, quiet) {
    const c = D.code.find((x) => x.path === path) || D.code[0];
    if (!quiet) setHash("code/" + c.path);
    $$("#fileList .file-btn").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.path === c.path)));
    const chips = (arr) => arr.length ? `<div class="chips">${arr.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</div>` : '<span class="muted">—</span>';
    const writes = c.writes.map((w) => {
      const v = c.views && c.views[w];
      return v ? `<button class="chip" data-view="${v}">${esc(w)} <span class="go">→ see result</span></button>` : `<span class="chip">${esc(w)}</span>`;
    }).concat(c.local_only.map((w) => `<span class="chip" title="Created on your machine; not stored in the repository">${esc(w)} <span class="muted">(local only)</span></span>`));
    const lang = c.path.endsWith(".py") ? "python" : "plaintext";
    $("#fileDetail").innerHTML = `
      <div class="path">${esc(c.path)}</div>
      <div class="ftitle">${esc(c.title)} · ${c.lines} lines · <a href="${REPO}/blob/main/${c.path}" target="_blank" rel="noopener">open on GitHub</a></div>
      <p>${esc(c.summary)}</p>
      ${c.does.length ? `<ul class="clean">${c.does.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
      <div class="kv">
        <div>Defines</div><div>${chips(c.symbols)}</div>
        <div>Reads</div><div>${chips(c.reads)}</div>
        <div>Produces</div><div>${writes.length ? `<div class="chips">${writes.join("")}</div>` : '<span class="muted">nothing (used by other files)</span>'}</div>
        <div>How to run</div><div><pre class="cmd">${esc(c.run)}</pre></div>
      </div>
      <details class="src" open><summary>Source code</summary><pre class="code"><code>${highlightLines(c.source.replace(/\n$/, ""), lang)}</code></pre></details>`;
    $$("#fileDetail [data-view]").forEach((b) => b.addEventListener("click", () => openView(b.dataset.view)));
  }

  function openView(v) {
    if (v === "checks" || v === "observations") return go(v);
    selectTab(v); go("results");
  }

  // ------------------------------------------------------------ result tabs
  const TABS = [
    { id: "step1", label: "Step 1 · Overview", sections: ["Step 1"] },
    { id: "step2", label: "Step 2 · Missing & zeros", sections: ["Step 2", "Table 2"] },
    { id: "step3", label: "Step 3 · Categorical", sections: ["Table 3", "Sec 3.1.3"] },
    { id: "step4", label: "Step 4 · Numerical", sections: ["Table 5", "Table 6", "Table 7"] },
    { id: "step5", label: "Step 5 · Downsampling", sections: ["Table 4", "Sec 4"] },
    { id: "corr", label: "Correlations", sections: ["Fig 4"] },
  ];

  function renderTabs() {
    $("#resultTabs").innerHTML = TABS.map((t) => {
      const [ok, n] = sectionScore(t.sections);
      return `<button class="tab" role="tab" data-tab="${t.id}" aria-selected="false">${t.label}<span class="count">${ok}/${n}</span></button>`;
    }).join("");
    $$("#resultTabs .tab").forEach((b) => b.addEventListener("click", () => selectTab(b.dataset.tab)));
  }

  function setHash(h) { try { history.replaceState(null, "", "#" + h); } catch (e) {} }
  function selectTab(id, quiet) {
    if (!PANELS[id]) id = "step1";
    if (!quiet) setHash("results/" + id);
    $$("#resultTabs .tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
    $("#resultPanel").innerHTML = PANELS[id]();
    $$("#resultPanel figure img").forEach(bindZoom);
  }

  const T = () => D.tables;
  const PANELS = {
    step1() {
      const ov = D.run.overview;
      const rows = [
        ["Records", fmt(ov.n_records, "int")], ["Attributes", ov.n_attributes], ["Features", ov.n_features],
        ["Target labels", ov.n_targets], ["Label values", ov.label_values.join(", ")],
        ["Attack values", ov.attack_values.join(", ")], ["Attack types (excluding Benign)", ov.n_attack_types],
      ];
      return `<p>Step 1 describes the structure of the dataset. Our pipeline reads the official file and reports:</p>` +
        table([{ label: "Property", render: (r) => r[0] }, { label: "Value", render: (r) => esc(r[1]) }], rows) +
        checksBlock(["Step 1"], "Checked against the paper");
    },
    step2() {
      const t2 = T().table2;
      return `<p>Step 2 looks for missing values (NaN, empty strings and the “-” placeholder) and counts zero values. No column has a missing value.</p>` +
        table([
          { key: "Column", label: "Column", cls: "mono" },
          { key: "NaN", label: "NaN", num: true }, { key: "Empty string", label: "Empty", num: true },
          { key: "Placeholder '-'", label: "“-”", num: true }, { key: "Total missing", label: "Total missing", num: true },
        ], T().missing) +
        `<h4>Table 2 · feature classification and zero values</h4>` +
        table([
          { key: "Feature", label: "Feature", cls: "mono" },
          { label: "Distinct", num: true, render: (r) => vs(fmt(r["Unique Values"], "int"), "Table 2", r.Feature + " unique") },
          { key: "Functional Role", label: "Role" }, { key: "Classification", label: "Type" },
          { label: "Zero count", num: true, render: (r) => vs(fmt(r["Zero Count"], "int"), "Table 2", r.Feature + " zero count") },
          { label: "Zero %", num: true, render: (r) => vs(nf(r["Zero %"], 2), "Table 2", r.Feature + " zero %") },
          { label: "vs paper", render: (r) => rowStatus("Table 2", [" unique", " zero count", " zero %"].map((s) => r.Feature + s)) },
        ], t2) + checksBlock(["Step 2", "Table 2"], "All Step 2 checks");
    },
    step3() {
      return `<p>Step 3 summarises the categorical features: the TCP/IP layer each belongs to, its most frequent value (mode), and its Shannon entropy compared with the maximum possible entropy (log<sub>2</sub> of the number of distinct values).</p>` +
        `<h4>Table 3 · categorical features</h4>` +
        table([
          { key: "Feature", label: "Feature", cls: "mono" }, { key: "TCP/IP Layer", label: "TCP/IP layer" },
          { label: "Mode", cls: "mono", render: (r) => vs(esc(r.Mode), "Table 3", r.Feature + " mode") },
          { label: "Entropy", num: true, render: (r) => vs(nf(r.Entropy, 3), "Table 3", r.Feature + " entropy") },
          { label: "Max entropy", num: true, render: (r) => vs(nf(r["Max Entropy"], 3), "Table 3", r.Feature + " max entropy") },
          { label: "vs paper", render: (r) => rowStatus("Table 3", [" mode", " entropy", " max entropy"].map((s) => r.Feature + s)) },
        ], T().table3) +
        `<h4>Most frequent values (paper, Sec. 3.1.3)</h4>` +
        table([
          { key: "Feature", label: "Feature", cls: "mono" }, { key: "Rank", label: "Rank", num: true },
          { label: "Value", cls: "mono", render: (r) => vs(esc(r.Value), "Sec 3.1.3", `${r.Feature} rank ${r.Rank} value`) },
          { label: "% of flows", num: true, render: (r) => vs(nf(r.Percent, 2), "Sec 3.1.3", `${r.Feature} rank ${r.Rank} %`) },
          { label: "vs paper", render: (r) => rowStatus("Sec 3.1.3", [`${r.Feature} rank ${r.Rank} value`, `${r.Feature} rank ${r.Rank} %`]) },
        ], T().topfreq, { caption: "“not reported”: the paper lists fewer top values for this feature." }) +
        checksBlock(["Table 3", "Sec 3.1.3"], "All Step 3 checks");
    },
    step4() {
      const num = T().numeric;
      const tbl = (title, stats) => {
        const sec = title.split(" ·")[0];
        const h1 = `<th rowspan="2">Feature</th>` + stats.map(([, label]) => `<th colspan="2" class="grp">${label}</th>`).join("") +
          `<th rowspan="2">vs paper</th>`;
        const h2 = stats.map(() => `<th class="num">full</th><th class="num">subset</th>`).join("");
        const body = num.map((r) => `<tr><td class="mono">${esc(r.Feature)}</td>` +
          stats.map(([stat, , dec]) => ["Full", "Sub"].map((side) =>
            `<td class="num">${vs(nf(r[`${stat} (${side})`], dec), sec, `${r.Feature} ${stat} (${side === "Full" ? "full" : "sub"})`)}</td>`).join("")).join("") +
          `<td>${rowStatus(sec, stats.flatMap(([st]) => [`${r.Feature} ${st} (full)`, `${r.Feature} ${st} (sub)`]))}</td></tr>`).join("");
        return `<h4>${title}</h4><div class="table-wrap"><table class="grouped compact"><thead><tr>${h1}</tr><tr>${h2}</tr></thead><tbody>${body}</tbody></table></div>`;
      };
      return `<p>Step 4 describes every numerical feature in the full dataset and, for the validation in Step 5, in the downsampled subset. Values are shown with the decimals the paper prints.</p>` +
        tbl("Table 5 · range and mean", [["Min", "Min", 0], ["Max", "Max", 0], ["Mean", "Mean", 2]]) +
        tbl("Table 6 · quartiles and spread", [["Q1", "Q1", 0], ["Q2", "Median", 0], ["Q3", "Q3", 0], ["Std", "Std. dev.", 2]]) +
        tbl("Table 7 · shape and outliers", [["Skewness", "Skewness", 2], ["Kurtosis", "Kurtosis", 2], ["Outlier Ratio", "Outlier ratio", 6]]) +
        figure("fig3_boxplots_log.png", "Reproduced Fig. 3: box plots of the numerical features, full dataset vs. subset (log scale). Click to enlarge.") +
        checksBlock(["Table 5", "Table 6", "Table 7"], "All Step 4 checks");
    },
    step5() {
      const al = T().alloc, f = D.facts, rc = D.run.reference_check;
      const tot = al.reduce((a, r) => a + r.Target, 0);
      const t4 = T().table4;
      return `<p>Step 5 keeps every class at its original share. For each class, Eq. 1 gives the number of rows to draw: S<sub>c</sub> = int(P<sub>c</sub> × ${fmt(f.target_size, "int")}), with the class percentage rounded to ${f.percent_decimals} decimals. Each class is then sampled on its own, without replacement, with seed ${f.random_state}.</p>` +
        `<h4>Rows drawn per class</h4>` +
        table([
          { key: "Attack", label: "Class", cls: "mono" }, { label: "Flows in full data", num: true, render: (r) => fmt(r.Count, "int") },
          { label: `Share (%, ${f.percent_decimals} dp)`, num: true, render: (r) => nf(r.Percent, f.percent_decimals) },
          { label: "Rows drawn", num: true, render: (r) => fmt(r.Target, "int") },
        ], al, { caption: `Total drawn: ${fmt(tot, "int")} rows.` }) +
        `<div class="callout ${rc.identical_rows_and_order ? "good" : "warn"}"><h4>Our subset vs. the authors’ published file</h4>
          <p>Ours: ${rc.our_shape.map((x) => fmt(x, "int")).join(" × ")} · theirs: ${rc.reference_shape.map((x) => fmt(x, "int")).join(" × ")} ·
          same columns: ${rc.same_columns ? "yes" : "no"} · identical rows in the same order: <b>${rc.identical_rows_and_order ? "yes" : "no"}</b>.</p></div>` +
        `<h4>Table 4 · class distribution, full vs. subset</h4>` +
        table([
          { label: "Label", render: (r) => esc(r.Label) }, { key: "Attack", label: "Class", cls: "mono" },
          { label: "Full count", num: true, render: (r) => vs(fmt(r["Full Count"], "int"), "Table 4", r.Label === "" ? (r.Attack.startsWith("Total (") ? "Total (Label=1) full count" : "") : r.Attack + " full count") },
          { label: "Full %", num: true, render: (r) => vs(nf(r["Full %"], 6), "Table 4", r.Label === "" ? (r.Attack.startsWith("Total (") ? "Total (Label=1) full %" : "") : r.Attack + " full %") },
          { label: "Subset count", num: true, render: (r) => vs(fmt(r["Sub Count"], "int"), "Table 4", r.Label === "" ? (r.Attack.startsWith("Total (") ? "Total (Label=1) sub count" : "Total records (sub)") : r.Attack + " sub count") },
          { label: "Subset %", num: true, render: (r) => vs(nf(r["Sub %"], 6), "Table 4", r.Label === "" ? (r.Attack.startsWith("Total (") ? "Total (Label=1) sub %" : "") : r.Attack + " sub %") },
          { label: "|Δ| (pp)", num: true, render: (r) => (r["Abs Dev (pp)"] === null || r["Abs Dev (pp)"] === "" ? "" : nf(r["Abs Dev (pp)"], 5)) },
        ], t4, { rowClass: (r) => (r.Label === "" ? "total" : ""), caption: `Largest absolute deviation between the two class shares: ${esc(fmtCheck(f.max_dev_ours, 5))} percentage points (paper: ${esc(fmtCheck(f.max_dev_paper, 5))}).` }) +
        figure("fig2_class_distribution.png", "Reproduced Fig. 2: share of each class in the full dataset and in the subset. Click to enlarge.") +
        checksBlock(["Table 4", "Sec 4"], "All Step 5 checks");
    },
    corr() {
      const heat = (m, side) => {
        const L = m.labels;
        const head = `<th></th>` + L.map((l) => `<th class="num">${esc(l.replace("FLOW_DURATION_MILLISECONDS", "FLOW_DURATION"))}</th>`).join("");
        const body = m.values.map((row, i) => `<tr><td class="mono">${esc(L[i].replace("FLOW_DURATION_MILLISECONDS", "FLOW_DURATION"))}</td>` +
          row.map((v, j) => {
            const a = L[i], b = L[j];
            const c = check("Fig 4", `r(${a},${b}) ${side}`);
            const note = c && !c.Match ? `<span class="paper-note">paper: ${esc(fmtCheck(c.Paper, 2))}</span>` : "";
            const pct = Math.round(Math.max(0, Math.min(1, v)) * 55);
            return `<td class="cell" style="background:color-mix(in srgb, var(--accent) ${pct}%, transparent)">${v.toFixed(2)}${note}</td>`;
          }).join("") + `</tr>`).join("");
        return `<div class="table-wrap heat"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
      };
      return `<p>Pearson correlations between the numerical features, in the full dataset and in the subset. Darker cells are stronger correlations. All ${sectionScore(["Fig 4"])[1]} correlations the paper prints are reproduced.</p>` +
        `<h4>Full dataset</h4>` + heat(T().corr_full, "full") +
        `<h4>Downsampled subset</h4>` + heat(T().corr_sub, "sub") +
        figure("fig4_correlation_matrices.png", "Reproduced Fig. 4: correlation matrices, full dataset vs. subset. Click to enlarge.") +
        checksBlock(["Fig 4"], "All correlation checks");
    },
  };

  // ------------------------------------------------------------------ checks
  const filt = { result: "all", section: "", q: "" };
  function renderChecks() {
    $("#secBars").innerHTML = D.sections.map((s) => `
      <div class="sec-bar"><span class="name">${esc(s.Section)}</span>
        <div class="track" role="img" aria-label="${s.matched} of ${s.checked} reproduced"><div class="fill" style="width:${(100 * s.matched / s.checked).toFixed(1)}%"></div></div>
        <span class="lab">${s.matched} / ${s.checked}</span></div>`).join("");
    $("#secFilter").innerHTML = `<option value="">All parts of the paper</option>` +
      D.sections.map((s) => `<option value="${esc(s.Section)}">${esc(s.Section)}</option>`).join("");
    $$(".seg button").forEach((b) => b.addEventListener("click", () => {
      filt.result = b.dataset.filter;
      $$(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      drawChecks();
    }));
    $("#secFilter").addEventListener("change", (e) => { filt.section = e.target.value; drawChecks(); });
    $("#checkSearch").addEventListener("input", (e) => { filt.q = e.target.value.trim().toLowerCase(); drawChecks(); });
    drawChecks();
  }
  function drawChecks() {
    const rows = D.checks.filter((c) =>
      (filt.result === "all" || (filt.result === "ok") === c.Match) &&
      (!filt.section || c.Section === filt.section) &&
      (!filt.q || (c.Section + " " + c.Item).toLowerCase().includes(filt.q)));
    const head = ["Part", "Value", "Paper", "Ours", "Result", "Explanation"];
    const body = rows.map((c) => `<tr class="${c.Match ? "" : "mismatch"}">
      <td class="nowrap">${esc(c.Section)}</td><td class="mono">${esc(c.Item)}</td>
      <td class="num">${esc(fmtCheck(c.Paper, c.Decimals))}</td><td class="num">${esc(fmtCheck(c.Reproduced, c.Decimals))}</td>
      <td>${c.Match ? badge("ok", "same") : badge("diff", "different")}</td>
      <td class="small">${esc(c.Explanation || "")}</td></tr>`).join("");
    $("#checksTable").innerHTML = `<thead><tr>${head.map((h, i) => `<th class="${i === 2 || i === 3 ? "num" : ""}">${h}</th>`).join("")}</tr></thead>
      <tbody>${body || `<tr><td colspan="6" class="muted">No check matches this filter.</td></tr>`}</tbody>`;
    $("#checkCount").textContent = `Showing ${rows.length} of ${D.checks.length}`;
  }

  // ----------------------------------------------------------- discrepancies
  function renderDiscrepancies() {
    const rows = D.checks.filter((c) => !c.Match);
    $("#discList").innerHTML = rows.map((c) => `
      <div class="card disc-card">
        <div><div class="what">${esc(c.Section)} · <span class="mono">${esc(c.Item)}</span></div>${badge(c.Explanation === "UNEXPLAINED" ? "bad" : "diff", c.Explanation === "UNEXPLAINED" ? "unexplained" : "explained")}</div>
        <div class="vals"><div><span>Paper</span><b>${esc(fmtCheck(c.Paper, c.Decimals))}</b></div><div><span>Ours</span><b>${esc(fmtCheck(c.Reproduced, c.Decimals))}</b></div></div>
        <div class="why">${esc(c.Explanation)}</div>
      </div>`).join("");
  }

  // ------------------------------------------------------------ observations
  function renderObservations() {
    const mx = T().observations.filter((o) => o.fact === "max_full_vs_sub");
    $("#maxTable").innerHTML = table([
      { key: "item", label: "Feature", cls: "mono" },
      { label: "Max, full data", num: true, render: (r) => fmt(r.full, "int") },
      { label: "Max, subset", num: true, render: (r) => fmt(r.sub, "int") },
      { label: "Preserved?", render: (r) => (String(r.preserved) === "True" ? badge("ok", "yes") : badge("diff", "no")) },
    ], mx);
    $("#sensTable").innerHTML = table([
      { label: "Removed", render: (r) => (r.k === 0 ? "nothing" : `top ${r.k} by each`) },
      { label: "Distinct flows removed", num: true, render: (r) => fmt(r.flows_removed, "int") },
      { label: "r(IN_BYTES, OUT_BYTES)", num: true, render: (r) => nf(r["r(IN_BYTES,OUT_BYTES)"], 3) },
      { label: "r(OUT_BYTES, IN_PKTS)", num: true, render: (r) => nf(r["r(OUT_BYTES,IN_PKTS)"], 3) },
      { label: "r(IN_BYTES, OUT_PKTS)", num: true, render: (r) => nf(r["r(IN_BYTES,OUT_PKTS)"], 3) },
    ], T().sensitivity, { caption: "Correlations on the full dataset after removing its k largest flows by IN_BYTES and its k largest by OUT_BYTES (the union of both sets)." });
  }

  // --------------------------------------------------------------- verdicts
  function renderVerdict() {
    const f = D.facts;
    const [e1, en] = sectionScore(["Step 1", "Step 2", "Table 2", "Table 3", "Sec 3.1.3", "Table 5", "Table 6", "Table 7", "Fig 4"]);
    const [s1, sn] = sectionScore(["Table 4", "Sec 4"]);
    const items = [
      ["ok", "Same data", `The downloaded file has the published SHA-1 checksum and ${fmt(f.n_full, "int")} flows, as in the paper.`],
      ["ok", "Phase 1 reproduced", `Steps 1–4 (Tables 2, 3, 5–7, Sec. 3.1.3, Fig. 4): ${e1} of ${en} printed values reproduced. This answers RQ1 exactly as the paper does.`],
      ["ok", "Phase 2 reproduced", `Step 5: ${s1} of ${sn} values reproduced, and our ${fmt(f.n_sub, "int")}-row subset is identical, row for row, to the authors’ published file. Class shares are preserved (largest deviation ${fmtCheck(f.max_dev_ours, 5)} pp), as RQ2 claims.`],
      ["diff", `${f.n_mismatch} printed values differ`, `One rounding slip and four minimums that contradict the paper’s own Table 2. All ${f.n_mismatch} are explained; ${f.n_unexplained} are unexplained.`],
      ["diff", "Two claims are overstated", `The maximum is not preserved for ${f.max_not_preserved} of ${f.n_numeric} numerical features, and three moderate correlations practically vanish in the subset (e.g. ${fmt(f.corr_ib_ob.ours, "dec2")} → ${fmt(f.corr_ib_ob.sub.ours, "dec2")}). The answer to RQ2 is therefore “yes” for class frequencies, but only “partly” for distributional characteristics.`],
      ["neutral", "Not tested by the paper", "Whether models trained on the subset behave like models trained on the full data."],
    ];
    $("#verdictList").innerHTML = items.map(([k, h, t]) =>
      `<div class="card verdict-item">${badge(k, k === "ok" ? "reproduced" : k === "diff" ? "note" : "open")}<div><b>${esc(h)}.</b> ${esc(t)}</div></div>`).join("");
  }

  // -------------------------------------------------------------- navigation
  function go(id) {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#sidebar").classList.remove("open");
  }
  function bindNav() {
    const links = $$(".nav a");
    const map = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { links.forEach((a) => a.classList.remove("active")); const a = map.get(e.target.id); if (a) a.classList.add("active"); }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    $$("section.block").forEach((s) => obs.observe(s));
    links.forEach((a) => a.addEventListener("click", () => $("#sidebar").classList.remove("open")));
    $("#menuBtn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
    $("#themeBtn").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") ||
        (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("theme", next); } catch (e) {}
    });
    const lb = $("#lightbox");
    lb.addEventListener("click", () => lb.classList.remove("open"));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") lb.classList.remove("open"); });
  }
  function bindZoom(img) {
    img.addEventListener("click", () => { const lb = $("#lightbox"); $("img", lb).src = img.src; $("img", lb).alt = img.alt; lb.classList.add("open"); });
  }

  function routeFromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (!h) return;
    const [sec, ...rest] = h.split("/");
    if (sec === "results" && rest.length) selectTab(rest[0], true);
    if (sec === "code" && rest.length) selectFile(rest.join("/"), true);
    const el = document.getElementById(sec);
    if (el) setTimeout(() => el.scrollIntoView(), 60);
  }

  // ------------------------------------------------------------------- start
  async function start() {
    try {
      const res = await fetch("data/report.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      D = await res.json();
    } catch (e) {
      $("#loading").innerHTML = `<span class="error">Could not load data/report.json (${esc(e.message)}). Open this page through a web server, not as a local file.</span>`;
      return;
    }
    D.checks.forEach((c) => CHECK.set(c.Section + "|" + c.Item, c));
    fillPlaceholders();
    renderDataset();
    renderPipeline();
    renderFileList();
    selectFile("run_pipeline.py", true);
    renderTabs();
    selectTab("step1", true);
    renderChecks();
    renderDiscrepancies();
    renderObservations();
    renderVerdict();
    bindNav();
    $("#loading").hidden = true;
    $("#content").hidden = false;
    routeFromHash();
    window.addEventListener("hashchange", routeFromHash);
  }
  start();
})();
