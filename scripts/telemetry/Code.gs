/**
 * LoopBot playtest stats + feedback receiver (Google Apps Script, bound to a Google Sheet).
 * Setup steps are in scripts/telemetry/README.md.
 *
 * The game POSTs JSON as text/plain:
 *   { kind: 'events', id, version, platform, events: [{ type, floor, t, ... }] }
 *   { kind: 'feedback', id, version, platform, mood, floor, floorTitle, message, os, device, webview, screen }
 *   { kind: 'error', id, version, platform, message, where, os, device, webview, screen }
 * (id on feedback is empty when the player turned stats off; os/device/webview/screen come from
 * game builds made after 1.1.1, so older rows leave those columns blank.)
 * Events go to the "Events" tab, feedback to "Feedback" (and an email to FEEDBACK_EMAIL),
 * uncaught script errors from players' phones to "Errors".
 * "Floors" is a summary tab built by setup(): who tried each floor, who cleared it, who got stuck.
 * "Funnel" is the first-minutes and return summary (one column per app version a player started
 * on), rebuilt by setup() and then once a day by a timer that setup() adds. Run refreshFunnel()
 * to update it on the spot.
 */

var FEEDBACK_EMAIL = 'kisstudios98@gmail.com';
var EVENT_COLS = ['received', 'install', 'version', 'platform', 'clientTime', 'type', 'floor', 'result', 'stars', 'runs', 'hints', 'seconds', 'commands', 'steps', 'run', 'tier', 'free', 'cleared'];
// New columns only ever go on the end, so rows saved before them still line up.
var FEEDBACK_COLS = ['received', 'version', 'platform', 'mood', 'floor', 'floorTitle', 'message', 'install', 'os', 'device', 'webview', 'screen'];
var ERROR_COLS = ['received', 'install', 'version', 'platform', 'message', 'where', 'os', 'device', 'webview', 'screen'];
// replay_saved, link_opened, cozy_on and first_launch_skip are for features still to come: accepted
// now so a later game build can send them without redeploying this script.
var TYPES = { session: 1, floor_start: 1, run: 1, hint: 1, floor_clear: 1, floor_leave: 1, under_par: 1, share: 1, replay_saved: 1, link_opened: 1, cozy_on: 1, first_launch_skip: 1, web_store: 1 };
// The web daily (kisstudios.net/loopbot/daily) sends platform 'web-daily'. Its players get their own
// Funnel column and stay out of the app columns, since they never see Floor 1.
var WEB_DAILY = 'web-daily';
var FLOORS = 50;

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Real payloads are a few KB; anything huge is someone poking at the public URL.
    if (!e.postData || e.postData.contents.length > 100000) return ContentService.createTextOutput('bad request');
    var body = JSON.parse(e.postData.contents);
    if (body.kind === 'events') saveEvents_(body);
    else if (body.kind === 'feedback') saveFeedback_(body);
    else if (body.kind === 'error') saveError_(body);
    return ContentService.createTextOutput('ok');
  } catch (err) {
    return ContentService.createTextOutput('bad request');
  } finally {
    lock.releaseLock();
  }
}

/** A quick check that the web app is up: open its URL in a browser. */
function doGet() {
  return ContentService.createTextOutput('LoopBot stats endpoint is running.');
}

// Text from players never starts with = + - @ (or a tab or line break before one), so the sheet,
// or Excel after a CSV download, never runs it as a formula.
function clean_(v, max) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  var s = String(v).slice(0, max || 64);
  return /^[\s]*[=+\-@]|^[\t\r]/.test(s) ? "'" + s : s;
}

function sheet_(name, cols) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(cols);
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < cols.length) {
    // A tab made by an older script: add the newer headings on the end of row 1.
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
  }
  return sh;
}

/** The phone details a game build sends with feedback and errors (blank from older builds). */
function deviceCols_(body) {
  return [clean_(body.os, 40), clean_(body.device, 40), clean_(body.webview, 40), clean_(body.screen, 24)];
}

