import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

function latLonToVec3(latDeg, lonDeg, radius) {
  const phi = THREE.MathUtils.degToRad(90 - latDeg);
  const theta = THREE.MathUtils.degToRad(lonDeg + 90);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta)
  );
}

const SUN_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  void main() {
    vPosition = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SUN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0))
      + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    float n_ = 1.0 / 7.0;
    vec3 ns = n_ * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * snoise(p);
      p = p * 2.05 + vec3(0.14 * uTime, -0.09 * uTime, 0.11 * uTime);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vPosition) * 2.6;
    float granules = fbm(p + vec3(uTime * 0.06));
    float detail = fbm(p * 2.3 - vec3(uTime * 0.1));
    float sunspots = smoothstep(0.28, 0.56, snoise(normalize(vPosition) * 1.9 + vec3(0.0, uTime * 0.03, 0.0)));

    float heat = clamp(0.55 + granules * 0.55 + detail * 0.25 - sunspots * 0.45, 0.0, 1.35);

    vec3 darkSpot = vec3(0.28, 0.06, 0.01);
    vec3 deepPlasma = vec3(0.82, 0.26, 0.02);
    vec3 brightAmber = vec3(1.0, 0.62, 0.12);
    vec3 hotspot = vec3(1.35, 1.05, 0.55);

    vec3 col = mix(darkSpot, deepPlasma, smoothstep(0.05, 0.42, heat));
    col = mix(col, brightAmber, smoothstep(0.42, 0.78, heat));
    col = mix(col, hotspot, smoothstep(0.82, 1.18, heat));

    float rim = 1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0);
    col += vec3(0.95, 0.35, 0.05) * pow(rim, 2.4) * 0.65;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const CORONA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const CORONA_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float viewDot = dot(normalize(vNormal), normalize(vViewDir));
    float fresnel = pow(clamp(0.65 + viewDot, 0.0, 1.0), 3.0);
    vec3 halo = mix(vec3(0.98, 0.28, 0.04), vec3(1.1, 0.65, 0.16), fresnel);
    gl_FragColor = vec4(halo, fresnel * 0.85);
  }
