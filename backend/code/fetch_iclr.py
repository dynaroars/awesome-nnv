import argparse
import collections
import datetime
import difflib
import gzip
import html
import json
import re
import sys
import time
import urllib.parse

from common import ACCEPTED, FRONTEND, JSON_DIR, LAST_YEAR, RAW, ROSTER, WORK, norm_name, norm_title, read_csv, read_json, split_list, write_csv, write_json
from fetch_dblp import fetch
from scan_topics import STRONG_RX, hit

STOP = set("the and for with from that this which their these those into over under using based towards toward via "
           "through while where when what both such than then them they have been were also more most only each other "
           "about across between within without upon show shows shown propose proposed method methods approach "
           "approaches results paper model models learning data task tasks".split())
REJECT = re.compile(r"reject|cannot (be accepted|recommend)|not (be accepted|recommend|ready)", re.I)
CORE = re.compile(r"neural network verif|verif\w+ (of |for )?(deep |artificial )?neural|formal(ly)? verif|bound propagation|\bcrown\b"
                  r"|interval bound|\bibp\b|certified (robust|radius|radii|accuracy|training|defen)|certifiabl[ey] robust|provabl[ey] robust"
                  r"|robustness certif|robustness verif|randomi[sz]ed smoothing|abstract interpretation|abstract domain|zonotope|reachab"
                  r"|barrier (certificate|function)|lyapunov|branch[- ]and[- ]bound|\bsmt\b|\bmilp\b|mixed[- ]integer"
                  r"|lipschitz (constant|bound|network)|1-lipschitz|complete verif|sound(ness)? (and complete|verif|guarantee|bound)"
                  r"|verified (accuracy|robust)|formal guarantee|formal explanation|abductive|neural certificate", re.I)
ACCEPTED_FIELDS = ["venue", "year", "title", "authors", "track", "source_url", "fetched", "note"]


def words(text):
    return {w for w in re.findall(r"[a-z][a-z0-9]{3,}", (text or "").lower()) if w not in STOP}


def val(x):
    return x.get("value") if isinstance(x, dict) else x


def submissions(year, refresh):
    path = RAW / f"openreview/iclr-{year}-submissions.json.gz"
    if path.exists() and not refresh:
        return json.load(gzip.open(path, "rt", encoding="utf-8"))
    from fetch_reviews import login, retry
    v2, _ = login()
    rows = []
    for n in retry(v2.get_all_notes, invitation=f"ICLR.cc/{year}/Conference/-/Submission"):
        c = n.content
        authors = val(c.get("authors")) or []
        rows.append({"forum": n.forum, "number": getattr(n, "number", None), "title": str(val(c.get("title")) or ""),
                     "abstract": str(val(c.get("abstract")) or ""), "venue": str(val(c.get("venue")) or ""),
                     "venueid": str(val(c.get("venueid")) or ""),
                     "authors": [a.get("fullname") or "" if isinstance(a, dict) else str(a) for a in authors]})
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False)
    print(f"ICLR {year}: {len(rows)} submissions from OpenReview", file=sys.stderr)
    return rows


def active():
    aliases = {r["slug"]: split_list(r["aliases"]) for r in read_csv(ROSTER)}
    people = json.loads((FRONTEND / "data" / "researchers.json").read_text(encoding="utf-8"))
    return [{"slug": p["slug"], "name": p["name"], "group": p["group"], "homepage": p.get("homepage") or "",
             "names": {norm_name(n) for n in [p["name"], *aliases.get(p["slug"], [])]}}
            for p in people if int(p.get("recent_papers") or 0) > 0]


