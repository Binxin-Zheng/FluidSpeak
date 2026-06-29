export class LipSyncController {
  private smoothedJawOpen = 0;
  private dataBuffer: Uint8Array<ArrayBuffer> | null = null;

  update(analyserNode: AnalyserNode | null): number {
    if (!analyserNode) {
      this.smoothedJawOpen *= 0.9;
      return this.smoothedJawOpen;
    }

    if (!this.dataBuffer || this.dataBuffer.length !== analyserNode.fftSize) {
      this.dataBuffer = new Uint8Array(analyserNode.fftSize) as Uint8Array<ArrayBuffer>;
    }

    analyserNode.getByteTimeDomainData(this.dataBuffer);

    let sum = 0;
    for (const value of this.dataBuffer) {
      const normalized = (value - 128) / 128;
      sum += normalized * normalized;
    }
    const rms = Math.sqrt(sum / this.dataBuffer.length);

    const target = Math.max(0, Math.min(1, (rms - 0.015) * 18));
    this.smoothedJawOpen = this.smoothedJawOpen * 0.75 + target * 0.25;
    return this.smoothedJawOpen;
  }

  reset() {
    this.smoothedJawOpen = 0;
  }
}
