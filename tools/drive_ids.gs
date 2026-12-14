/**
 * Fills the "drive_ids" tab of the annotation sheet with the Drive id of every slide PNG.
 *
 * Setup (once): in the Google Sheet, Extensions > Apps Script, paste this file, set
 * SLIDES_FOLDER_ID below (the id in the URL of the Drive folder that holds the slides),
 * save, then run listSlideIds. Google asks for permission the first time.
 * If it stops with "Not finished", run it again: it resumes where it stopped.
 * Run it again after adding slides to the folder.
 */
const SLIDES_FOLDER_ID = 'PASTE_THE_FOLDER_ID_HERE';
const NAME_PATTERN = /^\d+_\d{3}\.png$/;

function listSlideIds() {
  const sheet = SpreadsheetApp.getActive().getSheetByName('drive_ids');
  const props = PropertiesService.getScriptProperties();
  const started = Date.now();
  let queue = JSON.parse(props.getProperty('queue') || 'null');
  if (!queue) {  // fresh run: start from the root folder, clear the tab
    queue = [SLIDES_FOLDER_ID];
    sheet.getRange(2, 1, Math.max(1, sheet.getLastRow()), 2).clearContent();
  }
  while (queue.length) {
    const folder = DriveApp.getFolderById(queue[0]);
    const subs = folder.getFolders();
    while (subs.hasNext()) queue.push(subs.next().getId());
    const rows = [];
    const files = folder.getFilesByType(MimeType.PNG);
    while (files.hasNext()) {
      const f = files.next();
      if (NAME_PATTERN.test(f.getName())) rows.push([f.getName(), f.getId()]);
    }
    if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 2).setValues(rows);
    queue.shift();
    if (Date.now() - started > 4.5 * 60 * 1000 && queue.length) {
      props.setProperty('queue', JSON.stringify(queue));
      SpreadsheetApp.getActive().toast(`Not finished: ${queue.length} folders left. Run again.`);
      return;
    }
  }
  props.deleteProperty('queue');
  SpreadsheetApp.getActive().toast(`Done: ${sheet.getLastRow() - 1} slides listed.`);
}
