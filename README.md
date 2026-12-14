# CHI 2021 talk slides

Browser for a dataset of slides extracted from the recorded presentations of the 743 CHI 2021 papers.
The page lists the papers with their metadata and filters, and shows each talk as a sequence of
segments (slides, slides with an embedded video, full-frame video, full-frame speaker), with the
slide images loaded from Google Drive.

## How it fits together

| Part | Where | Updated by |
|---|---|---|
| Paper metadata and automatic segmentation | `data/papers.json`, `data/segments.json` | `tools/build_data.py`, after new videos are downloaded and scanned |
| Verified types, roles, notes | Google Sheet "CHI 2021 slides annotations", tabs `papers_notes` and `segments_notes` | the annotators, directly in the sheet |
| Slide images | a Google Drive folder, one PNG per slide (`<content_id>_<segment>.png`) | the scan script |
| Image name to Drive id | tab `drive_ids` of the same sheet | `tools/drive_ids.gs` (Apps Script, run from the sheet) |

The page reads the sheet live, so a change in the sheet appears on the next page load.
Verified values override the automatic ones (a `verified_type` overrides `auto_type`,
`has_demo_verified` overrides the automatic demo flag).

## Annotating

In `segments_notes`, fill `verified_type` only where the automatic type is wrong
(`slide`, `slide_embedded_video`, `full_frame_video`, `full_frame_speaker`), `role`
(`content`, `paratext`, `demonstration`), and `note`. In `papers_notes`, set `status` to
`checked` once a talk has been reviewed, and `has_demo_verified` to `yes` or `no`.
Put your name in `annotator`.

## Updating the data

```
python tools/build_data.py --work ~/Movies/chi2021_slides
git add data && git commit -m "Update data" && git push
```

After new slides are uploaded to the Drive folder, run `listSlideIds` again in the sheet's Apps Script.

## Sources and rights

Paper metadata comes from the CHI 2021 program published by ACM SIGCHI under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
Slides are frames of the presentation videos and remain the property of their authors.