def preprints(p, since, refresh):
    q = urllib.parse.urlencode({"search_query": f'au:"{p["name"]}"', "sortBy": "submittedDate", "sortOrder": "descending",
                                "max_results": 60})
    name = f"iclr/arxiv-{p['slug']}.xml"
    cached = (RAW / (name + ".gz")).exists() and not refresh
    data = fetch(f"https://export.arxiv.org/api/query?{q}", name, refresh)
    if not cached:
        time.sleep(3)
    out = []
    for e in re.findall(r"<entry>(.*?)</entry>", (data or b"").decode("utf-8", "replace"), re.S):
        aid = re.search(r"<id>https?://arxiv.org/abs/([^<]+?)(v\d+)?</id>", e)
        date = re.search(r"<published>([^<]+)</published>", e)
        authors = [clean(a) for a in re.findall(r"<name>(.*?)</name>", e, re.S)]
        if not aid or not date or date.group(1)[:10] < since or not any(norm_name(a) in p["names"] for a in authors):
            continue
        out.append({"id": aid.group(1), "date": date.group(1)[:10], "title": clean(re.search(r"<title>(.*?)</title>", e, re.S).group(1)),
                    "abstract": clean(re.search(r"<summary>(.*?)</summary>", e, re.S).group(1)), "authors": authors,
                    "comment": clean((re.search(r"<arxiv:comment[^>]*>(.*?)</arxiv:comment>", e, re.S) or [None, ""])[1])})
    return out


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(text or "")).strip()


def homepage(p, refresh):
    if not p["homepage"]:
        return ""
    data = fetch(p["homepage"], f"iclr/home-{p['slug']}.html", refresh)
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", (data or b"").decode("utf-8", "replace"), flags=re.S | re.I)
    return norm_title(re.sub(r"<[^>]+>", " ", text))


def fuzzy(subs, entries):
    index, vocab = collections.defaultdict(set), []
    for k, s in enumerate(subs):
        w = words(s["title"] + " " + s["abstract"])
        vocab.append(words(s["abstract"]))
        for x in w:
            index[x].add(k)
    rare = {x: 1 / len(ks) for x, ks in index.items()}
    exact = {norm_title(s["title"]): k for k, s in enumerate(subs)}
    found = {}
    for e in entries:
        score = collections.Counter()
        for x in words(e["title"] + " " + e["abstract"]):
            for k in index.get(x, ()):
                score[k] += rare[x]
        picks = [k for k, _ in score.most_common(15)]
        if norm_title(e["title"]) in exact:
            picks.append(exact[norm_title(e["title"])])
        mine = words(e["abstract"])
        for k in dict.fromkeys(picks):
            s = subs[k]
            jac = len(vocab[k] & mine) / max(len(vocab[k] | mine), 1)
            sim = difflib.SequenceMatcher(None, norm_title(s["title"]), norm_title(e["title"])).ratio()
            if jac >= 0.4 or sim >= 0.85 or (sim >= 0.6 and jac >= 0.25):
                old = found.get((s["forum"], e["id"]))
                if not old or (sim, jac) > (old["title_sim"], old["abstract_sim"]):
                    found[(s["forum"], e["id"])] = {"forum": s["forum"], "preprint": e, "title_sim": round(sim, 2), "abstract_sim": round(jac, 2)}
    return list(found.values())


def scan(subs):
    out = []
    for s in subs:
        kind, core = hit(s["title"]), len({m.group(0).lower() for m in CORE.finditer(s["title"] + " . " + s["abstract"])})
        if kind or core >= 2 or STRONG_RX.search(s["abstract"]):
            out.append({"forum": s["forum"], "number": s["number"], "title": s["title"], "abstract": s["abstract"],
                        "kind": kind or "abstract"})
    return out


def entries_of(data, since=""):
    out = []
    for e in re.findall(r"<entry>(.*?)</entry>", (data or b"").decode("utf-8", "replace"), re.S):
        aid = re.search(r"<id>https?://arxiv.org/abs/([^<]+?)(v\d+)?</id>", e)
        date = re.search(r"<published>([^<]+)</published>", e)
        if not aid or not date or date.group(1)[:10] < since:
            continue
        out.append({"id": aid.group(1), "date": date.group(1)[:10], "title": clean(re.search(r"<title>(.*?)</title>", e, re.S).group(1)),
                    "abstract": clean(re.search(r"<summary>(.*?)</summary>", e, re.S).group(1)),
                    "authors": [clean(a) for a in re.findall(r"<name>(.*?)</name>", e, re.S)],
                    "comment": clean((re.search(r"<arxiv:comment[^>]*>(.*?)</arxiv:comment>", e, re.S) or [None, ""])[1])})
    return out


