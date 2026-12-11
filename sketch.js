const SIZE = 1024;
const TAU = Math.PI * 2;
const flashAudio = new FlashAudio();
let field, nextPhase, lookup, mouse = null, camera = null;
let trackedFinger = null;
let activeHandCells = new Set();
let canvasElement, coherenceTime = 0;
let glowLayer, glowLayerContext, glowFallback;
const GLOW_SIZE = SIZE / 2;
const GLOW_PASSES = [
  { radius: 6, opacity: 0.2 },  // halo effect for each cell.
  { radius: 8, opacity: 0.35 }
];

class Oscillator {
  constructor(site, polygon, neighbors) {   // site: seed(x,y) for current cell, 
                                            // polygon: array of coordinates for cell's boundary
                                            // neighbors: array of neighboring cell indices (neighbors influence phase through coupling)
    this.site = site;
    this.polygon = polygon;
    this.neighbors = neighbors;
    this.phase = random(TAU); // for each oscillator, start with a random position in the direction of a circle.
    //this.omega = TAU * random(0.035, 0.05);  //natural frequency: (0.163,0.188) seconds => pulse period (33-38.5 seconds)
    this.omega = TAU * random(1/34.5, 1/33);  //natural frequency: (0.163,0.188) seconds => pulse period (33-38.5 seconds)
  }

  // Calculate phase rate
  //1. Compare current oscillator's phase with each neighbor 
  //2. Combine their influence with its natural speed, average of sin(phase_neighbor-phase_current)
  // rate = natural speed + coupling strength * average sin(neighbor phase - own phase).
  phaseRate(cells, coupling) {
    let pull = 0;
    for (const neighbor of this.neighbors) {
      pull += Math.sin(cells[neighbor].phase - this.phase);
    }
    return this.omega + coupling * pull / Math.max(1, this.neighbors.length);
  }

  // Reset phase to 0 to start the flash cycle
  flash() { 
    this.phase = 0; 
    flashAudio.tick(this.omega);
  }

  //Render,current phase -> brightness
  // Draw polygon with  given brightness, slightly change size
  brightness() { 
    return Math.max(0, 1 - this.phase / (TAU * 0.14)) ** 2; 
  }

  render(handSelected = false) {
    // Keep the region containing an open palm lit as the hand moves.
    const light = handSelected ? 1 : this.brightness();
    const scale = handSelected ? 0.97 + 0.025 * Math.cos(this.phase) : 0.88 + 0.10 * light;
    const [cx, cy] = this.site;
    //const restingColor = color("#010710");
    //const flashColor = color("#ebcad7");

    const restingColor = color("#020a0a");
    const flashColor = color(handSelected ? "#ff8a32" : "#4ba0e5");
    fill(lerpColor(restingColor, flashColor, light));

    beginShape();
    for (const [x, y] of this.polygon) {
      vertex(cx + (x - cx) * scale, cy + (y - cy) * scale);
    }
    endShape(CLOSE);
    this.renderGlow(light, scale, flashColor);
  }

