import { Suspense, useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import AvatarModel from "./AvatarModel";
import type { AvatarState } from "./avatarTypes";

function CameraRig() {
  const { camera } = useThree();
  useEffect(() => {
    camera.lookAt(0, 1.5, 0);
  }, [camera]);
  return null;
}

type Props = {
  avatarState: AvatarState;
  analyserNode: AnalyserNode | null;
};

export default function AvatarScene({ avatarState, analyserNode }: Props) {
  return (
    <Canvas
      camera={{ position: [0, 1.65, 1.0], fov: 32 }}
      gl={{ antialias: true }}
      style={{ width: "100%", height: "100%" }}
    >
      <CameraRig />
      {/* Ambient — does the heavy lifting so directional lights stay subtle */}
      <ambientLight intensity={0.7} />
      {/* Key light — gentle front-left, just adds dimensionality */}
      <directionalLight position={[-2, 3, 3]} intensity={0.03} color="#fff8f0" />
      <directionalLight position={[4, 1, 0]} intensity={0.005} color="#e8f0ff" />
      <directionalLight position={[0, 3, -4]} intensity={0.008} color="#ffffff" />
      <Suspense fallback={null}>
        <AvatarModel avatarState={avatarState} analyserNode={analyserNode} />
      </Suspense>
    </Canvas>
  );
}
