#!/usr/bin/env python3
"""Create the workbook that becomes the shared Google Sheet (upload it to Drive, converted to Sheets).

Tabs:
    papers_notes    one row per paper: verification status and notes
    segments_notes  one row per segment: automatic type, verified type, role, notes
    drive_ids       file name -> Drive file id of each slide PNG (filled by tools/drive_ids.gs)
    vocabulary      allowed values
"""
import json
import sys
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.worksheet.datavalidation import DataValidation

TYPE_NAMES = {"s": "slide", "e": "slide_embedded_video", "v": "full_frame_video", "p": "full_frame_speaker"}
ROLES = ["content", "paratext", "demonstration"]
STATUS = ["to_check", "checked"]

data = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
out = Path(sys.argv[2] if len(sys.argv) > 2 else "chi2021_slides_annotations.xlsx")
papers = json.loads((data / "papers.json").read_text(encoding="utf-8"))
segments = json.loads((data / "segments.json").read_text(encoding="utf-8"))

wb = Workbook()
ws = wb.active
ws.title = "papers_notes"
ws.append(["content_id", "title", "session", "status", "has_demo_verified", "note", "annotator"])
for p in papers:
    ws.append([p["id"], p["title"], p["session"], "to_check", "", "", ""])

ss = wb.create_sheet("segments_notes")
ss.append(["content_id", "segment", "start_s", "end_s", "auto_type", "verified_type", "role", "note", "annotator"])
for p in papers:
    for seg, t, a, b in segments.get(p["id"], []):
        ss.append([p["id"], seg, a, b, TYPE_NAMES[t], "", "", "", ""])

ds = wb.create_sheet("drive_ids")
ds.append(["name", "id"])

vs = wb.create_sheet("vocabulary")
vs.append(["type", "role", "status", "has_demo_verified"])
for i in range(max(len(TYPE_NAMES), len(ROLES))):
    vs.append([list(TYPE_NAMES.values())[i] if i < len(TYPE_NAMES) else "",
               ROLES[i] if i < len(ROLES) else "",
               STATUS[i] if i < len(STATUS) else "",
               ["yes", "no"][i] if i < 2 else ""])

for sheet in (ws, ss, ds, vs):
    for c in sheet[1]:
        c.font = Font(bold=True)
    sheet.freeze_panes = "A2"

def validation(sheet, col, ref, n):
    dv = DataValidation(type="list", formula1=ref, allow_blank=True)
    sheet.add_data_validation(dv)
    dv.add(f"{col}2:{col}{n + 1}")

validation(ws, "D", "=vocabulary!$C$2:$C$3", len(papers))
validation(ws, "E", "=vocabulary!$D$2:$D$3", len(papers))
validation(ss, "F", "=vocabulary!$A$2:$A$5", ss.max_row)
validation(ss, "G", "=vocabulary!$B$2:$B$4", ss.max_row)
wb.save(out)
print(f"{out}: {ws.max_row - 1} papers, {ss.max_row - 1} segments")
