# Motion review — beat, onset and loop checks

This integrates the local-only path of [Mort1d/motion-graphics-skills](https://github.com/Mort1d/motion-graphics-skills) ref-sheet and [Motionsmith](https://github.com/manuvegax/motionsmith) audio_check/loop_check. Their MIT licenses accompany the upstream scripts.

```json
{"id":"motion-review","operation":"review","feature":"motion-analysis","source":"exports/final.mp4","output":"critic/motion","bpm":128,"first":0,"event_times":[0,0.46875,0.9375]}
```

The common production runner only permits a real project-local video. The native analyzer produces shot and timeline sheets, shot pace, moving-frame ratio, hit detection, beat alignment and loudness statistics. Motionsmith measures frequency bands, stereo correlation, edge samples and audio onsets. When event_times are provided as actual visual event seconds, the measurement compares them with audible attacks. Select feature loop-analysis for a requested seamless loop, which additionally measures seam step and near-seam speed. A failed seam returns failure and keeps its diagnostic JSON.

Check warnings against the intended choreography and inspect the contact sheets visually. The analysis is a signal measurement, not listening or an aesthetic decision. This complements the existing GenStudio critic and final delivery gates.
