#!/usr/bin/env python3
"""Rebuild data/papers.json and data/segments.json from the local pipeline outputs.

Run it from the repository root after new videos are downloaded and scanned:
    python tools/build_data.py --work ~/Movies/chi2021_slides

Inputs (in the work folder):
    chi2021_session_sample.csv        list of the 743 papers (title, authors, DOI, session, video)
    chi2021_videos/manifest.jsonl     download log (one record per downloaded video)
    scans/videos.csv                  one line per scanned video
    scans/segments.csv                one line per segment
    scans/segment_labels.csv          automatic second-pass labels (partial_slide, duplicate, transition)
    scans/video_flags.csv             automatic per-talk flags (black_border)
"""
import argparse
import csv
import json
from pathlib import Path

TYPES = {"slide": "s", "slide_embedded_video": "e", "full_frame_video": "v", "full_frame_speaker": "p"}
LABELS = {"partial_slide": "a", "duplicate": "d", "transition": "t", "snapshot": "n"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True, help="folder that holds the download and scan outputs")
    ap.add_argument("--out", default="data")
    args = ap.parse_args()
    work, out = Path(args.work).expanduser(), Path(args.out)
    out.mkdir(exist_ok=True)

    papers = list(csv.DictReader(open(work / "chi2021_session_sample.csv", encoding="utf-8")))
    downloads = {}
    manifest = work / "chi2021_videos" / "manifest.jsonl"
    if manifest.exists():
        for line in manifest.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rec = json.loads(line)
                if rec.get("status") == "ok":
                    downloads[rec["content_id"]] = rec
    scans = {}
    if (work / "scans" / "videos.csv").exists():
        scans = {r["content_id"]: r for r in csv.DictReader(open(work / "scans" / "videos.csv", encoding="utf-8"))}
    segments = {}
    if (work / "scans" / "segments.csv").exists():
        for r in csv.DictReader(open(work / "scans" / "segments.csv", encoding="utf-8")):
            segments.setdefault(r["content_id"], []).append(
                [int(r["segment"]), TYPES[r["type"]], float(r["start_s"]), float(r["end_s"])])
    labels_csv = work / "scans" / "segment_labels.csv"
    if labels_csv.exists():
        labels = {(r["content_id"], int(r["segment"])): LABELS[r["label"]] for r in csv.DictReader(open(labels_csv, encoding="utf-8"))}
        for cid, segs in segments.items():
            for s in segs:
                s[1] = labels.get((cid, s[0]), s[1])
    flags = {}
    if (work / "scans" / "video_flags.csv").exists():
        flags = {r["content_id"]: r for r in csv.DictReader(open(work / "scans" / "video_flags.csv", encoding="utf-8"))}

    rows = []
    for p in papers:
        cid = p["content_id"]
        d, s = downloads.get(cid), scans.get(cid)
        rows.append({
            "id": cid,
            "title": p["title"],
            "authors": p["authors"],
            "doi": p["doi"],
            "session": p["session"],
            "video": p["video_url"],
            "duration": int(p["video_seconds"]) if p["video_seconds"] else None,
            "downloaded": bool(d),
            "height": d.get("height") if d else None,
            "scanned": bool(s),
            "n": ({k: int(s[f"n_{t}"]) for t, k in TYPES.items()} if s else None),
            "excluded": (float(s["share_excluded"]) if s and s["share_excluded"] != "" else None),
            "inset": bool(s and s["inset_xywh_320x180"]),
            "black_border": (flags[cid]["black_border"] == "1") if cid in flags else None,
            "border_sides": (json.loads(flags[cid]["border_sides"]) if cid in flags and flags[cid]["border_sides"] else None),
        })
    (out / "papers.json").write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (out / "segments.json").write_text(json.dumps(segments, separators=(",", ":")), encoding="utf-8")
    print(f"{len(rows)} papers, {sum(r['downloaded'] for r in rows)} downloaded, "
          f"{sum(r['scanned'] for r in rows)} scanned, {sum(len(v) for v in segments.values())} segments")


if __name__ == "__main__":
    main()