def find_preprint(s, refresh):
    plain = re.sub(r"\$[^$]*\$", " ", s["title"])
    title = re.sub(r"[^A-Za-z0-9]+", " ", plain).strip()
    coined = list(dict.fromkeys(re.findall(r"\b(?:[A-Z][a-z]*[A-Z][A-Za-z]*(?:-[A-Za-z]+)?|[A-Z][a-z]+-[A-Z][A-Za-z]+)\b", plain + " " + s["abstract"])))[:2]
    long = sorted({w for w in title.split() if len(w) > 5}, key=len, reverse=True)[:5]
    queries = [f'ti:"{title}"'] + [f'all:"{c}"' for c in coined] + ([" AND ".join(f"ti:{w}" for w in long)] if len(long) >= 3 else [])
    mine, best = words(s["abstract"]), None
    for k, q in enumerate(queries):
        name = f"iclr/find-{s['forum']}-{k}.xml"
        cached = (RAW / (name + ".gz")).exists() and not refresh
        data = fetch("https://export.arxiv.org/api/query?" + urllib.parse.urlencode({"search_query": q, "max_results": 15}), name, refresh)
        if not cached:
            time.sleep(3)
        for e in entries_of(data):
            theirs = words(e["abstract"])
            jac = len(mine & theirs) / max(len(mine | theirs), 1)
            sim = difflib.SequenceMatcher(None, norm_title(s["title"]), norm_title(e["title"])).ratio()
            if (jac >= 0.4 or sim >= 0.85 or (sim >= 0.6 and jac >= 0.25)) and (not best or (sim, jac) > (best["title_sim"], best["abstract_sim"])):
                best = {"preprint": e["id"], "preprint_title": e["title"], "preprint_authors": e["authors"], "comment": e["comment"],
                        "title_sim": round(sim, 2), "abstract_sim": round(jac, 2)}
        if best:
            break
    return best


def bulk(year, refresh):
    path = RAW / f"openreview/iclr-{year}-decisions.json.gz"
    if path.exists() and not refresh:
        return json.load(gzip.open(path, "rt", encoding="utf-8"))
    from fetch_reviews import login, retry
    v2, _ = login()
    out = {}
    for n in retry(v2.get_all_notes, invitation=f"ICLR.cc/{year}/Conference/-/Submission", details="directReplies"):
        scores, final = [], ""
        for r in (n.details or {}).get("directReplies") or []:
            invs, c = r.get("invitations") or [r.get("invitation", "")], r.get("content") or {}
            if any(i.endswith("Official_Review") for i in invs):
                k = next((k for k in ("rating", "recommendation", "overall_assessment", "score") if k in c), None)
                m = re.match(r"\s*(-?\d+(\.\d+)?)", str(val(c[k]))) if k else None
                if m:
                    scores.append(float(m.group(1)))
            if any(i.endswith("Decision") for i in invs) and "everyone" in (r.get("readers") or []):
                final = str(val(c.get("decision")) or "")
        out[n.forum] = {"decision": final, "scores": scores}
    with gzip.open(path, "wt", encoding="utf-8") as f:
        json.dump(out, f)
    print(f"ICLR {year}: decisions and review scores of {len(out)} submissions", file=sys.stderr)
    return out


def mean(scores):
    return round(sum(scores) / len(scores), 2) if scores else None


