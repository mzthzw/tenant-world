import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createBuilding, createCar, createFactory, createLamp, createPerson, createStation, createTree, makeTextSprite } from './assets.js';

const VIEWS = {
  overview: { position: [118, 105, 128], target: [0, 2, 0] },
  organizations: { position: [28, 65, 78], target: [-18, 3, 0] },
  people: { position: [5, 24, 34], target: [-15, 1, 0] },
  finance: { position: [42, 34, 48], target: [-12, 1, 0] },
  operations: { position: [-28, 31, 43], target: [-20, 1, 8] },
  integrations: { position: [104, 46, 45], target: [67, 3, 0] },
  schedules: { position: [30, 29, 89], target: [-8, 3, 52] },
};

function hash(value) {
  return [...String(value || '')].reduce((total, character) => ((total * 31) + character.charCodeAt(0)) >>> 0, 7);
}

function makePath(points) {
  const vectors = points.map(point => point.isVector3 ? point : new THREE.Vector3(...point));
  const segments = [];
  let total = 0;
  for (let index = 0; index < vectors.length; index++) {
    const from = vectors[index];
    const to = vectors[(index + 1) % vectors.length];
    const length = from.distanceTo(to);
    if (length < 0.001) continue;
    segments.push({ from, to, length, start: total });
    total += length;
  }
  return {
    total,
    sample(distance) {
      if (!segments.length) return { position: vectors[0].clone(), angle: 0 };
      const wrapped = ((distance % total) + total) % total;
      const segment = segments.find(item => wrapped <= item.start + item.length) || segments[0];
      const progress = segment.length ? (wrapped - segment.start) / segment.length : 0;
      return {
        position: segment.from.clone().lerp(segment.to, progress),
        angle: Math.atan2(segment.to.x - segment.from.x, segment.to.z - segment.from.z),
      };
    },
  };
}

function smoothPath(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), true, 'catmullrom', 0.25);
  return makePath(curve.getPoints(180));
}

