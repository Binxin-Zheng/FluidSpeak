// Fill these in after running /avatars/test and checking the browser console.
// The values must exactly match the animation clip names inside teacher.glb.
export const ANIMATION_MAP = {
  idle: "Idle",
  talking: "Talking",
  listening: "Listening",
  thinking: "Thinking",
  nod: "Nod",
  positiveFeedback: "PositiveFeedback",
} as const;

// Set to the name of the mesh that contains facial morph targets.
// Leave empty to auto-detect (first mesh that has a "jawOpen" morph target).
export const FACE_MESH_NAME = "";
