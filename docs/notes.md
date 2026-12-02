# Session notes

## 2026-12-01 (evening): idea to first page

**How it started.** He finds iRacing's UI and every planner (week planner, iRacePlan, simdeck) the same:
everything at once. His real flow: prepare for his endurance races, or find a long race to be the main event
of an evening (40 min counts; anything over 20). His idea: answer a few questions, get the fits. We boiled
the questions down to settings that are remembered: when (tonight / weekend), minimum length, categories.

**Data.** The schedule PDF has cars, license, each week's track and length, and race times as free text
(~50 phrasings). The Data API has exact times plus practice length and "qual attached", but new OAuth
clients are paused (oauth.iracing.com client registration page, 12-01). So: parse the PDF.

**Parser state (Season 4 PDF):** 160 series, 1774 weeks, every week has a length. 2 series' times not
understood ("4 Timeslots Per Week"). 52 weeks with an unreadable track. 49 series race every 2 hours with
the hour unknown; checked against his race guide screenshot 12-01 20:21: GT Sprint even (8:00, 10:00 pm CST),
Falken Sports Car Challenge and Super Formula Lights odd (9:30, 9:45).

**Layout quirks handled:** a series name can share a line with the previous week's notes (left column only);
repeated race lengths are a merged cell, so blanks take the previous week's; endurance lengths wrap ("360" …
"mins"); heat races use the feature length (F:30L).

**Later 12-01:** Tomorrow tab (his ask). He pointed at https://iracing.pmsoftwaredevs.com/data/2026_s4.json:
built from the same cadence text with even hours assumed (Falken, SF Lights wrong vs his race guide), no cars,
1397 of 2268 weeks without a length. Its one addition: `special_events` (Chili Bowl 12-15, PCC @ VIR 12-18,
ROAR 01-09, Daytona 24 01-16, …). Offered a "Special events" strip from it; his answer pending.

## Next

- **His call pending:** the special events strip.
- His look at the page: what's missing, what's noise.
- Remote: he set `nosv1/claudes-iraing-calendar` (typo?), which didn't exist at 12-01 21:34. Push once fixed.
- GitHub Pages, so it works on his phone.
- Season 1 2027 PDF when it's out: rerun the parser and read its warnings.
- Ideas parked: owned-content filter; buying guide; next weekend preview; total time incl. practice/qual
  (needs the API).
