# Bhookamp

**An interactive seismic site-response laboratory: how soft ground and building height decide which buildings resonate in an earthquake.**

Bhookamp solves the shear-wave equation through a layered soil column, propagates synthetic rock-outcrop motions to the surface, pushes the resulting surface acceleration into a lumped-mass structural frame, and reports **inter-storey drift ratio** against the IS 1893:2016 code limit. Every number in the interface is computed live in the browser from the soil profile and ground motion parameters, and the numerical solver is verified against closed-form solutions inside the app itself.

![Bhookamp Overview](docs/screenshots/00-cover.png)

---

## Table of Contents

- [The Problem](#the-problem)
- [Key Features](#key-features)
- [Architecture & Computational Workflow](#architecture--computational-workflow)
- [The Science & Physics](#the-science--physics)
- [Verification & Validation](#verification--validation)
- [Key Results](#key-results)
- [Tech Stack & Project Structure](#tech-stack--project-structure)
- [Gallery](#gallery)
- [Running Locally](#running-locally)
- [Limitations](#limitations)
- [References](#references)

---

## The Problem

Two buildings on the same street, built to the same structural code, can survive the same earthquake very differently. The decisive factor is often not the building — it is the ground underneath it.

A soft soil layer over stiff bedrock traps seismic energy and amplifies shaking within a narrow frequency band governed by the layer's thickness and shear-wave velocity ($f_0 \approx V_s / 4H$). A 120 m alluvium column with an average $V_s \approx 300\text{ m/s}$ resonates around **0.6–0.8 Hz**. Meanwhile, a building's fundamental period scales with its height ($\approx 0.1\text{ s}$ per storey), placing a 10–14 storey building directly on top of the ground's resonance peak. When site amplification and structural resonance coincide, their effects multiply.

Delhi sits in Seismic Zone IV atop hundreds of metres of Indo-Gangetic alluvium. The practical engineering question for such cities is not merely *"how strong will the earthquake be?"* but *"which buildings, on which ground, will resonate?"* Bhookamp makes that question tangible and interactive: adjust the soil profile, tune the ground motion, vary building height, and observe inter-storey drift demand cross the code limit in real time.

---

## Key Features

### 01 · 2D Wavefield Simulation
- Explicit 2nd-order finite-difference time-domain (FDTD) solver for the 2D SH wave equation on a 300 × 105 grid ($dx = 4\text{ m}$) running off the main thread in a dedicated Web Worker.
- Watch seismic wavefronts radiate from the bedrock, slow down upon entering soft alluvium, refract across layer interfaces, and get trapped and focused by curved bedrock in the **Sedimentary Basin** preset.
- Interactive playback and timeline scrubbing with four surface buildings (4, 7, 11, and 15 storeys) swaying with their own computed Newmark-$\beta$ structural response.

![Wavefield Alluvium](docs/screenshots/01-wavefield-alluvium.png)

### 02 · 1D Site Response Analysis
- Exact 1D transfer function $|H(f)|$ for an arbitrary stack of horizontal viscoelastic layers over an elastic half-space using Haskell–Thomson transfer matrices.
- Side-by-side comparison of rock-outcrop and surface ground motions (time histories and Fourier amplitude spectra), with site resonance frequency and building period overlaid on the same axis.
- Interactive **Soil Profile Editor** to switch between presets (*Alluvial Plain*, *Sedimentary Basin*, *Rock Reference*) or customize layer thickness, shear-wave velocity ($V_s$), density ($\rho$), and damping ($\zeta$).

![Site Response](docs/screenshots/03-site-response.png)

### 03 · Building Risk & Monte Carlo Fragility
- Evaluates an equivalent $N$-storey shear frame integrated via unconditionally stable Newmark-$\beta$ (average acceleration) with Rayleigh damping and a tridiagonal solver at every time step.
- Computes a live **Monte Carlo fragility curve** across building heights from 2 to 20 storeys (6 synthetic ground-motion realizations per height), plotting the probability of exceeding the **0.4% inter-storey drift limit** (IS 1893:2016) alongside median drift and roof displacement.

![Building Risk](docs/screenshots/04-building-risk.png)

### 04 · Live Numerical Verification
- Benchmarks the 1D finite-difference wave solver directly against the closed-form Kelvin–Voigt rigid-base column solution across 11 frequencies (0.3–3.2 Hz).
- Demonstrates the **Courant–Friedrichs–Lewy (CFL)** stability boundary live by running the solver both below and above $\Delta t_{\max} = \Delta x / (V_s \sqrt{2})$.
- Executes four exact analytical checks on every profile change (homogeneous half-space unity, quarter-wavelength resonance peak, site period $4H/V_s$, and damping attenuation).

![Verification](docs/screenshots/05-verification.png)

---

## Architecture & Computational Workflow

### System Architecture

```mermaid
flowchart LR
    UI["React UI & Controls"] --> State["Scenario State (Profile, PGA, fg, Storeys)"]
    State --> Worker["Web Worker (field.worker.ts)"]
    State --> Pipe1D["1D Site-Response Pipeline (response.ts)"]
    State --> Verify["Live Verification Suite (verify.ts)"]

    Worker --> FDTD["2D SH FDTD Solver (fdtd.ts)"]
    FDTD --> Canvas["Canvas 2D Wavefield & Swaying Buildings"]

    Pipe1D --> Motion["Clough-Penzien Motion (motion.ts)"]
    Pipe1D --> HT["Haskell-Thomson |H(f)| (profiles.ts)"]
    HT --> FFT["Spectral Convolution (fft.ts)"]
    Motion --> FFT
    FFT --> Building["Newmark-Beta Shear Frame (building.ts)"]
    Building --> Charts["Hand-Rolled SVG Charts (Chart.tsx)"]

    Verify --> Col1D["1D FD Column (column.ts)"]
    Col1D --> Exact["Closed-Form KV & Limits"]
```

### Simulation & Fragility Workflow

```mermaid
flowchart TD
    A["Input: Soil Profile + Rock PGA + fg + Building Storeys"] --> B["Synthesize Seeded Rock Motion (Clough-Penzien + Jennings)"]
    B --> C["Forward FFT to Frequency Domain"]
    A --> D["Compute Layer Transfer Matrix H(f) via Haskell-Thomson"]
    C --> E["Multiply Rock Spectrum by H(f)"]
    D --> E
    E --> F["Inverse FFT to Surface Acceleration Time History"]
    F --> G["Integrate N-Storey Shear Frame via Newmark-Beta"]
    G --> H["Extract Peak Inter-Storey Drift Ratio"]
    H --> I{"Monte Carlo Loop: 2..20 Storeys x 6 Seeds"}
    I --> J["Fragility Curve: P(Drift > 0.4%) vs Building Height"]
```

---

## The Science & Physics

### 1. Wave Propagation in Layered Soil
Vertically propagating SH waves through a stack of horizontal layers—each parameterized by thickness $h$, density $\rho$, shear-wave velocity $V_s$, and hysteretic damping $\zeta$—obey:

$$\rho \frac{\partial^2 u}{\partial t^2} = \frac{\partial}{\partial z} \left( \mu^* \frac{\partial u}{\partial z} \right), \qquad \mu^* = \rho V_s^2 (1 - 2i\zeta)$$

Using the Haskell–Thomson transfer-matrix formulation, each layer $j$ contributes a $2 \times 2$ matrix relating shear stress and displacement across its interfaces:

$$M_j = \begin{bmatrix} \cos(k^* h) & -\dfrac{\sin(k^* h)}{k^* \mu^*} \\ k^* \mu^* \sin(k^* h) & \cos(k^* h) \end{bmatrix}, \qquad k^* = \frac{\omega}{V_s^*}, \quad V_s^* = V_s \sqrt{1 - 2i\zeta}$$

With zero traction at the free surface, the exact surface-to-rock-outcrop transfer function is:

$$H(\omega) = \frac{1}{M_{22} + M_{21} / (i \omega Z_{\text{rock}})}, \qquad Z_{\text{rock}} = \rho_{\text{rock}} V_{s,\text{rock}}$$

This is the classical formulation of **SHAKE** (Schnabel, Lysmer & Seed, 1972). Because $H(\omega)$ is exact for linear viscoelastic layered media, the only numerical approximation in the 1D site-response pipeline is the discrete FFT.

For the **2D Wavefield**, Bhookamp solves the 2D SH wave equation on a $300 \times 105$ grid ($\Delta x = 4\text{ m}$) using an explicit 2nd-order finite-difference scheme, harmonic averaging of shear modulus $\mu$ across layer interfaces, Cerjan absorbing boundary sponges on open edges, and a Gaussian-distributed Ricker source to prevent collocated checkerboard modes.

### 2. Equivalent Shear-Frame Building Model
Each building is modeled as an $N$-storey lumped-mass shear frame with uniform floor mass $m$, uniform storey stiffness $k$, and Rayleigh damping ($\alpha M + \beta K$). Equations of motion are integrated with **Newmark-$\beta$** ($\gamma = 0.5, \beta = 0.25$, unconditionally stable) using a tridiagonal Thomas solve at every time step.

Storey stiffness $k$ is calibrated so the fundamental period matches the empirical rule $T_1 = 0.1 N\text{ s}$. The closed-form modal frequencies of a uniform shear building:

$$\omega_n = 2\sqrt{\frac{k}{m}} \sin\!\left( \frac{(2n - 1)\pi}{2(2N + 1)} \right)$$

are verified directly against a numerical Jacobi eigensolver in the test suite. Structural demand is reported as **inter-storey drift ratio** ($\Delta_{\text{storey}} / h_{\text{storey}}$) against the **0.4%** limit specified in **IS 1893:2016**.

### 3. Synthetic Ground Motion
Rock-outcrop accelerograms are synthesized as **Clough–Penzien** filtered white noise shaped by a **Jennings** trapezoidal-exponential amplitude envelope and scaled to the target Peak Ground Acceleration (PGA). Every realization uses a deterministic PRNG seed so results are 100% reproducible.

---

## Verification & Validation

Verification is built directly into the application (Tab 04) and backed by an automated physics test suite (`npm test`).

### 1. Numerical Solver vs. Closed-Form Solution
A rigid-base soil column with a Kelvin–Voigt constitutive modulus has an exact analytical transfer function that the 1D finite-difference code can be benchmarked against directly. Driving the column across 11 frequencies from 0.3 Hz to 3.2 Hz ($\Delta x = 1\text{ m}$, $\Delta t = 0.16\text{ ms}$, Courant number $0.07$) yields:

| Metric | Measured Result |
| --- | --- |
| **Mean relative error** | **3.3% – 3.9%** across 11 frequencies |
| **Worst-case error** | **14.6%** (on the sharpest resonance peak, where sensitivity is highest) |
| **Time step / CFL** | **0.16 ms** at $dx = 1\text{ m}$ (Courant number **0.07**) |

### 2. CFL Stability Demonstration
Re-running the exact same column with $\Delta t$ stepped past the explicit stability limit $\Delta t < \Delta x / (V_s \sqrt{2})$ demonstrates numerical blow-up directly: the stable run remains bounded at $|u| \approx 3.6 \times 10^{-4}$, whereas the over-stepped run diverges to `NaN` within one second.

### 3. Live Closed-Form Checks
- **Homogeneous half-space:** A layer matching bedrock properties produces zero amplification ($|H| = 1$, max deviation $4.4 \times 10^{-16}$).
- **Quarter-wavelength resonance:** A single soft layer peaks at $f_0 = V_s / (4H)$ with amplitude equal to the inverse impedance ratio.
- **Site period:** Column fundamental period matches $4H / V_s$.
- **Damping monotonicity:** Increasing hysteretic damping $\zeta$ strictly lowers the resonant peak.

### 4. Automated Unit Test Suite (`vitest`)
All **14 physics tests** in [src/lib/physics.test.ts](src/lib/physics.test.ts) pass:
- FFT round-trip reconstruction and pure-tone amplitude recovery
- All four analytical transfer-function limits and alluvium site-period sanity
- Deterministic seeded ground-motion PGA scaling
- Shear-building modal frequencies against a numeric Jacobi eigensolver, fundamental period calibration, resonance amplification, and strong-motion stability
- 1D solver accuracy against exact Kelvin–Voigt amplification, CFL blow-up check, and closed-form check suite

---

## Key Results

On the default **Alluvial Plain** preset (120 m of alluvium, $V_s$ increasing from 180 to 420 m/s over 1200 m/s bedrock) subjected to a **0.10 g** rock-outcrop motion:

- **Site resonance:** **0.76 Hz** ($T_{\text{site}} \approx 1.3\text{ s}$) with **4.3×** peak spectral amplification and **0.20 g** surface PGA.
- **Resonant building demand:** A 9-storey building ($T_1 = 0.90\text{ s}$) experiences **0.33%** drift under the primary motion and a **0.52%** median drift across 6 realizations, exceeding the 0.4% code limit in 5 out of 6 motions.
- **Height-dependent fragility:** Exceedance probability peaks at **100%** for **12–16 storey** buildings and drops back to **67%** at 20 storeys as taller structures become too flexible to resonate with the site.
- **Rock Reference comparison:** Switching to the **Rock Reference** preset drops peak amplification to **1.08×**, 9-storey drift to **0.15%**, and exceedance probability to **0%** across every building height.

---

## Tech Stack & Project Structure

- **Core:** TypeScript 5.6, React 18, Vite 5
- **Rendering:** HTML5 Canvas 2D (wavefield & animated structures), hand-rolled SVG charts (zero charting dependencies)
- **Concurrency:** Web Workers (`?worker&inline`) for non-blocking 2D FDTD simulation
- **Testing:** Vitest (14 physics & numerical verification tests)
- **Typography:** Self-hosted `Space Grotesk`, `JetBrains Mono`, and `Instrument Serif` (offline-ready, zero external CDN requests)

```text
src/
├── lib/
│   ├── profiles.ts      # Layered soil presets, Haskell-Thomson |H(f)|, closed-form helpers
│   ├── motion.ts        # Clough-Penzien / Jennings ground motion synthesis & Ricker wavelets
│   ├── fft.ts           # Radix-2 Cooley-Tukey FFT & spectral helpers
│   ├── response.ts      # 1D spectral convolution pipeline & Monte Carlo fragility
│   ├── building.ts      # N-storey shear frame, Newmark-beta solver, modal frequencies
│   ├── column.ts        # 1D finite-difference column (verification benchmark)
│   ├── fdtd.ts          # 2D SH wave field with basin geometry & Cerjan absorbing edges
│   ├── verify.ts        # Solver-vs-exact benchmark, CFL blow-up check, closed-form suite
│   └── physics.test.ts  # 14 unit tests covering numerical & physical correctness
├── workers/
│   └── field.worker.ts  # Off-main-thread 2D wavefield stepper
└── components/
    ├── FieldView.tsx    # 01 · 2D Wavefield canvas, timeline scrubber & swaying buildings
    ├── ResponseView.tsx # 02 · Transfer function, time histories & Fourier spectra
    ├── RiskView.tsx     # 03 · Monte Carlo fragility curve & height breakdown table
    ├── VerifyView.tsx   # 04 · Live solver verification, CFL demo & analytic checks
    ├── ProfileEditor.tsx# Interactive soil-layer editor
    ├── Chart.tsx        # Hand-rolled responsive SVG charting component
    └── Mascot.tsx       # Seismograph drum status indicator
```

---

## Gallery

| | |
| --- | --- |
| ![Wavefield Alluvium](docs/screenshots/01-wavefield-alluvium.png) | ![Sedimentary Basin](docs/screenshots/02-wavefield-basin.png) |
| **01 · Alluvial Plain Wavefield** — Wavefronts slow and amplify in soft surface layers | **02 · Sedimentary Basin** — Curved bedrock traps and focuses seismic energy |
| ![Site Response](docs/screenshots/03-site-response.png) | ![Building Risk](docs/screenshots/04-building-risk.png) |
| **03 · Site Response** — Transfer function, time histories, and spectra | **04 · Building Risk** — Monte Carlo fragility curve across 2–20 storeys |
| ![Verification](docs/screenshots/05-verification.png) | ![Rock Reference](docs/screenshots/06-rock-reference.png) |
| **05 · Verification** — FD solver vs. exact solution, CFL check, and analytic limits | **06 · Rock Reference** — Same buildings on rock: 1.08× amplification, 0% exceedance |

---

## Running Locally

```bash
npm install
npm run dev      # Start local dev server (http://localhost:5173)
npm test         # Run 14 physics & numerical verification tests
npm run build    # Type-check and build static bundle into dist/
```

No API keys, backend services, or external network requests are required.

---

## Limitations

- **1D site-response assumption:** Quantitative fragility curves use the 1D vertical shear-wave column (standard for sites away from basin edges), while the 2D wavefield illustrates lateral basin geometry and focusing.
- **Equivalent shear-frame idealization:** Buildings are uniform shear frames suitable for comparing site-height resonance across a city stock, not detailed structural design models.
- **Fixed-base input:** Soil–structure interaction (foundation compliance and kinematic filtering) is not modeled.
- **Idealized soil profiles:** Presets represent typical Indo-Gangetic alluvium shear-wave velocity ranges rather than a specific borehole log.
- **Ensemble size:** The interactive Monte Carlo curve uses 6 realizations per height to keep browser response instantaneous while capturing the resonance band shape.

---

## References

- Schnabel, P.B., Lysmer, J. & Seed, H.B. (1972). *SHAKE: A computer program for earthquake response analysis of horizontally layered sites.* EERC Report 72-12, UC Berkeley.
- Kramer, S.L. (1996). *Geotechnical Earthquake Engineering.* Prentice Hall.
- Kanai, K. (1957); Tajimi, H. (1960). *Model of strong ground motion based on filtered white noise.*
- Clough, R.W. & Penzien, J. (1975). *Dynamics of Structures.*
- Jennings, P.C., Housner, G.W. & Tsai, N.C. (1969). *Simulated earthquake motions.*
- Newmark, N.M. (1959). *A method of computation for structural dynamics.* ASCE Journal of the Engineering Mechanics Division.
- IS 1893:2016. *Criteria for earthquake resistant design of structures*, Bureau of Indian Standards.
- Cerjan, C. et al. (1985). *A nonreflecting boundary condition for discrete acoustic and elastic wave equations.* Geophysics 50.
