import * as THREE from 'three';

const box = (width, height, depth, material, x = 0, y = height / 2, z = 0) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};

const material = (color, options = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, ...options });
const colors = {
  road: material(0x344541), pavement: material(0xb8beb2), roof: material(0x40534f),
  dark: material(0x19312f), glass: material(0x79a9ab, { metalness: 0.45, roughness: 0.25 }),
  white: material(0xe6e5d9), wheel: material(0x17201f), foliage: material(0x4f7960),
};

function windowTexture(height, litColor = '#d8edbd') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#567778';
  context.fillRect(0, 0, 128, 256);
  for (let y = 8; y < 256; y += 24) {
    for (let x = 8; x < 128; x += 24) {
      const lit = ((x * 7 + y * 13) % 5) < 2;
      context.fillStyle = lit ? litColor : '#284a4d';
      context.fillRect(x, y, 14, 14);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, Math.max(2, Math.round(height / 2.2)));
  return texture;
}

export function makeTextSprite(text, { accent = false, small = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 160;
  const context = canvas.getContext('2d');
  context.fillStyle = accent ? 'rgba(199,245,154,.94)' : 'rgba(15,35,31,.88)';
  context.beginPath();
  context.roundRect(8, 18, 752, 124, 26);
  context.fill();
  context.fillStyle = accent ? '#173027' : '#f3f6ed';
  context.font = `600 ${small ? 43 : 48}px -apple-system, BlinkMacSystemFont, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const label = String(text || 'Unnamed');
  context.fillText(label.length > 34 ? `${label.slice(0, 33)}…` : label, 384, 81);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(small ? 5.4 : 7.2, small ? 1.12 : 1.5, 1);
  sprite.renderOrder = 10;
  sprite.userData.isLabel = true;
  return sprite;
}

export function createBuilding(organization, index) {
  const company = organization.type === 'Company';
  const supervisory = organization.type === 'Supervisory Organization';
  const seed = [...String(organization.id || organization.name)].reduce((value, character) => ((value * 31) + character.charCodeAt(0)) >>> 0, 11);
  const style = seed % 6;
  const width = (company ? 5.5 : supervisory ? 3.6 : 4.3) + (seed % 4) * 0.35;
  const depth = (company ? 5 : supervisory ? 3.5 : 4.1) + ((seed >>> 3) % 3) * 0.45;
  const height = company
    ? 14 + Math.min(10, organization.workerCount / 5) + (seed % 4)
    : supervisory
      ? 3.2 + Math.min(3, organization.workerCount / 9) + (seed % 3) * 0.4
      : 4 + Math.min(5, organization.workerCount / 8) + (seed % 5) * 0.6;
  const group = new THREE.Group();
  const facadeColors = company ? [0xa7c8c6, 0x91b4b7, 0xc1d3c8] : [0xd6c8b4, 0xb8c9bd, 0xc7b9aa, 0xd9d8c8, 0x9db6b1, 0xc6c3b6];
  const facade = new THREE.MeshStandardMaterial({
    color: facadeColors[seed % facadeColors.length],
    map: windowTexture(height, style % 2 ? '#f1d9a2' : '#d9f6c5'),
    roughness: style === 2 ? 0.82 : 0.42,
    metalness: style === 0 || company ? 0.25 : 0.04,
  });
  const trim = material(style === 2 ? 0x8b6f5c : 0x405b57);
  group.add(box(width + 1, 0.42, depth + 1, colors.pavement, 0, 0.21));

  if (style === 0) {
    group.add(box(width, height * 0.64, depth, facade, 0, height * 0.32 + 0.42));
    group.add(box(width * 0.76, height * 0.25, depth * 0.78, facade, -width * 0.06, height * 0.765, -depth * 0.05));
    group.add(box(width * 0.5, height * 0.16, depth * 0.55, facade, -width * 0.12, height * 0.97, -depth * 0.1));
    for (const side of [-1, 1]) group.add(box(0.12, height * 0.64, depth + 0.12, trim, side * width * 0.36, height * 0.32 + 0.42));
  } else if (style === 1) {
    group.add(box(width, height, depth, facade, 0, height / 2 + 0.42));
    group.add(box(width * 0.48, height * 0.58, depth * 0.7, facade, width * 0.66, height * 0.29 + 0.42, -depth * 0.12));
    for (let y = 2; y < height; y += 2.1) group.add(box(width + 0.3, 0.13, depth + 0.3, trim, 0, y));
  } else if (style === 2) {
    group.add(box(width, height * 0.88, depth, facade, 0, height * 0.44 + 0.42));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(width, depth) * 0.73, 2, 4), material(0x59645b));
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = depth / width;
    roof.position.y = height * 0.88 + 1.4;
    roof.castShadow = true;
    group.add(roof);
    for (const x of [-0.32, 0, 0.32]) group.add(box(0.14, height * 0.86, 0.16, trim, x * width, height * 0.44 + 0.42, depth / 2 + 0.08));
  } else if (style === 3) {
    group.add(box(width * 0.8, height * 0.48, depth * 0.85, facade, -width * 0.08, height * 0.24 + 0.42));
    const upper = box(width, height * 0.52, depth, facade, width * 0.1, height * 0.74 + 0.42);
    upper.rotation.y = 0.12;
    group.add(upper);
    group.add(box(width + 0.8, 0.2, depth + 0.5, trim, 0, height * 0.49));
    const panel = box(width * 0.45, 0.1, depth * 0.35, material(0x284f59, { metalness: 0.5 }), 0, height + 0.75);
    panel.rotation.x = -0.2;
    group.add(panel);
  } else if (style === 4) {
    group.add(box(width * 0.57, height, depth, facade, -width * 0.25, height / 2 + 0.42));
    group.add(box(width * 0.48, height * 0.72, depth * 0.82, facade, width * 0.34, height * 0.36 + 0.42, -depth * 0.08));
    group.add(box(width * 0.55, 0.65, depth * 0.38, colors.glass, width * 0.08, height * 0.6));
  } else {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.47, width * 0.52, height, 12), facade);
    tower.position.y = height / 2 + 0.42;
    tower.castShadow = true;
    tower.receiveShadow = true;
    group.add(tower);
    group.add(box(width * 0.65, height * 0.4, depth * 0.65, facade, width * 0.48, height * 0.2 + 0.42, 0));
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(width * 0.4, width * 0.48, 0.35, 12), trim);
    crown.position.y = height + 0.55;
    group.add(crown);
  }

  if (style === 1 || style === 3) {
    const gardenY = style === 1 ? height + 0.65 : height * 0.5 + 0.25;
    for (const x of [-0.8, 0.8]) {
      const tree = createTree(0.38);
      tree.position.set(x, gardenY, 0);
      group.add(tree);
    }
  } else if (!company && style !== 2) {
    group.add(box(1.05, 0.5, 0.9, colors.roof, width * 0.18, height + 0.85, 0));
  }

  if (company) {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.1, 3.5, 8), colors.dark);
    antenna.position.set(-width * 0.12, height + 2.2, 0);
    group.add(antenna);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), material(0xc7f59a, { emissive: 0x8fca64, emissiveIntensity: 2 }));
    beacon.position.set(-width * 0.12, height + 4, 0);
    group.add(beacon);
    const label = makeTextSprite(organization.name, { accent: true });
    label.position.set(0, height + 5.5, 0);
    group.add(label);
  }
  group.add(box(1.25, 0.16, 1.1, trim, 0, 1.75, depth / 2 + 0.5));
  group.add(box(0.95, 1.45, 0.09, colors.dark, 0, 1.15, depth / 2 + 0.06));
  group.userData.height = height;
  group.userData.architecture = ['Setback tower', 'Terraced office', 'Civic brick', 'Cantilevered modern', 'Twin-wing campus', 'Round tower'][style];
  return group;
}

export function createFactory(integration, index) {
  const group = new THREE.Group();
  const width = 6.5;
  const depth = 5.8;
  const height = 3.5 + (index % 3) * 0.5;
  const failed = /error|fail/i.test(integration.lastStatus || '');
  const warning = /warning/i.test(integration.lastStatus || '');
  const statusColor = failed ? 0xef806f : warning ? 0xf3c969 : 0xc7f59a;
  group.add(box(width + 0.8, 0.35, depth + 0.8, colors.pavement, 0, 0.18));
  group.add(box(width, height, depth, material(index % 2 ? 0x9caaa1 : 0xb6b8aa), 0, height / 2 + 0.35));
  for (let i = -1; i <= 1; i++) {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.4, 4), colors.roof);
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.75;
    roof.position.set(i * 2.05, height + 1.05, 0);
    roof.castShadow = true;
    group.add(roof);
  }
  const chimneys = [];
  for (const x of [-1.8, 1.8]) {
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.5, 4.8, 12), material(0x687a73));
    chimney.position.set(x, height + 2.3, -1.55);
    chimney.castShadow = true;
    group.add(chimney);
    chimneys.push(chimney);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), material(statusColor, { emissive: statusColor, emissiveIntensity: 2.5 }));
  beacon.position.set(0, height + 1.6, depth / 2);
  group.add(beacon);
  const door = box(2.1, 2.3, 0.12, colors.dark, 0, 1.48, depth / 2 + 0.05);
  group.add(door);
  const smoke = [];
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.45 + (i % 3) * 0.12, 8, 6), material(0xdce4df, { transparent: true, opacity: 0.35, depthWrite: false }));
    puff.position.set(chimneys[i % 2].position.x, height + 5 + (i % 3), -1.55);
    puff.userData.offset = i * 0.85;
    group.add(puff);
    smoke.push(puff);
  }
  const label = makeTextSprite(integration.name, { small: true });
  label.position.set(0, height + 7.5, 0);
  label.visible = false;
  group.add(label);
  group.userData.smoke = smoke;
  group.userData.beacon = beacon;
  group.userData.height = height;
  return group;
}

export function createCar(record, index, { tram = false, courier = false } = {}) {
  const group = new THREE.Group();
  const palette = [0xe5b567, 0x87b8b0, 0xd4ddd0, 0xd9816f, 0x93a9ce, 0xc7f59a];
  const paint = material(record.expired ? 0x7a8580 : palette[index % palette.length], { metalness: 0.2, roughness: 0.45 });
  const length = tram ? 3.4 : courier ? 1.25 : 2;
  const width = tram ? 1.15 : courier ? 0.65 : 1;
  group.add(box(width, tram ? 0.85 : 0.42, length, paint, 0, tram ? 0.85 : 0.48));
  if (!courier) group.add(box(width * 0.82, tram ? 0.75 : 0.45, length * (tram ? 0.88 : 0.48), tram ? colors.white : colors.glass, 0, tram ? 1.55 : 0.85, tram ? 0 : -0.15));
  const wheels = [];
  if (!tram) {
    for (const x of [-width / 2, width / 2]) {
      for (const z of [-length * 0.3, length * 0.3]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), colors.wheel);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.34, z);
        group.add(wheel);
        wheels.push(wheel);
      }
    }
  }
  const headlights = material(0xf4f0bf, { emissive: 0xf4e6a0, emissiveIntensity: 1 });
  for (const x of [-width * 0.28, width * 0.28]) group.add(box(0.13, 0.13, 0.06, headlights, x, 0.52, length / 2 + 0.02));
  group.userData.wheels = wheels;
  return group;
}

export function createPerson(worker, index) {
  const group = new THREE.Group();
  const shirts = [0x426f68, 0xd19a66, 0x7185a4, 0xa76f62, 0x768d58, 0xd6c7a1];
  const shirt = material(shirts[index % shirts.length]);
  const trousers = material(index % 2 ? 0x263c3d : 0x3e4751);
  const skin = material(0xd6aa88);
  const torso = box(0.42, 0.62, 0.25, shirt, 0, 1.03);
  group.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), skin);
  head.position.y = 1.55;
  head.castShadow = true;
  group.add(head);
  const limbs = [];
  for (const x of [-0.14, 0.14]) {
    const leg = box(0.14, 0.58, 0.16, trousers, x, 0.43);
    group.add(leg);
    limbs.push(leg);
  }
  for (const x of [-0.29, 0.29]) {
    const arm = box(0.12, 0.55, 0.14, shirt, x, 1.02);
    group.add(arm);
    limbs.push(arm);
  }
  group.scale.setScalar(0.85);
  group.userData.limbs = limbs;
  return group;
}

export function createTree(scale = 1) {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.1, 7), material(0x75634b));
  trunk.position.y = 0.55;
  group.add(trunk);
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), colors.foliage);
  crown.position.y = 1.55;
  crown.castShadow = true;
  group.add(crown);
  group.scale.setScalar(scale);
  return group;
}

export function createLamp() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 2.7, 8), colors.dark);
  pole.position.y = 1.35;
  group.add(pole);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), material(0xf5e8ae, { emissive: 0xe6d68c, emissiveIntensity: 1.4 }));
  light.position.y = 2.75;
  group.add(light);
  return group;
}

export function createStation() {
  const group = new THREE.Group();
  group.add(box(15, 0.45, 7, colors.pavement, 0, 0.22));
  group.add(box(10, 3.5, 4.5, material(0xc5c9b9), 0, 2.1));
  group.add(box(11, 0.35, 5.2, colors.roof, 0, 4));
  const tower = box(2.6, 8.5, 2.6, material(0xd8d6c4), 0, 4.6);
  group.add(tower);
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 32), colors.white);
  clock.rotation.x = Math.PI / 2;
  clock.position.set(0, 7.5, 1.36);
  group.add(clock);
  const hand = box(0.07, 0.65, 0.05, colors.dark, 0, 7.65, 1.44);
  group.add(hand);
  const label = makeTextSprite('Scheduled services', { accent: true });
  label.position.set(0, 10.5, 0);
  group.add(label);
  return group;
}
