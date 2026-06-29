import { OUTPUT_SAMPLE_RATE, pcm16Base64ToFloat32 } from "./pcm";

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | undefined {
  return window.AudioContext ?? (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
}

export class PcmAudioPlayer {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private onContextReadyCb: ((node: AnalyserNode) => void) | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private streamDone = false;
  private doneNotified = false;
  private completionTimer: number | null = null;
  private onDone: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();

  get analyserNode(): AnalyserNode | null {
    return this.analyser;
  }

  /** Called once when the AudioContext and AnalyserNode are first created. */
  setContextReadyCallback(cb: (node: AnalyserNode) => void) {
    this.onContextReadyCb = cb;
    if (this.analyser) cb(this.analyser);
  }

  reset() {
    this.doneNotified = true;
    if (this.completionTimer !== null) {
      window.clearTimeout(this.completionTimer);
      this.completionTimer = null;
    }
    this.activeSources.forEach((source) => {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Source may already be stopped.
      }
    });
    this.activeSources.clear();
    this.nextStartTime = this.context?.currentTime ?? 0;
    this.streamDone = false;
    this.doneNotified = false;
    this.onDone = null;
    this.chain = Promise.resolve();
  }

  stop() {
    this.reset();
  }

  enqueue(base64: string, sampleRate = OUTPUT_SAMPLE_RATE) {
    this.chain = this.chain
      .then(() => this.enqueueNow(base64, sampleRate))
      .catch(() => undefined)
      .finally(() => this.checkCompletion());
  }

  markStreamDone(onDone: () => void) {
    this.streamDone = true;
    this.onDone = onDone;
    void this.chain.finally(() => {
      this.scheduleCompletionFallback();
      this.checkCompletion();
    });
  }

  private async enqueueNow(base64: string, sampleRate: number) {
    const context = this.getContext();
    void context.resume().catch(() => undefined);

    const samples = pcm16Base64ToFloat32(base64);
    if (samples.length === 0) return;

    const buffer = context.createBuffer(1, samples.length, sampleRate);
    buffer.copyToChannel(samples, 0);

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.analyser ?? context.destination);

    const startAt = Math.max(context.currentTime + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;
    this.activeSources.add(source);
    source.onended = () => {
      if (!this.activeSources.delete(source)) return;
      this.checkCompletion();
    };
    source.start(startAt);
  }

  private getContext() {
    if (this.context) return this.context;

    const AudioContextCtor = getAudioContextConstructor();
    if (!AudioContextCtor) {
      throw new Error("AudioContext is not supported in this browser.");
    }
    this.context = new AudioContextCtor();
    this.nextStartTime = this.context.currentTime;

    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.connect(this.context.destination);
    this.onContextReadyCb?.(this.analyser);

    return this.context;
  }

  private scheduleCompletionFallback() {
    if (!this.context || this.activeSources.size === 0 || this.completionTimer !== null) return;

    const delayMs = Math.max(1000, (this.nextStartTime - this.context.currentTime) * 1000 + 1200);
    this.completionTimer = window.setTimeout(() => {
      this.completionTimer = null;
      this.activeSources.clear();
      this.checkCompletion();
    }, delayMs);
  }

  private checkCompletion() {
    if (!this.streamDone || this.doneNotified || this.activeSources.size > 0) return;
    this.doneNotified = true;
    if (this.completionTimer !== null) {
      window.clearTimeout(this.completionTimer);
      this.completionTimer = null;
    }
    this.onDone?.();
  }
}
