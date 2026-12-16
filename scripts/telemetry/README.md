# Playtest stats and feedback (Google Sheet)

LoopBot can send anonymous play stats ("where do players get stuck?") and in-game feedback to a
Google Sheet you own. No third-party analytics SDK, no accounts, free. The game code is in
`src/telemetry.ts`; this folder holds the receiving end.

Builds without `VITE_TELEMETRY_URL` (CI, the itch.io demo, a fresh clone) send nothing: the
Settings switch is hidden and "Send feedback" opens an email instead.

## One-time setup (about 5 minutes)

1. In Google Drive, create a new Google Sheet named **LoopBot playtest**.
2. In the sheet: **Extensions > Apps Script**. Delete what's there, paste all of `Code.gs`, save.
3. In the function dropdown pick **setup**, press **Run**, and allow the permissions it asks for
   (it edits this sheet and emails you new feedback). This makes the **Floors**, **Events** and
   **Feedback** tabs.
4. **Deploy > New deployment**, type **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone** (the game has no Google sign-in, so it must be open)
   - Deploy, and copy the **Web app URL** (ends in `/exec`).
5. Open that URL in a browser: it should say "LoopBot stats endpoint is running."
6. In your LoopBot folder, create a file named `.env.local` with one line:

   ```
   VITE_TELEMETRY_URL=https://script.google.com/macros/s/XXXX/exec
   ```

   `.env.local` is git-ignored, so the URL stays out of the repo. Every `npm run build` /
   `npm run android:bundle` / `npm run android:apk` on your machine now includes it.

If you change `Code.gs` later, use **Deploy > Manage deployments > Edit > New version** so the URL
stays the same.

## Reading the results

- **Floors**: one row per floor. *players tried* and *players cleared* count distinct installs;
  *players stuck* is tried minus cleared, and *stuck %* is shaded red as it rises. Sort by it to
  find the floors to fix. Also: average runs and minutes to clear, hints used, crashed runs, and
  visits that ended without a clear.
- **Funnel**: the first-minutes and return numbers, one column for everyone and one per app
  version a player started on, so a new build can be compared with the last. Rows: pressed Run in
  the first session, median time to first Run, Floor 1 and Floor 2 clear rate, reached Floor 5 in
  the first session, back the next day, back a week or more later, daily shares per daily solver,
  and players who shared anything. Each cell reads "64% (18/28)". `setup()` builds it and adds a
  timer that rebuilds it every morning; run **refreshFunnel** to update it on the spot. To leave
  your own test phones out, put their install ids in `FUNNEL_SKIP` at the top of the Funnel code.
- **Events**: raw rows (session, floor_start, run, hint, floor_clear, floor_leave, under_par,
  share). `replay_saved`, `link_opened`, `cozy_on` and `first_launch_skip` are accepted already for
  features still to come.
- **Feedback**: every message, with mood (stuck / bug / idea / love it), floor and app version,
  then (from game builds after 1.1.1) the player's install id, so you can find their floors in
  Events (blank if they turned stats off), and the phone: os, device model, web view version and
  screen size. You also get each one by email at kisstudios98@gmail.com.
- **Errors**: uncaught script errors from players' phones, with the same phone columns on the end.
  Older tabs get the new headings added to row 1 by the first row that needs them.

## What is collected (keep the privacy policy in step)

A random install id made on the device, app version, platform (android/web), and per floor:
starts, run results (cleared / crashed / ended short, command and step counts), hints revealed,
stars, seconds on the floor, and when something was shared (what kind: daily, floor or player-made
floor, never the text or picture). Feedback messages carry mood, floor, version and platform, the install id while stats are on, and
the phone's system version, model, web view version and screen size; error reports carry the same
phone details. The phone's own name (which can include the owner's name) is never read.
No name, email, account, advertising id, device id or location. Players can turn stats off in
Settings; that also deletes the install id and anything not yet sent. Google receives requests to
the script (and with them the device's IP address) as the hosting provider; the script does not
store IP addresses.
