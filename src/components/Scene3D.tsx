import React, { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF, Environment } from "@react-three/drei";
import * as THREE from "three";
import type { Group, Mesh } from "three";

/**
 * This file is deliberately NOT imported eagerly by ShoeViewer3D — it's
 * loaded via React.lazy so Three.js/R3F/drei (a non-trivial bundle) never
 * ships as part of the initial page load or blocks LCP. See
 * ShoeViewer3D.tsx for the lazy-loading + IntersectionObserver wrapper.
 */

interface GltfShoeProps {
  modelUrl: string;
}

function GltfShoe({ modelUrl }: GltfShoeProps): React.ReactElement {
  // useGLTF (drei) supports Draco-compressed .glb out of the box once
  // useGLTF.setDecoderPath points at a draco decoder — configured once in
  // main.tsx. Real product .glb assets go in /public/models/*.glb.
  const { scene } = useGLTF(modelUrl);

  // Real-world .glb assets rarely arrive pre-centered at the origin or
  // sized to fit a 2-unit viewport the way our placeholder mesh does.
  // Auto-center + auto-scale on load so any downloaded model frames
  // consistently, regardless of its original modeling scale/pivot.
  const normalized = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDimension = Math.max(size.x, size.y, size.z, 0.0001);
    const targetSize = 1.6; // fits comfortably inside the camera framing below
    const scale = targetSize / maxDimension;

    clone.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    clone.scale.setScalar(scale);
    return clone;
  }, [scene]);

  return <primitive object={normalized} />;
}

/**
 * Placeholder procedural mesh used when no real .glb is present yet
 * (e.g. this scaffold ships without licensed shoe model assets). Swap
 * `usePlaceholder` off once real /public/models/*.glb files are added.
 */
function PlaceholderShoeMesh(): React.ReactElement {
  const meshRef = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (meshRef.current) meshRef.current.rotation.y += delta * 0.15;
  });
  return (
    <group>
      <mesh ref={meshRef} castShadow>
        <capsuleGeometry args={[0.6, 1.6, 8, 16]} />
        <meshStandardMaterial color="#e8622c" roughness={0.35} metalness={0.15} />
      </mesh>
    </group>
  );
}

export interface Scene3DProps {
  modelUrl: string;
  usePlaceholder: boolean;
  /** Render loop only runs while true — driven by IntersectionObserver upstream */
  active: boolean;
}

function AutoRotate({ children }: { children: React.ReactNode }): React.ReactElement {
  const groupRef = useRef<Group>(null);
  useFrame((_, delta) => {
    if (groupRef.current) groupRef.current.rotation.y += delta * 0.25;
  });
  return <group ref={groupRef}>{children}</group>;
}

export default function Scene3D({ modelUrl, usePlaceholder, active }: Scene3DProps): React.ReactElement {
  return (
    <Canvas
      shadows
      dpr={[1, 1.5]}
      camera={{ position: [2.2, 1.4, 2.6], fov: 40 }}
      frameloop={active ? "always" : "never"}
      gl={{ antialias: true, powerPreference: "low-power" }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 2]} intensity={1.1} castShadow />
      <Suspense fallback={null}>
        {usePlaceholder ? (
          <PlaceholderShoeMesh />
        ) : (
          <AutoRotate>
            <GltfShoe modelUrl={modelUrl} />
          </AutoRotate>
        )}
        <Environment preset="city" />
      </Suspense>
      <OrbitControls
        enablePan={false}
        minDistance={1.5}
        maxDistance={4}
        autoRotate={false}
      />
    </Canvas>
  );
}

