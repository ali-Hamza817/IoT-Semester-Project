"""Build the data file behind the reproduction-report website (web/).

    python tools/build_web_data.py

Every number the website shows comes from this file, and this file is built
only from what the pipeline wrote to results/ (plus the source code itself).
Nothing numeric is typed in by hand. Run it after run_pipeline.py and
observations.py.

It also checks that every function and output file named in the code-file
descriptions below really exists, so the descriptions cannot drift from the
code.
"""
from __future__ import annotations

import json
import platform
import re
import shutil
import sys
from importlib import metadata
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from repro import config as C  # noqa: E402

RES = ROOT / "results"
TAB = RES / "tables"
WEB = ROOT / "web"
OUT = WEB / "data" / "report.json"

# --------------------------------------------------------------------------- #
# Descriptions of the code files (prose only; verified against the code below)
# --------------------------------------------------------------------------- #
CODE = [
    {
        "path": "run_pipeline.py", "group": "Entry points", "title": "Pipeline driver",
        "summary": "Runs the paper's five-step framework from start to finish, saves every table and "
                   "figure, and checks each reproduced number against the value printed in the paper.",
        "does": [
            "Downloads NF-ToN-IoT V1 and the authors' published subset, or reuses local copies (--no-download).",
            "Phase 1 (Steps 1-4): calls repro/eda.py for the overview, missing and zero values, categorical "
            "and numerical summaries, and correlations.",
            "Phase 2 (Step 5): calls repro/downsampling.py to build the proportional stratified subset and saves it.",
            "Compares our subset with the authors' published CSV row by row.",
            "Saves all result tables (CSV) and draws Figures 2-4 through repro/plots.py.",
            "Runs every paper-vs-reproduced check (repro/compare.py) and writes the Markdown reproduction report.",
        ],
        "symbols": ["main", "md_table"],
        "reads": ["data/raw/extracted/<bag>/data/NF-ToN-IoT.csv",
                  "data/reference_downsampled_ubu/Martinez-Downsampled_NF-ToN-IoT_V1_Dataset_2026.csv"],
        "writes": ["results/tables/table2_feature_classification_zero_values.csv",
                   "results/tables/step2_missing_values.csv",
                   "results/tables/table3_categorical_mode_entropy.csv",
                   "results/tables/step3_top_category_frequencies.csv",
                   "results/tables/step5_class_allocation.csv",
                   "results/tables/table4_class_distribution.csv",
                   "results/tables/tables5-7_numerical_full_vs_sub.csv",
                   "results/tables/fig4_correlation_full.csv",
                   "results/tables/fig4_correlation_sub.csv",
                   "results/tables/paper_vs_reproduced_all_checks.csv",
                   "results/figures/fig2_class_distribution.png",
                   "results/figures/fig3_boxplots_log.png",
                   "results/figures/fig4_correlation_matrices.png",
                   "results/reproduction_report.md"],
        "local_only": ["data/processed/Downsampled_NF-ToN-IoT_V1_reproduced.csv"],
        "run": "python run_pipeline.py            # first run: downloads the data\n"
               "python run_pipeline.py --no-download",
    },
    {
        "path": "observations.py", "group": "Entry points", "title": "Extra observations",
        "summary": "Recomputes the facts we noticed during the reproduction that the paper does not report "
                   "(lost correlations, maxima, tiny rare classes, 0.0.0.0 flows).",
        "does": [
            "Measures how the full-data correlations change when the few largest flows are removed.",
            "Compares the maximum of every numerical feature in the full data and in the subset.",
            "Lists the smallest classes in the subset.",
            "Counts flows whose source and destination IP are both 0.0.0.0.",
        ],
        "symbols": ["correlation_sensitivity", "main"],
        "reads": ["data/raw/extracted/<bag>/data/NF-ToN-IoT.csv",
                  "data/processed/Downsampled_NF-ToN-IoT_V1_reproduced.csv"],
        "writes": ["results/tables/observations_correlation_sensitivity.csv",
                   "results/tables/observations_summary.csv"],
        "local_only": [],
        "run": "python observations.py           # after run_pipeline.py",
    },
    {
        "path": "repro/config.py", "group": "repro package", "title": "Settings",
        "summary": "One place for every path, official download address, checksum, feature group and constant, "
                   "so a single edit changes the whole pipeline.",
        "does": [
            "Official sources: the University of Queensland download API and the University of Burgos subset URL.",
            "The SHA-1 checksum of the official CSV, used to verify the download.",
            "Feature typing by functional role (identifier, predefined category, quantitative), as in the paper.",
            "Step 5 constants: target size, random seed, percentage rounding and the class concatenation order.",
        ],
        "symbols": ["ensure_dirs", "UQ_DOWNLOAD_API", "UQ_CSV_SHA1", "UBU_REFERENCE_URL", "CATEGORICAL_FEATURES",
                    "NUMERICAL_FEATURES", "TARGET_SIZE", "RANDOM_STATE", "PERCENT_DECIMALS", "CONCAT_ORDER"],
        "reads": [], "writes": [], "local_only": [],
        "run": "imported by every other module",
    },
    {
        "path": "repro/download.py", "group": "repro package", "title": "Data download and verification",
        "summary": "Fetches NF-ToN-IoT V1 from its official repository, extracts it safely and verifies its "
                   "checksum, then fetches the authors' published subset for comparison.",
        "does": [
            "Asks the University of Queensland data API for a short-lived download link and fetches the zip.",
            "Extracts the zip, refusing any file path that would escape the target folder.",
            "Computes the SHA-1 of the CSV and stops if it differs from the published checksum.",
            "Downloads the authors' downsampled CSV from the University of Burgos repository (used only to check our result).",
        ],
        "symbols": ["download_original", "download_reference", "sha1_of", "find_original_csv", "_http_get"],
        "reads": [], "writes": [],
        "local_only": ["data/raw/NF-ToN-IoT.zip", "data/raw/extracted/<bag>/data/NF-ToN-IoT.csv",
                       "data/reference_downsampled_ubu/Martinez-Downsampled_NF-ToN-IoT_V1_Dataset_2026.csv"],
        "run": "python -m repro.download          # or automatically via run_pipeline.py",
    },
    {
        "path": "repro/eda.py", "group": "repro package", "title": "Phase 1: exploratory analysis (Steps 1-4)",
        "summary": "Implements the four exploratory steps of the paper, each as a function that returns a table.",
        "does": [
            "Step 1: dataset overview and the feature classification of Table 2.",
            "Step 2: missing values (NaN, empty strings, '-') and zero counts.",
            "Step 3: mode, Shannon entropy and maximum entropy of the categorical features (Table 3) and their most frequent values (Sec. 3.1.3).",
            "Step 4: range, mean, quartiles, standard deviation, skewness, kurtosis and IQR outlier ratio (Tables 5-7), and Pearson correlations (Fig. 4).",
        ],
        "symbols": ["load_dataset", "dataset_overview", "feature_classification", "missing_values",
                    "categorical_summary", "top_frequencies", "shannon_entropy", "numerical_summary",
                    "iqr_outlier_ratio", "correlation_matrix", "unspecified_ip_counts"],
        "reads": [], "writes": [], "local_only": [],
        "run": "called by run_pipeline.py",
    },
    {
        "path": "repro/downsampling.py", "group": "repro package", "title": "Phase 2: downsampling (Step 5)",
        "summary": "Builds the proportional stratified random subset with the paper's Eq. 1 and checks it "
                   "against the authors' published file.",
        "does": [
            "Computes the target count of every class, S_c = int(P_c x 50,000), after rounding each class percentage.",
            "Samples each class separately, without replacement, with a fixed seed, and joins the class blocks.",
            "Builds Table 4 (class counts and percentages, full vs. subset).",
            "Compares our subset with the published CSV: same shape, same columns, identical rows in the same order.",
        ],
        "symbols": ["class_allocation", "stratified_downsample", "class_distribution_table", "compare_with_reference"],
        "reads": [], "writes": [], "local_only": [],
        "run": "called by run_pipeline.py",
    },
    {
        "path": "repro/plots.py", "group": "repro package", "title": "Figures 2-4",
        "summary": "Redraws the paper's three figures from our own numbers with matplotlib.",
        "does": [
            "Fig. 2: class proportions in the full data and in the subset.",
            "Fig. 3: box plots of the numerical features on a log scale.",
            "Fig. 4: the two correlation matrices side by side.",
        ],
        "symbols": ["fig2_class_distribution", "fig3_boxplots", "fig4_correlations"],
        "reads": [], "writes": [], "local_only": [],
        "run": "called by run_pipeline.py",
    },
    {
        "path": "repro/paper_values.py", "group": "repro package", "title": "Numbers printed in the paper",
        "summary": "Every value the paper reports, typed in from its Tables 2-7, Sec. 3.1.3 and Fig. 4, with "
                   "the same number of decimals, so the comparison can be automatic.",
        "does": [
            "Holds the reported values of Tables 2, 3, 4, 5, 6 and 7, the top-frequency list and the Fig. 4 correlations.",
            "Records the explanation of each difference we investigated (KNOWN_DISCREPANCIES).",
        ],
        "symbols": ["TABLE2", "TABLE3", "TOP_FREQUENCIES", "TABLE4", "NUMERIC", "CORRELATIONS", "KNOWN_DISCREPANCIES"],
        "reads": [], "writes": [], "local_only": [],
        "run": "imported by compare.py",
    },
    {
        "path": "repro/compare.py", "group": "repro package", "title": "Paper vs. reproduction checker",
        "summary": "Compares each reproduced number with the paper's value. A value matches when it is equal "
                   "after rounding to the number of decimals the paper prints.",
        "does": [
            "Rounds our value to the paper's precision and compares (numbers), or compares exactly (text such as modes).",
            "Groups the checks by part of the paper (Table 2, Table 3, ... Fig. 4).",
            "Attaches the recorded explanation to every mismatch, or flags it UNEXPLAINED.",
        ],
        "symbols": ["run_all_checks", "Checker", "_match"],
        "reads": [], "writes": [], "local_only": [],
        "run": "called by run_pipeline.py",
    },
    {
        "path": "requirements.txt", "group": "Setup", "title": "Python dependencies",
        "summary": "Packages needed to run the code. pandas, NumPy, SciPy and matplotlib are used for the "
                   "reproduction; scikit-learn, XGBoost and LightGBM are used only by the follow-up work (Task 2).",
        "does": [], "symbols": [], "reads": [], "writes": [], "local_only": [],
        "run": "pip install -r requirements.txt",
    },
]

