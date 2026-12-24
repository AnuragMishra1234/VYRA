import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import NavigationHUD from './NavigationHUD';
import { ArrowDown, Play, RotateCcw } from 'lucide-react';

function checkWebGLSupport() {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * High-performance 2D SVG/Canvas fallback visualizer.
 * Automatically engages when WebGL is unavailable or disabled.
 */
function HeroFallbackVisualizer({ phase }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let animId;
    const animate = () => {
      setTick((t) => t + 1);
      animId = requestAnimationFrame(animate);
    };
    animId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animId);
  }, []);

  const time = tick * 0.03;
  const pulse = Math.sin(time * 3) * 0.2 + 0.8;

  let signalColor = '#38bdf8';
  let signalOpacity = 0.55;
  let gnssOpacity = 0.9;
  let hybridOpacity = 0.5;
  let drOpacity = 0.45;
  let vehColor = '#38bdf8';

  if (phase === 'DEGRADED') {
    signalColor = '#f59e0b';
    signalOpacity = 0.35 + Math.sin(time * 6) * 0.15;
    gnssOpacity = 0.75;
    hybridOpacity = 0.75;
    drOpacity = 0.7;
    vehColor = '#f59e0b';
  } else if (phase === 'BRANCHING') {
    signalColor = '#ef4444';
    signalOpacity = 0.25;
    gnssOpacity = 0.95;
    hybridOpacity = 0.95;
    drOpacity = 0.95;
    vehColor = '#ef4444';
  } else if (phase === 'DECISION') {
    signalColor = '#64748b';
    signalOpacity = 0.15;
    gnssOpacity = 0.28;
    hybridOpacity = 1.0;
    drOpacity = 0.3;
    vehColor = '#10b981';
  }

  const satPositions = [
    { x: 180 + Math.sin(time * 0.2) * 40, y: 70 },
    { x: 420 + Math.cos(time * 0.25) * 40, y: 60 },
    { x: 680 + Math.sin(time * 0.18) * 40, y: 75 },
    { x: 880 + Math.cos(time * 0.22) * 40, y: 65 },
  ];

  const vehX = 520;
  const vehY = 330;

  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none opacity-90">
      <svg
        viewBox="0 0 1000 600"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full"
      >
        <defs>
          <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#060911" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx={vehX} cy={vehY} r="360" fill="url(#radarGlow)" />

        {[80, 160, 240, 320].map((r) => (
          <circle
            key={r}
            cx={vehX}
            cy={vehY}
            r={r}
            fill="none"
            stroke="#1e293b"
            strokeWidth="1.2"
            strokeDasharray="4 6"
            opacity="0.7"
          />
        ))}

        <line x1={vehX} y1="40" x2={vehX} y2="560" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />
        <line x1="100" y1={vehY} x2="900" y2={vehY} stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />

        <path
          d={`M 160 490 Q 340 410 ${vehX} ${vehY}`}
          fill="none"
          stroke="#94a3b8"
          strokeWidth="3"
          strokeDasharray="6 5"
          opacity="0.85"
        />

        <path
          d={`M ${vehX} ${vehY} Q 640 285 860 245`}
          fill="none"
          stroke="#10b981"
          strokeWidth={phase === 'DECISION' ? '4' : '2.5'}
          opacity={hybridOpacity}
        />

        <path
          d={`M ${vehX} ${vehY} Q 620 240 870 155`}
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeDasharray={phase === 'NORMAL' ? 'none' : '4 3'}
          opacity={gnssOpacity}
        />

        <path
          d={`M ${vehX} ${vehY} Q 660 375 880 435`}
          fill="none"
          stroke="#f59e0b"
          strokeWidth="2.5"
          strokeDasharray="6 4"
          opacity={drOpacity}
        />

        {satPositions.map((sat, i) => (
          <g key={i}>
            <line
              x1={sat.x}
              y1={sat.y}
              x2={vehX}
              y2={vehY}
              stroke={signalColor}
              strokeWidth="1.5"
              strokeDasharray="4 4"
              opacity={signalOpacity}
            />
            <circle cx={sat.x} cy={sat.y} r="5.5" fill="#38bdf8" opacity="0.9" />
            <circle cx={sat.x} cy={sat.y} r={9 * pulse} fill="none" stroke="#38bdf8" strokeWidth="1.2" opacity="0.6" />
            <text x={sat.x + 10} y={sat.y + 4} fill="#94a3b8" fontSize="10" fontFamily="monospace">
              SV-{i + 1}
            </text>
          </g>
        ))}

        <circle cx={vehX} cy={vehY} r="8" fill={vehColor} />
        <circle cx={vehX} cy={vehY} r={18 * pulse} fill="none" stroke={vehColor} strokeWidth="2" opacity="0.7" />
      </svg>
    </div>
  );
}

