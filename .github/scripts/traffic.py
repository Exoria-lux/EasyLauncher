import csv
import io
import json
import os
import re
import subprocess
from zipfile import ZipFile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path



def daily_csv(rows, metric, unique_column):
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["date_utc", metric, unique_column])
    for day, (count, uniques) in rows.items():
        writer.writerow([day, count, uniques])
    return output.getvalue()


def sparkline(rows, last, color, grad_id):
    # Daily counts, excluding the current UTC day (which is provisional).
    days = [last - timedelta(days=n) for n in range(14, 0, -1)]
    values = [rows.get(day) for day in days]
    known = [value[0] for value in values if value is not None]
    if not known:
        return '<text x="0" y="108" class="muted small">尚无完整日数据</text>'
    scale = max(max(known), 1)
    y_base, y_span, width = 122.0, 36.0, 220.0
    runs, current = [], []
    for i, value in enumerate(values):
        if value is None:
            if current:
                runs.append(current)
                current = []
            continue
        x = i * width / 13.0
        y = y_base - y_span * value[0] / scale
        current.append((x, y))
    if current:
        runs.append(current)
    parts = [f'<line x1="0" y1="{y_base:.0f}" x2="{width:.0f}" y2="{y_base:.0f}" stroke="var(--grid)" stroke-dasharray="2 3"/>']
    for run in runs:
        if len(run) >= 2:
            line = " ".join(f"{'M' if idx == 0 else 'L'}{x:.2f} {y:.2f}" for idx, (x, y) in enumerate(run))
            area = f"M{run[0][0]:.2f} {y_base:.2f} " + " ".join(f"L{x:.2f} {y:.2f}" for x, y in run) + f" L{run[-1][0]:.2f} {y_base:.2f} Z"
            parts.append(f'<path d="{area}" fill="url(#{grad_id})" stroke="none"/>')
            parts.append(f'<path d="{line}" fill="none" stroke="{color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>')
        else:
            x, y = run[0]
            parts.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="2.5" fill="{color}"/>')
    lx, ly = runs[-1][-1]
    parts.append(f'<circle cx="{lx:.2f}" cy="{ly:.2f}" r="5.5" fill="{color}" fill-opacity="0.18"/>')
    parts.append(f'<circle cx="{lx:.2f}" cy="{ly:.2f}" r="3" fill="{color}" stroke="var(--bg)" stroke-width="1.5"/>')
    return "".join(parts)