# which result view each output belongs to (used for "jump to result" links)
VIEW_OF = {
    "table2_feature_classification_zero_values": "step2", "step2_missing_values": "step2",
    "table3_categorical_mode_entropy": "step3", "step3_top_category_frequencies": "step3",
    "tables5-7_numerical_full_vs_sub": "step4", "fig3_boxplots_log": "step4",
    "step5_class_allocation": "step5", "table4_class_distribution": "step5", "fig2_class_distribution": "step5",
    "fig4_correlation_full": "corr", "fig4_correlation_sub": "corr", "fig4_correlation_matrices": "corr",
    "paper_vs_reproduced_all_checks": "checks", "reproduction_report": "checks",
    "observations_correlation_sensitivity": "observations", "observations_summary": "observations",
}


def _verify_code_descriptions() -> None:
    for c in CODE:
        src = (ROOT / c["path"]).read_text(encoding="utf-8")
        for sym in c["symbols"]:
            if not re.search(rf"^(def|class)\s+{re.escape(sym)}\b|^{re.escape(sym)}\s*=", src, re.M):
                raise SystemExit(f"{c['path']}: described symbol '{sym}' not found")
        for w in c["writes"]:
            if not (ROOT / w).exists():
                raise SystemExit(f"{c['path']}: described output '{w}' does not exist")
            stem = Path(w).stem
            if stem in VIEW_OF:
                c.setdefault("views", {})[w] = VIEW_OF[stem]
        c["source"] = src
        c["lines"] = src.count("\n") + (0 if src.endswith("\n") else 1)


