# HyperFrames — native local HTML/GSAP render

Native editable HTML composition with paused GSAP timelines, DOM, SVG and Canvas rendering. GenStudio's existing showreel setup installs the tested HyperFrames version 0.10.58 under .genstudio/showreel-tools. Use `python tools/setup_env.py --with-showreel --skip-pip --skip-npm` when the selected operator is unavailable.

```json
{"id":"kinetic","operation":"render","feature":"hyperframes","source":"scenes/kinetic/index.html","output":"scenes/kinetic.mp4","duration":2,"fps":60}
```

The creative visual artifact is an index.html containing the composition root, matching data-duration/width/height and a paused timeline registered in window.__timelines. Scene-specific assets and compositions are mounted from the index folder, shared media from project's assets. Local GSAP is available at assets/vendor/gsap.min.js. Use local media and fonts. Animation should be seekable; all sound remains in the common audio pipeline.

The adapter runs actual HyperFrames check and native render, telemetry is disabled. A successful CLI return is followed by exact frame count, dimensions, frame rate and silent video verification.

Use the existing GenStudio motion-showreel and HyperFrames playbooks, and motion-reel-recipes.md for source methods from Sunwood, garden-skills, gongnyang and opus-5-5-video-templates. Apply the original movement technique to an original brief.