function ribbonGeometry(points, width, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), closed, 'catmullrom', 0.25);
  const segments = Math.max(60, points.length * 14);
  const vertices = [];
  const indices = [];
  for (let index = 0; index <= segments; index++) {
    const progress = index / segments;
    const point = curve.getPoint(progress);
    const tangent = curve.getTangent(progress);
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(width / 2);
    vertices.push(point.x + normal.x, point.y, point.z + normal.z, point.x - normal.x, point.y, point.z - normal.z);
    if (index < segments) {
      const offset = index * 2;
      indices.push(offset, offset + 2, offset + 1, offset + 2, offset + 3, offset + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, curve };
}

function organizationPositions(organizations) {
  const positions = new Map();
  const occupied = [];
  const companySites = [[-12, -12], [5, -18], [8, 3], [-10, 17], [-22, -20], [16, 18]];
  const neighbourhoods = [[-53, -27], [-51, 29], [-4, 42], [14, -39], [-19, 2]];
  const parks = [{ x: -30, z: 7, rx: 11, rz: 8 }, { x: -62, z: 43, rx: 8, rz: 10 }, { x: 14, z: 51, rx: 9, rz: 6 }];
  let company = 0;
  organizations.forEach((organization, index) => {
    let x;
    let z;
    if (organization.type === 'Company') {
      [x, z] = companySites[company++ % companySites.length];
    } else {
      const centre = neighbourhoods[index % neighbourhoods.length];
      const slot = Math.floor(index / neighbourhoods.length);
      let angle = index * 2.399 + (hash(organization.id) % 100) / 130;
      let radius = 7 + (slot % 5) * 4.1;
      for (let attempt = 0; attempt < 16; attempt++) {
        x = centre[0] + Math.cos(angle) * radius * 1.15 + ((hash(organization.name) % 30) / 10 - 1.5);
        z = centre[1] + Math.sin(angle) * radius * 0.82 + (((hash(organization.id) >>> 4) % 30) / 10 - 1.5);
        const blocked = occupied.some(point => Math.hypot(point.x - x, point.z - z) < 6.5)
          || parks.some(park => ((x - park.x) / park.rx) ** 2 + ((z - park.z) / park.rz) ** 2 < 1.2);
        if (!blocked) break;
        angle += 0.73;
        radius += 1.25;
      }
      x = Math.max(-73, Math.min(27, x));
      z = Math.max(-55, Math.min(53, z));
    }
    const point = new THREE.Vector3(x, 0.22, z);
    positions.set(organization.id, point);
    occupied.push(point);
  });
  return positions;
}

export class TenantWorld {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.pickables = [];
    this.entityObjects = new Map();
    this.walkers = [];
    this.vehicles = [];
    this.factories = [];
    this.pulses = [];
    this.labels = true;
    this.tween = null;
    this.selected = null;
    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa8c4c2);
    this.scene.fog = new THREE.Fog(0xa8c4c2, 175, 310);
    this.camera = new THREE.PerspectiveCamera(38, container.clientWidth / container.clientHeight, 0.1, 500);
    this.camera.position.set(...VIEWS.overview.position);
    this.renderer = new THREE.WebGLRenderer({ canvas: container.querySelector('canvas'), antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...VIEWS.overview.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 240;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.autoRotateSpeed = 0.45;
    this.controls.addEventListener('start', () => { this.tween = null; });

    const hemisphere = new THREE.HemisphereLight(0xe8f4ed, 0x496554, 2.4);
    this.scene.add(hemisphere);
    const sun = new THREE.DirectionalLight(0xfff1d5, 3.5);
    sun.position.set(-35, 70, 45);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -75;
    sun.shadow.camera.right = 75;
    sun.shadow.camera.top = 75;
    sun.shadow.camera.bottom = -75;
    sun.shadow.bias = -0.0002;
    this.scene.add(sun);

    this.city = new THREE.Group();
    this.scene.add(this.city);
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.38, 48),
      new THREE.MeshBasicMaterial({ color: 0xc7f59a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }),
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.renderOrder = 9;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.bindPointer();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.animate());
  }

  addBox(width, height, depth, color, x, y, z, options = {}) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...options }),
    );
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    this.city.add(mesh);
    return mesh;
  }

  addRibbon(points, width, color, options = {}) {
    const { geometry, curve } = ribbonGeometry(points, width, options.closed);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide, ...options }));
    mesh.receiveShadow = true;
    this.city.add(mesh);
    return curve;
  }

  addRoad(points, closed = false) {
    const elevated = points.map(([x, y, z]) => [x, 0.17, z]);
    this.addRibbon(elevated.map(([x, y, z]) => [x, 0.11, z]), 5.4, 0xb5b8a8, { closed });
    const curve = this.addRibbon(elevated, 3.5, 0x3b4b47, { closed });
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(curve.getPoints(180)),
      new THREE.LineDashedMaterial({ color: 0xc7c8a8, dashSize: 1.1, gapSize: 1.4, transparent: true, opacity: 0.75 }),
    );
    line.position.y = 0.035;
    line.computeLineDistances();
    this.city.add(line);
    return curve;
  }

  addPark(x, z, radiusX, radiusZ, index) {
    const lawn = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.18, 48), new THREE.MeshStandardMaterial({ color: index % 2 ? 0x759a68 : 0x82a86e, roughness: 1 }));
    lawn.scale.set(radiusX, 1, radiusZ);
    lawn.position.set(x, 0.16, z);
    lawn.receiveShadow = true;
    this.city.add(lawn);
    const path = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 5, 64), new THREE.MeshStandardMaterial({ color: 0xd1c9ab, roughness: 1 }));
    path.rotation.x = Math.PI / 2;
    path.scale.set(radiusX * 0.74, radiusZ * 0.74, 1);
    path.position.set(x, 0.29, z);
    this.city.add(path);
    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.35, 32), new THREE.MeshStandardMaterial({ color: 0xb9b9a7 }));
    fountain.position.set(x, 0.42, z);
    this.city.add(fountain);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.08, 32), new THREE.MeshStandardMaterial({ color: 0x6babb3, metalness: 0.25, roughness: 0.25 }));
    pool.position.set(x, 0.63, z);
    this.city.add(pool);
    for (let treeIndex = 0; treeIndex < 12; treeIndex++) {
      const angle = treeIndex * Math.PI * 2 / 12 + index * 0.3;
      const tree = createTree(0.8 + (treeIndex % 3) * 0.15);
      tree.position.set(x + Math.cos(angle) * radiusX * 0.83, 0.25, z + Math.sin(angle) * radiusZ * 0.83);
      this.city.add(tree);
    }
    for (const side of [-1, 1]) {
      const bench = this.addBox(1.4, 0.18, 0.45, 0x7d674e, x + side * 3.3, 0.65, z + 2.2);
      bench.castShadow = true;
    }
  }

  register(group, entity) {
    const enriched = { ...entity, label: entity.label || 'Tenant record' };
    group.userData.entity = enriched;
    this.entityObjects.set(`${enriched.kind}:${enriched.id}`, group);
    group.traverse(child => {
      if (child.isMesh) {
        child.userData.entity = enriched;
        if (!['organization', 'integration'].includes(enriched.kind)) child.castShadow = false;
        this.pickables.push(child);
      }
    });
    this.city.add(group);
    return group;
  }

  build(data) {
    this.data = data;
    this.city.clear();
    this.pickables = [];
    this.entityObjects.clear();
    this.walkers = [];
    this.vehicles = [];
    this.factories = [];
    this.pulses = [];
    this.selectionRing.visible = false;

    const water = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0x6f9c9e, roughness: 0.28, metalness: 0.15 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -2.15;
    water.receiveShadow = true;
    this.city.add(water);

    const island = new THREE.Shape();
    island.moveTo(-78, -58);
    island.bezierCurveTo(-48, -77, 14, -80, 54, -65);
    island.bezierCurveTo(94, -51, 101, -12, 91, 24);
    island.bezierCurveTo(84, 65, 43, 80, 4, 73);
    island.bezierCurveTo(-39, 77, -84, 57, -88, 20);
    island.bezierCurveTo(-99, -10, -93, -40, -78, -58);
    const land = new THREE.Mesh(new THREE.ExtrudeGeometry(island, { depth: 1.8, bevelEnabled: false, curveSegments: 32 }), new THREE.MeshStandardMaterial({ color: 0x84a078, roughness: 1 }));
    land.rotation.x = Math.PI / 2;
    land.position.y = 0.02;
    land.receiveShadow = true;
    this.city.add(land);

    this.addRibbon([[40, 0.12, -72], [34, 0.12, -48], [46, 0.12, -18], [40, 0.12, 10], [52, 0.12, 39], [44, 0.12, 71]], 13, 0xa4ad86);
    this.addRibbon([[40, 0.17, -72], [34, 0.17, -48], [46, 0.17, -18], [40, 0.17, 10], [52, 0.17, 39], [44, 0.17, 71]], 9, 0x609ca5, { metalness: 0.2, roughness: 0.3 });

    const cityRoad = [[-60, 0.2, -22], [-48, 0.2, -47], [-18, 0.2, -55], [15, 0.2, -45], [28, 0.2, -20], [25, 0.2, 8], [12, 0.2, 32], [-10, 0.2, 52], [-40, 0.2, 48], [-62, 0.2, 24]];
    const cityCurve = this.addRoad(cityRoad, true);
    this.addRoad([[-68, 0.2, -2], [-45, 0.2, -3], [-20, 0.2, -4], [5, 0.2, 4], [29, 0.2, 12], [42, 0.2, 12], [60, 0.2, 5], [83, 0.2, 0]]);
    this.addRoad([[-45, 0.2, -50], [-40, 0.2, -25], [-42, 0.2, 0], [-38, 0.2, 25], [-35, 0.2, 52]]);
    this.addRoad([[5, 0.2, -50], [0, 0.2, -25], [4, 0.2, 0], [2, 0.2, 25], [-5, 0.2, 52]]);
    this.addRoad([[18, 0.2, -26], [32, 0.2, -23], [46, 0.2, -22], [64, 0.2, -28], [80, 0.2, -34]]);
    this.addRoad([[43, 0.2, -46], [58, 0.2, -40], [76, 0.2, -30], [82, 0.2, 0], [76, 0.2, 32], [51, 0.2, 47]]);
    for (const [x, z] of [[42, 12], [42, -22]]) {
      this.addBox(14, 0.45, 4.8, 0x7e8d82, x, -0.02, z);
      this.addBox(14, 0.45, 0.16, 0xb7b9a8, x, 0.55, z - 2.25);
      this.addBox(14, 0.45, 0.16, 0xb7b9a8, x, 0.55, z + 2.25);
    }

    this.addPark(-30, 7, 11, 8, 0);
    this.addPark(-62, 43, 8, 10, 1);
    this.addPark(14, 51, 9, 6, 2);
    const hills = [[-77, -50, 9, 3.8, 7], [-61, -61, 12, 4.5, 7], [-38, -67, 10, 3.5, 6], [65, 57, 11, 4, 8], [-76, 48, 8, 3, 6]];
    hills.forEach(([x, z, sx, sy, sz], index) => {
      const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: index % 2 ? 0x79966d : 0x6f9067, roughness: 1, flatShading: true }));
      hill.scale.set(sx, sy, sz);
      hill.position.set(x, -0.5, z);
      hill.receiveShadow = true;
      this.city.add(hill);
    });

    const organizations = [...data.organizations.filter(item => !item.inactive)].sort((a, b) => {
      const rank = { Company: 0, 'Cost Center': 1, 'Supervisory Organization': 2 };
      return rank[a.type] - rank[b.type] || b.workerCount - a.workerCount || a.name.localeCompare(b.name);
    });
    const visibleOrganizations = organizations;
    const positions = organizationPositions(visibleOrganizations);
    visibleOrganizations.forEach((organization, index) => {
      const position = positions.get(organization.id);
      const building = createBuilding(organization, index);
      building.position.copy(position);
      building.rotation.y = (hash(organization.id) % 100) / 100 * Math.PI * 2;
      this.register(building, { kind: 'organization', id: organization.id, label: `${organization.name} · ${building.userData.architecture}` });
      if (organization.parentId && positions.has(organization.parentId)) {
        const parent = positions.get(organization.parentId);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([position.clone().setY(0.27), parent.clone().setY(0.27)]),
          new THREE.LineBasicMaterial({ color: 0xc7f59a, transparent: true, opacity: 0.32 }),
        );
        this.city.add(line);
      }
    });

    const activeWorkers = data.workers.slice(0, 90);
    activeWorkers.forEach((worker, index) => {
      if (!visibleOrganizations.length) return;
      const fallback = visibleOrganizations[hash(worker.id) % visibleOrganizations.length];
      const startBuilding = positions.get(worker.organizationId) || positions.get(worker.companyId) || positions.get(fallback.id);
      const endOrganization = visibleOrganizations[(index * 17 + 3) % visibleOrganizations.length];
      const endBuilding = positions.get(endOrganization.id);
      const start = startBuilding.clone().add(new THREE.Vector3(3.1, 0.08, 2.5));
      const end = endBuilding.clone().add(new THREE.Vector3(3.1, 0.08, 2.5));
      const path = makePath([start, new THREE.Vector3(end.x, start.y, start.z), end, new THREE.Vector3(start.x, start.y, end.z)]);
      const person = createPerson(worker, index);
      this.register(person, { kind: 'worker', id: worker.id, label: worker.name });
      this.walkers.push({ group: person, path, speed: 0.45 + (index % 5) * 0.055, offset: index * 4.7, limbs: person.userData.limbs });
    });

    const integrations = [...data.integrations].sort((a, b) => (b.lastRun || '').localeCompare(a.lastRun || '') || a.name.localeCompare(b.name)).slice(0, 12);
    integrations.forEach((integration, index) => {
      const x = 61 + (index % 2) * 15 + ((hash(integration.id) % 20) / 10 - 1);
      const z = -36 + Math.floor(index / 2) * 14 + ((hash(integration.name) % 16) / 10 - 0.8);
      const factory = createFactory(integration, index);
      factory.position.set(x, 0.2, z);
      factory.rotation.y = index % 2 ? -0.22 : 0.18;
      this.register(factory, { kind: 'integration', id: integration.id, label: integration.name });
      this.factories.push(factory);
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), new THREE.MeshBasicMaterial({ color: /error|fail/i.test(integration.lastStatus || '') ? 0xef806f : 0xc7f59a }));
      this.city.add(pulse);
      const path = makePath([[x, 0.65, z], [48, 0.65, z], [42, 0.65, 12], [5, 0.65, 4]]);
      this.pulses.push({ mesh: pulse, path, speed: 3.5, offset: index * 5 });
    });

    const trafficPath = smoothPath(cityRoad.map(([x, y, z]) => [x, 0.23, z]));
    data.recentInvoices.slice(0, 14).forEach((invoice, index) => {
      const car = createCar(invoice, index);
      this.register(car, { kind: 'invoice', id: invoice.id, label: `Invoice ${invoice.number || invoice.supplierNumber || ''}` });
      this.vehicles.push({ group: car, path: trafficPath, speed: 2.2 + (index % 3) * 0.2, offset: index * (trafficPath.total / 14), wheels: car.userData.wheels });
    });
    data.workItems.slice(0, 8).forEach((workItem, index) => {
      const cart = createCar(workItem, index + 2, { courier: true });
      this.register(cart, { kind: 'workItem', id: workItem.id || String(index), label: workItem.subject || 'Open work item' });
      this.vehicles.push({ group: cart, path: trafficPath, speed: 1.6, offset: index * 13 + 7, wheels: cart.userData.wheels });
    });

    const station = createStation();
    station.position.set(-10, 0.2, 59);
    station.rotation.y = -0.1;
    this.city.add(station);
    const tramLine = [[-70, 0.2, -52], [-25, 0.2, -64], [25, 0.2, -57], [66, 0.2, -48], [84, 0.2, -15], [82, 0.2, 35], [52, 0.2, 59], [2, 0.2, 65], [-48, 0.2, 58], [-72, 0.2, 25]];
    this.addRoad(tramLine, true);
    const tramPath = smoothPath(tramLine.map(([x, y, z]) => [x, 0.23, z]));
    data.schedules.filter(item => !item.expired).slice(0, 6).forEach((schedule, index) => {
      const tram = createCar(schedule, index + 1, { tram: true });
      this.register(tram, { kind: 'schedule', id: schedule.id || String(index), label: schedule.name || 'Scheduled process' });
      this.vehicles.push({ group: tram, path: tramPath, speed: 3, offset: index * (tramPath.total / 6), wheels: [] });
    });

    for (let index = 0; index < 115; index++) {
      const angle = index * 2.399;
      const radius = 53 + (index % 6) * 4.5;
      const tree = createTree(0.65 + (index % 4) * 0.16);
      tree.position.set(Math.cos(angle) * radius * 1.18 - 4, 0.16, Math.sin(angle) * radius * 0.94);
      this.city.add(tree);
    }
    for (let index = 0; index < 22; index++) {
      const lamp = createLamp();
      lamp.position.copy(cityCurve.getPoint(index / 22));
      lamp.position.y = 0.18;
      this.city.add(lamp);
    }

    const cityLabel = makeTextSprite(`${data.tenant.name} · ${organizations.length} organisations`, { accent: true });
    cityLabel.position.set(-18, 4, -65);
    this.city.add(cityLabel);
    const industryLabel = makeTextSprite('Integration works', { small: true });
    industryLabel.position.set(68, 4, -49);
    this.city.add(industryLabel);
    this.setLabels(this.labels);
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setLabels(visible) {
    this.labels = visible;
    this.city.traverse(child => {
      if (child.userData.isLabel) child.visible = visible;
    });
  }

  focusView(name = 'overview') {
    const view = VIEWS[name] || VIEWS.overview;
    this.moveCamera(new THREE.Vector3(...view.position), new THREE.Vector3(...view.target));
  }

  focusEntity(entity) {
    const object = this.entityObjects.get(`${entity.kind}:${entity.id}`);
    if (!object) return;
    const position = object.getWorldPosition(new THREE.Vector3());
    const large = ['organization', 'integration'].includes(entity.kind);
    this.moveCamera(position.clone().add(new THREE.Vector3(large ? 13 : 7, large ? 11 : 5, large ? 15 : 8)), position.clone().add(new THREE.Vector3(0, large ? 4 : 0.8, 0)));
    this.selected = entity;
    this.selectionRing.visible = true;
    this.selectionRing.scale.setScalar(large ? 2.5 : 0.65);
    this.selectionRing.position.copy(position).setY(0.32);
  }

  clearSelection() {
    this.selected = null;
    this.selectionRing.visible = false;
  }

  moveCamera(position, target) {
    this.tween = {
      started: performance.now(), duration: this.reducedMotion ? 1 : 1100,
      fromPosition: this.camera.position.clone(), toPosition: position,
      fromTarget: this.controls.target.clone(), toTarget: target,
    };
  }

  bindPointer() {
    const canvas = this.renderer.domElement;
    let down = null;
    const hit = event => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      return this.raycaster.intersectObjects(this.pickables, false)[0];
    };
    canvas.addEventListener('pointerdown', event => { down = { x: event.clientX, y: event.clientY }; });
    canvas.addEventListener('pointerup', event => {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
      const intersection = hit(event);
      if (intersection?.object.userData.entity) {
        const entity = intersection.object.userData.entity;
        this.focusEntity(entity);
        this.callbacks.onSelect?.(entity);
      }
    });
    canvas.addEventListener('pointermove', event => {
      if (event.buttons) { this.callbacks.onHover?.(null); return; }
      const intersection = hit(event);
      const entity = intersection?.object.userData.entity;
      canvas.style.cursor = entity ? 'pointer' : 'grab';
      this.callbacks.onHover?.(entity ? { entity, x: event.clientX, y: event.clientY } : null);
    });
    canvas.addEventListener('pointerleave', () => this.callbacks.onHover?.(null));
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  animate() {
    const elapsed = this.clock.getElapsedTime();
    if (this.tween) {
      const raw = Math.min(1, (performance.now() - this.tween.started) / this.tween.duration);
      const progress = 1 - Math.pow(1 - raw, 3);
      this.camera.position.lerpVectors(this.tween.fromPosition, this.tween.toPosition, progress);
      this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, progress);
      if (raw === 1) this.tween = null;
    }
    if (!this.reducedMotion) {
      for (const walker of this.walkers) {
        const sample = walker.path.sample(elapsed * walker.speed + walker.offset);
        walker.group.position.copy(sample.position);
        walker.group.rotation.y = sample.angle;
        walker.limbs.forEach((limb, index) => { limb.rotation.x = Math.sin(elapsed * 6 + walker.offset + index * Math.PI) * 0.45; });
      }
      for (const vehicle of this.vehicles) {
        const sample = vehicle.path.sample(elapsed * vehicle.speed + vehicle.offset);
        vehicle.group.position.copy(sample.position);
        vehicle.group.rotation.y = sample.angle;
        vehicle.wheels.forEach(wheel => { wheel.rotation.x = elapsed * vehicle.speed * 2; });
      }
      for (const factory of this.factories) {
        factory.userData.smoke.forEach(puff => {
          const phase = (elapsed * 0.4 + puff.userData.offset) % 3;
          puff.position.y = factory.userData.height + 4.5 + phase * 1.6;
          puff.position.x += Math.sin(elapsed + puff.userData.offset) * 0.0015;
          puff.scale.setScalar(0.65 + phase * 0.25);
          puff.material.opacity = 0.36 * (1 - phase / 3);
        });
        factory.userData.beacon.material.emissiveIntensity = 1.5 + Math.sin(elapsed * 3) * 0.8;
      }
      for (const pulse of this.pulses) pulse.mesh.position.copy(pulse.path.sample(elapsed * pulse.speed + pulse.offset).position);
    } else {
      for (const walker of this.walkers) walker.group.position.copy(walker.path.sample(walker.offset).position);
      for (const vehicle of this.vehicles) vehicle.group.position.copy(vehicle.path.sample(vehicle.offset).position);
      for (const pulse of this.pulses) pulse.mesh.position.copy(pulse.path.sample(pulse.offset).position);
    }
    if (this.selected) {
      const object = this.entityObjects.get(`${this.selected.kind}:${this.selected.id}`);
      if (object) this.selectionRing.position.copy(object.getWorldPosition(new THREE.Vector3())).setY(0.3);
      this.selectionRing.material.opacity = 0.65 + Math.sin(elapsed * 3) * 0.25;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
