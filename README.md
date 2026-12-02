# Main events · iRacing

iRacing's planners all show every race at once. This one answers one question: **what's worth racing
tonight, or this weekend, and where can I practice that combo first?**

- **Tonight:** races in your evening window (default 6 pm to midnight, your time) longer than a minimum
  (default 20 min), sorted by start time.
- **This weekend:** the same, Friday noon to Sunday night. This is where the endurance races show up.
- **Same combo this week:** under each race, the other series running that track with a car in common, so
  you can practice it on weeknights.

## Where the data comes from

iRacing's season schedule PDF, parsed by `tools/parse-schedule.mjs` into `data/season.json`. iRacing's
Data API would be exact, but it has paused new OAuth clients (seen 2026-12-01), so the PDF it is.

What the PDF can't tell us:

- **Which hour 2-hourly series race on.** About 50 series say "every 2 hours at :30" without saying odd or
  even. The page guesses even and shows "or 9:30?": tap it once you've seen the real time and it's
  remembered on that device.
- **Practice and qualifying lengths.** Not in the PDF.
- **A few tracks.** About 3% of weeks lose the track name to the PDF's layout and show as unreadable.
- **Lap-based races' length in minutes.** Hidden by default; tick "include races set in laps" to see them.

## Run it

```sh
python -m http.server 8765   # then open http://localhost:8765
npm install && npm run check # lint, strict types, tests
npm run parse -- ~/Downloads/SeasonSchedule.pdf   # new season
```
