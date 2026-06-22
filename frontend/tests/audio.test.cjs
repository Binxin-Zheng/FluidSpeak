const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const projectRoot = path.resolve(__dirname, "..");

function btoaCompat(binary) {
  return Buffer.from(binary, "binary").toString("base64");
}

function atobCompat(base64) {
  return Buffer.from(base64, "base64").toString("binary");
}

function loadTypeScriptModule(relativePath, imports = {}, globals = {}) {
  const filename = path.join(projectRoot, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  const context = vm.createContext({
    ...globals,
    module,
    exports: module.exports,
    require: (id) => {
      if (id in imports) return imports[id];
      throw new Error(`Unexpected import ${id} from ${relativePath}`);
    },
    console,
    btoa: btoaCompat,
    atob: atobCompat,
    setTimeout,
    clearTimeout,
  });

  vm.runInContext(output, context, { filename });
  return module.exports;
}

const pcm = loadTypeScriptModule("src/audio/pcm.ts");

function closeTo(actual, expected, delta = 0.001) {
  assert.ok(Math.abs(actual - expected) <= delta, `${actual} should be close to ${expected}`);
}

function flushPromises() {
  return new Promise((resolve) => setImmediate(resolve));
}

test("downsampleTo16Khz converts 48 kHz chunks to 16 kHz", () => {
  const input = Float32Array.from({ length: 480 }, (_, index) => index);
  const output = pcm.downsampleTo16Khz(input, 48000);

  assert.equal(output.length, 160);
  assert.equal(output[0], 1);
  assert.equal(output[159], 478);
});

test("PCM16 base64 conversion clamps and round-trips samples", () => {
  const encoded = pcm.floatToPcm16Base64(Float32Array.of(-2, -1, -0.5, 0, 0.5, 1, 2));
  const decoded = pcm.pcm16Base64ToFloat32(encoded);

  closeTo(decoded[0], -1);
  closeTo(decoded[1], -1);
  closeTo(decoded[2], -0.5);
  closeTo(decoded[3], 0);
  closeTo(decoded[4], 0.5);
  closeTo(decoded[5], 1);
  closeTo(decoded[6], 1);
});

test("concatFloat32Arrays combines queued recorder chunks", () => {
  const combined = pcm.concatFloat32Arrays(
    [Float32Array.of(0.1, 0.2), Float32Array.of(0.3), Float32Array.of(0.4, 0.5)],
    5,
  );

  assert.deepEqual(Array.from(combined, (value) => Number(value.toFixed(1))), [0.1, 0.2, 0.3, 0.4, 0.5]);
});

test("PcmAudioPlayer waits for queued audio to end before notifying playback done", async () => {
  class FakeAudioBuffer {
    constructor(length, sampleRate) {
      this.duration = length / sampleRate;
      this.samples = null;
    }

    copyToChannel(samples) {
      this.samples = samples;
    }
  }

  class FakeAudioBufferSource {
    constructor() {
      this.buffer = null;
      this.onended = null;
      this.startedAt = null;
      this.stopped = false;
    }

    connect(destination) {
      this.destination = destination;
    }

    start(startAt) {
      this.startedAt = startAt;
      FakeAudioContext.latest.sources.push(this);
    }

    stop() {
      this.stopped = true;
    }
  }

  class FakeAudioContext {
    static latest = null;

    constructor() {
      this.currentTime = 10;
      this.destination = {};
      this.resumeCalls = 0;
      this.sources = [];
      FakeAudioContext.latest = this;
    }

    resume() {
      this.resumeCalls += 1;
      return Promise.resolve();
    }

    createBuffer(channels, length, sampleRate) {
      assert.equal(channels, 1);
      return new FakeAudioBuffer(length, sampleRate);
    }

    createBufferSource() {
      return new FakeAudioBufferSource();
    }
  }

  const fakeWindow = {
    AudioContext: FakeAudioContext,
    clearTimeout,
    setTimeout,
  };
  const { PcmAudioPlayer } = loadTypeScriptModule(
    "src/audio/PcmAudioPlayer.ts",
    { "./pcm": pcm },
    { window: fakeWindow },
  );

  const player = new PcmAudioPlayer();
  const chunk = pcm.floatToPcm16Base64(Float32Array.of(0, 0.25, -0.25, 0.5));
  let doneCount = 0;

  player.enqueue(chunk, 24000);
  await flushPromises();
  player.markStreamDone(() => {
    doneCount += 1;
  });
  await flushPromises();

  assert.equal(doneCount, 0);
  assert.equal(FakeAudioContext.latest.resumeCalls, 1);
  assert.equal(FakeAudioContext.latest.sources.length, 1);

  FakeAudioContext.latest.sources[0].onended();
  await flushPromises();
  assert.equal(doneCount, 1);

  FakeAudioContext.latest.sources[0].onended();
  await flushPromises();
  assert.equal(doneCount, 1);
});
