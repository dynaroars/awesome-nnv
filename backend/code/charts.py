import html
import zlib

WIDTH = 640


def _esc(text):
    return html.escape(str(text))


def _fmt(value):
    return f"{value:.1f}".rstrip("0").rstrip(".") if isinstance(value, float) else str(value)


def _step(peak, limit=5):
    return next(s for s in (1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000) if peak / s <= limit)


PATS = ('<defs><pattern id="pat-hash" width="6" height="6" patternUnits="userSpaceOnUse">'
        '<path d="M0 3H6M3 0V6" class="pat-line"/></pattern>'
        '<pattern id="pat-stripe" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
        '<path d="M0 0V6" class="pat-line"/></pattern></defs>')
AREA_PAT = {"architectures": "s", "inputs": "s", "quantized": "s", "repair": "s", "outputs": "s"}


def _apdef(pid):
    return (f'<defs><pattern id="{pid}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
            '<path d="M0 0V5" class="pat-area"/></pattern></defs>')


def _pat(cls, x, y, w, h):
    m = next((c for c in cls.split() if c.startswith("pat-")), "")
    return f'<rect class="pat" x="{x}" y="{y}" width="{w}" height="{h}" fill="url(#{m})"/>' if m else ""


def _legend(series, y=16, x=0):
    """Legend keys; each is a focusable group naming its series (data-series), so hovering or focusing a key
    highlights that series' marks (site.js)."""
    out = []
    for cls, name in series:
        w = 18 + 6.4 * len(name)
        out.append(f'<g class="key" data-series="{_esc(cls)}" tabindex="0">'
                   f'<rect class="key-hit" x="{x - 3}" y="{y - 13}" width="{w + 6:.1f}" height="18"/>'
                   f'<rect class="{cls}" x="{x}" y="{y - 10}" width="12" height="12"/>{_pat(cls, x, y - 10, 12, 12)}'
                   f'<text x="{x + 18}" y="{y}">{_esc(name)}</text></g>')
        x += 30 + 6.4 * len(name)
    return "".join(out)


