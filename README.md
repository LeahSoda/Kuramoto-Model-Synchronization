# Tidal Memories: Kuramoto–Voronoi Synchronization

A self-organizing audiovisual system inspired by Kuramoto synchronization. A Voronoi diagram divides a 1024 × 1024 canvas into cells, each with its own oscillator. Cells begin at different phases and adjust their timing through local coupling with neighboring cells. Phase becomes light, and flashes become short audio ticks.

The Python notebook, [MAT201A_Final_TzulunHuang.ipynb](MAT201A_Final_TzulunHuang.ipynb), explains the model through reproducible simulations, plots, and audio examples. It was prepared by **Tzulun Huang** for the **MAT 201 Media Signal Processing final**. The browser files provide the interactive Kuramoto–Voronoi prototype.

## Run the Python notebook

Create a Python environment and install the notebook tools and scientific libraries:

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install jupyterlab numpy scipy matplotlib ipython
python -m jupyterlab MAT201A_Final_TzulunHuang.ipynb
```

Select the environment's Python 3 kernel and run the cells from top to bottom. Later examples reuse functions and simulation results from earlier cells. The notebook uses generated data and fixed random seeds; its Python examples require no webcam or external dataset. Figures appear inline, and the sonification example produces playable audio clips.

## What the notebook explains

### Phase, coupling, and synchronization

Each oscillator has a phase θᵢ, a natural angular frequency ωᵢ, and a coupling strength Kᵢ. The local Kuramoto model is:

```text
dθᵢ/dt = ωᵢ + (Kᵢ / |Nᵢ|) Σⱼ∈Nᵢ sin(θⱼ − θᵢ)
```

Here, Nᵢ contains the cells sharing an edge with cell i. Neighboring phases change the oscillator's rate, and explicit Euler integration advances its phase by that rate multiplied by a time step.

Section 2 introduces the idea with 36 globally coupled oscillators. It compares coupling strengths of 0, 0.45, and 1.3 using the same starting phases and natural frequencies. Phase-circle plots show how the oscillators align, while a time trace measures their coherence:

```text
R = |(1/N) Σᵢ exp(iθᵢ)|
```

R approaches 1 when phases align. A low value means the phase vectors cancel; it can also occur when separate synchronized groups are out of phase with one another. Coherence describes alignment at a moment in time, while a sustained trace helps show synchronization over time.

### Voronoi geometry and interaction

Section 3 builds a repeatable example with 160 random seed points. SciPy's Delaunay triangulation identifies neighbors corresponding to shared Voronoi edges. The example maps each image sample to its closest seed to display a mosaic of oscillator values.

A synthetic hand position defines a local coupling field. The nearest oscillator resets to phase zero, then the network evolves under the stronger nearby coupling. Three panels show the coupling field, brightness immediately after the reset, and brightness 3.6 simulated seconds later.

Brightness is strongest at phase zero and fades over the first 14% of a cycle. This connects the mathematical phase to the visible pulse. The notebook's interface guide also explains seed count, simulation speed, gesture influence, and local versus field coherence.

### Additional notebook experiments

The notebook also preserves studies beyond the Voronoi prototype:

- **Sections 4–5:** Gray–Scott reaction–diffusion creates spots; peak detection turns those spots into oscillator positions. Clock matching preserves identity as spots move, and noisy Kuramoto simulations compare coupling and phase noise.
- **Section 6:** Event plots and synthesized audio compare independent and coupled clocks. The executable audio example maps reaction–diffusion peak strength to pitch.
- **Section 7:** A synthetic hand sample demonstrates conversion from OSC coordinates to normalized and pixel coordinates.
- **Section 8:** Earlier browser workflow notes describe the broader installation and its signal-processing stages.
- **Section 9:** Illustrative stellar records demonstrate proposed position, brightness, and signal-age mappings.

Some notebook passages describe earlier browser versions, a Python camera bridge, and files outside this checkout. Use the instructions below for the current Kuramoto–Voronoi browser prototype.

## Run the Kuramoto–Voronoi prototype

From the project directory, start a static server:

```sh
python3 -m http.server 5500
```

Open [http://localhost:5500](http://localhost:5500). The page loads p5.js, d3-delaunay, and the optional hand-tracking model from external hosts, so it needs an internet connection.

- **Mouse:** Press a cell to reset its phase and flash it. Hold and move the pointer to change the local coupling area.
- **Webcam:** Click **Enable webcam** and allow camera access. An open palm lights cells around the index fingertip. Camera frames are processed in the browser.
- **Field controls:** Change the seed count and click **Rebuild field** for a new layout. Adjust simulation speed, influence radius, hand tempo boost, and hand coupling boost. Uncheck **Coupling** to disable phase coupling.
- **Sound:** Click **Enable audio** to hear ticks when cells complete cycles or an input triggers a flash.
- **Coherence:** The readout measures the full field at rest and seeds within the influence radius during an active input.

## Project files

| File | Purpose |
|---|---|
| [MAT201A_Final_TzulunHuang.ipynb](MAT201A_Final_TzulunHuang.ipynb) | Python walkthrough with model explanations, simulations, plots, and audio examples. |
| [index.html](index.html) | Browser entry point and Kuramoto–Voronoi controls. |
| [sketch.js](sketch.js) | Voronoi geometry, oscillator updates, interaction, light, glow, and coherence. |
| [browser-hand-tracker.js](browser-hand-tracker.js) | Browser webcam capture and MediaPipe hand recognition. |
| [flash-audio.js](flash-audio.js) | Audio tick synthesis and playback. |
| [style.css](style.css) | Page layout and presentation. |
| [README.md](README.md) | Notebook guide and project setup. |