function saveEvents_(body) {
  var events = Array.isArray(body.events) ? body.events.slice(0, 100) : [];
  var now = new Date();
  var rows = [];
  events.forEach(function (ev) {
    if (!ev || !TYPES[ev.type]) return;
    rows.push([
      now,
      clean_(body.id),
      clean_(body.version, 16),
      clean_(body.platform, 16),
      typeof ev.t === 'number' ? new Date(ev.t) : '',
      ev.type,
      clean_(ev.floor, 32),
      clean_(ev.result, 16),
      clean_(ev.stars),
      clean_(ev.runs),
      clean_(ev.hints),
      clean_(ev.seconds),
      clean_(ev.commands),
      clean_(ev.steps),
      clean_(ev.run),
      clean_(ev.tier),
      clean_(ev.free),
      clean_(ev.cleared),
    ]);
  });
  if (!rows.length) return;
  var sh = sheet_('Events', EVENT_COLS);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, EVENT_COLS.length).setValues(rows);
}

function saveFeedback_(body) {
  var message = clean_(body.message, 2000);
  if (!message) return;
  var row = [new Date(), clean_(body.version, 16), clean_(body.platform, 16), clean_(body.mood, 16), clean_(body.floor, 32), clean_(body.floorTitle, 64), message, clean_(body.id)].concat(deviceCols_(body));
  sheet_('Feedback', FEEDBACK_COLS).appendRow(row);
  try {
    MailApp.sendEmail(
      FEEDBACK_EMAIL,
      'LoopBot feedback: ' + row[3] + (row[4] ? ' on ' + row[5] + ' (' + row[4] + ')' : ''),
      message + '\n\n---\nVersion ' + row[1] + ' (' + row[2] + ')' + (row[8] ? '\n' + [row[8], row[9], row[11]].filter(String).join(', ') : '') + (row[7] ? '\nInstall ' + row[7] : '') + '\n' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
    );
  } catch (err) {
    // Out of daily email quota: it is still in the sheet.
  }
}

function saveError_(body) {
  var message = clean_(body.message, 300);
  if (!message) return;
  sheet_('Errors', ERROR_COLS).appendRow([new Date(), clean_(body.id), clean_(body.version, 16), clean_(body.platform, 16), message, clean_(body.where, 200)].concat(deviceCols_(body)));
}

/** Run once from the editor: makes the Events, Feedback, Floors and Funnel tabs, and the daily Funnel timer. */
function setup() {
  sheet_('Events', EVENT_COLS);
  sheet_('Feedback', FEEDBACK_COLS);
  sheet_('Errors', ERROR_COLS);
  setupFloors_();
  refreshFunnel();
  // One timer a day keeps the Funnel tab fresh. Old timers for it are removed first, so running
  // setup() again never stacks them.
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (tr.getHandlerFunction() === 'refreshFunnel') ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('refreshFunnel').timeBased().everyDays(1).atHour(6).create();
}

function setupFloors_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  // Rebuilt from scratch each time: clear() leaves a Sheets table (Format > Convert to table) in place,
  // and a table's typed columns refuse setNumberFormat. Everything on this tab is made here anyway.
  var old = ss.getSheetByName('Floors');
  if (old) ss.deleteSheet(old);
  var sh = ss.insertSheet('Floors', 0);
  var head = ['floor', 'players tried', 'players cleared', 'players stuck', 'stuck %', 'avg runs to clear', 'avg minutes to clear', 'hints used', 'crashed runs', 'gave up visits'];
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sh.setFrozenRows(1);
  // Events columns: B install, F type, G floor, H result, J runs, L seconds, R cleared
  var rows = [];
  for (var i = 1; i <= FLOORS; i++) {
    var r = i + 1;
    var f = 'A' + r;
    rows.push([
      't1-f' + (i < 10 ? '0' : '') + i,
      '=IFERROR(COUNTUNIQUE(FILTER(Events!B:B, Events!F:F="floor_start", Events!G:G=' + f + ')), 0)',
      '=IFERROR(COUNTUNIQUE(FILTER(Events!B:B, Events!F:F="floor_clear", Events!G:G=' + f + ')), 0)',
      '=B' + r + '-C' + r,
      '=IF(B' + r + '=0, "", D' + r + '/B' + r + ')',
      '=IFERROR(AVERAGEIFS(Events!J:J, Events!F:F, "floor_clear", Events!G:G, ' + f + '), "")',
      '=IFERROR(AVERAGEIFS(Events!L:L, Events!F:F, "floor_clear", Events!G:G, ' + f + ')/60, "")',
      '=COUNTIFS(Events!F:F, "hint", Events!G:G, ' + f + ')',
      '=COUNTIFS(Events!F:F, "run", Events!G:G, ' + f + ', Events!H:H, "crashed")',
      '=COUNTIFS(Events!F:F, "floor_leave", Events!G:G, ' + f + ', Events!R:R, FALSE)',
    ]);
  }
  sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  sh.getRange(2, 5, rows.length, 1).setNumberFormat('0%');
  sh.getRange(2, 6, rows.length, 2).setNumberFormat('0.0');
  // The floors where the most players got stuck light up red.
  var rule = SpreadsheetApp.newConditionalFormatRule()
    .setGradientMinpointWithValue('#ffffff', SpreadsheetApp.InterpolationType.NUMBER, '0')
    .setGradientMaxpointWithValue('#e67c73', SpreadsheetApp.InterpolationType.NUMBER, '0.6')
    .setRanges([sh.getRange(2, 5, rows.length, 1)])
    .build();
  sh.setConditionalFormatRules([rule]);
  sh.autoResizeColumns(1, head.length);
}