def _decimals_of(section: str, item: str) -> int | None:
    """Decimals the paper prints for a check (mirrors repro/compare.py)."""
    from repro import paper_values as P
    if item.endswith(" value") or item.endswith(" mode"):
        return None                                    # text comparison
    if section == "Table 2":
        return 2 if item.endswith("zero %") else 0
    if section == "Table 3":
        return 3
    if section == "Sec 3.1.3":
        return 2
    if section == "Table 4":
        return 6 if item.endswith("%") else 0
    if section == "Sec 4":
        return 5
    if section in ("Table 5", "Table 6", "Table 7"):
        stat = item.rsplit(" (", 1)[0].split(" ", 1)[1]
        return P.NUMERIC_DECIMALS[stat]
    if section == "Fig 4":
        return 2
    return 0


def _records(df: pd.DataFrame) -> list[dict]:
    return json.loads(df.to_json(orient="records"))


def _report_meta() -> dict:
    md = (RES / "reproduction_report.md").read_text(encoding="utf-8")
    m = re.search(r"Generated (\S+ \S+) in (\d+)s from `([^`]+)` \(SHA-1 `([0-9a-f]+)`\)", md)
    blocks = re.findall(r"```json\n(.*?)\n```", md, re.S)
    return {"generated": m.group(1), "runtime_s": int(m.group(2)), "csv": m.group(3), "sha1": m.group(4),
            "reference_check": json.loads(blocks[0]), "overview": json.loads(blocks[1]),
            "unspecified_ip": re.search(r"0\.0\.0\.0: (\{[^}]*\})", md).group(1)}


