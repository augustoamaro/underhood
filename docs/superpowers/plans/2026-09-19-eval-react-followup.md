# Eval fixes and React follow-up

**Goal:** Resolve the confirmed visual/interaction defects and continue the next React roadmap milestone.
**Spec:** `docs/evals/2026-09-19-visual/README.md`, `docs/react-design.md`, `ROADMAP.md`.
**Architecture:** Keep the local interpreter and immutable trace. Correct modeled controls and garbage collection; choose a readable canvas framing from measured space; add real DOM parity tests and route interactions through the existing animation system.
**Constraints:** No user program runs in host JavaScript. UI remains English. Browser verification uses browser-harness on port 3107. Work remains on `eval/visual-ux-review`.

- [x] Runtime: regressions for checkbox/disabled fidelity, checked events, 60-click collection and retained state/effects; then fixes in interpreter and BrowserPanel.
- [x] Canvas: pure adaptive-framing tests, readable initial code and active panels, explicit overview and compact panel navigation.
- [x] Session/shell: DOM regression for modal keyboard isolation and interaction-limit feedback; accessible compact navigation and collapsible footer.
- [x] React continuation: compare real DOM after interactions and animate Browser → handler through existing transfer model.
- [x] Verify: targeted red/green checks, full test/typecheck/lint/build, Chrome at desktop/tablet/phone sizes, independent code review, updated README/ROADMAP/design and eval follow-up evidence.

The user selected post-interaction parity and Browser → handler animation. Context and additional hooks remain later milestones. Results and evidence are recorded in `docs/evals/2026-09-19-visual/FOLLOWUP.md`.
