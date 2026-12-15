import { useSyncExternalStore } from 'react';
import { DRACOLoader, GLTFLoader } from 'three-stdlib';
import { Box3, Group, Mesh, Vector3 } from 'three';

type SkeletonState =
  | { level: 'loading' | 'failed'; model: null }
  | { level: 'overview' | 'full'; model: Group };

// Both canvases and mobile tab changes share a single loading sequence.
let current: SkeletonState = { level: 'loading', model: null };
const listeners = new Set<() => void>();
function publish(next: SkeletonState) {
  current = next;
  for (const listener of listeners) listener();
}

async function loadSkeleton() {
  const base = import.meta.env.BASE_URL;
  const draco = new DRACOLoader().setDecoderPath(`${base}draco/`);
  const loader = new GLTFLoader().setDRACOLoader(draco);
  async function load(file: string) {
    const {scene} = await loader.loadAsync(`${base}models/${file}.glb`);
    const bounds = new Box3().setFromObject(scene);
    const center = bounds.getCenter(new Vector3());
    const scale = 6.7 / (bounds.max.y - bounds.min.y);
    scene.scale.setScalar(scale);
    scene.position.set(-center.x*scale, -3.4-bounds.min.y*scale, -center.z*scale);
    scene.traverse(object => {
      if (object instanceof Mesh) object.castShadow = object.receiveShadow = true;
    });
    return scene;
  }

  // HTML starts the overview and decoder downloads before the app boots.
  // Once JS is ready, overlap the detail request with overview decoding.
  await Promise.allSettled([
    load('skeleton-overview').then(model => {
      if (!current.model) publish({level:'overview', model});
    }),
    load('human-skeleton').then(model => publish({level:'full', model})),
  ]);
  draco.dispose();
  if (!current.model) publish({level:'failed', model:null});
}

let started = false;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void loadSkeleton();
  }
  return () => {listeners.delete(listener);};
}

export function useSkeleton() {
  return useSyncExternalStore(subscribe, () => current);
}
