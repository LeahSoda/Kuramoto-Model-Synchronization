// Static GitHub Pages version: webcam frames and hand landmarks stay in this browser.
const HAND_VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32';
const HAND_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

async function createHandRecognizer(canvas) {
  const { FilesetResolver, GestureRecognizer } = await import(`${HAND_VISION_URL}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${HAND_VISION_URL}/wasm`);
  return GestureRecognizer.createFromOptions(files, {
    // Own a normal HTML canvas rather than relying on an implicit OffscreenCanvas.
    canvas,
    baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'CPU' },
    runningMode: 'VIDEO', numHands: 1,
    minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5
  });
}

function browserHandFrame(result) {
  const tip = result?.landmarks?.[0]?.[8];
  if (!Number.isFinite(tip?.x) || !Number.isFinite(tip?.y)) {
    return { present: false, open: false, handX: null, handY: null, gesture: null };
  }
  const category = result.gestures?.[0]?.[0];
  const gesture = category?.score >= 0.6 && typeof category.categoryName === 'string'
    ? category.categoryName.toLowerCase() : 'neutral';
  // The video preview is mirrored by CSS; mirror its raw landmark x exactly once.
  const x = 1 - Math.max(0, Math.min(1, tip.x));
  const y = Math.max(0, Math.min(1, tip.y));
  return { present: true, open: gesture === 'open_palm', gesture,
    handX: x * 2 - 1, handY: y * 2 - 1 };
}

class BrowserHandTracker {
  constructor({video, onFrame, onStatus, onError, onDiagnostics = () => {}, createRecognizer = createHandRecognizer}) {
    Object.assign(this, {video, onFrame, onStatus, onError, onDiagnostics, createRecognizer});
    this.stream = null; this.recognizer = null; this.session = 0; this.starting = false;
  }
  get running() { return !!this.stream && !!this.recognizer; }
  async start() {
    if (this.starting || this.running) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access requires HTTPS or localhost and a supported browser.');
    }
    const session = ++this.session;
    this.starting = true;
    try {
      this.onStatus('Allow camera access in your browser…');
      const stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {
        facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}
      }});
      if (session !== this.session) { stream.getTracks().forEach(track => track.stop()); return; }
      this.stream = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (session === this.session) this.fail(new Error('Camera disconnected. Enable webcam to retry.'));
        }, {once: true});
      }
      this.video.muted = true; this.video.playsInline = true;
      this.video.srcObject = stream; this.video.hidden = false;
      await this.video.play();
      if (session !== this.session) return;
      this.onStatus('Loading browser hand tracking…');
      this.inputCanvas = document.createElement('canvas');
      this.inputCanvas.width = 640;
      this.inputCanvas.height = Math.max(1, Math.round(640 *
        ((this.video.videoHeight || 480) / (this.video.videoWidth || 640))));
      this.inputContext = this.inputCanvas.getContext('2d', {willReadFrequently: true});
      if (!this.inputContext) throw new Error('Could not initialize webcam frame capture.');
      // This canvas belongs solely to MediaPipe. Never acquire a 2D context on it.
      this.graphCanvas = document.createElement('canvas');
      this.onContextLost = event => {
        event.preventDefault();
        if (session === this.session) this.fail(new Error('WebGL context lost in hand tracking.'));
      };
      this.graphCanvas.addEventListener('webglcontextlost', this.onContextLost);
      const recognizer = await this.createRecognizer(this.graphCanvas);
      if (session !== this.session) { recognizer.close(); return; }
      this.recognizer = recognizer;
      this.lastInference = -Infinity; this.frames = 0;
      this.onStatus('Waiting for hand');
      this.onDiagnostics('Camera frames processed locally. No video upload or recording.');
      this.animationFrame = requestAnimationFrame(now => this.detect(now, session));
    } catch (error) {
      if (session !== this.session) return;
      this.stop();
      throw error;
    } finally { if (session === this.session) this.starting = false; }
  }
  detect(now, session) {
    if (session !== this.session || !this.running) return;
    try {
      if (document.hidden) { this.stop(); return; }
      if (this.video.readyState >= 2 && !this.video.paused && now - this.lastInference >= 100) {
        // Copy through Canvas 2D to avoid Safari's direct video-to-texture path.
        this.inputContext.drawImage(this.video, 0, 0, this.inputCanvas.width, this.inputCanvas.height);
        this.onFrame(browserHandFrame(this.recognizer.recognizeForVideo(this.inputCanvas, now)));
        this.lastInference = now;
        this.onDiagnostics(`Frames processed locally: ${++this.frames} · No video upload`);
      } else if (now - this.lastInference > 350) {
        this.onFrame(browserHandFrame(null));
      }
      this.animationFrame = requestAnimationFrame(time => this.detect(time, session));
    } catch (error) { this.fail(error); }
  }
  fail(error) {
    this.stop();
    if (/texture|webgl|context.*lost/i.test(error.message || '')) {
      const explanation = new Error('Hand tracking lost its graphics context. Stop other camera tabs and enable webcam again. If it repeats, reload Safari or try another browser; mouse controls still work.');
      explanation.cause = error;
      this.onError(explanation);
    } else {
      this.onError(error);
    }
  }
  stop() {
    ++this.session; this.starting = false;
    cancelAnimationFrame(this.animationFrame);
    this.stream?.getTracks().forEach(track => track.stop()); this.stream = null;
    this.video.pause(); this.video.srcObject = null; this.video.hidden = true;
    this.graphCanvas?.removeEventListener('webglcontextlost', this.onContextLost);
    const recognizer = this.recognizer;
    this.recognizer = null;
    try { recognizer?.close(); } catch (error) { console.warn('Hand tracker cleanup failed:', error); }
    this.inputCanvas = null; this.inputContext = null; this.graphCanvas = null;
    this.onFrame(browserHandFrame(null));
  }
}
if (typeof module !== 'undefined' && module.exports) module.exports = {BrowserHandTracker, browserHandFrame};
