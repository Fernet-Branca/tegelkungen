// Vad kameran ser just nu, och instansierade grupper som bara ritar det som behövs.
import * as THREE from 'three';

const F = new THREE.Frustum(), PM = new THREE.Matrix4(), SP = new THREE.Sphere();
export const eye = new THREE.Vector3();
/** Räknas om en gång per bildruta. */
export function look(camera) { camera.updateMatrixWorld(); eye.copy(camera.position); F.setFromProjectionMatrix(PM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
export function seen(x, y, z, r) { SP.center.set(x, y, z); SP.radius = r; return F.intersectsSphere(SP); }

/** Skickar bara de instanser som används till grafikkortet. */
export function flush(attr, n) { attr.clearUpdateRanges(); if (n) { attr.addUpdateRange(0, n * attr.itemSize); attr.needsUpdate = true; } }

/** En kopia som bara finns i skuggkartan: enkel modell, utan färg. */
export function shadowOnly(geometry, max, depth) {
  const m = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ shadowSide: THREE.DoubleSide }), max);
  m.frustumCulled = false; m.castShadow = true; m.count = 0; m.n = 0; if (depth) m.customDepthMaterial = depth;
  m.onBeforeShadow = () => { m.count = m.n; }; m.onAfterShadow = () => { m.count = 0; };
  return m;
}
