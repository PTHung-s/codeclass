import {
  BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, HemisphereLight,
  Mesh, MeshStandardMaterial, OrthographicCamera, PointLight, Scene, WebGLRenderer,
} from "three";

const metalColors = { gold: 0xdfa756, aurora: 0x81bbad, nebula: 0xba96cb };

const molding = [
  [0.25, 0.25, 0x8b817b], [0.9, 0.65, 0xc9beb1], [2.35, 2.9, 0xf4ebdf],
  [3.75, 2.9, 0xac9c8c], [4.35, 2.15, 0x776b63], [4.85, 2.2, 0xe1d7ca],
  [5.45, 2.55, 0xc1b4a8], [6.7, 1.25, 0x645850], [7.5, 0.45, 0x645850],
] as const;

function frameContour(width: number, height: number, inset: number, depth: number) {
  const x = width / 2 - inset;
  const y = height / 2 - inset;
  const corner = Math.max(0.75, 9 - inset);
  return [
    [-x + corner, -y, depth], [x - corner, -y, depth],
    [x, -y + corner, depth], [x, y - corner, depth],
    [x - corner, y, depth], [-x + corner, y, depth],
    [-x, y - corner, depth], [-x, -y + corner, depth],
  ];
}

function makeFrame(width: number, height: number) {
  const rings = molding.map(([inset, depth]) => frameContour(width, height, inset, depth));
  const positions: number[] = [];
  const colors: number[] = [];

  for (let ring = 0; ring < rings.length - 1; ring++) {
    const outer = rings[ring];
    const inner = rings[ring + 1];
    const tone = new Color(molding[ring][2]);
    for (let corner = 0; corner < outer.length; corner++) {
      const next = (corner + 1) % outer.length;
      positions.push(...outer[corner], ...outer[next], ...inner[next], ...outer[corner], ...inner[next], ...inner[corner]);
      for (let vertex = 0; vertex < 6; vertex++) colors.push(tone.r, tone.g, tone.b);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function renderHeheCatFrame(node: HTMLElement, finish: keyof typeof metalColors): (() => void) | undefined {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;

  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  node.append(canvas);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  camera.position.z = 18;
  const metal = new MeshStandardMaterial({ color: metalColors[finish], metalness: 0.39, roughness: 0.36, vertexColors: true });
  const frame = new Mesh(new BufferGeometry(), metal);
  scene.add(frame, new HemisphereLight(0xfff7e9, 0x777385, 1.4));

  const key = new DirectionalLight(0xfff9eb, 2.35);
  key.position.set(-4, 6, 8);
  const fill = new DirectionalLight(0xf3f7ff, 0.65);
  fill.position.set(4, -6, 4);
  const glint = new PointLight(0xfff8e6, 750, 110, 2);
  scene.add(key, fill, glint);

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let animation = 0;
  let previous = 0;
  let width = 0;
  let height = 0;
  let contextLost = false;

  function draw(now: number) {
    const seconds = now * 0.001;
    glint.position.set(width * (-0.16 + 0.12 * Math.sin(seconds * 0.68)), height * 0.42, 15);
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    if (now - previous >= 32) {
      previous = now;
      draw(now);
    }
    animation = requestAnimationFrame(tick);
  }

  function syncMotion() {
    cancelAnimationFrame(animation);
    if (width && !document.hidden && !motion.matches && !contextLost) {
      animation = requestAnimationFrame(tick);
    }
  }

  function resize() {
    if (contextLost) return;
    const rect = node.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 24) return;
    width = rect.width;
    height = rect.height;
    renderer.setSize(Math.round(width), Math.round(height), false);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = height / 2;
    camera.bottom = -height / 2;
    camera.updateProjectionMatrix();
    frame.geometry.dispose();
    frame.geometry = makeFrame(width, height);
    draw(0);
    node.dataset.renderer = "three";
    syncMotion();
  }

  canvas.addEventListener("webglcontextlost", () => {
    contextLost = true;
    cancelAnimationFrame(animation);
    delete node.dataset.renderer;
  });
  const observer = new ResizeObserver(resize);
  observer.observe(node);
  document.addEventListener("visibilitychange", syncMotion);
  motion.addEventListener("change", syncMotion);
  resize();

  return () => {
    cancelAnimationFrame(animation);
    observer.disconnect();
    document.removeEventListener("visibilitychange", syncMotion);
    motion.removeEventListener("change", syncMotion);
    frame.geometry.dispose();
    metal.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    delete node.dataset.renderer;
  };
}
