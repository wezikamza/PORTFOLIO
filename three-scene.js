import * as THREE from "three";

// 섹션 1 파티클 설정: 모양이나 속도는 여기 값만 바꾸면 됩니다.
const CONFIG = {
  count: 14000,          // 형태를 만드는 입자 수 (데스크톱)
  mobileCount: 7000,     // 형태를 만드는 입자 수 (화면 폭 700px 미만)
  sphereRadius: 1.85,
  cubeSize: 2.4,         // 큐브 한 변의 길이
  cubeEdgeRatio: 0.25,   // 모서리 선에 모으는 입자 비율 (클수록 윤곽이 또렷함)
  cubeSpin: 0.5,         // 큐브 회전 속도
  pointSize: 2.4,        // 입자 크기(px)
  opacity: 0.95,
  mobileOpacity: 0.7,    // 모바일은 글자와 겹치므로 조금 흐리게
  colorDark: 0xf2bd00,   // 파티클 뒤쪽의 진한 노랑
  colorLight: 0xfff27a,  // 파티클 앞쪽의 밝은 노랑
  colorBackground: 0xe0c04a, // 주변 배경 입자
  offsetRatio: 0.21,    // 넓은 화면에서 구체·큐브를 오른쪽으로 보내는 비율
  flowSpeed: 0.035,      // 리본이 흐르는 속도
  interval: 4,           // 다음 형태로 바뀌는 주기(초)
  transition: 1.5        // 주기 중 변형에 쓰는 시간(초). 나머지는 형태 유지
};

// 구체: 입자를 고르게 분포 (위에서 아래 순서)
function createSpherePoints(count, radius) {
  const points = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const ring = Math.sqrt(1 - y * y);
    const theta = goldenAngle * i;
    const r = radius * (0.97 + Math.random() * 0.06);
    points.push([Math.cos(theta) * ring * r, y * r, Math.sin(theta) * ring * r]);
  }
  return points;
}

// 입체 큐브: 구체의 각 점을 같은 방향의 큐브 표면으로 옮겨 변형이 자연스럽게 보이도록 함
function createCubePoints(spherePoints, size, edgeRatio) {
  const half = size / 2;
  return spherePoints.map((point) => {
    const largest = Math.max(...point.map(Math.abs));
    const cubePoint = point.map((value) => (value / largest) * half);
    // 일부 입자는 가장 가까운 모서리 선에 붙여 큐브 윤곽을 살림
    if (Math.random() < edgeRatio) {
      const axes = [0, 1, 2].sort((a, b) => Math.abs(cubePoint[b]) - Math.abs(cubePoint[a]));
      cubePoint[axes[1]] = Math.sign(cubePoint[axes[1]]) * half;
    }
    return cubePoint;
  });
}

