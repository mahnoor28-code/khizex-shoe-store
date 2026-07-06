import React, { Suspense, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, useGLTF, Environment } from "@react-three/drei";
import type { Mesh } from "three";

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
  return <primitive object={scene} scale={1} />;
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
        {usePlaceholder ? <PlaceholderShoeMesh /> : <GltfShoe modelUrl={modelUrl} />}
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
