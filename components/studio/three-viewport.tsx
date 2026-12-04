"use client";

import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import type { BufferGeometry, Group, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { Camera as CameraIcon, Cuboid, Lightbulb, Rotate3D, X } from "lucide-react";

type Props = {
  onBake: (reference: Blob) => Promise<void>;
  onImportAsset: (file: File) => Promise<void>;
  onClose: () => void;
};

type Preset = "dramatic" | "fisheye" | "isometric";

export function ThreeViewport({ onBake, onImportAsset, onClose }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const modelRef = useRef<Group | null>(null);
  const poseGroupsRef = useRef<Group[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [preset, setPreset] = useState<Preset>("dramatic");
  const [keyLight, setKeyLight] = useState(2.2);
  const [rimLight, setRimLight] = useState(1.1);
  const [leftArm, setLeftArm] = useState(0);
  const [rightArm, setRightArm] = useState(0);
  const [baking, setBaking] = useState(false);
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const renderFrame = useRef<number | null>(null);

  const scheduleRender = useCallback(() => {
    if (renderFrame.current !== null) return;
    renderFrame.current = window.requestAnimationFrame(() => {
      renderFrame.current = null;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (scene && camera) rendererRef.current?.render(scene, camera);
    });
  }, []);

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | undefined;
    let renderer: WebGLRenderer | undefined;
    let scene: Scene | undefined;

    void (async () => {
      try {
        const THREE = await import("three");
        if (disposed || !hostRef.current) return;

        scene = new THREE.Scene();
        scene.background = new THREE.Color("#191c24");
        sceneRef.current = scene;
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        camera.position.set(0, 1.15, 5.2);
        camera.lookAt(0, 0.55, 0);
        scene.add(camera);
        cameraRef.current = camera;
        const world = new THREE.Group();
        scene.add(world);
        modelRef.current = world;

        const toon = (color: string) => new THREE.MeshToonMaterial({ color });
        const addPart = (geometry: BufferGeometry, color: string, position: [number, number, number], scale?: [number, number, number], parent: Group = world) => {
          const silhouette = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: "#111318", side: THREE.BackSide }));
          silhouette.position.set(...position);
          if (scale) silhouette.scale.set(scale[0] * 1.035, scale[1] * 1.035, scale[2] * 1.035);
          parent.add(silhouette);
          const mesh = new THREE.Mesh(geometry, toon(color));
          mesh.position.set(...position);
          if (scale) mesh.scale.set(...scale);
          parent.add(mesh);
          const outline = new THREE.LineSegments(
            new THREE.EdgesGeometry(geometry, 24),
            new THREE.LineBasicMaterial({ color: "#111318", transparent: true, opacity: 0.8 }),
          );
          outline.position.copy(mesh.position);
          if (scale) outline.scale.set(...scale);
          parent.add(outline);
        };
        const sphere = new THREE.SphereGeometry(1, 20, 14);
        const cylinder = new THREE.CylinderGeometry(0.11, 0.14, 1, 12);
        addPart(sphere, "#ead7c7", [0, 1.45, 0], [0.27, 0.34, 0.24]);
        addPart(new THREE.CapsuleGeometry(0.29, 0.62, 5, 12), "#657a9d", [0, 0.62, 0], [1, 1, 0.72]);
        addPart(sphere, "#4f5d76", [0, 0.1, 0], [0.35, 0.2, 0.25]);
        const leftArmPivot = new THREE.Group();
        leftArmPivot.position.set(-0.31, 0.9, 0);
        world.add(leftArmPivot);
        addPart(cylinder, "#ead7c7", [0, -0.38, 0], [1, 0.88, 1], leftArmPivot);
        const rightArmPivot = new THREE.Group();
        rightArmPivot.position.set(0.31, 0.9, 0);
        world.add(rightArmPivot);
        addPart(cylinder, "#ead7c7", [0, -0.38, 0], [1, 0.88, 1], rightArmPivot);
        addPart(cylinder, "#303949", [-0.16, -0.5, 0], [1.2, 1.18, 1]);
        addPart(cylinder, "#303949", [0.16, -0.5, 0], [1.2, 1.18, 1]);
        poseGroupsRef.current = [leftArmPivot, rightArmPivot];

        scene.add(new THREE.HemisphereLight("#dce8ff", "#39323b", 1.5));
        const key = new THREE.DirectionalLight("#fff1dc", keyLight);
        key.position.set(-3, 5, 4);
        key.name = "studio-key";
        scene.add(key);
        const rim = new THREE.DirectionalLight("#8aa7ff", rimLight);
        rim.position.set(3, 2, -4);
        rim.name = "studio-rim";
        scene.add(rim);

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.setAttribute("aria-label", "Interactive 3D pose reference");
        hostRef.current.replaceChildren(renderer.domElement);
        rendererRef.current = renderer;

        const render = () => {
          if (!hostRef.current || !renderer) return;
          const { width, height } = hostRef.current.getBoundingClientRect();
          if (!width || !height) return;
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.render(scene!, camera);
        };
        resizeObserver = new ResizeObserver(render);
        resizeObserver.observe(hostRef.current);
        render();
        setReady(true);

      } catch (reason) {
        if (!disposed) setError(reason instanceof Error ? reason.message : "The 3D viewport could not be initialized.");
      }
    })();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      if (renderFrame.current !== null) window.cancelAnimationFrame(renderFrame.current);
      renderFrame.current = null;
      const currentRenderer = rendererRef.current;
      if (currentRenderer) {
        currentRenderer.setAnimationLoop(null);
        currentRenderer.dispose();
        currentRenderer.forceContextLoss();
        currentRenderer.domElement.remove();
      }
      scene?.traverse((object) => {
        if ("geometry" in object) {
          const geometry = object.geometry;
          if (geometry && typeof geometry === "object" && "dispose" in geometry && typeof geometry.dispose === "function") geometry.dispose();
        }
        if ("material" in object) {
          const material = object.material;
          if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
          else if (material && "dispose" in material && typeof material.dispose === "function") material.dispose();
        }
      });
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      modelRef.current = null;
      poseGroupsRef.current = [];
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const key = scene.getObjectByName("studio-key");
    const rim = scene.getObjectByName("studio-rim");
    if (key && "intensity" in key) key.intensity = keyLight;
    if (rim && "intensity" in rim) rim.intensity = rimLight;
    scheduleRender();
  }, [keyLight, rimLight, scheduleRender]);

  useEffect(() => {
    const [left, right] = poseGroupsRef.current;
    if (left) left.rotation.z = (leftArm * Math.PI) / 180;
    if (right) right.rotation.z = (-rightArm * Math.PI) / 180;
    scheduleRender();
  }, [leftArm, rightArm, scheduleRender]);

  const getCamera = (): PerspectiveCamera => {
    if (!cameraRef.current) throw new Error("The 3D camera is not ready.");
    return cameraRef.current;
  };

  const changePreset = (next: Preset) => {
    setPreset(next);
    const scene = sceneRef.current;
    if (!scene) return;
    const camera = getCamera();
    if (next === "dramatic") {
      camera.position.set(-0.2, 1.35, 4.1);
      camera.fov = 34;
    } else if (next === "fisheye") {
      camera.position.set(0, 1.15, 4.8);
      camera.fov = 92;
    } else {
      camera.position.set(4, 3.2, 4);
      camera.fov = 42;
    }
    camera.lookAt(0, 0.55, 0);
    camera.updateProjectionMatrix();
    scheduleRender();
  };

  const importModel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setError("Choose a .glb or .gltf model.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError("Choose a 3D model smaller than 100 MB.");
      return;
    }
    const scene = sceneRef.current;
    if (!scene) return;
    try {
      const [{ GLTFLoader }, THREE] = await Promise.all([
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three"),
      ]);
      const loader = new GLTFLoader();
      const source = file.name.toLowerCase().endsWith(".glb") ? await file.arrayBuffer() : await file.text();
      if (typeof source === "string") {
        const parsed = JSON.parse(source) as { buffers?: Array<{ uri?: string }>; images?: Array<{ uri?: string }> };
        const externalResources = [...(parsed.buffers ?? []), ...(parsed.images ?? [])].some((resource) => resource.uri && !resource.uri.startsWith("data:"));
        if (externalResources) {
          setError("This glTF references external files. Export it as a self-contained .glb or embed its resources.");
          return;
        }
      }
      const gltf = await new Promise<{ scene: Group }>((resolve, reject) => {
        loader.parse(source, "", resolve, reject);
      });
      await onImportAsset(file);
      const world = modelRef.current;
      if (!world) return;
      for (const child of [...world.children]) {
        world.remove(child);
        child.traverse((object) => {
          if ("geometry" in object) {
            const geometry = object.geometry;
            if (geometry && typeof geometry === "object" && "dispose" in geometry && typeof geometry.dispose === "function") geometry.dispose();
          }
          if ("material" in object) {
            const material = object.material;
            if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
            else if (material && "dispose" in material && typeof material.dispose === "function") material.dispose();
          }
        });
      }
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const factor = 2.1 / Math.max(size.x, size.y, size.z, 0.001);
      gltf.scene.position.sub(center);
      gltf.scene.scale.setScalar(factor);
      gltf.scene.traverse((object) => {
        if (!object.isObject3D || !("isMesh" in object) || !object.isMesh) return;
        const mesh = object as import("three").Mesh;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const toonMaterials = materials.map((material) => new THREE.MeshToonMaterial({
          color: "color" in material ? material.color : new THREE.Color("#d9d9d9"),
          map: "map" in material ? material.map : null,
          transparent: material.transparent,
          opacity: material.opacity,
        }));
        mesh.material = Array.isArray(mesh.material) ? toonMaterials : toonMaterials[0];
        const silhouette = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: "#111318", side: THREE.BackSide }));
        silhouette.scale.setScalar(1.025);
        mesh.add(silhouette);
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(mesh.geometry, 32),
          new THREE.LineBasicMaterial({ color: "#111318", transparent: true, opacity: 0.75 }),
        );
        mesh.add(outline);
      });
      world.add(gltf.scene);
      poseGroupsRef.current = [];
      setError("");
      scheduleRender();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load the selected model.");
    }
  };

  const rotate = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === "pointerdown") {
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    const previous = drag.current;
    if (!previous || previous.pointerId !== event.pointerId) return;
    const world = modelRef.current;
    if (world) {
      world.rotation.y += (event.clientX - previous.x) * 0.008;
      world.rotation.x += (event.clientY - previous.y) * 0.006;
      const scene = sceneRef.current;
      const camera = cameraRef.current;
      if (scene && camera) scheduleRender();
    }
    drag.current = { ...previous, x: event.clientX, y: event.clientY };
    if (event.type === "pointerup" || event.type === "pointercancel") drag.current = null;
  };

  const bake = async () => {
    const canvas = rendererRef.current?.domElement;
    if (!canvas || baking) return;
    setBaking(true);
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Could not render the 3D reference image.")), "image/png");
      });
      await onBake(blob);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not bake the 3D reference.");
    } finally {
      setBaking(false);
    }
  };

  return (
    <div className="studio-3d-modal" role="dialog" aria-modal="true" aria-label="3D pose and scene editor">
      <header className="studio-3d-header"><div><Rotate3D size={17} /><strong>3D pose reference</strong><span>{ready ? "WebGL active for this panel" : "Starting viewport…"}</span></div><button type="button" onClick={onClose} aria-label="Close 3D viewport"><X size={18} /></button></header>
      <div className="studio-3d-body">
        <div
          ref={hostRef}
          className="studio-3d-canvas"
          onPointerDown={rotate}
          onPointerMove={rotate}
          onPointerUp={rotate}
          onPointerCancel={rotate}
        >
          {!ready && !error && <span className="studio-3d-loading">Preparing local WebGL scene…</span>}
        </div>
        <aside className="studio-3d-controls">
          <label className="studio-3d-import"><Cuboid size={15} />Import GLB / glTF<input type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" onChange={importModel} /></label>
          <div className="studio-3d-control-block"><strong><CameraIcon size={14} />Camera preset</strong>
            <div className="studio-3d-preset-list">
              {(["dramatic", "fisheye", "isometric"] as const).map((value) => <button key={value} type="button" className={preset === value ? "is-selected" : ""} onClick={() => changePreset(value)}>{value}</button>)}
            </div>
          </div>
          <div className="studio-3d-control-block"><strong><Rotate3D size={14} />Mannequin pose</strong>
            <label>Left arm<input type="range" min="-130" max="130" value={leftArm} onChange={(event) => setLeftArm(Number(event.target.value))} disabled={!poseGroupsRef.current.length} /></label>
            <label>Right arm<input type="range" min="-130" max="130" value={rightArm} onChange={(event) => setRightArm(Number(event.target.value))} disabled={!poseGroupsRef.current.length} /></label>
          </div>
          <div className="studio-3d-control-block"><strong><Lightbulb size={14} />Directional lighting</strong>
            <label>Key light<input type="range" min="0" max="5" step="0.1" value={keyLight} onChange={(event) => setKeyLight(Number(event.target.value))} /></label>
            <label>Rim light<input type="range" min="0" max="5" step="0.1" value={rimLight} onChange={(event) => setRimLight(Number(event.target.value))} /></label>
          </div>
          <p>Drag to rotate. Arm controls pose the built-in mannequin. Baking creates a locked 30% reference layer and releases WebGL.</p>
          {error && <div className="studio-3d-error" role="alert">{error}</div>}
          <button type="button" className="button button-accent studio-3d-bake" onClick={() => void bake()} disabled={!ready || baking}>{baking ? "Baking…" : "Bake to Sketch Layer"}</button>
        </aside>
      </div>
    </div>
  );
}
