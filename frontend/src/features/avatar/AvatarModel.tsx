import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { AvatarState } from "./avatarTypes";
import { FACE_MESH_NAME } from "./avatarConstants";
import { AnimationController } from "./AnimationController";
import { MorphTargetController } from "./MorphTargetController";
import { LipSyncController } from "./LipSyncController";

type Props = {
  avatarState: AvatarState;
  analyserNode: AnalyserNode | null;
};

export default function AvatarModel({ avatarState, analyserNode }: Props) {
  const { scene, animations } = useGLTF("/avatars/teacher.glb");

  const animCtrl = useRef(new AnimationController());
  const morphCtrl = useRef(new MorphTargetController());
  const lipSync = useRef(new LipSyncController());
  const nextBlinkAt = useRef(1.5);
  const blinkStart = useRef<number | null>(null);
  const BLINK_DURATION = 0.15;

  useEffect(() => {
    // Find the face mesh: prefer explicitly named mesh, fall back to first mesh with jawOpen.
    let faceMesh: THREE.Mesh | null = null;
    scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;

      // Remove envMap reflections — GLB models often ship with envMapIntensity > 0
      // assuming an HDR environment; without one the eye/skin materials turn white.
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((mat) => {
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.envMapIntensity = 0;
          mat.needsUpdate = true;
        }
      });

      if (FACE_MESH_NAME && mesh.name === FACE_MESH_NAME) {
        faceMesh = mesh;
      } else if (!faceMesh && mesh.morphTargetDictionary?.jawOpen !== undefined) {
        faceMesh = mesh;
      }
    });
    morphCtrl.current.setFaceMesh(faceMesh);

    const mixer = new THREE.AnimationMixer(scene);
    animCtrl.current.init(mixer, animations);

    return () => {
      animCtrl.current.dispose();
      lipSync.current.reset();
    };
  }, [scene, animations]);

  useEffect(() => {
    animCtrl.current.setState(avatarState);
  }, [avatarState]);

  useFrame((state, delta) => {
    animCtrl.current.update(delta);

    const t = state.clock.elapsedTime;

    // Blink
    let eyeBlink = 0;
    if (blinkStart.current !== null) {
      const elapsed = t - blinkStart.current;
      if (elapsed < BLINK_DURATION) {
        const half = BLINK_DURATION / 2;
        eyeBlink = elapsed < half ? elapsed / half : 1 - (elapsed - half) / half;
      } else {
        blinkStart.current = null;
        nextBlinkAt.current = t + 2 + Math.random() * 4;
      }
    } else if (t > nextBlinkAt.current) {
      blinkStart.current = t;
    }

    // State-driven expressions
    let smileLeft = 0, smileRight = 0, browUp = 0;
    switch (avatarState) {
      case "speaking":
        smileLeft = smileRight = 0.25;
        break;
      case "thinking":
        browUp = 0.3;
        break;
      case "feedback_positive":
        smileLeft = smileRight = 0.6;
        break;
    }

    // Lip sync: only active while speaking
    const jawOpen = lipSync.current.update(avatarState === "speaking" ? analyserNode : null);

    morphCtrl.current.apply({
      jawOpen,
      eyeBlinkLeft: eyeBlink,
      eyeBlinkRight: eyeBlink,
      mouthSmileLeft: smileLeft,
      mouthSmileRight: smileRight,
      browInnerUp: browUp,
    });
  });

  return <primitive object={scene} />;
}

useGLTF.preload("/avatars/teacher.glb");