def decisions(forums, year, refresh, wanted=()):
    path = WORK / f"iclr_{year}_decisions.json"
    known = {} if refresh or not path.exists() else json.loads(path.read_text(encoding="utf-8"))
    todo = [f for f in forums if f not in known or known[f]["decision"] == "pending" or "meta-review" in known[f]["decision"] or known[f]["decision"] == "unclear" or ("reviews" not in known[f] and f in wanted)]
    if not todo:
        return known
    cache = bulk(year, False)
    from fetch_reviews import invitations, login, retry
    v2, _ = login()
    for f in todo:
        d, final = {"decision": "pending", "venue": "", "authors": [], "metareview": "", "reviews": []}, ""
        for n in retry(v2.get_all_notes, forum=f):
            invs = invitations(n)
            if n.id == n.forum:
                d["venue"] = str(val(n.content.get("venue")) or "")
                vid = str(val(n.content.get("venueid")) or "")
                shown = n.content.get("authors") or {}
                if not (isinstance(shown, dict) and shown.get("readers") and "everyone" not in shown["readers"]):
                    d["authors"] = [a.get("fullname") or "" if isinstance(a, dict) else str(a) for a in val(shown) or []]
                if vid.endswith(("Withdrawn_Submission", "Desk_Rejected_Submission", "Rejected_Submission")):
                    d["decision"] = vid.rsplit("/", 1)[-1].replace("_Submission", "").lower()
                elif vid.endswith("/Conference"):
                    d["decision"] = "accept"
            elif "everyone" not in (n.readers or []):
                continue
            elif any(i.endswith("Official_Review") for i in invs):
                c = n.content
                k = next((k for k in ("rating", "recommendation", "overall_assessment", "score") if k in c), None)
                m = re.match(r"\s*(-?\d+(\.\d+)?)", str(val(c[k]))) if k else None
                q = re.match(r"\s*(-?\d+(\.\d+)?)", str(val(c.get("confidence")) or ""))
                if m:
                    d["reviews"].append([float(m.group(1)), float(q.group(1)) if q else None])
            elif any(i.endswith("Decision") for i in invs):
                final = str(val(n.content.get("decision")) or "").strip()
            elif any(i.endswith("Meta_Review") for i in invs):
                d["metareview"] = " ".join(str(val(v)) for v in n.content.values())
        if d["decision"] == "pending" and not final:
            final = (cache.get(f) or {}).get("decision", "")
        if d["decision"] == "pending" and final:
            d["decision"] = final.lower()
        elif d["decision"] == "pending" and d["metareview"]:
            end = d["metareview"][-400:]
            d["decision"] = "reject (meta-review)" if REJECT.search(end) else "accept (meta-review)" if re.search("accept", end, re.I) else "unclear"
        known[f] = d
        time.sleep(0.5)
    write_json(path, known)
    return known


def add(year, forums, report):
    rows = read_csv(ACCEPTED)
    by = {m["forum"]: m for m in report}
    for f in forums:
        m = by[f]
        old = next((r for r in rows if r["venue"] == "iclr" and int(r["year"]) == year and norm_title(r["title"]) == norm_title(m["title"])), None)
        if old and (old["authors"] or not (m["authors"] or m["preprint_authors"])):
            continue
        if old:
            rows.remove(old)
        official = bool(m["authors"]) or not m["preprint"]
        rows.append({"venue": "iclr", "year": str(year), "title": m["title"], "authors": "; ".join(m["authors"] or m["preprint_authors"]),
                     "track": "main", "source_url": f"https://openreview.net/forum?id={f}", "fetched": datetime.date.today().isoformat(),
                     "note": f"OpenReview submission {m['number']}: {m['decision']}" + ("" if m["authors"] or m["preprint"] else "; OpenReview does not show the authors yet")
                             + ("" if official else f"; authors from arXiv:{m['preprint']} (\"{m['preprint_title']}\"), OpenReview does not show them yet")})
        print(f"added: {m['title']}", file=sys.stderr)
    write_csv(ACCEPTED, ACCEPTED_FIELDS, rows)


