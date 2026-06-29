import * as THREE from "three";

export type FaceWeights = {
  jawOpen?: number;
  eyeBlinkLeft?: number;
  eyeBlinkRight?: number;
  mouthSmileLeft?: number;
  mouthSmileRight?: number;
  browInnerUp?: number;
};

export class MorphTargetController {
  private faceMesh: THREE.Mesh | null = null;

  setFaceMesh(mesh: THREE.Mesh | null) {
    this.faceMesh = mesh;
  }

  apply(weights: FaceWeights) {
    const mesh = this.faceMesh;
    if (!mesh?.morphTargetDictionary || !mesh.morphTargetInfluences) return;

    for (const [key, value] of Object.entries(weights)) {
      if (value === undefined) continue;
      const index = mesh.morphTargetDictionary[key];
      if (index !== undefined) {
        mesh.morphTargetInfluences[index] = value;
      }
    }
  }

  reset() {
    const mesh = this.faceMesh;
    if (!mesh?.morphTargetInfluences) return;
    mesh.morphTargetInfluences.fill(0);
  }
}