// --- Funnel ---
// Per install: when it first appeared, which version it started on, and what it did in its first
// half hour (players often open the app twice in the first minute, so the next 'session' event is
// no use as the end of a first session) and on later days.
// Days are calendar days in the script's time zone (File > Project settings).

/** Install ids to leave out of the Funnel (your own test phones), e.g. ['ea9c505b-...']. */
var FUNNEL_SKIP = [];
var FIRST_SESSION_MS = 30 * 60 * 1000;

function refreshFunnel() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ev = ss.getSheetByName('Events');
  var data = ev && ev.getLastRow() > 1 ? ev.getRange(2, 1, ev.getLastRow() - 1, EVENT_COLS.length).getValues() : [];
  var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
  var skip = {};
  FUNNEL_SKIP.forEach(function (id) {
    skip[id] = true;
  });

  // Group rows by install, in time order.
  var by = {};
  data.forEach(function (r) {
    var id = r[1];
    if (!id || skip[id]) return;
    var t = r[4] instanceof Date ? r[4] : r[0] instanceof Date ? r[0] : null;
    if (!t) return;
    (by[id] = by[id] || []).push({ t: t.getTime(), version: String(r[2]), platform: String(r[3]), type: r[5], floor: String(r[6]), result: String(r[7]) });
  });

  var dayOf = function (ms) {
    return Utilities.formatDate(new Date(ms), tz, 'yyyy-MM-dd');
  };
  var dayNum = function (ymd) {
    var p = ymd.split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000;
  };
  var today = dayNum(dayOf(Date.now()));

  var players = Object.keys(by).map(function (id) {
    var rows = by[id].sort(function (a, b) {
      return a.t - b.t;
    });
    var start = rows[0].t;
    var end = start + FIRST_SESSION_MS;
    var firstFloorAt = null;
    var firstDay = dayNum(dayOf(start));
    var p = { web: rows[0].platform === WEB_DAILY, version: rows[0].version, age: today - firstDay, firstRunSec: null, run1: false, f5first: false, f1open: false, f1clear: false, f2open: false, f2clear: false, d1: false, d7: false, dailySolved: false, dailyShared: false, shared: false, extra: {} };
    rows.forEach(function (r) {
      var first = r.t < end;
      var d = dayNum(dayOf(r.t)) - firstDay;
      if (d === 1) p.d1 = true;
      if (d >= 7) p.d7 = true;
      if (r.type === 'floor_start' && firstFloorAt === null) firstFloorAt = r.t;
      if (r.type === 'run' && first && !p.run1) {
        p.run1 = true;
        if (firstFloorAt !== null) p.firstRunSec = Math.round((r.t - firstFloorAt) / 1000);
      }
      if (r.type === 'floor_start' && r.floor === 't1-f01') p.f1open = true;
      if (r.type === 'floor_start' && r.floor === 't1-f02') p.f2open = true;
      if (r.type === 'floor_start' && r.floor === 't1-f05' && first) p.f5first = true;
      if (r.type === 'floor_clear' && r.floor === 't1-f01') p.f1clear = true;
      if (r.type === 'floor_clear' && r.floor === 't1-f02') p.f2clear = true;
      if (r.type === 'floor_clear' && /^daily-/.test(r.floor) && !/^daily-warmup-/.test(r.floor)) p.dailySolved = true;
      if (r.type === 'share') {
        p.shared = true;
        if (r.result === 'daily' || r.result === 'boss') p.dailyShared = true;
      }
      if (r.type === 'replay_saved' || r.type === 'link_opened' || r.type === 'cozy_on' || r.type === 'first_launch_skip' || r.type === 'web_store') p.extra[r.type] = true;
    });
    return p;
  });

  // Columns: everyone, then one per starting version (newest first).
  var versions = {};
  players.forEach(function (p) {
    versions[p.version] = true;
  });
  var vlist = Object.keys(versions).sort(function (a, b) {
    var x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (var i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0);
    return 0;
  });
  var web = players.filter(function (p) { return p.web; });
  players = players.filter(function (p) { return !p.web; });
  var groups = [{ name: 'All players', list: players }].concat(
    vlist.map(function (v) {
      return { name: 'Started on ' + v, list: players.filter(function (p) { return p.version === v; }) };
    }).filter(function (g) { return g.list.length; }),
    web.length ? [{ name: 'Web daily', list: web }] : []
  );

  var rate = function (list, eligible, hit) {
    var d = list.filter(eligible);
    if (!d.length) return '';
    var n = d.filter(hit).length;
    return Math.round((100 * n) / d.length) + '% (' + n + '/' + d.length + ')';
  };
  var all = function () { return true; };
  var median = function (list) {
    var xs = list.map(function (p) { return p.firstRunSec; }).filter(function (x) { return x !== null; }).sort(function (a, b) { return a - b; });
    if (!xs.length) return '';
    var m = xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
    return m + ' s (' + xs.length + ' players)';
  };
  var count = function (type) {
    return function (list) {
      var n = list.filter(function (p) { return p.extra[type]; }).length;
      return n ? String(n) : '';
    };
  };

  var METRICS = [
    ['Players (installs)', '', function (l) { return String(l.length); }],
    ['Pressed Run in first session', '95%', function (l) { return rate(l, all, function (p) { return p.run1; }); }],
    ['Median time to first Run (from opening the first floor)', '10 s', median],
    ['Cleared Floor 1 (of players who opened it)', '90%', function (l) { return rate(l, function (p) { return p.f1open; }, function (p) { return p.f1clear; }); }],
    ['Cleared Floor 2 (of players who opened it)', '', function (l) { return rate(l, function (p) { return p.f2open; }, function (p) { return p.f2clear; }); }],
    ['Reached Floor 5 in first session', '60%', function (l) { return rate(l, all, function (p) { return p.f5first; }); }],
    ['Back the next day (players 2+ days old)', '35%', function (l) { return rate(l, function (p) { return p.age >= 2; }, function (p) { return p.d1; }); }],
    ['Back a week or more later (players 8+ days old)', '15%', function (l) { return rate(l, function (p) { return p.age >= 8; }, function (p) { return p.d7; }); }],
    ['Daily solvers who shared a daily', '10%', function (l) { return rate(l, function (p) { return p.dailySolved; }, function (p) { return p.dailyShared; }); }],
    ['Players who shared anything', '', function (l) { return rate(l, all, function (p) { return p.shared; }); }],
    ['Saved a replay (feature not built yet)', '', count('replay_saved')],
    ['Opened a shared daily link', '', count('link_opened')],
    ['Tapped a store or beta link (web daily)', '', count('web_store')],
    ['Turned on cozy mode (feature not built yet)', '', count('cozy_on')],
    ['First launch went straight to Floor 1 (builds from 1.1.3)', '', count('first_launch_skip')],
    ['Store page to install', '30%', function (l) { return l === players ? 'See Play Console > Store performance and App Store Connect > Analytics' : ''; }],
  ];

  var head = ['metric', 'target'].concat(groups.map(function (g) { return g.name; }));
  var rows = METRICS.map(function (m) {
    return [m[0], m[1]].concat(groups.map(function (g) { return m[2](g.list); }));
  });
  rows.push(['']);
  rows.push(['Updated ' + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm') + '. First session = the first 30 minutes. Days are calendar days.']);
  var width = head.length;
  rows = rows.map(function (r) {
    while (r.length < width) r.push('');
    return r;
  });

  var sh = ss.getSheetByName('Funnel') || ss.insertSheet('Funnel', 1);
  sh.clear();
  sh.getRange(1, 1, 1, width).setValues([head]).setFontWeight('bold');
  sh.getRange(2, 1, rows.length, width).setValues(rows);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
  sh.autoResizeColumns(1, width);
}