  renderGlow(light, scale, flashColor) {
    if (light <= 0) return;
    const [r, g, b] = flashColor.levels;
    const [cx, cy] = this.site;
    // Only the lit cells feed the transparent glow layer.
    glowLayerContext.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.min(1, light)})`;
    glowLayerContext.beginPath();
    for (let i = 0; i < this.polygon.length; i++) {
      const [x, y] = this.polygon[i];
      const px = cx + (x - cx) * scale;
      const py = cy + (y - cy) * scale;
      if (i === 0) {
        glowLayerContext.moveTo(px, py);
      } else {
        glowLayerContext.lineTo(px, py);
      }
    }
    glowLayerContext.closePath();
    glowLayerContext.fill();
  }
}

function rebuild() {
  const input = document.querySelector('#count');
  const count = Math.max(4, Math.min(100000, Math.round(input.valueAsNumber || 1000)));
  input.value = count;
  const sites = Array.from({ length: count }, () => [random(1, SIZE - 1), random(1, SIZE - 1)]);
  lookup = d3.Delaunay.from(sites);
  const diagram = lookup.voronoi([0, 0, SIZE, SIZE]);
  field = sites.map((site, i) => new Oscillator(
    site, diagram.cellPolygon(i), Array.from(diagram.neighbors(i))
  ));
  nextPhase = new Float64Array(count);
  activeHandCells.clear();
}

function flashAt(point) {
  field[lookup.find(point.x, point.y)].flash();
}

function canvasPoint(event) {
  const rect = canvasElement.getBoundingClientRect();
  return {
    x: constrain((event.clientX - rect.left) * SIZE / rect.width, 0, SIZE - 1),
    y: constrain((event.clientY - rect.top) * SIZE / rect.height, 0, SIZE - 1)
  };
}

function setup() {
  pixelDensity(1);
  const canvas = createCanvas(SIZE, SIZE);
  canvas.parent('field');
  canvasElement = canvas.elt;
  glowLayer = document.createElement('canvas');
  glowLayer.width = GLOW_SIZE;
  glowLayer.height = GLOW_SIZE;
  glowLayerContext = glowLayer.getContext('2d');
  glowLayerContext.setTransform(GLOW_SIZE / SIZE, 0, 0, GLOW_SIZE / SIZE, 0, 0);
  if (!('filter' in drawingContext)) {
    glowFallback = true;
  }
  noStroke();
  rebuild();
  document.querySelector('#rebuild').addEventListener('click', rebuild);
  const speedInput = document.querySelector('#simulation-speed');
  const speedValue = document.querySelector('#speed-value');
  const updateSpeedValue = () => {
    speedValue.value = speedInput.valueAsNumber.toFixed(1) + '×';
  };
  speedInput.addEventListener('input', updateSpeedValue);
  updateSpeedValue();
  const audioButton = document.querySelector('#audio-toggle');
  audioButton.addEventListener('click', async () => {
    audioButton.disabled = true;
    try {
      await flashAudio.toggle();
      audioButton.textContent = flashAudio.enabled ? 'Mute audio' : 'Enable audio';
      audioButton.setAttribute('aria-pressed', String(flashAudio.enabled));
    } catch (error) {
      audioButton.textContent = 'Retry audio';
      console.error('Could not start flash audio:', error);
    } finally {
      audioButton.disabled = false;
    }
  });
  canvasElement.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvasElement.setPointerCapture(event.pointerId);
    mouse = canvasPoint(event);
    flashAt(mouse);
  });
  canvasElement.addEventListener('pointermove', event => {
    if (mouse && event.isPrimary) mouse = canvasPoint(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvasElement.addEventListener(type, event => {
      if (event.isPrimary) mouse = null;
    });
  }
  const radiusInput = document.querySelector('#influence-radius');
  const updateRadius = () => {
    document.querySelector('#radius-value').textContent = radiusInput.value + ' px';
  };
  radiusInput.addEventListener('input', updateRadius);
  updateRadius();
  for (const [id, suffix] of [['hand-tempo', '×'], ['hand-coupling', '']]) {
    const input = document.querySelector('#' + id);
    const update = () => {
      document.querySelector('#' + id + '-value').textContent = input.valueAsNumber.toFixed(1) + suffix;
    };
    input.addEventListener('input', update);
    update();
  }
}

// Map hand position to oscillator activation while detecting an open palm.
function updateHandFrame(message) {
  const handX = message?.handX;
  const handY = message?.handY;
  const valid = Number.isFinite(handX) && Number.isFinite(handY);
  if (message && message.present && valid) {
    trackedFinger = {
      x: constrain((handX + 1) / 2, 0, 1) * (SIZE - 1),
      y: constrain((handY + 1) / 2, 0, 1) * (SIZE - 1)
    };
  } else {
    trackedFinger = null;
  }
  camera = message && message.gesture === 'open_palm' ? trackedFinger : null;
  const status = document.querySelector('#tracker');
  if (camera) {
    status.textContent = 'Open palm detected';
  } else if (message && message.present) {
    status.textContent = 'Hand detected · open your palm';
  } else {
    status.textContent = 'Waiting for hand';
  }
  drawHandFeedback(document.querySelector('#influence-radius').valueAsNumber, activeHandCells.size, true);
}

function setupHandTracking() {
  const status = document.querySelector('#tracker');
  const button = document.querySelector('#webcam-toggle');
  const updateButton = () => {
    button.textContent = tracker.running ? 'Stop webcam' : 'Enable webcam';
    button.setAttribute('aria-pressed', String(tracker.running));
  };
  const showError = error => {
    camera = null;
    trackedFinger = null;
    const messages = {
      NotAllowedError: 'Camera access blocked. Allow camera access for this site, then retry.',
      NotFoundError: 'No webcam found. Connect a camera, then retry.',
      NotReadableError: 'Webcam unavailable. Close other apps using the camera, then retry.',
      CameraUnsupportedError: 'Webcam access needs HTTPS or localhost and a browser with camera support.',
      CameraDisconnectedError: 'Webcam disconnected. Enable the webcam to try again.'
    };
    status.textContent = messages[error.name] || error.message || 'Hand tracking failed. Check your connection and try enabling the webcam again.';
    updateButton();
    console.error('Webcam hand tracking failed:', error);
  };
  const tracker = new BrowserHandTracker({
    video: document.querySelector('#webcam-preview'),
    onFrame: updateHandFrame,
    onStatus: message => { status.textContent = message; },
    onError: showError,
    onDiagnostics: message => {
      const output = document.querySelector('#tracking-diagnostics');
      if (output) output.textContent = message;
    }
  });
  const toggleTracking = async () => {
    button.disabled = true;
    try {
      if (tracker.running) {
        tracker.stop();
        status.textContent = 'Webcam off · use your mouse or enable webcam';
      } else {
        await tracker.start();
      }
    } catch (error) {
      showError(error);
    } finally {
      button.disabled = false;
      updateButton();
    }
  };
  button.addEventListener('click', toggleTracking);
  // Start only after an explicit visitor click; mouse input works without camera access.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      tracker.stop();
      camera = null; trackedFinger = null;
      status.textContent = 'Webcam stopped while tab was hidden. Enable webcam to restart.';
      button.disabled = false; updateButton();
    }
  });
  window.addEventListener('pagehide', () => {
    tracker.stop();
    status.textContent = 'Webcam off · enable webcam to start tracking';
    button.disabled = false;
    updateButton();
  });
}

// Add broad halos over the original cells.
function applyGlow() {
  drawingContext.save();
  drawingContext.globalCompositeOperation = 'lighter';
  for (const pass of GLOW_PASSES) {
    drawingContext.globalAlpha = pass.opacity;
    if (glowFallback) {
      // Approximate the halo with offset 2D stamps, without p5 filters or WebGL.
      drawingContext.globalAlpha = pass.opacity / 9;
      drawingContext.drawImage(glowLayer, 0, 0, SIZE, SIZE);
      for (let i = 0; i < 8; i++) {
        const angle = i * TAU / 8;
        drawingContext.drawImage(glowLayer,
          Math.cos(angle) * pass.radius, Math.sin(angle) * pass.radius, SIZE, SIZE);
      }
    } else {
      drawingContext.filter = `blur(${pass.radius}px)`;
      drawingContext.drawImage(glowLayer, 0, 0, SIZE, SIZE);
    }
  }
  drawingContext.restore();
}

// Distance is measured from the fingertip to its containing cell's seed in canvas pixels.
// It is a screen-space measurement, not an estimate of physical camera depth.
function drawHandFeedback(radius, selectedCount, previewOnly = false) {
  const overlay = document.querySelector('#webcam-overlay');
  const readout = document.querySelector('#hand-readout');
  const previewContext = overlay?.getContext('2d');
  if (previewContext) previewContext.clearRect(0, 0, overlay.width, overlay.height);
  if (readout) readout.hidden = !trackedFinger;
  if (!trackedFinger) return;
  const { x, y } = trackedFinger;
  const index = lookup ? lookup.find(x, y) : -1;
  const [sx, sy] = index === -1 ? [x, y] : field[index].site;
  const distance = Math.hypot(sx - x, sy - y);
  const tint = camera ? '#ff8a32' : '#ffffff';
  if (readout) {
    readout.textContent = `Tip: ${x.toFixed(0)}, ${y.toFixed(0)}\nTo cell seed: ${distance.toFixed(1)} px · ${selectedCount} active`;
  }
  const paint = (context, markerSize = 7) => {
    context.strokeStyle = tint;
    context.lineWidth = markerSize === 7 ? 2 : 5;
    context.setLineDash([7, 5]);
    context.beginPath(); context.arc(x, y, radius, 0, TAU); context.stroke();
    context.setLineDash([]);
    context.beginPath(); context.moveTo(x, y); context.lineTo(sx, sy); context.stroke();
    context.strokeRect(sx - 4, sy - 4, 8, 8);
    // Dark backing keeps the fingertip node visible against bright cells and video.
    context.fillStyle = '#081014';
    context.beginPath(); context.arc(x, y, markerSize + 5, 0, TAU); context.fill();
    context.fillStyle = tint;
    context.beginPath(); context.arc(x, y, markerSize, 0, TAU); context.fill();
    context.strokeStyle = '#ffffff'; context.stroke();
  };
  if (!previewOnly) {
    drawingContext.save();
    paint(drawingContext);
    drawingContext.restore();
  }
  if (previewContext) {
    previewContext.save();
    previewContext.scale(overlay.width / (SIZE - 1), overlay.height / (SIZE - 1));
    paint(previewContext, 16);
    previewContext.restore();
  }
}

function draw() {
  const dt = Math.min(deltaTime / 1000, 1 / 30);
  const simulationSpeed = document.querySelector('#simulation-speed').valueAsNumber;
  const hand = mouse || camera;
  const influenceRadius = document.querySelector('#influence-radius').valueAsNumber;
  const tempoBoost = document.querySelector('#hand-tempo').valueAsNumber;
  const couplingBoost = document.querySelector('#hand-coupling').valueAsNumber;
  // The closest Voronoi seed owns the polygon containing this canvas point.
  const handCell = camera && !mouse ? lookup.find(camera.x, camera.y) : -1;
  const selectedCells = new Set();
  if (handCell !== -1) {
    for (let i = 0; i < field.length; i++) {
      const [x, y] = field[i].site;
      if (i === handCell || Math.hypot(x - camera.x, y - camera.y) <= influenceRadius) {
        selectedCells.add(i);
        if (!activeHandCells.has(i)) field[i].flash();
      }
    }
  }
  activeHandCells = selectedCells;
  const couplingOn = document.querySelector('#coupling').checked;
  const tickingCells = [];
  for (let i = 0; i < field.length; i++) {
    const cell = field[i];
    const [x, y] = cell.site;
    let distance;
    if (hand) {
      distance = Math.hypot(x - hand.x, y - hand.y);
    } else {
      distance = Infinity;
    }

    // Nearby cells receive the adjustable coupling boost above the resting 0.16.
    const selected = selectedCells.has(i);
    const weight = selected ? (influenceRadius === 0 ? 1 : Math.exp(-0.5 * (distance / influenceRadius) ** 2)) : 0;
    let coupling;
    if (couplingOn) {
      coupling = 0.16 + (influenceRadius > 0 && distance <= influenceRadius
        ? couplingBoost * Math.exp(-0.5 * (distance / influenceRadius) ** 2) : selected ? couplingBoost : 0);
    } else {
      coupling = 0;
    }
    const localSpeed = simulationSpeed * (1 + (tempoBoost - 1) * weight);
    const phase = cell.phase + dt * localSpeed * cell.phaseRate(field, coupling);
    if (phase >= TAU && flashAudio.enabled) tickingCells.push(cell);
    // Wrap negative phases too, keeping the visual flash at the audio boundary.
    nextPhase[i] = ((phase % TAU) + TAU) % TAU;
  }

  background(8, 13, 14);
  glowLayerContext.clearRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < field.length; i++) {
    field[i].phase = nextPhase[i];
    field[i].render(selectedCells.has(i));
  }

  applyGlow(); //glow effect: two layers of cells.
  drawHandFeedback(influenceRadius, selectedCells.size);
  const audioTime = flashAudio.context?.currentTime;
  for (const cell of tickingCells) flashAudio.tick(cell.omega, audioTime);

  coherenceTime += dt;
  //coherence: how closly is the phase of each cells synchronized with each other, 0= no synchronization, 1=perfect synchronization
  if (coherenceTime >= 0.2) {
    coherenceTime = 0;
    let x = 0, y = 0, count = 0;
    for (const cell of field) {
      if (hand && Math.hypot(cell.site[0] - hand.x, cell.site[1] - hand.y) > influenceRadius) continue;
      x += Math.cos(cell.phase);
      y += Math.sin(cell.phase);
      count++;
    }
    const label = hand ? 'Local coherence' : 'Field coherence';
    document.querySelector('#coherence-label').textContent = label;
    document.querySelector('#coherence-value').textContent =
      count > 1 ? (Math.hypot(x, y) / count).toFixed(2) : '—';
  }
}

window.addEventListener('DOMContentLoaded', setupHandTracking, { once: true });
