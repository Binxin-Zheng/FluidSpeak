import { Suspense, useCallback, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { LipSyncController } from "../features/avatar/LipSyncController";

function LipSyncAvatar({ analyserNode }: { analyserNode: AnalyserNode | null }) {
  const { scene } = useGLTF("/avatars/teacher.glb");
  const lipSync = useRef(new LipSyncController());

  useFrame(() => {
    const jawOpen = lipSync.current.update(analyserNode);
    scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
      const idx = mesh.morphTargetDictionary["jawOpen"];
      if (idx !== undefined) mesh.morphTargetInfluences[idx] = jawOpen;
    });
  });

  return <primitive object={scene} />;
}

export default function AvatarLipSyncPage() {
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [rms, setRms] = useState(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rmsIntervalRef = useRef<number | null>(null);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    sourceRef.current?.stop();
    if (rmsIntervalRef.current) window.clearInterval(rmsIntervalRef.current);

    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    await ctx.resume();

    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.connect(ctx.destination);
    setAnalyserNode(analyser);

    const data = new Uint8Array(analyser.fftSize);
    rmsIntervalRef.current = window.setInterval(() => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) { const n = (v - 128) / 128; sum += n * n; }
      setRms(parseFloat(Math.sqrt(sum / data.length).toFixed(4)));
    }, 100);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);
    source.onended = () => setIsPlaying(false);
    source.start();
    sourceRef.current = source;
    setIsPlaying(true);
  }, []);

  function handleStop() {
    sourceRef.current?.stop();
    if (rmsIntervalRef.current) window.clearInterval(rmsIntervalRef.current);
    setIsPlaying(false);
    setRms(0);
  }

  return (
    <div style={{ fontFamily: "monospace", display: "flex", height: "100vh", background: "#111", color: "#e5e5e5" }}>
      <aside style={{ width: 280, padding: 24, borderRight: "1px solid #333" }}>
        <h2 style={{ marginTop: 0, marginBottom: 16 }}>Lip Sync Test</h2>
        <p style={{ color: "#888", marginBottom: 16 }}>Load a local WAV or MP3 to drive jawOpen.</p>

        <label style={{ display: "block", marginBottom: 12 }}>
          <span style={{ display: "block", marginBottom: 6, color: "#aaa" }}>Audio file</span>
          <input type="file" accept="audio/*" onChange={handleFileChange} style={{ color: "#e5e5e5" }} />
        </label>

        {isPlaying && (
          <button
            onClick={handleStop}
            style={{ padding: "6px 14px", cursor: "pointer", background: "#dc2626", color: "#fff", border: "none", marginBottom: 16 }}
          >
            Stop
          </button>
        )}

        <div style={{ marginTop: 16 }}>
          <div style={{ color: "#888", marginBottom: 4 }}>RMS: <span style={{ color: "#fbbf24" }}>{rms}</span></div>
          <div
            style={{
              height: 8,
              background: "#222",
              border: "1px solid #444",
              borderRadius: 4,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${Math.min(rms * 500, 100)}%`,
                background: "#fbbf24",
                transition: "width 0.05s linear",
              }}
            />
          </div>
        </div>

        {!analyserNode && (
          <p style={{ marginTop: 24, color: "#555" }}>Load an audio file to start.</p>
        )}
      </aside>

      <main style={{ flex: 1 }}>
        <Suspense fallback={<div style={{ padding: 24, color: "#888" }}>Loading…</div>}>
          <Canvas camera={{ position: [0, 1.45, 2.4], fov: 35 }} style={{ width: "100%", height: "100%" }}>
            <ambientLight intensity={0.7} />
            <directionalLight position={[1, 2, 2]} intensity={1.2} />
            <OrbitControls />
            <LipSyncAvatar analyserNode={analyserNode} />
          </Canvas>
        </Suspense>
      </main>
    </div>
  );
}