export default function Hero3D({ onExploreClick, onLaunchPrototype }) {
  const sectionRef = useRef(null);
  const mountRef = useRef(null);
  const [phase, setPhase] = useState('NORMAL'); // NORMAL, DEGRADED, BRANCHING, DECISION
  const [autoPlay, setAutoPlay] = useState(true);
  const [useFallback, setUseFallback] = useState(() => !checkWebGLSupport());

  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Cycle through simulation phases automatically
  useEffect(() => {
    if (!autoPlay) return;
    const interval = setInterval(() => {
      setPhase((prev) => {
        if (prev === 'NORMAL') return 'DEGRADED';
        if (prev === 'DEGRADED') return 'BRANCHING';
        if (prev === 'BRANCHING') return 'DECISION';
        return 'NORMAL';
      });
    }, 4500);
    return () => clearInterval(interval);
  }, [autoPlay]);

  // Three.js WebGL Scene Initialization
  useEffect(() => {
    if (useFallback) return;

    const container = mountRef.current;
    const section = sectionRef.current;
    if (!container) return;

    let renderer = null;
    let scene = null;
    let camera = null;
    let animationId = null;
    let resizeObserver = null;
    let intersectionObserver = null;
    let isInViewport = true;
    let isPageVisible = typeof document !== 'undefined' ? !document.hidden : true;

    const getDimensions = () => ({
      width: Math.max(1, container.clientWidth || window.innerWidth || 800),
      height: Math.max(1, container.clientHeight || window.innerHeight || 600),
    });

    try {
      scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x060911, 0.0085);

      const { width, height } = getDimensions();
      const isNarrow = width < 768;

      camera = new THREE.PerspectiveCamera(isNarrow ? 54 : 46, width / height, 0.1, 300);
      // Diagonal 3/4 view so past path, vehicle, 3 diverging future paths, and satellites frame cleanly
      camera.position.set(16, 13, 27);
      camera.lookAt(isNarrow ? 0 : -3, 1.5, 1);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setClearColor(0x060911, 1);
      container.appendChild(renderer.domElement);

      const handleContextLost = (e) => {
        e.preventDefault();
        console.warn('WebGL Context Lost. Activating fallback.');
        setUseFallback(true);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

      // Lighting for crisp 3D depth perception
      const ambientLight = new THREE.AmbientLight(0x94a3b8, 1.2);
      scene.add(ambientLight);

      const dirLight = new THREE.DirectionalLight(0xe0f2fe, 1.6);
      dirLight.position.set(12, 24, 16);
      scene.add(dirLight);

      const vehLight = new THREE.PointLight(0x38bdf8, 2.2, 28);
      vehLight.position.set(0, 3, 0);
      scene.add(vehLight);

      // Crisp Ground Reference Grid
      const grid = new THREE.GridHelper(110, 44, 0x284066, 0x131e36);
      grid.position.y = -0.3;
      scene.add(grid);

      // Concentric Range Rings around Vehicle (safety envelope visualization)
      const rangeRings = [];
      [4, 8, 13].forEach((radius, idx) => {
        const ringGeo = new THREE.RingGeometry(radius - 0.06, radius + 0.06, 64);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: idx === 1 ? 0x38bdf8 : 0x1e3a5f,
          transparent: true,
          opacity: idx === 1 ? 0.45 : 0.3,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(0, -0.22, 0);
        scene.add(ring);
        rangeRings.push(ring);
      });

      // Visible Satellite Constellation in Upper Frame
      const satPositions = [
        new THREE.Vector3(-12, 11.5, -10),
        new THREE.Vector3(10, 13, -12),
        new THREE.Vector3(-9, 10.5, 11),
        new THREE.Vector3(13, 12, 8),
      ];

      const satGroup = new THREE.Group();
      const satMeshes = [];
      satPositions.forEach((pos) => {
        const satNode = new THREE.Group();
        satNode.position.copy(pos);

        const bodyGeo = new THREE.OctahedronGeometry(0.65, 0);
        const bodyMat = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.7,
          wireframe: true,
        });
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        satNode.add(body);

        // Solar wings for clear satellite silhouette
        const wingGeo = new THREE.BoxGeometry(2.2, 0.08, 0.55);
        const wingMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.55,
        });
        const wing = new THREE.Mesh(wingGeo, wingMat);
        satNode.add(wing);

        satGroup.add(satNode);
        satMeshes.push(satNode);
      });
      scene.add(satGroup);

      // Signal Ray Lines from Satellites to Vehicle
      const signalLines = [];
      satPositions.forEach((pos) => {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([pos, new THREE.Vector3(0, 0.3, 0)]);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.55,
        });
        const line = new THREE.Line(lineGeo, lineMat);
        scene.add(line);
        signalLines.push(line);
      });

      // Past Nominal Trajectory Tube (z: -24 -> 0)
      const nominalPoints = [];
      for (let i = -24; i <= 0; i += 2) {
        nominalPoints.push(new THREE.Vector3(Math.sin(i * 0.12) * 2.4, 0.05, i));
      }
      const nominalCurve = new THREE.CatmullRomCurve3(nominalPoints);
      const nominalGeo = new THREE.TubeGeometry(nominalCurve, 36, 0.13, 8, false);
      const nominalMat = new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.75,
      });
      const nominalTube = new THREE.Mesh(nominalGeo, nominalMat);
      scene.add(nominalTube);

      // 3 Candidate Future Branches (z: 0 -> +26)
      // 1. HYBRID (Emerald - resilient true road tracking)
      const hybridPoints = [];
      for (let i = 0; i <= 26; i += 2) {
        hybridPoints.push(new THREE.Vector3(Math.sin(i * 0.1) * 2.4, 0.08, i));
      }
      const hybridCurve = new THREE.CatmullRomCurve3(hybridPoints);
      const hybridGeo = new THREE.TubeGeometry(hybridCurve, 40, 0.18, 10, false);
      const hybridMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.9,
      });
      const hybridTube = new THREE.Mesh(hybridGeo, hybridMat);
      scene.add(hybridTube);

      // 2. GNSS Branch (Cyan - erratic multipath excursions)
      const gnssPoints = [];
      for (let i = 0; i <= 26; i += 1.5) {
        const err = (i / 7.5) * Math.sin(i * 0.55) * 2.8 + i * 0.14;
        gnssPoints.push(new THREE.Vector3(Math.sin(i * 0.1) * 2.4 + err, 0.12, i));
      }
      const gnssCurve = new THREE.CatmullRomCurve3(gnssPoints);
      const gnssGeo = new THREE.TubeGeometry(gnssCurve, 48, 0.14, 8, false);
      const gnssMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      });
      const gnssTube = new THREE.Mesh(gnssGeo, gnssMat);
      scene.add(gnssTube);

      // 3. DR Branch (Amber - smooth quadratic inertial drift)
      const drPoints = [];
      for (let i = 0; i <= 26; i += 2) {
        const drift = -0.022 * i * i;
        drPoints.push(new THREE.Vector3(Math.sin(i * 0.1) * 2.4 + drift, 0.06, i));
      }
      const drCurve = new THREE.CatmullRomCurve3(drPoints);
      const drGeo = new THREE.TubeGeometry(drCurve, 40, 0.14, 8, false);
      const drMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.85,
      });
      const drTube = new THREE.Mesh(drGeo, drMat);
      scene.add(drTube);

      // Animated Forecast Probe Spheres along each branch
      const probeGeo = new THREE.SphereGeometry(0.32, 16, 16);
      const hybridProbe = new THREE.Mesh(probeGeo, new THREE.MeshBasicMaterial({ color: 0x34d399 }));
      const gnssProbe = new THREE.Mesh(probeGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      const drProbe = new THREE.Mesh(probeGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
      scene.add(hybridProbe, gnssProbe, drProbe);

      // Vehicle Marker (Elevated 3D Wedge + Glowing Base Ring)
      const vehGroup = new THREE.Group();
      vehGroup.position.set(0, 0.35, 0);

      const vehGeo = new THREE.ConeGeometry(0.85, 2.3, 4);
      vehGeo.rotateX(Math.PI / 2);
      const vehMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.4,
      });
      const vehicle = new THREE.Mesh(vehGeo, vehMat);
      vehGroup.add(vehicle);

      const baseRingGeo = new THREE.RingGeometry(1.15, 1.45, 32);
      baseRingGeo.rotateX(-Math.PI / 2);
      const baseRingMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
      });
      const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
      baseRing.position.y = -0.2;
      vehGroup.add(baseRing);
      scene.add(vehGroup);

      // Subtle Ambient Motion Particles
      const particleCount = 110;
      const particleGeo = new THREE.BufferGeometry();
      const particlePos = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        particlePos[i * 3] = (Math.random() - 0.5) * 24;
        particlePos[i * 3 + 1] = Math.random() * 4;
        particlePos[i * 3 + 2] = (Math.random() - 0.5) * 52;
      }
      particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3));
      const particleMat = new THREE.PointsMaterial({
        color: 0x38bdf8,
        size: 0.18,
        transparent: true,
        opacity: 0.5,
      });
      const particles = new THREE.Points(particleGeo, particleMat);
      scene.add(particles);

      const startTime = performance.now();
      let lastFrameTime = startTime;

      const animate = () => {
        if (!isInViewport || !isPageVisible) {
          animationId = null;
          return;
        }
        animationId = requestAnimationFrame(animate);

        const now = performance.now();
        const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
        lastFrameTime = now;
        const elapsed = (now - startTime) / 1000;
        const currentPhase = phaseRef.current;

        // Orbit satellites gently
        satGroup.rotation.y = elapsed * 0.08;
        satMeshes.forEach((m, i) => {
          m.rotation.z = Math.sin(elapsed * 0.7 + i) * 0.15;
        });

        // Update signal ray lines
        const vPos = vehGroup.position;
        satMeshes.forEach((mesh, idx) => {
          const line = signalLines[idx];
          if (line) {
            const linePos = line.geometry.attributes.position;
            const worldPos = new THREE.Vector3();
            mesh.getWorldPosition(worldPos);
            linePos.setXYZ(0, worldPos.x, worldPos.y, worldPos.z);
            linePos.setXYZ(1, vPos.x, vPos.y, vPos.z);
            linePos.needsUpdate = true;
          }
        });

        // Advance forecast probe spheres along future branches (t in [0, 1])
        const t = (elapsed * 0.38) % 1;
        hybridProbe.position.copy(hybridCurve.getPointAt(t));
        gnssProbe.position.copy(gnssCurve.getPointAt(t));
        drProbe.position.copy(drCurve.getPointAt(t));

        // Move ambient speed particles
        const pAttr = particles.geometry.attributes.position;
        const stepZ = dt * 10.0;
        for (let i = 0; i < particleCount; i++) {
          pAttr.array[i * 3 + 2] -= stepZ;
          if (pAttr.array[i * 3 + 2] < -26) {
            pAttr.array[i * 3 + 2] = 26;
          }
        }
        pAttr.needsUpdate = true;

        // Phase-driven visual semantics
        const pulseScale = 1 + Math.sin(elapsed * 4) * 0.12;
        baseRing.scale.set(pulseScale, 1, pulseScale);

        if (currentPhase === 'NORMAL') {
          signalLines.forEach((l) => {
            l.material.color.setHex(0x38bdf8);
            l.material.opacity = 0.65;
          });
          gnssMat.opacity = 0.85;
          hybridMat.opacity = 0.95;
          drMat.opacity = 0.35;
          gnssProbe.visible = true;
          hybridProbe.visible = true;
          drProbe.visible = false;
          vehicle.material.color.setHex(0x38bdf8);
          vehicle.material.emissive.setHex(0x0284c7);
          baseRingMat.color.setHex(0x38bdf8);
          vehLight.color.setHex(0x38bdf8);
        } else if (currentPhase === 'DEGRADED') {
          signalLines.forEach((l) => {
            l.material.color.setHex(0xf59e0b);
            l.material.opacity = 0.35 + Math.sin(elapsed * 10) * 0.2;
          });
          gnssMat.opacity = 0.75;
          hybridMat.opacity = 0.85;
          drMat.opacity = 0.75;
          gnssProbe.visible = true;
          hybridProbe.visible = true;
          drProbe.visible = true;
          vehicle.material.color.setHex(0xf59e0b);
          vehicle.material.emissive.setHex(0xd97706);
          baseRingMat.color.setHex(0xf59e0b);
          vehLight.color.setHex(0xf59e0b);
        } else if (currentPhase === 'BRANCHING') {
          signalLines.forEach((l) => {
            l.material.color.setHex(0xef4444);
            l.material.opacity = 0.2;
          });
          gnssMat.opacity = 0.95;
          hybridMat.opacity = 0.95;
          drMat.opacity = 0.95;
          gnssProbe.visible = true;
          hybridProbe.visible = true;
          drProbe.visible = true;
          vehicle.material.color.setHex(0xef4444);
          vehicle.material.emissive.setHex(0xb91c1c);
          baseRingMat.color.setHex(0xef4444);
          vehLight.color.setHex(0xef4444);
        } else if (currentPhase === 'DECISION') {
          signalLines.forEach((l) => {
            l.material.color.setHex(0x64748b);
            l.material.opacity = 0.14;
          });
          hybridMat.opacity = 1.0;
          gnssMat.opacity = 0.22;
          drMat.opacity = 0.3;
          gnssProbe.visible = false;
          hybridProbe.visible = true;
          drProbe.visible = false;
          vehicle.material.color.setHex(0x10b981);
          vehicle.material.emissive.setHex(0x059669);
          baseRingMat.color.setHex(0x10b981);
          vehLight.color.setHex(0x10b981);
        }

        // Smooth camera parallax
        const wNow = container.clientWidth || window.innerWidth || 800;
        const lookX = wNow < 768 ? 0 : -3;
        camera.position.x = 16 + Math.sin(elapsed * 0.2) * 2.2;
        camera.position.y = 13 + Math.cos(elapsed * 0.18) * 0.8;
        camera.lookAt(lookX, 1.5, 1);

        renderer.render(scene, camera);
      };

      const startLoop = () => {
        if (!animationId && isInViewport && isPageVisible) {
          lastFrameTime = performance.now();
          animate();
        }
      };

      startLoop();

      const handleResize = () => {
        if (!container || !renderer || !camera) return;
        const { width: w, height: h } = getDimensions();
        camera.fov = w < 768 ? 54 : 46;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(handleResize);
        resizeObserver.observe(container);
      }
      window.addEventListener('resize', handleResize);

      if (typeof IntersectionObserver !== 'undefined' && section) {
        intersectionObserver = new IntersectionObserver(
          (entries) => {
            isInViewport = entries[0]?.isIntersecting ?? true;
            if (isInViewport) startLoop();
          },
          { threshold: 0.05 }
        );
        intersectionObserver.observe(section);
      }

      const handleVisibilityChange = () => {
        isPageVisible = !document.hidden;
        if (isPageVisible) startLoop();
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);

      return () => {
        if (animationId) cancelAnimationFrame(animationId);
        if (resizeObserver) resizeObserver.disconnect();
        if (intersectionObserver) intersectionObserver.disconnect();
        window.removeEventListener('resize', handleResize);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        if (renderer?.domElement) {
          renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
          if (container.contains(renderer.domElement)) {
            container.removeChild(renderer.domElement);
          }
        }
        // Dispose all WebGL geometries & materials to prevent memory leaks
        scene?.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
        renderer?.dispose();
      };
    } catch (err) {
      console.warn('WebGL setup failed. Falling back to 2D visualizer.', err);
      setUseFallback(true);
      if (renderer) renderer.dispose();
    }
  }, [useFallback]);

  return (
    <section
      ref={sectionRef}
      id="hero"
      className="relative min-h-[calc(100vh-1rem)] lg:min-h-screen flex items-center justify-center overflow-hidden pt-20 pb-14"
    >
      {/* 3D WebGL Canvas Mount or 2D Fallback */}
      {useFallback ? (
        <HeroFallbackVisualizer phase={phase} />
      ) : (
        <div ref={mountRef} className="absolute inset-0 z-0 pointer-events-none" />
      )}

      {/* Subtle Atmospheric Vignette preserving 3D scene visibility while keeping left text readable */}
      <div className="absolute inset-0 z-0 bg-gradient-to-t from-[#060911] via-transparent to-[#060911]/65 pointer-events-none" />
      <div className="absolute inset-0 z-0 bg-gradient-to-r from-[#060911]/85 via-[#060911]/35 to-[#060911]/45 pointer-events-none" />

      {/* Hero Content Container */}
      <div className="relative z-10 max-w-[1600px] mx-auto px-5 sm:px-8 lg:px-12 w-full flex flex-col lg:flex-row items-center justify-between gap-10 lg:gap-12 py-8 lg:py-12">
        {/* Left: Typography & Value Proposition */}
        <div className="w-full max-w-2xl flex flex-col gap-5 sm:gap-6 text-left">
          {/* Scientific Credibility Ticker */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/85 border border-slate-800 text-[11px] font-mono tracking-wider text-slate-300 w-fit backdrop-blur">
            <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shrink-0"></span>
            <span>GNSS • IMU • DEAD RECKONING • SENSOR FUSION • FORECASTING</span>
          </div>

          {/* Main Branding with Official Project Logo */}
          <div className="flex flex-col gap-3">
            <img
              src="/vyra-logo.png"
              alt="VYRA Logo"
              className="h-20 sm:h-28 lg:h-32 w-auto object-contain filter drop-shadow-2xl self-start"
            />
            <p className="text-xl sm:text-2xl lg:text-3xl font-bold text-slate-100 tracking-tight leading-snug">
              Forecast the failure. <br className="hidden sm:inline" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-cyan-400 to-emerald-400">
                Choose the safer navigation mode.
              </span>
            </p>
          </div>

          {/* Core Technical Statement */}
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl font-normal">
            VYRA predicts how <strong className="text-white font-semibold">GNSS</strong>,{' '}
            <strong className="text-white font-semibold">HYBRID</strong>, and{' '}
            <strong className="text-white font-semibold">dead reckoning</strong> are likely to behave
            over the near future (3.0s lookahead horizon), then selects the navigation mode with the lowest
            predicted risk before degradation breaches safety limits.
          </p>

          {/* Quick High-Impact Metrics Ribbon */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-1 font-mono">
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-cyan-400 uppercase tracking-wider block">ATE (V-S3a)</span>
              <span className="text-base sm:text-lg font-bold text-white">0.399 m</span>
              <span className="text-[10px] text-slate-400 block">-97.7% vs GNSS</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-emerald-400 uppercase tracking-wider block">Lead Time</span>
              <span className="text-base sm:text-lg font-bold text-white">3.65 s</span>
              <span className="text-[10px] text-slate-400 block">Pre-Outage Alert</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-purple-400 uppercase tracking-wider block">Top-1 Accuracy</span>
              <span className="text-base sm:text-lg font-bold text-white">95.43%</span>
              <span className="text-[10px] text-slate-400 block">0.056m Regret</span>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800/90 backdrop-blur">
              <span className="text-[10px] text-amber-400 uppercase tracking-wider block">Chattering</span>
              <span className="text-base sm:text-lg font-bold text-white">0.0%</span>
              <span className="text-[10px] text-slate-400 block">16 Stable Handovers</span>
            </div>
          </div>

          {/* Call to Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={onLaunchPrototype}
              className="px-6 py-3.5 rounded-xl font-bold font-mono text-xs tracking-wider uppercase bg-blue-600 hover:bg-blue-500 text-white shadow-xl shadow-blue-600/30 transition transform hover:-translate-y-0.5 flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>LAUNCH LIVE PROTOTYPE</span>
            </button>

            <button
              onClick={onExploreClick}
              className="px-5 py-3.5 rounded-xl font-semibold font-mono text-xs tracking-wider uppercase bg-slate-900/90 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-800 transition flex items-center gap-2"
            >
              <span>EXPLORE ARCHITECTURE</span>
              <ArrowDown className="w-4 h-4" />
            </button>

            <a
              href="/VYRA_COMPLETE_PROJECT_DETAILS.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-3.5 rounded-xl font-semibold font-mono text-xs tracking-wider uppercase bg-blue-950/50 hover:bg-blue-900/60 text-cyan-300 border border-blue-900/60 transition"
              title="Open full 6-page comprehensive research manual in a new tab"
            >
              <span>TECH SPEC (.TXT)</span>
            </a>
          </div>

          {/* 3D Phase Stepper Controls */}
          <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-slate-800/80 text-xs font-mono">
            <span className="text-slate-400 text-[10px] uppercase">Sim Evolution:</span>
            {['NORMAL', 'DEGRADED', 'BRANCHING', 'DECISION'].map((p) => (
              <button
                key={p}
                onClick={() => {
                  setPhase(p);
                  setAutoPlay(false);
                }}
                className={`px-2.5 py-1 rounded text-[10px] font-bold transition ${
                  phase === p
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {p}
              </button>
            ))}
            {!autoPlay && (
              <button
                onClick={() => setAutoPlay(true)}
                className="text-[10px] text-blue-400 hover:underline flex items-center gap-1 ml-1"
                title="Resume auto simulation"
              >
                <RotateCcw className="w-3 h-3" /> Auto
              </button>
            )}
          </div>
        </div>

        {/* Right: Floating Navigation HUD Overlay */}
        <div className="w-full lg:w-auto flex justify-center lg:justify-end">
          <NavigationHUD phase={phase} />
        </div>
      </div>

      {/* Subtle Scroll Down Prompt */}
      <div className="hidden sm:flex absolute bottom-5 left-1/2 -translate-x-1/2 z-10 flex-col items-center gap-1 text-slate-400 text-[10px] font-mono uppercase tracking-widest pointer-events-none">
        <span>Scroll to Discover</span>
        <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
      </div>
    </section>
  );
}
