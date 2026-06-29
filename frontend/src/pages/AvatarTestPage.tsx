import { Component, type ReactNode, Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { useGLTF, OrbitControls } from "@react-three/drei";
import * as THREE from "three";

type MeshInfo = { name: string; morphTargets: string[] };
type InspectionInfo = { meshes: MeshInfo[]; clips: string[] };

function ScenePreview() {
  const { scene } = useGLTF("/avatars/teacher.glb");
  return <primitive object={scene} />;
}

function Inspector({ onInfo }: { onInfo: (info: InspectionInfo) => void }) {
  const gltf = useGLTF("/avatars/teacher.glb");

  useEffect(() => {
    const meshes: MeshInfo[] = [];
    gltf.scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const morphTargets = mesh.morphTargetDictionary
        ? Object.keys(mesh.morphTargetDictionary)
        : [];
      meshes.push({ name: mesh.name, morphTargets });
    });

    const clips = gltf.animations.map((c) => c.name);

    console.log("[AvatarTest] Animation clips:", clips);
    meshes.forEach((m) => {
      console.log(`[AvatarTest] Mesh "${m.name}" | Morph targets:`, m.morphTargets);
    });

    onInfo({ meshes, clips });
  }, [gltf, onInfo]);

  return null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null };
  static getDerivedStateFromError(err: Error) {
    return { error: err.message };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, color: "#f87171" }}>
          <strong>Failed to load teacher.glb</strong>
          <pre style={{ marginTop: 8, fontSize: "0.8rem" }}>{this.state.error}</pre>
          <p style={{ marginTop: 8, color: "#aaa" }}>
            Place the avatar file at <code>frontend/public/avatars/teacher.glb</code>
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AvatarTestPage() {
  const [info, setInfo] = useState<InspectionInfo | null>(null);

  return (
    <div style={{ fontFamily: "monospace", padding: 24, background: "#111", minHeight: "100vh", color: "#e5e5e5" }}>
      <h1 style={{ marginBottom: 8 }}>Avatar Inspector — /avatars/test</h1>
      <p style={{ color: "#888", marginBottom: 24 }}>
        Check the browser console for the full output. Results are also shown below.
      </p>

      <ErrorBoundary>
        <Suspense fallback={<p style={{ color: "#888" }}>Loading teacher.glb…</p>}>
          <Inspector onInfo={setInfo} />

          <div style={{ width: "100%", height: 480, border: "1px solid #333", marginBottom: 24 }}>
            <Canvas camera={{ position: [0, 1.45, 2.4], fov: 35 }} style={{ width: "100%", height: "100%" }}>
              <ambientLight intensity={0.7} />
              <directionalLight position={[1, 2, 2]} intensity={1.2} />
              <OrbitControls />
              <ScenePreview />
            </Canvas>
          </div>
        </Suspense>
      </ErrorBoundary>

      {info && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
          <section>
            <h2 style={{ marginBottom: 8, color: "#60a5fa" }}>Animation Clips ({info.clips.length})</h2>
            {info.clips.length === 0 ? (
              <p style={{ color: "#f87171" }}>No animation clips found.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {info.clips.map((name) => (
                  <li key={name} style={{ padding: "2px 0" }}>{name}</li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 style={{ marginBottom: 8, color: "#34d399" }}>Meshes ({info.meshes.length})</h2>
            {info.meshes.map((mesh) => (
              <div key={mesh.name} style={{ marginBottom: 16 }}>
                <strong>{mesh.name || "(unnamed)"}</strong>
                {mesh.morphTargets.length > 0 ? (
                  <ul style={{ margin: "4px 0 0 0", paddingLeft: 20, color: "#a3a3a3" }}>
                    {mesh.morphTargets.map((t) => (
                      <li key={t} style={{ padding: "1px 0", color: t === "jawOpen" ? "#fbbf24" : "#a3a3a3" }}>
                        {t}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ margin: "4px 0 0 0", color: "#555" }}>No morph targets</p>
                )}
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
