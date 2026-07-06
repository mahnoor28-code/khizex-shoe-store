import React, { Suspense, lazy, useEffect, useRef, useState } from "react";

// Lazy-loaded so the ~600KB+ three.js/R3F/drei bundle is only fetched
// once a product page actually needs it, and never blocks initial paint.
const Scene3D = lazy(() => import("./Scene3D"));

interface ShoeViewer3DProps {
  modelUrl: string;
  fallbackImageUrl: string;
  productName: string;
  /** true when no real .glb asset exists yet for this product */
  usePlaceholder?: boolean;
}

function detectWebGLSupport(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

export default function ShoeViewer3D({
  modelUrl,
  fallbackImageUrl,
  productName,
  usePlaceholder = true
}: ShoeViewer3DProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [hasBeenVisible, setHasBeenVisible] = useState(false);
  const [webglSupported] = useState<boolean>(() => detectWebGLSupport());
  const [renderError, setRenderError] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Pause the render loop entirely when the canvas scrolls out of view —
    // this is the "don't drain battery on mobile" requirement. We also
    // only mount <Scene3D> the FIRST time it becomes visible, so scrolling
    // past a product card never triggers the 3D bundle fetch at all.
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
        if (entry.isIntersecting) setHasBeenVisible(true);
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const showStaticFallback = !webglSupported || renderError;

  return (
    <div ref={containerRef} className="shoe-viewer">
      {showStaticFallback || !hasBeenVisible ? (
        <img
          src={fallbackImageUrl}
          alt={`${productName} — static preview`}
          className="shoe-viewer__fallback-image"
          loading="lazy"
        />
      ) : null}

      {!showStaticFallback && hasBeenVisible ? (
        <div className="shoe-viewer__canvas-wrap" aria-label={`${productName} 3D viewer`}>
          <ErrorBoundaryFor3D onError={() => setRenderError(true)}>
            <Suspense
              fallback={
                <img
                  src={fallbackImageUrl}
                  alt={`${productName} — loading 3D preview`}
                  className="shoe-viewer__fallback-image"
                />
              }
            >
              <Scene3D modelUrl={modelUrl} usePlaceholder={usePlaceholder} active={isVisible} />
            </Suspense>
          </ErrorBoundaryFor3D>
        </div>
      ) : null}

      <p className="shoe-viewer__hint">
        {showStaticFallback ? "Static preview (3D unavailable on this device)" : "Drag to rotate · scroll to zoom"}
      </p>
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundaryFor3D extends React.Component<
  { children: React.ReactNode; onError: () => void },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; onError: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): React.ReactNode {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}