`;

export default function SunObservatory3D({
  pins = [],
  selectedPinId,
  onPinSelect,
  offsetOnDesktop = false,
  animateFromHome = false,
  onEnterComplete,
  enableZoom = false,
  enablePan = false,
  showVignette = false,
  className = 'relative w-full h-[260px]',
  ariaLabel = 'Interactive 3D Sun Solar Observatory',
}) {
  const viewportRef = useRef(null);
  const canvasRef = useRef(null);
  const pinRefs = useRef([]);
  const onEnterCompleteRef = useRef(onEnterComplete);
  onEnterCompleteRef.current = onEnterComplete;

  useEffect(() => {
    const viewport = viewportRef.current;
    const canvas = canvasRef.current;
    if (!viewport || !canvas) return undefined;

    const width = viewport.clientWidth || 440;
    const height = viewport.clientHeight || 300;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(offsetOnDesktop ? 38 : 40, width / height, 0.1, 100);
    camera.position.set(0, offsetOnDesktop ? 0.25 : 0.35, offsetOnDesktop ? 3.85 : 3.65);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = enablePan;
    controls.enableZoom = enableZoom;
    if (enableZoom) {
      controls.minDistance = 2.1;
      controls.maxDistance = 6.2;
    }
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = offsetOnDesktop ? 0.45 : 0.55;

    const sunSystem = new THREE.Group();
    const isFromHome = animateFromHome && !reducedMotion;
    if (isFromHome) {
      sunSystem.scale.setScalar(1.55);
    }
    const updateSunOffset = (w) => {
      if (!offsetOnDesktop) return;
      const offsetX = w >= 900 ? 0.68 : 0;
      const offsetY = w >= 900 ? 0.04 : 0.12;
      sunSystem.position.set(offsetX, offsetY, 0);
      controls.target.set(offsetX, offsetY, 0);
    };
    updateSunOffset(width);
    scene.add(sunSystem);

    const sunUniforms = { uTime: { value: 0 } };
    const sunGeo = new THREE.SphereGeometry(1.0, 64, 64);
    const sunMat = new THREE.ShaderMaterial({
      uniforms: sunUniforms,
      vertexShader: SUN_VERTEX_SHADER,
      fragmentShader: SUN_FRAGMENT_SHADER,
    });
    const sunMesh = new THREE.Mesh(sunGeo, sunMat);
    sunSystem.add(sunMesh);

    const coronaGeo = new THREE.SphereGeometry(1.22, 64, 64);
    const coronaMat = new THREE.ShaderMaterial({
      uniforms: { uTime: sunUniforms.uTime },
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: CORONA_VERTEX_SHADER,
      fragmentShader: CORONA_FRAGMENT_SHADER,
    });
    const coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
    sunSystem.add(coronaMesh);

    const orbitGroup = new THREE.Group();
    const ringSpecs = [
      { r: 1.42, tiltX: 0.45, tiltZ: 0.18, color: 0x80d5cb, speed: 0.35 },
      { r: 1.66, tiltX: -0.35, tiltZ: -0.22, color: 0xfa9129, speed: -0.22 },
    ];
    const orbitNodes = [];

    ringSpecs.forEach((spec) => {
      const ringGeo = new THREE.TorusGeometry(spec.r, 0.005, 8, 96);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xdbc2b0, transparent: true, opacity: 0.28 });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.set(Math.PI / 2 + spec.tiltX, 0, spec.tiltZ);
      orbitGroup.add(ring);

      const nodeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 16, 16),
        new THREE.MeshBasicMaterial({ color: spec.color })
      );
      ring.add(nodeMesh);
      orbitNodes.push({ node: nodeMesh, r: spec.r, speed: spec.speed, angle: Math.random() * Math.PI * 2 });
    });
    sunSystem.add(orbitGroup);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.72, 0.5, 0.65);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const pinData = pins.map((pin, idx) => ({
      idx,
      localPos: latLonToVec3(pin.lat, pin.lon, 1.03),
    }));

    const tempVec = new THREE.Vector3();
    const camDir = new THREE.Vector3();

    const updatePins = () => {
      const w = viewport.clientWidth || 440;
      const h = viewport.clientHeight || 300;
      sunSystem.updateMatrixWorld();
      camDir.copy(camera.position).sub(sunSystem.position).normalize();

      pinData.forEach(({ idx, localPos }) => {
        const el = pinRefs.current[idx];
        if (!el) return;
        tempVec.copy(localPos).applyMatrix4(sunMesh.matrixWorld);
        const facing = tempVec.clone().sub(sunSystem.position).normalize().dot(camDir);

        if (facing < 0.08) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          return;
        }

        tempVec.project(camera);
        const x = (tempVec.x * 0.5 + 0.5) * w;
        const y = (-tempVec.y * 0.5 + 0.5) * h;

        el.style.left = `${x.toFixed(1)}px`;
        el.style.top = `${y.toFixed(1)}px`;
        el.style.opacity = facing > 0.25 ? '1' : '0.45';
        el.style.pointerEvents = 'auto';
      });
    };

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width));
        const h = Math.max(200, Math.floor(entry.contentRect.height));
        updateSunOffset(w);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        composer.setSize(w, h);
        bloomPass.setSize(w, h);
      }
    });
    resizeObserver.observe(viewport);

    const clock = new THREE.Clock();
    const enterStart = performance.now();
    let enterDone = !isFromHome;
    let frameId = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      if (!reducedMotion) {
        sunUniforms.uTime.value += dt;
        sunMesh.rotation.y += dt * 0.14;
        if (offsetOnDesktop) {
          orbitGroup.rotation.y += dt * 0.05;
        }
        orbitNodes.forEach((item) => {
          item.angle += dt * item.speed;
          item.node.position.set(Math.cos(item.angle) * item.r, Math.sin(item.angle) * item.r, 0);
        });
        if (!enterDone) {
          const p = Math.min(1, (performance.now() - enterStart) / 900);
          const eased = 1 - Math.pow(1 - p, 3);
          sunSystem.scale.setScalar(1.55 - 0.55 * eased);
          if (p >= 1) {
            enterDone = true;
            onEnterCompleteRef.current?.();
          }
        }
      }
      controls.update();
      updatePins();
      composer.render();
    };

    updatePins();
    composer.render();
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      composer.dispose();
      sunGeo.dispose();
      sunMat.dispose();
      coronaGeo.dispose();
      coronaMat.dispose();
      renderer.dispose();
    };
  }, [pins, offsetOnDesktop, enableZoom, enablePan]);

  return (
    <div ref={viewportRef} className={className}>
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-grab active:cursor-grabbing"
        aria-label={ariaLabel}
        style={{ touchAction: 'pan-y' }}
      />

      {showVignette && (
        <div className="pointer-events-none absolute inset-0 observatory-vignette" aria-hidden="true" />
      )}

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {pins.map((pin, idx) => {
          const isSelected = selectedPinId === pin.id;
          return (
            <button
              key={pin.id}
              ref={(el) => {
                pinRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onPinSelect?.(pin)}
              className={`sun-pin orbit-node glass-pin pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 border rounded-full px-gutter-sm py-gutter-xs flex items-center gap-gutter-xs text-dark-on-surface transition-opacity duration-state-change hover:border-corona-amber ${
                isSelected ? 'border-corona-amber' : 'border-dark-outline/60'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${pin.dotColorClass}`} aria-hidden="true" />
              <span className="font-mono text-mono-sm whitespace-nowrap">{pin.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