def traffic_chart(clones, views, downloads, updated, as_of):
    cutoff = date.fromisoformat(as_of) if as_of else None
    status = f"流量数据截至 {as_of} UTC" if as_of else "尚未采集克隆和浏览数据"
    cards = []
    for offset, title, rows, color, grad_id in [
        (28, "累计克隆", clones, "var(--green)", "grad-green"),
        (296, "累计浏览", views, "var(--blue)", "grad-blue"),
    ]:
        total = f"{sum(count for count, _ in rows.values()):,}" if rows else "—"
        trend = sparkline(rows, cutoff, color, grad_id) if rows and cutoff else '<text x="0" y="108" class="muted small">暂无数据</text>'
        cards.append(f'''<g transform="translate({offset},0)">
<circle cx="4.5" cy="27.5" r="4" fill="{color}"/>
<text x="15" y="32" class="label muted">{title}</text>
<text x="0" y="71" class="number">{total}</text>
{trend}
<text x="0" y="142" class="small muted">近 14 个完整 UTC 日 · 每日趋势</text>
</g>''')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="824" height="196" viewBox="0 0 824 196" role="img">
<title>仓库累计克隆、浏览与补丁下载次数；折线为最近 14 个完整 UTC 日每日次数</title>
<defs>
<linearGradient id="grad-green" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--green)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--green)" stop-opacity="0"/></linearGradient>
<linearGradient id="grad-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--blue)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--blue)" stop-opacity="0"/></linearGradient>
</defs>
<style>
svg{{--bg:#ffffff;--card:#f6f8fa;--fg:#1f2328;--muted:#656d76;--border:#d0d7de;--divider:#e5e8ec;--grid:#eaeef2;--green:#1a7f37;--blue:#0969da;--purple:#8250df}}
@media(prefers-color-scheme:dark){{svg{{--bg:#0d1117;--card:#161b22;--fg:#e6edf3;--muted:#8b949e;--border:#30363d;--divider:#21262d;--grid:#21262d;--green:#3fb950;--blue:#58a6ff;--purple:#a371f7}}}}
text{{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;fill:var(--fg)}}
.label{{font-size:13px;font-weight:600}} .number{{font-size:32px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:-0.02em}}
.muted{{fill:var(--muted)}} .small{{font-size:11.5px}} .pill-text{{font-size:11.5px;font-weight:500;fill:var(--fg);opacity:0.85}}
</style>
<rect x=".5" y=".5" width="823" height="195" rx="10" fill="var(--bg)" stroke="var(--border)"/>
<path d="M272 24V146 M540 24V146 M28 158H796" stroke="var(--divider)" fill="none"/>
{"".join(cards)}
<g transform="translate(564,0)">
<circle cx="4.5" cy="27.5" r="4" fill="var(--purple)"/>
<text x="15" y="32" class="label muted">补丁下载</text>
<text x="0" y="71" class="number">{downloads:,}</text>
<rect x="0" y="92" width="138" height="26" rx="13" fill="var(--card)" stroke="var(--divider)"/>
<path d="M16 100v7m0 0-3-3m3 3 3-3M12 110h8" fill="none" stroke="var(--purple)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
<text x="29" y="109" class="pill-text">Release 补丁累计</text>
<text x="0" y="142" class="small muted">按补丁附件累计 · 含重复下载</text>
</g>
<text x="28" y="180" class="small muted">{status}</text>
<text x="796" y="180" text-anchor="end" class="small muted">报告更新 {updated} UTC</text>
</svg>
'''


def unavailable_chart(downloads, updated):
    return traffic_chart({}, {}, downloads, updated, None)


def update(data, releases, today, created, snapshots):
    assets = data.setdefault("assets", {})
    for release in releases:
        if release.get("draft"):
            continue
        for asset in release["assets"]:
            if re.fullmatch(r"EasyLauncher-1\.4\.1-update-[\w.-]+\.zip", asset["name"], re.I):
                key = str(int(asset["id"]))
                assets[key] = max(assets.get(key, 0), int(asset["download_count"]))
    downloads = sum(assets.values())
    data.setdefault("downloads", {})[today.isoformat()] = downloads
    lines = ["# EasyLauncher 统计", "", f"**Release 补丁累计下载 {downloads:,} 次** · 更新于 {today} UTC", ""]
    started = data.setdefault("archive_start", min(data["downloads"]))
    lines += [f"本段归档始于 {started} UTC。仅汇总本段采集到的附件，无法补回更早已删除的附件。", ""]
    if snapshots:
        for metric in ("clones", "views"):
            rows = data.setdefault(metric, {})
            first = max(created, today - timedelta(days=13))
            for i in range((today-first).days + 1):
                rows[(first+timedelta(days=i)).isoformat()] = [0, 0]
            for item in snapshots[metric][metric]:
                day = date.fromisoformat(item["timestamp"][:10])
                if first <= day <= today:
                    if not 0 <= item["uniques"] <= item["count"]:
                        raise ValueError("Invalid traffic counts")
                    rows[day.isoformat()] = [item["count"], item["uniques"]]
        data["as_of"] = today.isoformat()
        data["window"] = {m: [s["count"], s["uniques"]] for m, s in snapshots.items()}
    else:
        lines.append("本次未获取流量。保留上次记录，缺失日期不计为零。")
    files = {}
    if data.get("as_of"):
        lines += ["", f"最近 14 天（截至 {data['as_of']} UTC，含当日暂计）", "",
                  "| 指标 | 次数 | 窗口内去重 |", "| --- | ---: | ---: |"]
        series = []
        for m, label, unique in [("clones", "克隆", "unique_cloners"), ("views", "浏览", "unique_visitors")]:
            total, people = data["window"][m]
            lines.append(f"| {label} | {total:,} | {people:,} |")
            rows = {date.fromisoformat(k): v for k,v in sorted(data[m].items())}
            files[m+".csv"] = daily_csv(rows, m, unique)
            series.append(rows)
        if all(series):
            lines.append(f"\n归档期累计克隆 {sum(v[0] for v in series[0].values()):,} 次，浏览 {sum(v[0] for v in series[1].values()):,} 次。")
            files["traffic.svg"] = traffic_chart(*series, downloads, today, data["as_of"])
            lines += ["", "![归档期累计及每日新增](traffic.svg)", "",
                      "折线为最近 14 个完整 UTC 日的每日次数，缺失日期不连线；累计数字包含当日暂计。去重数不能按日相加。"]
    if "traffic.svg" not in files:
        files["traffic.svg"] = unavailable_chart(downloads, today)
        lines += ["", "![归档期累计及每日新增](traffic.svg)"]
    lines += ["", "按补丁附件 ID 累计已观测下载次数，重复下载也会计数。克隆和下载均不能代表用户人数。"]
    files["README.md"] = "\n".join(lines)+"\n"
    files["history.json"] = json.dumps(data, sort_keys=True, indent=2)+"\n"
    return files


def get(path):
    endpoint = f"repos/{os.environ['GITHUB_REPOSITORY']}/actions/{path}"
    return subprocess.check_output(["gh", "api", endpoint])


def previous(get_data=get):
    # Only trust successful runs of this workflow on the default branch.
    repo = os.environ["GITHUB_REPOSITORY"]
    query = "workflows/traffic.yml/runs?branch=main&status=success&per_page=100"
    runs = json.loads(get_data(query))["workflow_runs"]
    runs = [r for r in runs if r["head_branch"] == "main" and r["conclusion"] == "success"
            and r["event"] in ("schedule", "push", "workflow_dispatch")
            and (r.get("head_repository") or {}).get("full_name") == repo
            and r["path"] == ".github/workflows/traffic.yml"]
    runs.sort(key=lambda r: (r["updated_at"], r["id"]), reverse=True)
    for run in runs:
        artifacts = json.loads(get_data(f"runs/{int(run['id'])}/artifacts?per_page=100"))["artifacts"]
        for artifact in artifacts:
            if artifact["name"] != "traffic-history-" + str(run["run_attempt"]) or artifact["expired"]:
                continue
            if run["id"] != runs[0]["id"]:
                print("::warning::Using an earlier available archive. Check for collection gaps.")
            if artifact["size_in_bytes"] > 16000000:
                raise ValueError("Unexpected archive size")
            raw = get_data(f"artifacts/{int(artifact['id'])}/zip")
            with ZipFile(io.BytesIO(raw)) as archive:
                if archive.getinfo("history.json").file_size > 8000000:
                    raise ValueError("Unexpected history size")
                data = json.loads(archive.read("history.json"))
                if not isinstance(data, dict) or not data.get("downloads"):
                    raise ValueError("Incomplete history")
                return data
    published = Path("published-history.json")
    if published.exists():
        data = json.loads(published.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not data.get("downloads"):
            raise ValueError("Incomplete published history")
        print("Restoring history from traffic-data branch.")
        return data
    print("::warning::No previous artifact available. Starting a new history segment.")
    return {}


def main():
    data = previous()
    fresh = not data
    releases = [item for page in json.loads(Path("releases.json").read_text()) for item in page]
    snapshots = {m: json.loads(Path(m+".json").read_text()) for m in ("clones", "views")} if Path("available").exists() else None
    files = update(data, releases, datetime.now(timezone.utc).date(), date.fromisoformat(Path("created").read_text()[:10]), snapshots)
    out = Path("report")
    out.mkdir()
    for name, body in files.items():
        (out/name).write_text(body, encoding="utf-8")
    summary = files["README.md"].replace("![归档期累计及每日新增](traffic.svg)", "趋势图与按日明细见本次运行的统计构件。")
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
        if fresh:
            stream.write("未找到可接续的历史构件，本次开始新一段统计。\n\n")
        stream.write(summary)


if __name__ == "__main__":
    main()
