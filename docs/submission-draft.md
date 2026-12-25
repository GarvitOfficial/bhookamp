# Devpost submission draft — Computational Science Challenge 2026

**Title:** Bhookamp — seismic site-response laboratory

**Tagline (one line):** Which buildings will resonate in an earthquake? Bhookamp answers with drift ratios, not adjectives.

**Track:** Computational Physics (secondary: Engineering Simulations)

**Links**
- Source code: `<repo URL>`
- Live demo: `<deployed URL>`
- Demo video: `<video URL or upload>`

**Built with:** TypeScript, React, Vite, Canvas 2D, Web Workers, Vitest — no runtime libraries beyond React. All numerical methods (Haskell–Thomson transfer matrices, finite-difference wave solver, Newmark-β integration, Clough–Penzien motion synthesis, FFT, Monte Carlo) are implemented in the repo.

---

## Inspiration

Two buildings on the same street, built to the same code, can survive the same earthquake very differently — and the reason is usually the ground, not the building. Soft soil traps seismic energy and amplifies shaking in a narrow band of frequencies; a building whose own period lands in that band gets both amplifications at once. We wanted to turn that sentence into something you can move with your hands: a soil column on one side, a building on the other, and the drift ratio in between.

## What it does

Bhookamp is an interactive seismic site-response laboratory with four views.

1. **Wavefield.** A 2D finite-difference solution of the SH wave equation through the soil and bedrock, with buildings on the surface. You can watch the wavefront slow down as it enters soft soil, refract at layer interfaces, and — in the basin preset — get trapped and focused by curved bedrock. The buildings sway with their own computed structural response.
2. **Site response.** The exact transfer function of the layered column, the rock and surface motions, and their spectra. The site's resonance peak and the building's period are marked on the same axis.
3. **Building risk.** A Monte Carlo fragility curve: for 2 to 20 storeys, six synthetic motions are propagated through the site and into a shear-frame model, and the fraction exceeding the 0.4% drift limit of IS 1893:2016 is plotted. On a Delhi-like alluvium profile the risk band lands on 12–16 storeys.
4. **Verification.** The solver is measured against the exact solution of the same equations (mean error 3.9%), the CFL stability limit is demonstrated by stepping past it, and four closed-form limits are checked live.

## How we built it

The numerical core is written from the equations, in plain TypeScript:

- **Layered site response** with Haskell–Thomson transfer matrices and a complex shear modulus, the same formulation as SHAKE. Exact, so the only numerical step in the 1-D pipeline is the FFT.
- **2D SH wave field** with an explicit second-order finite-difference scheme, harmonic averaging of the shear modulus at interfaces, a Cerjan absorbing sponge, and a Gaussian-spread source (a single-node source excites the collocated scheme's checkerboard mode).
- **Buildings** as equivalent shear frames with Rayleigh damping, integrated with Newmark-β and a tridiagonal solve; storey stiffness is set from the target fundamental period, and the closed-form modal frequencies are checked against a numeric eigen-solve.
- **Ground motion** as Clough–Penzien filtered white noise with a Jennings envelope, seeded so every result is reproducible.
- **Fragility** by running the whole chain — motion → site → building → peak drift — for every height and every realization.

The interface is React with hand-rolled SVG charts and a Canvas wavefield; the field solver runs in a Web Worker so scrubbing the timeline stays smooth. There is no charting library and no UI kit: every axis, ramp and panel is drawn from scratch, which is also why the whole build is ~200 kB of JavaScript.

## Challenges

- **Verifying a wave solver honestly.** Comparing against a closed-form solution is easy to fake and hard to do right. The clean comparison is a rigid-base column with a Kelvin–Voigt modulus, whose exact solution the same code can reproduce — so the solver is checked against the equations it actually solves, and the hysteretic model used in the app is checked against its own analytic limits. Getting the damping sign convention right (and discovering that a flipped sign *amplifies* resonances instead of suppressing them) took a careful pass at the transfer matrix.
- **Making a wavefield legible.** Amplitudes span two orders of magnitude between the bedrock and the surface, so a linear colour map shows either a black rectangle or a white one. The field is normalised globally with a compressed transfer curve and quantised into bands so wavefronts read like a seismic section.
- **Keeping the numbers consistent.** A single ground motion and a six-motion median disagree by 50% on peak drift. Both are shown, and labelled, rather than quietly picking the friendlier one.

## Accomplishments

- The solver reproduces the exact layered-column solution to a **3.9% mean error** across eleven frequencies, with the worst case (14.6%) on the sharpest resonance peak.
- The app's own closed-form checks pass: a homogeneous half space amplifies nothing to 4.4 × 10⁻¹⁶, a single layer peaks at Vs/4H with amplitude 1/(impedance ratio), and damping lowers the peak.
- The CFL limit is demonstrated: the same case at dt past dx/(Vs√2) diverges to NaN inside a second.
- A fragility curve that shows a physically meaningful result rather than a monotone line: mid-rise buildings on deep alluvium are the ones at risk, and the risk falls again for the tallest buildings.
- Fourteen unit tests over the physics, including the shear-building modal frequencies against a Jacobi eigen-solve and grid convergence of the wave solver.

## What we learned

That site effects are not a detail. On the same rock motion, the same building can sit at 0.07% drift on rock and 0.5% on alluvium — a factor of seven, purely from the ground. Also that a resonance peak is a narrow target: a building is at risk when its period lands within a few tenths of a second of the site's, and small changes in height move it in and out of that band.

## What's next

- Site-specific profiles from real borehole data (VS30 databases) instead of idealised columns.
- A 2D soil–structure interaction model so buildings on a basin edge feel the lateral wavefield, not just the vertical column response.
- Pushover-based damage states (IO/LS/CP) in place of a single drift limit.
- Export a one-page site report for a given building height, which is the format a municipal reviewer would actually read.