def stacked_columns(label, years, series, tip_word="papers", plot_h=180):
    left, right, top, bottom = 34, 10, 34, 24
    totals = [sum(values[k] for _, _, values in series) for k in range(len(years))]
    peak = max(totals + [4])
    step = _step(peak)
    top_value = step * -(-peak // step)
    base, plot_w = top + plot_h, WIDTH - left - right
    band = plot_w / max(len(years), 1)
    bar = min(30, band * 0.62)
    out = [f'<svg class="chart" viewBox="0 0 {WIDTH} {base + bottom}" role="img" aria-label="{_esc(label)}">', PATS,
           _legend([(cls, name) for cls, name, _ in series], x=left)]
    value = 0
    while value <= top_value:
        y = base - value / top_value * plot_h
        out.append(f'<line class="{"axis" if value == 0 else "grid"}" x1="{left}" y1="{y:.1f}" x2="{WIDTH - right}" '
                   f'y2="{y:.1f}"/><text x="{left - 6}" y="{y + 4:.1f}" text-anchor="end">{value}</text>')
        value += step
    for k, year in enumerate(years):
        cx = left + band * (k + 0.5)
        lower = 0
        for cls, name, values in series:
            v = values[k]
            if not v:
                continue
            h = v / top_value * plot_h
            y = base - (lower + v) / top_value * plot_h
            out.append(f'<rect class="{cls} seg" x="{cx - bar / 2:.1f}" y="{y:.1f}" width="{bar:.1f}" height="{h:.1f}">'
                       f'<title>{_esc(f"{year}, {name}: {v} {tip_word}")}</title></rect>'
                       + _pat(cls, f"{cx - bar / 2:.1f}", f"{y:.1f}", f"{bar:.1f}", f"{h:.1f}"))
            lower += v
        if totals[k]:
            y = base - totals[k] / top_value * plot_h
            out.append(f'<text class="value" x="{cx:.1f}" y="{y - 5:.1f}" text-anchor="middle">{totals[k]}</text>')
        out.append(f'<text x="{cx:.1f}" y="{base + 17}" text-anchor="middle">{year}</text>')
    out.append("</svg>")
    return "".join(out)


def hbars(label, rows, unit="papers"):
    name_w, right, row_h, bar_h, top = 250, 46, 24, 14, 6
    peak = max((v for _, _, v in rows), default=0) or 1
    height = top + row_h * len(rows) + 4
    scale = (WIDTH - name_w - right) / peak
    out = [f'<svg class="chart bars" viewBox="0 0 {WIDTH} {height}" role="img" aria-label="{_esc(label)}">']
    for k, (cls, name, value) in enumerate(rows):
        y = top + k * row_h
        out.append(f'<text x="{name_w - 8}" y="{y + bar_h - 2}" text-anchor="end">{_esc(name)}</text>')
        w = value * scale
        if value:
            out.append(f'<rect class="{cls}" x="{name_w}" y="{y}" width="{w:.1f}" height="{bar_h}" rx="2">'
                       f'<title>{_esc(f"{name}: {_fmt(value)} {unit}")}</title></rect>')
        out.append(f'<text class="value" x="{name_w + w + 6:.1f}" y="{y + bar_h - 2}">{_fmt(value)}</text>')
    out.append("</svg>")
    return "".join(out)


def _wrap(text, width=30):
    lines, cur = [], ""
    for w in text.split():
        if cur and len(cur) + 1 + len(w) > width:
            lines.append(cur)
            cur = w
        else:
            cur = f"{cur} {w}".strip()
    return lines + [cur]


def pie(label, rows, unit="papers", cx=320, cy=200, r=112, link="areas/{key}/"):
    """A pie of (key, name, value) rows, largest first, clockwise from 12 o'clock. Each area keeps its own colour
    (class pie-<key>, style.css), so a resort moves a slice but never repaints it. Slice, leader line and label form
    one link to the area's page (`link`): hovering or focusing any of them highlights the area. Labels sit on the slice's side, pushed apart by
    their own height."""
    import math
    rows = sorted([r for r in rows if r[2]], key=lambda x: (x[0] == "rest", -x[2]))
    total = sum(r[2] for r in rows) or 1
    pid = f"ap-pie-{zlib.crc32(label.encode()) % 99991}"
    out = [f'<svg class="chart pie" viewBox="0 0 {WIDTH} {2 * cy}" role="img" aria-label="{_esc(label)}">', _apdef(pid)]
    labels, start, slices = [], 0.0, {}
    for k, (key, name, value, *href) in enumerate(rows):
        sweep = 2 * math.pi * value / total
        a0, a1 = start, start + sweep
        p0 = (cx + r * math.sin(a0), cy - r * math.cos(a0))
        p1 = (cx + r * math.sin(a1), cy - r * math.cos(a1))
        share = 100 * value / total
        tip = _esc(f"{name}: {_fmt(value)} {unit} ({share:.0f}%)")
        if len(rows) == 1:
            ov = f'<circle class="pat" cx="{cx}" cy="{cy}" r="{r}" fill="url(#{pid})"/>' if key in AREA_PAT else ""
            slices[key] = (f'<circle class="slice" cx="{cx}" cy="{cy}" r="{r}"><title>{tip}</title></circle>{ov}', tip)
        else:
            d = f'M{cx},{cy} L{p0[0]:.1f},{p0[1]:.1f} A{r},{r} 0 {1 if sweep > math.pi else 0} 1 {p1[0]:.1f},{p1[1]:.1f} Z'
            ov = f'<path class="pat" d="{d}" fill="url(#{pid})"/>' if key in AREA_PAT else ""
            slices[key] = (f'<path class="slice" d="{d}"><title>{tip}</title></path>{ov}', tip)
        mid = (a0 + a1) / 2
        count = f"{_fmt(value)} ({share:.0f}%)"
        lines = _wrap(name, 34)
        if len(lines[-1]) + 1 + len(count) > 34:
            lines.append(count)
        else:
            lines[-1] = f"{lines[-1]} {count}"
        labels.append({"key": key, "href": href[0] if href else link.format(key=key), "mid": mid, "lines": lines, "value": count, "h": 12 * len(lines) + 3,
                       "right": math.sin(mid) >= 0, "y": cy - (r + 18) * math.cos(mid)})
        start = a1
    top, bottom = 8, 2 * cy - 8
    for side in (True, False):
        group = sorted((l for l in labels if l["right"] == side), key=lambda l: l["y"])
        for i, l in enumerate(group):  # centre y of each label: push apart top to bottom, then back inside the box
            low = top + l["h"] / 2 if i == 0 else group[i - 1]["ly"] + (group[i - 1]["h"] + l["h"]) / 2
            l["ly"] = max(l["y"], low)
        for i in range(len(group) - 1, -1, -1):
            high = bottom - group[i]["h"] / 2 if i == len(group) - 1 else group[i + 1]["ly"] - (group[i + 1]["h"] + group[i]["h"]) / 2
            group[i]["ly"] = min(group[i]["ly"], high)
    for l in labels:
        ex, ey = cx + (r + 2) * math.sin(l["mid"]), cy - (r + 2) * math.cos(l["mid"])
        side = 1 if l["right"] else -1
        kx = cx + side * (r + 30)
        tx = kx + side * 4
        leader = (f'<polyline class="leader" points="{ex:.1f},{ey:.1f} {kx - side * 10:.1f},{l["ly"]:.1f} {kx:.1f},{l["ly"]:.1f}"/>')
        y0 = l["ly"] - 6 * (len(l["lines"]) - 1) + 4
        spans = []
        for i, t in enumerate(l["lines"]):
            if i == len(l["lines"]) - 1 and t.endswith(l["value"]):  # the count, in bold, at the end of the last line
                head = t[: -len(l["value"])].strip()
                t = (f'{_esc(head)} ' if head else "") + f'<tspan class="value">{_esc(l["value"])}</tspan>'
            else:
                t = _esc(t)
            spans.append(f'<tspan x="{tx:.1f}" y="{y0 + 12 * i:.1f}">{t}</tspan>')
        hit_x = tx if l["right"] else tx - 200
        path, tip = slices[l["key"]]
        out.append(f'<a class="pie-item pie-{l["key"]}" href="{l["href"]}" aria-label="{tip}">{path}{leader}'
                   f'<rect class="pie-hit" x="{hit_x:.1f}" y="{l["ly"] - l["h"] / 2:.1f}" width="200" height="{l["h"]:.1f}"/>'
                   f'<text class="pie-label" text-anchor="{"start" if l["right"] else "end"}">{"".join(spans)}</text></a>')
    out.append("</svg>")
    return "".join(out)


def tidy_top(peak):
    return next(s for s in (4, 5, 8, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200) if peak <= s)


def venue_panel(name, field, years, counts, totals, missing, not_held, top):
    width, left, right, top_pad, plot_h, bottom = 240, 22, 6, 8, 70, 18
    plot_w, base = width - left - right, top_pad + plot_h
    band = plot_w / len(years)
    bar = band * 0.62
    out = [f'<svg class="chart mini" viewBox="0 0 {width} {base + bottom}" role="img" '
           f'aria-label="{_esc(name)}: NNV papers per year">',
           f'<line class="grid" x1="{left}" y1="{top_pad}" x2="{width - right}" y2="{top_pad}"/>',
           f'<text x="{left - 4}" y="{top_pad + 4}" text-anchor="end">{top}</text>',
           f'<line class="axis" x1="{left}" y1="{base}" x2="{width - right}" y2="{base}"/>',
           f'<text x="{left - 4}" y="{base + 4}" text-anchor="end">0</text>']
    for k, y in enumerate(years):
        x = left + band * k
        cx = x + band / 2
        n, total = counts.get(str(y), 0), totals.get(str(y), 0)
        if y in not_held:
            tip = f"{name} {y}: not held"
        elif y in missing:
            out.append(f'<circle class="pending" cx="{cx:.1f}" cy="{base}" r="2.6"/>')
            tip = f"{name} {y}: not yet in dblp"
        else:
            if n:
                h = max(n / top * plot_h, 1.5)
                r = min(2.5, h, bar / 2)
                bx, by = cx - bar / 2, base - h
                out.append(f'<path class="ar-{field}" d="M{bx:.1f},{base} V{by + r:.1f} Q{bx:.1f},{by:.1f} {bx + r:.1f},{by:.1f} '
                           f'H{bx + bar - r:.1f} Q{bx + bar:.1f},{by:.1f} {bx + bar:.1f},{by + r:.1f} V{base} Z"/>')
            share = f" ({100 * n / total:.1f}%)" if total else ""
            tip = f"{name} {y}: {n} of {total:,} papers{share}"
        out.append(f'<rect class="hit" x="{x:.1f}" y="{top_pad}" width="{band:.1f}" height="{plot_h}"><title>{_esc(tip)}</title></rect>')
    out.append(f'<text x="{left + band / 2:.1f}" y="{base + 14}" text-anchor="middle">{years[0]}</text>')
    out.append(f'<text x="{left + band * (len(years) - 0.5):.1f}" y="{base + 14}" text-anchor="middle">{years[-1]}</text>')
    out.append("</svg>")
    return "".join(out)


def multi_lines(label, years, series):
    width, left, right, top, plot_h, bottom = 880, 34, 300, 14, 440, 26
    plot_w, base = width - left - right, top + plot_h
    peak = max((v for _, _, values, _ in series for v in values), default=0) or 1
    step = _step(peak, 5)
    top_value = step * -(-peak // step)
    xs = [left + plot_w * k / max(len(years) - 1, 1) for k in range(len(years))]
    y_of = lambda v: base - v / top_value * plot_h
    out = [f'<svg class="chart lines" viewBox="0 0 {width} {base + bottom}" role="img" aria-label="{_esc(label)}">']
    v = 0
    while v <= top_value:
        out.append(f'<line class="{"axis" if v == 0 else "grid"}" x1="{left}" y1="{y_of(v):.1f}" x2="{left + plot_w}" '
                   f'y2="{y_of(v):.1f}"/><text x="{left - 6}" y="{y_of(v) + 4:.1f}" text-anchor="end">{v}</text>')
        v += step
    for x, y in zip(xs, years):
        out.append(f'<text x="{x:.1f}" y="{base + 17}" text-anchor="middle">{y}</text>')
    gap, lo, hi = 16, top + 4, base
    ends = sorted(([y_of(values[-1]), k] for k, (_, _, values, _) in enumerate(series)), key=lambda e: e[0])
    for k in range(len(ends)):
        ends[k][0] = max(ends[k][0], lo if k == 0 else ends[k - 1][0] + gap)
    for k in range(len(ends) - 1, -1, -1):
        ends[k][0] = min(ends[k][0], hi if k == len(ends) - 1 else ends[k + 1][0] - gap)
    label_y = {k: y for y, k in ends}
    kx = xs[-1] + 12
    for k, (cls, name, values, key) in enumerate(series):
        pts = " ".join(f"{x:.1f},{y_of(v):.1f}" for x, v in zip(xs, values))
        ly = label_y[k]
        out.append(f'<g class="series {cls}" data-key="{_esc(key)}" tabindex="0">')
        out.append(f'<polyline class="trend-hit" points="{pts}"/><polyline class="trend" points="{pts}"/>')
        for x, y, v in zip(xs, years, values):
            out.append(f'<circle class="trend-dot" cx="{x:.1f}" cy="{y_of(v):.1f}" r="4"><title>{_esc(f"{name}, {y}: {v} papers")}</title></circle>')
        out.append(f'<line class="trend trend-key" x1="{kx:.1f}" y1="{ly:.1f}" x2="{kx + 24:.1f}" y2="{ly:.1f}"/>'
                   f'<text class="trend-label" x="{kx + 30:.1f}" y="{ly + 4:.1f}">{_esc(name)}</text>'
                   f'<rect class="trend-label-hit" x="{kx - 4:.1f}" y="{ly - 8:.1f}" width="{right - 16}" height="16"/>')
        out.append("</g>")
    out.append("</svg>")
    return "".join(out)


def _mk(nm, x, y, r=5.2, hol=False, pid=""):
    cls = "bar hollow" if hol else "bar"
    if nm == "linf":
        s = r * 1.78
        sh = f'<rect class="{{c}}" x="{x - s / 2:.1f}" y="{y - s / 2:.1f}" width="{s:.1f}" height="{s:.1f}" rx="1.4"{{f}}/>'
    elif nm == "l1":
        d = r * 1.24
        sh = f'<polygon class="{{c}}" points="{x:.1f},{y - d:.1f} {x + d:.1f},{y:.1f} {x:.1f},{y + d:.1f} {x - d:.1f},{y:.1f}"{{f}}/>'
    elif nm == "l0":
        a, b, c = r * 1.18, r * 1.12, r * 0.88
        sh = f'<polygon class="{{c}}" points="{x:.1f},{y - a:.1f} {x + b:.1f},{y + c:.1f} {x - b:.1f},{y + c:.1f}"{{f}}/>'
    else:
        sh = f'<circle class="{{c}}" cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}"{{f}}/>'
    return sh.format(c=cls, f="") + (sh.format(c="pat", f=f' fill="url(#{pid})"') if pid else "")


def scale_scatter(label, rows):
    import math
    l, fx, bx, ox, top, bot = 54, 524, 536, 586, 30, 42
    h = 400
    by = h - bot
    fr = []
    for d in rows:
        rn = (d.get("radius_norm") or "").split("|")[0].split(":", 1)[0]
        rv = (d.get("radius") or "").strip().lower()
        if rn != "theory" and d["params"] > 0 and rv and rv != "inf":
            fr.append(float(rv))
    lox = min(-3.3, math.floor(math.log10(min(fr))) - 0.2) if fr and min(fr) < 10 ** -3.05 else -3.3
    hix = max(1.25, math.ceil(math.log10(max(fr))) + 0.25) if fr else 2.25
    loy, hiy = 3.0, 10.45
    xf = lambda v: l + (fx - l) * (math.log10(v) - lox) / (hix - lox)
    yf = lambda v: by - (by - top) * (math.log10(max(v, 10 ** loy)) - loy) / (hiy - loy)
    all_xt = [(-5, "10⁻⁵"), (-4, "10⁻⁴"), (-3, "10⁻³"), (-2, "10⁻²"), (-1, "10⁻¹"), (0, "1"), (1, "10"), (2, "10²"), (3, "10³")]
    xt = [(e, t) for e, t in all_xt if lox + 0.05 <= e <= hix - 0.05]
    yt = [(3, "1K"), (4, "10K"), (5, "100K"), (6, "1M"), (7, "10M"), (8, "100M"), (9, "1B"), (10, "10B")]
    pid = f"ap-sc-{zlib.crc32(label.encode()) % 99991}"
    out = [f'<svg class="chart scale scatter" viewBox="0 0 {WIDTH} {h}" role="img" aria-label="{_esc(label)}">', _apdef(pid)]
    for e, t in yt:
        y = yf(10 ** e)
        out.append(f'<line class="{"axis" if e == 3 else "grid"}" x1="{l}" y1="{y:.1f}" x2="{ox + 20}" y2="{y:.1f}"/>'
                   f'<text x="{l - 6}" y="{y + 3.5:.1f}" text-anchor="end">{t}</text>')
    for e, t in xt:
        x = xf(10 ** e)
        out.append(f'<line class="grid" x1="{x:.1f}" y1="{top}" x2="{x:.1f}" y2="{by}"/>'
                   f'<text x="{x:.1f}" y="{by + 15}" text-anchor="middle">{t}</text>')
    out.append(f'<line class="axis" x1="{l}" y1="{top}" x2="{l}" y2="{by}"/>'
               f'<line class="grid" x1="{ox}" y1="{top}" x2="{ox}" y2="{by}"/>'
               f'<text x="{ox}" y="{by + 15}" text-anchor="middle">∞</text>'
               f'<line class="axis" x1="{l}" y1="{by}" x2="{bx}" y2="{by}"/>'
               f'<line class="axis" x1="{bx + 12}" y1="{by}" x2="{ox + 20}" y2="{by}"/>'
               f'<path class="axis" d="M{bx - 2},{by + 4} L{bx + 3},{by - 4} M{bx + 9},{by + 4} L{bx + 14},{by - 4}"/>'
               f'<text class="axis-title" x="{(l + fx) / 2:.1f}" y="{h - 6}" text-anchor="middle">Input perturbation radius (ℓp equivalent)</text>'
               f'<text class="axis-title" x="14" y="{(top + by) / 2:.1f}" text-anchor="middle" transform="rotate(-90 14 {(top + by) / 2:.1f})">Model parameters</text>')
    lg = [("l2", "ℓ2", 62), ("linf", "ℓ∞", 104), ("l1", "ℓ1", 146), ("l0", "ℓ0", 188)]
    for nm, t, gx in lg:
        out.append(f'<g class="norm-key">{_mk(nm, gx, 13, 4.4)}<text x="{gx + 8}" y="16.5">{t}</text></g>')
    out.append('<g class="norm-key"><text x="352" y="16.5">Verified / tight:</text>'
               '<circle class="bar" cx="446" cy="13" r="3.1"/><text x="453" y="16.5">10%</text>'
               '<circle class="bar" cx="496" cy="13" r="5.4"/><text x="505" y="16.5">50%</text>'
               '<circle class="bar" cx="552" cy="13" r="7.8"/><text x="563" y="16.5">95%</text></g>')
    pts, th, un = [], [], []
    for d in rows:
        rn = (d.get("radius_norm") or "").split("|")
        head = rn[0].split(":", 1)
        nm, rlbl = head[0], (head[1] if len(head) > 1 else "")
        hol = "hollow" in rn[1:]
        rv = (d.get("radius") or "").strip().lower()
        if nm == "theory":
            th.append(d)
            continue
        if d["params"] <= 0 or not rv:
            un.append(d)
            continue
        px = ox if rv == "inf" else xf(float(rv))
        py = yf(d["params"])
        ts = (d.get("tightness") or "").split("|", 1)
        tv = float(ts[0]) if ts[0] else 0.5
        tlbl = ts[1] if len(ts) > 1 else ""
        mr = 2.8 + 5.2 * tv
        pts.append((d, nm, rlbl, hol, px, py, mr, tlbl))
    nfn = (1 if th else 0) + (1 if un else 0)
    bmax = by - 2 - (13 * nfn + 2 if nfn else 0)
    obs = [(px - mr - 2, py - mr - 2, px + mr + 2, py + mr + 2) for _, _, _, _, px, py, mr, _ in pts]
    placed = []
    def ov(a, b):
        return a[0] < b[2] and a[2] > b[0] and a[1] < b[3] and a[3] > b[1]
    def place(px, py, mr, txt, right_lane=False):
        w = 5.7 * len(txt) + 4
        o = 13 if right_lane else mr + 4
        cands = ([(-o, 3.5 + k, "end") for k in sorted(range(-44, 45, 2), key=abs)] if right_lane else
                 ([(-o, 3.5, "end"), (o, 3.5, "start")] if px > fx - 55 else [(o, 3.5, "start"), (-o, 3.5, "end")])
                 + [(0, -o - 1, "middle"), (0, o + 8, "middle"), (o, -o, "start"), (-o, -o, "end"),
                    (o, o + 7, "start"), (-o, o + 7, "end"), (o + 4, -o - 6, "start"), (-o - 4, -o - 6, "end"),
                    (o + 4, o + 13, "start"), (-o - 4, o + 13, "end"), (0, -o - 11, "middle"), (0, o + 18, "middle"),
                    (o + 8, -o - 12, "start"), (-o - 8, -o - 12, "end"), (o + 8, o + 19, "start"), (-o - 8, o + 19, "end")])
        best = None
        for dx, dy, anc in cands:
            tx, ty = px + dx, py + dy
            x0 = tx if anc == "start" else (tx - w if anc == "end" else tx - w / 2)
            box = (x0, ty - 9.5, x0 + w, ty + 2.5)
            if box[0] < l + 2 or box[2] > WIDTH - 4 or box[1] < top - 2 or box[3] > bmax:
                continue
            if any(ov(box, b) for b in placed) or any(ov(box, b) for b in obs):
                if best is None:
                    best = (tx, ty, anc, box)
                continue
            placed.append(box)
            return tx, ty, anc
        if best is None:
            tx, ty, anc = px + o, py + 3.5, "start"
            box = (tx, ty - 9.5, tx + w, ty + 2.5)
        else:
            tx, ty, anc, box = best
        placed.append(box)
        return tx, ty, anc
    for d, nm, rlbl, hol, px, py, mr, tlbl in sorted(pts, key=lambda z: (-z[6], -z[5], z[4])):
        tip = _esc(f'{d["title"]} ({d["area_name"]}): {d["scale"]}' + (f' | radius {rlbl}' if rlbl else '') + (f' | {tlbl}' if tlbl else ''))
        out.append(f'<a class="scale-item pie-{_esc(d["area"])}" href="#{_esc(d["id"])}" aria-label="{tip}">')
        out.append(f'<title>{tip}</title>')
        out.append(f'<circle class="scale-hit" cx="{px:.1f}" cy="{py:.1f}" r="{max(mr + 4, 11):.1f}"/>')
        out.append(_mk(nm, px, py, mr, hol, pid if d["area"] in AREA_PAT else ""))
        tx, ty, anc = place(px, py, mr, d["short"], px == ox)
        out.append(f'<text class="scale-name" x="{tx:.1f}" y="{ty:.1f}" text-anchor="{anc}">{_esc(d["short"])}</text>')
        out.append("</a>")
    def note_row(pfx, items, ty):
        parts = [f'<text class="scale-none" x="{l + 8}" y="{ty:.1f}">{_esc(pfx)} ']
        for i, d in enumerate(items):
            lbl = d["short"] + (f' ({d["params_note"]})' if d["params"] > 0 and d.get("params_note") else "")
            tip = _esc(f'{d["title"]} ({d["area_name"]}): {d["scale"]}')
            parts.append(f'<a class="scale-item pie-{_esc(d["area"])}" href="#{_esc(d["id"])}" aria-label="{tip}">'
                         f'<title>{tip}</title><tspan>{_esc(lbl)}</tspan></a>' + (", " if i + 1 < len(items) else ""))
        parts.append("</text>")
        out.append("".join(parts))
    fy = by - 6
    if un:
        note_row("Unstated radius/size:", un, fy)
        fy -= 13
    if th:
        note_row("Theory only:", th, fy)
    out.append("</svg>")
    return "".join(out)
