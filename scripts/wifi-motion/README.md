# WiFi motion test on a laptop (issue #163)

Checks whether people moving show up in a phone↔screen WiFi link, using a Linux laptop's
per-packet signal strength (RSSI). A laptop sees more than the Android TV app or a phone
browser can, so a pass here is the upper bound, not proof the TV can do it.

## Setup

- Laptop on WiFi (`wlan0`) connected to a phone hotspot; the phone about 3 m away, screen on.
- Volume up: a bell marks each step, a "complete" chime means come back into the room.
- About 1.3 MB of mobile data (20 small pings/s through the hotspot keep RSSI fresh).
- One person, and nobody else in the room.

## Run (about 6 minutes)

```bash
PLAN="still:120,walk:60,empty:60,walk:60,still:60" node scripts/wifi-motion/record.mjs > wifi-motion.csv
node scripts/wifi-motion/analyze.mjs wifi-motion.csv
```

| # | Step | What to do |
|---|---|---|
| 1 | still, 2 min | Sit still, hands off the laptop (the DSP calibrates here) |
| 2 | walk, 1 min | Walk back and forth across the laptop↔phone line |
| 3 | empty, 1 min | Leave the room; come back at the chime |
| 4 | walk, 1 min | Walk as in step 2 |
| 5 | still, 1 min | Sit still |

The analysis picks a threshold on steps 1–2 and scores it on steps 3–5 (held out), and
skips the first 10 s of each step. Gate: walking ≥ 3x quiet, with few false alarms.
If a step was disturbed, note which one and leave it out.

## First result (Dec 16, one still minute was not still)

Per-packet RSSI spread over 4 s windows: walking 2.8x above still, 80 % of walking
windows caught, 0 % false, but the threshold was chosen on the same data. Beacon
average and ping timing through the hotspot showed nothing.