function createParticleGeometry(count) {
  const sphere = createSpherePoints(count, CONFIG.sphereRadius);
  const cube = createCubePoints(sphere, CONFIG.cubeSize, CONFIG.cubeEdgeRatio);
  const flow = new Float32Array(count * 4);   // 흐름 위치, 리본 번호, 두께 방향 2개
  const seeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // 가운데가 촘촘한 분포
    flow[i * 4] = Math.random();
    flow[i * 4 + 1] = i % 3;
    flow[i * 4 + 2] = Math.random() + Math.random() - 1;
    flow[i * 4 + 3] = Math.random() + Math.random() - 1;
    seeds[i] = Math.random();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(sphere.flat(), 3));
  geometry.setAttribute("aCube", new THREE.Float32BufferAttribute(cube.flat(), 3));
  geometry.setAttribute("aFlow", new THREE.BufferAttribute(flow, 4));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute vec3 aCube;
  attribute vec4 aFlow;
  attribute float aSeed;

  uniform float uTime;
  uniform float uCubeSpin;
  uniform float uToCube;
  uniform float uToFlow;
  uniform float uToSphere;
  uniform float uFlowWidth;
  uniform float uFlowSpeed;
  uniform float uPointSize;
  uniform float uPixelRatio;

  varying float vShade;
  varying float vAlpha;

  const float PI = 3.14159265;

  // 입자마다 출발 시점을 다르게 해서 한꺼번에 움직이지 않도록 함
  float stagger(float progress) {
    float local = clamp((progress - aSeed * 0.35) / 0.65, 0.0, 1.0);
    return local * local * (3.0 - 2.0 * local);
  }

  vec3 spin(vec3 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  }

  // 위아래 면이 보이도록 앞으로 기울임
  vec3 tilt(vec3 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
  }

  void main() {
    float toCube = stagger(uToCube);
    float toFlow = stagger(uToFlow);
    float toSphere = stagger(uToSphere);

    // 구체 (천천히 자전, 표면이 살짝 숨 쉬듯 움직임)
    vec3 sphere = spin(position, uTime * 0.18);
    sphere *= 1.0 + 0.025 * sin(uTime * 1.2 + position.y * 4.0 + aSeed * 2.0);

    // 입체 큐브 (기울인 채로 회전)
    vec3 cube = tilt(spin(aCube, uTime * uCubeSpin + 0.6), 0.5);

    // 플로우 (가로로 흐르는 리본 3줄)
    float u = fract(aFlow.x + uTime * uFlowSpeed);
    float lane = aFlow.y;
    float x = (u - 0.5) * uFlowWidth;
    float phase = x * 0.75 + uTime * 0.6 + lane * 2.1;
    float thickness = 0.2 + 0.16 * sin(x * 1.3 - uTime + lane);
    vec3 flow = vec3(
      x,
      sin(phase) * 0.7 + (lane - 1.0) * 0.4 + aFlow.z * thickness,
      cos(phase * 0.8) * 0.7 + aFlow.w * 0.3
    );

    vec3 p = mix(sphere, cube, toCube);
    p = mix(p, flow, toFlow);
    p = mix(p, sphere, toSphere);

    // 변형 중간에만 살짝 흩어졌다가 모임
    float burst = sin(toCube * PI) + sin(toFlow * PI) + sin(toSphere * PI);
    p += vec3(
      sin(aSeed * 91.0 + uTime * 0.9),
      cos(aSeed * 57.0 + uTime * 0.8),
      sin(aSeed * 33.0 + uTime * 0.7)
    ) * burst * 0.28;

    // 리본 양 끝은 부드럽게 사라지게 해서 순간 이동이 보이지 않도록 함
    float flowWeight = toFlow * (1.0 - toSphere);
    float edge = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.88, 1.0, u));
    vAlpha = mix(1.0, edge, smoothstep(0.0, 0.15, flowWeight));

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = uPointSize * uPixelRatio * (0.55 + aSeed * 0.9) * (9.0 / -mvPosition.z);

    // 앞쪽 입자는 밝게, 뒤쪽은 어둡게
    vShade = clamp(0.5 + p.z * 0.28 + (aSeed - 0.5) * 0.35, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColorDark;
  uniform vec3 uColorLight;
  uniform float uOpacity;

  varying float vShade;
  varying float vAlpha;

  void main() {
    float distanceToCenter = length(gl_PointCoord - 0.5);
    float disc = 1.0 - smoothstep(0.2, 0.5, distanceToCenter);
    if (disc <= 0.0) discard;
    vec3 color = mix(uColorDark, uColorLight, vShade);
    gl_FragColor = vec4(color, disc * vAlpha * uOpacity * (0.45 + vShade * 0.55));
    #include <colorspace_fragment>
  }
`;

const host = document.querySelector("#webgl-container");
if (host) {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08090b);
  scene.fog = new THREE.FogExp2(0x08090b, 0.055);

  const camera = new THREE.PerspectiveCamera(38, host.clientWidth / host.clientHeight, 0.1, 100);
  camera.position.set(0, 0, 9);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.setSize(host.clientWidth, host.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  host.appendChild(renderer.domElement);

  const group = new THREE.Group();
  scene.add(group);

  // 중앙의 형태 변환 파티클: 구체 → 큐브 → 플로우 → 구체
  const isMobile = window.innerWidth < 700;
  const morphMaterial = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCubeSpin: { value: CONFIG.cubeSpin },
      uToCube: { value: 0 },
      uToFlow: { value: 0 },
      uToSphere: { value: 0 },
      uFlowWidth: { value: 12 },
      uFlowSpeed: { value: CONFIG.flowSpeed },
      uPointSize: { value: CONFIG.pointSize },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uColorDark: { value: new THREE.Color(CONFIG.colorDark) },
      uColorLight: { value: new THREE.Color(CONFIG.colorLight) },
      uOpacity: { value: isMobile ? CONFIG.mobileOpacity : CONFIG.opacity }
    }
  });
  const morphParticles = new THREE.Points(
    createParticleGeometry(isMobile ? CONFIG.mobileCount : CONFIG.count),
    morphMaterial
  );
  // 위치를 셰이더에서 계산하므로 화면 밖 판정으로 잘리지 않게 함
  morphParticles.frustumCulled = false;
  group.add(morphParticles);

  // 주변의 미세한 입자 필드
  const particleCount = 950;
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const radius = 3.2 + Math.random() * 7.5;
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() - 0.5) * 9;
    positions[i * 3] = Math.cos(theta) * radius;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(theta) * radius - 2;
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const particleMaterial = new THREE.PointsMaterial({ color: CONFIG.colorBackground, size: 0.018, transparent: true, opacity: 0.62, sizeAttenuation: true });
  const particles = new THREE.Points(particleGeometry, particleMaterial);
  scene.add(particles);

  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
  const clock = new THREE.Clock();
  let elapsed = 0;
  let cycleTime = 0;
  let shapeOffset = 0;
  let shapeScale = 1;

  window.addEventListener("pointermove", (event) => {
    pointer.targetX = (event.clientX / window.innerWidth - 0.5) * 0.7;
    pointer.targetY = (event.clientY / window.innerHeight - 0.5) * 0.45;
  }, { passive: true });

  function resize() {
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.position.z = width < 700 ? 11 : 9;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
    renderer.setSize(width, height);

    // 화면 크기에 맞춰 형태의 크기와 위치를 계산
    const visibleHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const visibleWidth = visibleHeight * camera.aspect;
    shapeScale = Math.min(1, (visibleWidth * 0.84) / (CONFIG.sphereRadius * 2));
    shapeOffset = width >= 1000 ? visibleWidth * CONFIG.offsetRatio : 0;
    morphMaterial.uniforms.uFlowWidth.value = (visibleWidth * 1.25) / shapeScale;
    morphMaterial.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  }
  window.addEventListener("resize", resize);
  resize();

  function animate() {
    requestAnimationFrame(animate);
    const frameTime = clock.getDelta();
    const delta = Math.min(frameTime, 0.05);
    // 섹션 1을 벗어났거나 탭이 숨겨지면 렌더링하지 않음
    if (host.dataset.visible === "false" || document.body.dataset.pageVisibility === "hidden") return;

    elapsed += delta * (reduceMotion ? 0.25 : 1);
    // 느린 기기에서도 주기가 늘어지지 않도록 실제 경과 시간을 사용
    cycleTime += Math.min(frameTime, 0.5);
    pointer.x += (pointer.targetX - pointer.x) * 0.035;
    pointer.y += (pointer.targetY - pointer.y) * 0.035;

    // 0: 구체→큐브, 1: 큐브→플로우, 2: 플로우→구체
    const step = Math.floor(cycleTime / CONFIG.interval) % 3;
    const holdTime = CONFIG.interval - CONFIG.transition;
    const progress = THREE.MathUtils.clamp(((cycleTime % CONFIG.interval) - holdTime) / CONFIG.transition, 0, 1);
    const stage = (index) => (step > index ? 1 : step === index ? progress : 0);

    const uniforms = morphMaterial.uniforms;
    uniforms.uTime.value = elapsed;
    uniforms.uToCube.value = stage(0);
    uniforms.uToFlow.value = stage(1);
    uniforms.uToSphere.value = stage(2);

    // 플로우일 때는 화면 가운데를 가로지르고, 나머지는 오른쪽에 위치
    const flowWeight = THREE.MathUtils.smoothstep(uniforms.uToFlow.value, 0, 1)
      * (1 - THREE.MathUtils.smoothstep(uniforms.uToSphere.value, 0, 1));
    group.position.x = shapeOffset * (1 - flowWeight) + pointer.x * 0.34;
    group.position.y = -pointer.y * 0.25;
    group.rotation.x = pointer.y * 0.45;
    group.rotation.y = pointer.x * 0.6;
    group.scale.setScalar(shapeScale);

    particles.rotation.y = elapsed * 0.012;
    particles.rotation.x = Math.sin(elapsed * 0.08) * 0.025;

    camera.position.x += (pointer.x * 0.28 - camera.position.x) * 0.025;
    camera.position.y += (-pointer.y * 0.2 - camera.position.y) * 0.025;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  animate();

  // 섹션 1을 벗어나면 렌더링 부하를 줄임
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    host.dataset.visible = entry.isIntersecting ? "true" : "false";
  }, { threshold: 0.01 });
  visibilityObserver.observe(host);
}
