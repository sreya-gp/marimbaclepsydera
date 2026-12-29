# marimbaclepsydera

## G1003 — Level 1 Verification Log

| Check | Input | Observed Result |
| :--- | :--- | :--- |
| **Fresh Load & First Hint** | Click `START PERFORMANCE`, then press `1` (or click Node `[1]`) | `showFirstHint` is `true` on start (`"Click or press [1] to open gate"`), then clears to `false` after first gate toggle. |
| **Incorrect Action** | Press `SPACE` before any vessel reaches its target ring | `score: 0`, `goalProgress: 0`, `combo: 1`; status warns `"No vessels within target ring yet. Adjust gates to match!"`. |
| **Restart** | Trigger `resetGame()` | Restores `score: 0`, `goalProgress: 0`, `showFirstHint: true`, and Node `[1]`/`[2]` to `resetValue` (`level: 0.28` / `0.62`). |
| **Winning Sequence** | Meter Node `[1]` to `0.68` (`FLOOD`) and Node `[2]` to `0.34` (`EBB`), then press `SPACE` | `score: 200`, `goalProgress: 2 / 2`, `completed: true`, `running: false`, and HUD readout freezes. |
