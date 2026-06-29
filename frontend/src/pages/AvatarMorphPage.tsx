import { Suspense, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

const MORPH_KEYS = [
  "jawOpen",
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "mouthSmileLeft",
  "mouthSmileRight",
  "browInnerUp",
  "mouthFunnel",
  "mouthPucker",
] as const;

type Weights = Record<(typeof MORPH_KEYS)[number], number>;

function AvatarWithMorphs({ weights }: { weights: Weights }) {
  const { scene } = useGLTF("/avatars/teacher.glb");
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  useFrame(() => {
    sceneRef.current.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
      for (const [key, value] of Object.entries(weights)) {
        const idx = mesh.morphTargetDictionary[key];
        if (idx !== undefined) mesh.morphTargetInfluences[idx] = value;
      }
    });
  });

  return <primitive object={scene} />;
}

export default function AvatarMorphPage() {
  const [weights, setWeights] = useState<Weights>({
    jawOpen: 0,
    eyeBlinkLeft: 0,
    eyeBlinkRight: 0,
    mouthSmileLeft: 0,
    mouthSmileRight: 0,
    browInnerUp: 0,
    mouthFunnel: 0,
    mouthPucker: 0,
  });

  function setWeight(key: keyof Weights, value: number) {
    setWeights((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div style={{ fontFamily: "monospace", display: "flex", height: "100vh", background: "#111", color: "#e5e5e5" }}>
      <aside style={{ width: 280, padding: 24, borderRight: "1px solid #333", overflowY: "auto" }}>
        <h2 style={{ marginTop: 0, marginBottom: 20 }}>Morph Sliders</h2>
        {MORPH_KEYS.map((key) => (
          <label key={key} style={{ display: "block", marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
              <span>{key}</span>
              <span style={{ color: "#60a5fa" }}>{weights[key].toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={weights[key]}
              onChange={(e) => setWeight(key, parseFloat(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>
        ))}
        <button
          onClick={() => setWeights(Object.fromEntries(MORPH_KEYS.map((k) => [k, 0])) as Weights)}
          style={{ marginTop: 8, padding: "6px 12px", cursor: "pointer", background: "#333", color: "#e5e5e5", border: "1px solid #555" }}
        >
          Reset all
        </button>
      </aside>

      <main style={{ flex: 1 }}>
        <Suspense fallback={<div style={{ padding: 24, color: "#888" }}>Loading…</div>}>
          <Canvas camera={{ position: [0, 1.45, 2.4], fov: 35 }} style={{ width: "100%", height: "100%" }}>
            <ambientLight intensity={0.7} />
            <directionalLight position={[1, 2, 2]} intensity={1.2} />
            <OrbitControls />
            <AvatarWithMorphs weights={weights} />
          </Canvas>
        </Suspense>
      </main>
    </div>
  );
}
