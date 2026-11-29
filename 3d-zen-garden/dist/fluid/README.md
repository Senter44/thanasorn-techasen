# In-garden particle water

Adapted from the user's `water-glass-animation/fluid-src/bamboo3d` experiment.
`clearGrid`, `p2g_1`, and `p2g_2` retain the Splash MLS-MPM implementation;
geometry, the load-driven tipping mechanism, gravity, pressure, viscosity,
particle/grid transfer, and hollow bamboo collisions are reused.
The original MIT notice is preserved at `../bamboo-3d/SPLASH-LICENSE.txt`.

Garden adaptation: 2,048 particles, eight cells of vertical grid padding,
a small submerged recycling reservoir inside the existing elliptical pond,
and bounded asynchronous GPU readback into the Three.js scene. The original
8,000-particle standalone experiment remains unchanged and accessible in About.
The fountain uses particle physics. At the bamboo end of the pond, actual
particle impacts drive a damped 2D wave simulation with a 1.6-unit radius near
the bamboo end of the pond; the rest of the pond remains decorative. The
simulated heights are uploaded to the GPU and lit per pixel on the existing
ellipse, so the visible ripples are the simulation itself, with no scripted
rings and no displaced mesh. This is still one-way coupling and not a
full-volume simulation of the pond, and there is no separate circular pool or
raised seam.
Local reflections are captured once and refreshed on day/night changes.
Three.js MarchingCubes merges particles into a lit surface (not a second iframe).
Water outside the tube has air drag, so the pour drops into the pond instead of
flying across the rim stones. Water inside the tube is drawn slightly closer to
its axis so the surface cannot show through the bamboo; the simulation itself is
not moved.

The receiving tube is 75% of the original model's size, set by `scale` in
`geometry.mjs`. The collision surface, tipping weight, water load, feeder flow
and the rendered model all follow that one value. The standalone lab in
`../bamboo-3d/` keeps the full-size tube.

Unsupported/lost WebGPU devices leave the portfolio usable with an explicitly
labelled lightweight fallback. Pause and visibility policies stop stepping;
pending readbacks are not presented while paused. Disposal releases GPU buffers
and device resources. No external shader requests or analytics are used.