def main():
    ap = argparse.ArgumentParser(description="Match the ICLR submissions on OpenReview to the arXiv preprints and homepages of the researchers with an NNV paper in the last year.")
    ap.add_argument("--year", type=int, default=LAST_YEAR + 1)
    ap.add_argument("--refresh", action="store_true", help="read OpenReview, arXiv and the homepages again")
    ap.add_argument("--add", nargs="+", metavar="FORUM", help="write these matched forums to accepted.csv")
    args = ap.parse_args()
    out = WORK / f"iclr_{args.year}.json"
    if args.add:
        add(args.year, args.add, json.loads(out.read_text(encoding="utf-8")))
        return
    subs = [s for s in submissions(args.year, args.refresh) if s["title"] and not s["venueid"].endswith(("Withdrawn_Submission", "Desk_Rejected_Submission"))]
    by = {s["forum"]: s for s in subs}
    people = active()
    print(f"{len(subs)} live submissions, {len(people)} researchers with an NNV paper in the last year", file=sys.stderr)
    since = f"{args.year - 2}-01-01"
    entries, who = {}, collections.defaultdict(set)
    for p in people:
        for e in preprints(p, since, args.refresh):
            entries[e["id"]] = e
            who[e["id"]].add(p["slug"])
    print(f"{len(entries)} arXiv preprints since {since}", file=sys.stderr)
    matches = {}
    for f in fuzzy(subs, list(entries.values())):
        e = f["preprint"]
        m = matches.get(f["forum"])
        if m and (m["title_sim"], m["abstract_sim"]) >= (f["title_sim"], f["abstract_sim"]):
            m["researchers"] = sorted(set(m["researchers"]) | who[e["id"]])
            continue
        matches[f["forum"]] = {"forum": f["forum"], "preprint": e["id"], "preprint_title": e["title"], "preprint_authors": e["authors"],
                               "comment": e["comment"], "title_sim": f["title_sim"], "abstract_sim": f["abstract_sim"],
                               "researchers": sorted(who[e["id"]] | set((m or {}).get("researchers", []))), "pages": []}
    long = [(norm_title(s["title"]), s["forum"]) for s in subs if len(norm_title(s["title"])) >= 25]
    for p in people:
        text = homepage(p, args.refresh)
        if not text:
            continue
        for t, forum in long:
            if t in text:
                m = matches.setdefault(forum, {"forum": forum, "preprint": "", "preprint_title": "", "preprint_authors": [], "comment": "",
                                               "title_sim": 0, "abstract_sim": 0, "researchers": [], "pages": []})
                m["researchers"] = sorted(set(m["researchers"]) | {p["slug"]})
                m["pages"].append(p["homepage"])
    scope = read_json(WORK / f"iclr_{args.year}_scope.json", {})
    scores = bulk(args.year, args.refresh)
    scanned = [{**c, "scope": scope.get(c["forum"], ""), "decision": (scores.get(c["forum"]) or {}).get("decision", ""),
                "mean": mean((scores.get(c["forum"]) or {}).get("scores"))} for c in scan(subs)]
    scanned.sort(key=lambda c: -(c["mean"] or 0))
    write_json(WORK / f"iclr_{args.year}_scan.json", scanned)
    print(f"{len(scanned)} submissions pass the keyword scan, {sum(1 for c in scanned if c['forum'] not in scope)} without a scope label", file=sys.stderr)
    for forum, label in scope.items():
        if label != "no" and forum in by:
            matches.setdefault(forum, {"forum": forum, "preprint": "", "preprint_title": "", "preprint_authors": [], "comment": "",
                                       "title_sim": 0, "abstract_sim": 0, "researchers": [], "pages": []})
    names = {n: p["slug"] for p in people for n in p["names"]}
    for forum, m in matches.items():
        if not m["preprint"] and scope.get(forum) == "yes" and (scores.get(forum) or {}).get("decision", "").startswith(("Accept", "Conditional")):
            found = find_preprint(by[forum], args.refresh)
            if found:
                m.update(found)
                m["researchers"] = sorted(set(m["researchers"]) | {names[norm_name(a)] for a in found["preprint_authors"] if norm_name(a) in names})
    known = decisions(sorted(matches), args.year, args.refresh, {f for f, v in scope.items() if v == "yes"})
    shown = {f: known[f]["reviews"] for f in sorted(matches) if scope.get(f) == "yes" and known[f]["decision"].startswith("accept") and known[f].get("reviews")}
    write_json(JSON_DIR / "review_scores.json", {**read_json(JSON_DIR / "review_scores.json", {}), **shown})
    group = {p["slug"]: p["group"] for p in people}
    report = []
    for forum, m in matches.items():
        s, d = by[forum], known[forum]
        report.append({**m, "number": s["number"], "title": s["title"], "abstract": s["abstract"], "decision": d["decision"], "venue": d["venue"],
                       "authors": d["authors"], "metareview": d["metareview"], "prefilter": hit(s["title"], True), "scope": scope.get(forum, ""),
                       "groups": sorted({group[x] for x in m["researchers"]})})
    report.sort(key=lambda m: (not m["decision"].startswith("accept"), not m["prefilter"], m["title"].lower()))
    write_json(out, report)
    for m in report:
        print(f"{m['decision'][:22]:22} {m['scope'] or '-':5} {m['prefilter'] or '-':7} {m['forum']} {m['title'][:70]} | {', '.join(m['researchers'])} | "
              f"arXiv:{m['preprint']} title {m['title_sim']} abstract {m['abstract_sim']}{' | page' if m['pages'] else ''}")
    print(f"{len(report)} matched submissions -> {out}", file=sys.stderr)


if __name__ == "__main__":
    main()