def main() -> None:
    _verify_code_descriptions()
    meta = _report_meta()
    checks = pd.read_csv(TAB / "paper_vs_reproduced_all_checks.csv", keep_default_na=False, dtype=str)
    checks["Match"] = checks["Match"].map({"True": True, "False": False})
    checks["Decimals"] = [_decimals_of(s, i) for s, i in zip(checks["Section"], checks["Item"])]
    by_sec = (checks.groupby("Section", sort=False)["Match"].agg(["sum", "count"]).reset_index()
              .rename(columns={"sum": "matched", "count": "checked"}))
    t4 = pd.read_csv(TAB / "table4_class_distribution.csv", keep_default_na=False)
    num = pd.read_csv(TAB / "tables5-7_numerical_full_vs_sub.csv")
    obs = pd.read_csv(TAB / "observations_summary.csv", keep_default_na=False)
    sens = pd.read_csv(TAB / "observations_correlation_sensitivity.csv")
    corr_f = pd.read_csv(TAB / "fig4_correlation_full.csv", index_col=0)
    corr_s = pd.read_csv(TAB / "fig4_correlation_sub.csv", index_col=0)

    mism = checks[~checks["Match"]]
    n_full = int(meta["overview"]["n_records"])
    n_sub = int(t4.loc[t4["Attack"] == "Total dataset records (flows)", "Sub Count"].iloc[0])
    sec4 = checks[checks["Section"] == "Sec 4"].iloc[0]
    mx = obs[obs["fact"] == "max_full_vs_sub"]
    small = obs[obs["fact"] == "smallest_subset_class"].set_index("item")
    zero_ip = obs[obs["fact"] == "flows_0.0.0.0_both_ips"].iloc[0]

    def chk(section, item):
        r = checks[(checks["Section"] == section) & (checks["Item"] == item)].iloc[0]
        return {"paper": r["Paper"], "ours": r["Reproduced"], "match": bool(r["Match"])}

    facts = {
        "n_full": n_full, "n_sub": n_sub, "pct_sub": round(100 * n_sub / n_full, 2),
        "pct_removed": round(100 - 100 * n_sub / n_full, 1),
        "n_attributes": meta["overview"]["n_attributes"], "n_features": meta["overview"]["n_features"],
        "n_targets": meta["overview"]["n_targets"], "n_attack_types": meta["overview"]["n_attack_types"],
        "n_checks": int(len(checks)), "n_ok": int(checks["Match"].sum()), "n_mismatch": int(len(mism)),
        "n_unexplained": int((mism["Explanation"] == "UNEXPLAINED").sum()),
        "pct_ok": round(100 * checks["Match"].mean(), 1),
        "identical_subset": bool(meta["reference_check"]["identical_rows_and_order"]),
        "target_size": C.TARGET_SIZE, "random_state": C.RANDOM_STATE, "percent_decimals": C.PERCENT_DECIMALS,
        "concat_order": C.CONCAT_ORDER, "sha1": meta["sha1"], "run_generated": meta["generated"],
        "run_seconds": meta["runtime_s"],
        "max_dev_paper": sec4["Paper"], "max_dev_ours": sec4["Reproduced"],
        "n_classes": int((t4["Label"].astype(str).isin(["0", "1"])).sum()),
        "max_not_preserved": int((mx["preserved"] == "False").sum()), "n_numeric": int(len(mx)),
        "ransomware_sub": int(small.at["ransomware", "sub"]), "ransomware_full": int(small.at["ransomware", "full"]),
        "mitm_sub": int(small.at["mitm", "sub"]), "mitm_full": int(small.at["mitm", "full"]),
        "zero_ip_both": int(zero_ip["full"]), "zero_ip_both_sub": int(zero_ip["sub"]),
        "corr_ib_ob": chk("Fig 4", "r(IN_BYTES,OUT_BYTES) full") | {"sub": chk("Fig 4", "r(IN_BYTES,OUT_BYTES) sub")},
        "corr_ob_ip": chk("Fig 4", "r(OUT_BYTES,IN_PKTS) full") | {"sub": chk("Fig 4", "r(OUT_BYTES,IN_PKTS) sub")},
        "corr_ib_op": chk("Fig 4", "r(IN_BYTES,OUT_PKTS) full") | {"sub": chk("Fig 4", "r(IN_BYTES,OUT_PKTS) sub")},
        "corr_ib_ip": chk("Fig 4", "r(IN_BYTES,IN_PKTS) full") | {"sub": chk("Fig 4", "r(IN_BYTES,IN_PKTS) sub")},
        "corr_ob_op": chk("Fig 4", "r(OUT_BYTES,OUT_PKTS) full") | {"sub": chk("Fig 4", "r(OUT_BYTES,OUT_PKTS) sub")},
        "sens_k0": sens.iloc[0].to_dict(), "sens_k5": sens[sens["k"] == 5].iloc[0].to_dict(),
        "sens_k100": sens[sens["k"] == 100].iloc[0].to_dict(),
        "outpkts_max": {"full": int(mx.set_index("item").at["OUT_PKTS", "full"]),
                        "sub": int(mx.set_index("item").at["OUT_PKTS", "sub"])},
        "missing_total": chk("Step 2", "missing cells (any kind)"),
        "records_check": chk("Step 1", "records (full)"),
        "sub_check": chk("Table 4", "Total records (sub)"),
    }
    # exact (unrounded) class allocation shows why 4-decimal rounding is needed
    full_counts = t4[t4["Label"].astype(str).isin(["0", "1"])].set_index("Attack")["Full Count"].astype(int)
    exact_total = int(sum(int(n / n_full * C.TARGET_SIZE) for n in full_counts))
    facts["exact_alloc_total"] = exact_total

    data = {
        "facts": facts,
        "run": {k: meta[k] for k in ("generated", "runtime_s", "csv", "sha1", "reference_check", "overview",
                                     "unspecified_ip")},
        "environment": {"python": platform.python_version(),
                        **{p: metadata.version(p) for p in ("pandas", "numpy", "scipy", "matplotlib")}},
        "checks": _records(checks), "sections": _records(by_sec),
        "tables": {
            "table2": _records(pd.read_csv(TAB / "table2_feature_classification_zero_values.csv")),
            "missing": _records(pd.read_csv(TAB / "step2_missing_values.csv")),
            "table3": _records(pd.read_csv(TAB / "table3_categorical_mode_entropy.csv", dtype={"Mode": str})),
            "topfreq": _records(pd.read_csv(TAB / "step3_top_category_frequencies.csv", dtype={"Value": str})),
            "alloc": _records(pd.read_csv(TAB / "step5_class_allocation.csv")),
            "table4": _records(t4),
            "numeric": _records(num),
            "corr_full": {"labels": list(corr_f.columns), "values": corr_f.round(4).to_numpy().tolist()},
            "corr_sub": {"labels": list(corr_s.columns), "values": corr_s.round(4).to_numpy().tolist()},
            "sensitivity": _records(sens), "observations": _records(obs),
        },
        "code": CODE,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")

    fig_dir = WEB / "figures"
    fig_dir.mkdir(exist_ok=True)
    for f in (RES / "figures").glob("*.png"):
        shutil.copy2(f, fig_dir / f.name)
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB); "
          f"{facts['n_ok']}/{facts['n_checks']} checks; {len(CODE)} code files described")


if __name__ == "__main__":
    main()
