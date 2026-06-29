import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

function AnimatedAvatar({ clipName }: { clipName: string | null }) {
  const { scene, animations } = useGLTF("/avatars/teacher.glb");
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    const mixer = new THREE.AnimationMixer(scene);
    mixerRef.current = mixer;
    return () => { mixer.stopAllAction(); };
  }, [scene]);

  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer) return;

    if (!clipName) {
      currentActionRef.current?.fadeOut(0.3);
      currentActionRef.current = null;
      return;
    }

    const clip = animations.find((c) => c.name === clipName);
    if (!clip) return;

    const next = mixer.clipAction(clip);
    next.reset().fadeIn(0.3).play();
    currentActionRef.current?.fadeOut(0.3);
    currentActionRef.current = next;
  }, [clipName, animations]);

  useFrame((_, delta) => { mixerRef.current?.update(delta); });

  return <primitive object={scene} />;
}

function ClipLister({ onClips }: { onClips: (clips: string[]) => void }) {
  const { animations } = useGLTF("/avatars/teacher.glb");
  useEffect(() => { onClips(animations.map((c) => c.name)); }, [animations, onClips]);
  return null;
}

export default function AvatarAnimPage() {
  const [clips, setClips] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);

  return (
    <div style={{ fontFamily: "monospace", display: "flex", height: "100vh", background: "#111", color: "#e5e5e5" }}>
      <aside style={{ width: 260, padding: 24, borderRight: "1px solid #333", overflowY: "auto" }}>
        <h2 style={{ marginTop: 0, marginBottom: 16 }}>Animations</h2>
        {clips.length === 0 && <p style={{ color: "#555" }}>Loading clips…</p>}
        {clips.map((name) => (
          <button
            key={name}
            onClick={() => setActive(name)}
            style={{
              display: "block",
              width: "100%",
              padding: "8px 12px",
              marginBottom: 6,
              textAlign: "left",
              cursor: "pointer",
              background: active === name ? "#1d4ed8" : "#222",
              color: "#e5e5e5",
              border: "1px solid #444",
              fontFamily: "monospace",
            }}
          >
            {name}
          </button>
        ))}
        {clips.length > 0 && (
          <button
            onClick={() => setActive(null)}
            style={{ marginTop: 8, padding: "6px 12px", cursor: "pointer", background: "#333", color: "#aaa", border: "1px solid #555" }}
          >
            Stop all
          </button>
        )}
      </aside>

      <main style={{ flex: 1 }}>
        <Suspense fallback={<div style={{ padding: 24, color: "#888" }}>Loading…</div>}>
          <ClipLister onClips={setClips} />
          <Canvas camera={{ position: [0, 1.45, 2.4], fov: 35 }} style={{ width: "100%", height: "100%" }}>
            <ambientLight intensity={0.7} />
            <directionalLight position={[1, 2, 2]} intensity={1.2} />
            <OrbitControls />
            <AnimatedAvatar clipName={active} />
          </Canvas>
        </Suspense>
      </main>
    </div>
  );
}
