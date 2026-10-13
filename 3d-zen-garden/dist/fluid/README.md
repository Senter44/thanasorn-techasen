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
particle impacts drive a damped 2D surface-wave simulation with a 1.15-unit
radius; the rest of the pond remains decorative. This is one-way coupling,
not a full-volume particle simulation of the whole pond. The existing ellipse
mesh carries the waves, so there is no separate circular pool or raised seam.
Local reflections are captured once and refreshed on day/night changes.
Three.js MarchingCubes merges particles into a lit surface (not a second iframe).

Unsupported/lost WebGPU devices leave the portfolio usable with an explicitly
labelled lightweight fallback. Pause and visibility policies stop stepping;
pending readbacks are not presented while paused. Disposal releases GPU buffers
and device resources. No external shader requests or analytics are used.
