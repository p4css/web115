import * as THREE from './vendor/three.module.min.js';

const UP = new THREE.Vector3(0, 1, 0);
export const landingY = -23.5;
export const hallEye = 1.82;
export const hallLensZ = 12.4;
export const hallFov = 56;

const paperPlane = new THREE.PlaneGeometry();

function paper(scene, map, height, x, y, z, options = {}) {
  const { yaw = 0, roll = 0, color = 0xffffff, mirror = false, parallax = 0 } = options;
  const material = new THREE.MeshBasicMaterial({
    map, color, alphaTest: .16, alphaToCoverage: true, side: THREE.DoubleSide, fog: false,
  });
  const sheet = new THREE.Mesh(paperPlane, material);
  const aspect = map.image.width / map.image.height;
  sheet.scale.set(height * aspect * (mirror ? -1 : 1), height, 1);
  sheet.position.set(x, y, z);
  sheet.rotation.set(0, yaw, roll, 'YXZ');
  sheet.userData.parallax = parallax;
  scene.add(sheet);
  return sheet;
}

const pointerUniforms = 'uniform vec2 pointerOffset; uniform vec2 parallaxWeight;\n';
const shiftProjection = `
  float depthFade = 4.0 / max(gl_Position.w, 4.0);
  gl_Position.xy += pointerOffset * parallaxWeight * depthFade * gl_Position.w;
`;

function addPointerParallax(material, pointerOffset, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pointerOffset = pointerOffset;
    shader.uniforms.parallaxWeight = { value: new THREE.Vector2(strength, strength) };
    shader.vertexShader = pointerUniforms + shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>\n${shiftProjection}`,
    );
  };
}

function hallMaterial(map) {
  const material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, fog: false });
  const verticalAperture = (2 * Math.tan(THREE.MathUtils.degToRad(hallFov / 2))).toFixed(8);
  const aspect = (map.image.width / map.image.height).toFixed(8);
  // Reproject the corridor painting onto the floor, side walls, ceiling and far wall.
  // The paint stays in place as the viewing camera passes over the floor.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 paintedPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\npaintedPosition = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = 'varying vec3 paintedPosition;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `float aperture = max(${hallLensZ} - paintedPosition.z, .012) * ${verticalAperture};
      vec2 paintedUV = vec2(paintedPosition.x / (aperture * ${aspect}),
        (paintedPosition.y - ${hallEye}) / aperture) + .5;
      diffuseColor *= texture2D(map, clamp(paintedUV, vec2(.001), vec2(.999)));`,
    );
  };
  return material;
}

function panel(scene, material, width, height, x, y, z, rx = 0, ry = 0) {
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  face.position.set(x, y, z);
  face.rotation.set(rx, ry, 0);
  scene.add(face);
  return face;
}

const doorWidth = 1.20;
const doorHeight = doorWidth * 551 / 382;
const doorBase = -.075;

function tracePolygon(path, points, offsetX = 0) {
  path.moveTo(points[0].x - offsetX, points[0].y);
  for (const point of points.slice(1)) path.lineTo(point.x - offsetX, point.y);
  path.closePath();
  return path;
}

function openingOutline() {
  // Points follow the transparent opening inside the illustrated door frame.
  const rows = [
    [84, 164, 216], [103, 135, 247], [120, 111, 270], [150, 91, 291],
    [180, 83, 299], [204, 83, 299], [226, 88, 294], [257, 91, 291],
    [290, 89, 291], [390, 89, 291], [477, 89, 291], [500, 95, 287],
  ];
  const point = (y, x) => new THREE.Vector2((x / 382 - .5) * doorWidth, doorBase + (1 - y / 551) * doorHeight);
  return rows.map(([y, left]) => point(y, left))
    .concat([...rows].reverse().map(([y, , right]) => point(y, right)));
}

function makeCorridor(scene, textures) {
  const paint = hallMaterial(textures.corridor);
  const length = 12.75;
  const wallX = 1.91;
  const height = 4.02;
  panel(scene, paint, wallX * 2, length, 0, 0, length / 2, -Math.PI / 2);
  panel(scene, paint, wallX * 2, length, 0, height, length / 2, Math.PI / 2);
  for (const side of [-1, 1]) {
    panel(scene, paint, length, height, side * wallX, height / 2, length / 2, 0, side * Math.PI / 2);
  }
  const outline = openingOutline();
  const wallShape = new THREE.Shape([
    new THREE.Vector2(-wallX, 0), new THREE.Vector2(wallX, 0),
    new THREE.Vector2(wallX, height), new THREE.Vector2(-wallX, height),
  ]);
  wallShape.holes.push(tracePolygon(new THREE.Path(), outline));
  scene.add(new THREE.Mesh(new THREE.ShapeGeometry(wallShape), paint));

  paper(scene, textures.doorFrame, doorHeight, 0, doorBase + doorHeight / 2, .023);
  const hingeX = -.309;
  const hinge = new THREE.Group();
  hinge.position.set(hingeX, 0, -.055);
  scene.add(hinge);
  const wood = tracePolygon(new THREE.Shape(), outline, hingeX);
  const doorBody = new THREE.Mesh(
    new THREE.ExtrudeGeometry(wood, { depth: .067, bevelEnabled: false }),
    new THREE.MeshBasicMaterial({ color: 0x563215, fog: false }),
  );
  hinge.add(doorBody);
  paper(hinge, textures.doorLeaf, 1.418, -.005 - hingeX, .712, .073);

  const threshold = new THREE.MeshBasicMaterial({ color: 0x211b19, side: THREE.DoubleSide, fog: false });
  const thresholdSide = new THREE.MeshBasicMaterial({ color: 0x211e22, side: THREE.DoubleSide, fog: false });
  panel(scene, threshold, 1.6, 2.22, 0, 0, -1.11, -Math.PI / 2);
  panel(scene, thresholdSide, 1.7, 2.14, 0, 2.06, -1.07, Math.PI / 2);
  for (const side of [-1, 1]) {
    panel(scene, thresholdSide, 2.15, 2.07, side * .78, 1.035, -1.075, 0, side * Math.PI / 2);
  }
  return hinge;
}

function makeShaft(scene, textures) {
  paper(scene, textures.shaft, 43, 0, -14.8, -13.4, { color: 0xc9c1cc });
  const nearWalls = [];
  const rows = [
    [-.5, -5.5, -5.4], [-4.1, -2.7, -1.35], [-8.4, -5.05, -2.7],
    [-12.65, -2.08, -4.55], [-17.15, -5.45, -3.65], [-21.75, -3.85, -3.7],
    [-25.65, -4.9, -5.75],
  ];
  for (const [index, [y, leftZ, rightZ]] of rows.entries()) {
    const tint = index % 2 ? 0xb7acc4 : 0xcfc0c8;
    for (const side of [-1, 1]) {
      const texture = side < 0 ? textures.leftWall : textures.rightWall;
      const z = side < 0 ? leftZ : rightZ;
      const x = side * (3.0 + .45 * (index % 3)) + (side > 0 && index === 5 ? 3.4 : 0);
      const wall = paper(scene, texture, 6.3 + index % 2, x, y, z, {
        yaw: side * (-.38 + .14 * (index % 3)), roll: side * .13 * (index % 2), color: tint, parallax: 1,
      });
      nearWalls.push([wall, x, side]);
      paper(scene, texture, 7.4, side * 5.5, y - 2.4, z - 4.0, {
        yaw: side * .72, roll: side * -.13, color: 0x807684, parallax: .36,
      });
    }
  }

  const objects = [
    [textures.scraps, .79, -.96, -3.2, -3.35], [textures.key, .51, .82, -7.55, -4.1],
    [textures.watch, 1.08, -1.15, -10.75, -4.65], [textures.scraps, .91, 1.08, -13.7, -5.0],
    [textures.scraps, .72, -1.01, -18.4, -4.4], [textures.scraps, .54, .7, -20.0, -5.0],
  ];
  const fallingProps = objects.map(([texture, h, x, y, z], index) => ({
    mesh: paper(scene, texture, h, x, y, z, { roll: (index % 2 ? 1 : -1) * .3, parallax: .72 }),
    x, y, index,
  }));
  return { nearWalls, fallingProps };
}

function rockTexture(source) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const { width, height } = source.image;
  // Sample the illustrated stone surface and reflect its edges for a continuous rocky path.
  context.fillStyle = '#53523b';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      context.save();
      context.translate(x * 256, y * 128);
      context.scale(x ? -1 : 1, y ? -1 : 1);
      context.drawImage(source.image, width * .26, height * .21, width * .43, height * .28, 0, 0, 128, 64);
      context.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeWoodland(scene, textures) {
  const sideways = -Math.PI / 2;
  const pathZ = -6.20;
  paper(scene, textures.woodland, 66, 47, -14.6, pathZ + 3, { yaw: sideways });

  const rocky = rockTexture(textures.ledge);
  const trailMap = rocky.clone();
  trailMap.repeat.set(12, 2);
  trailMap.needsUpdate = true;
  const trail = new THREE.Mesh(
    new THREE.BoxGeometry(36.4, .52, 2.68),
    new THREE.MeshStandardMaterial({ map: trailMap, roughness: .98, color: 0xc4bc91 }),
  );
  trail.position.set(16.6, landingY - .26, pathZ);
  scene.add(trail);

  for (const [index, z] of [-9.5, -.10, -14.4, 3.55].entries()) {
    const bankMap = rocky.clone();
    bankMap.repeat.set(11, 5);
    bankMap.needsUpdate = true;
    const bank = new THREE.Mesh(
      new THREE.BoxGeometry(45, .5, 5.7),
      new THREE.MeshStandardMaterial({ map: bankMap, color: 0x635d43, roughness: 1 }),
    );
    bank.position.set(23, landingY - .72 - index * .25, z);
    bank.rotation.x = .07 * (index % 2 ? 1 : -1);
    scene.add(bank);
  }

  // Both arch halves occupy the same opening plane, with alternating silhouettes tucked behind.
  for (const sign of [-1, 1]) {
    paper(scene, textures.cave, 6.5, 3.2, landingY + 2.05, pathZ + sign * 3.1, {
      yaw: sideways, mirror: sign > 0, color: 0xaaa092, parallax: .84,
    });
    paper(scene, textures.cave, 7.5, 1.15, landingY + 2.35, pathZ + sign * 4.32, {
      yaw: sideways + sign * .30, mirror: sign > 0, color: 0x72675c, parallax: 1,
    });
  }

  const groves = [
    [5.2, -2.35, 3.5], [7.9, 2.20, 4.05], [9.4, -3.9, 5.6], [12.2, -2.28, 2.7],
    [14.35, 3.7, 5.1], [16.9, 2.17, 3.55], [18.1, -4.15, 4.05], [21.7, -2.4, 2.7],
    [23.7, 2.57, 5.35], [27, -4.0, 5.75], [29.15, 2.25, 3.9], [34.4, -2.46, 4.75],
    [35.5, 5.86, 8.3], [38.7, -6.3, 7.7], [40.2, 2.05, 4.4], [42.5, -2.7, 4.3],
  ];
  for (const [index, [x, z, height]] of groves.entries()) {
    const tilt = .34 * Math.sin(index * 1.7);
    paper(scene, textures.mushrooms, height, x, landingY + height * .47 - .15, pathZ + z, {
      yaw: sideways + tilt, roll: tilt * .17, mirror: index % 3 === 2,
      color: index < 5 ? 0xbab7a3 : 0xe2dcc0, parallax: .62,
    });
    const fernHeight = .85 + (index % 3) * .2;
    const fernZ = pathZ + Math.sign(z) * (1.63 + (index % 4) * .29);
    paper(scene, textures.fern, fernHeight, x - .85, landingY + fernHeight * .34, fernZ, {
      yaw: sideways - tilt, mirror: z > 0, color: 0xafa985, parallax: 1,
    });
    paper(scene, textures.ledge, .45 + index % 3 * .12, x - .2, landingY - .28, pathZ + Math.sign(z) * 1.35, {
      yaw: sideways - Math.sign(z) * .77, mirror: z > 0, color: 0xcac4a8, parallax: .74,
    });
  }
}

function makeDust(scene) {
  let seed = 2193;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const positions = [];
  const colors = [];
  for (const [count, color, origin, range] of [
    [72, 0xc5a16a, [-1.65, .13, .08], [3.30, 3.45, 10.0]],
    [116, 0x9390b3, [-3.0, -24.3, -9.1], [6.0, 24.3, 7.0]],
    [105, 0xd7c292, [3.4, landingY + .2, -10.4], [37, 6.6, 9.0]],
  ]) {
    const tint = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      for (let axis = 0; axis < 3; axis++) positions.push(origin[axis] + range[axis] * random());
      const value = random() * .45 + .55;
      colors.push(tint.r * value, tint.g * value, tint.b * value);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  const light = context.createRadialGradient(16, 16, 0, 16, 16, 15);
  light.addColorStop(0, 'white');
  light.addColorStop(1, 'transparent');
  context.fillStyle = light;
  context.fillRect(0, 0, 32, 32);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dust = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: .076, map: new THREE.CanvasTexture(canvas), vertexColors: true,
    transparent: true, opacity: .66, depthWrite: false,
  }));
  scene.add(dust);
  return dust;
}

function walkingPaper(scene, texture) {
  const sheet = paper(scene, texture, 1.54, 0, .77, 0);
  const geometry = new THREE.PlaneGeometry(1, 1, 24, 28);
  const vertices = geometry.attributes.position;
  const stride = new Float32Array(vertices.count * 3);
  const leftHeel = new Float32Array(vertices.count * 3);
  const rightHeel = new Float32Array(vertices.count * 3);
  const { smoothstep } = THREE.MathUtils;
  // Only deform the legs below the skirt. The outline of the upper body stays registered.
  for (let vertex = 0; vertex < vertices.count; vertex++) {
    const leg = 1 - smoothstep(vertices.getY(vertex) + .5, .018, .31);
    const right = smoothstep(vertices.getX(vertex), -.035, .035);
    stride[vertex * 3 + 2] = (2 * right - 1) * leg * .145;
    leftHeel[vertex * 3 + 1] = (1 - right) * leg * .043;
    rightHeel[vertex * 3 + 1] = right * leg * .043;
  }
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = [stride, leftHeel, rightHeel].map(
    (offsets) => new THREE.BufferAttribute(offsets, 3),
  );
  sheet.geometry = geometry;
  sheet.updateMorphTargets();
  return sheet;
}

export function buildWorld(scene, textures) {
  scene.background = new THREE.Color(0x151619);
  scene.add(new THREE.HemisphereLight(0xffedd0, 0x6c6765, 1.9));
  const sun = new THREE.DirectionalLight(0xffe5b1, 2.0);
  sun.position.set(33, 20, -.8);
  scene.add(sun);

  const hinge = makeCorridor(scene, textures);
  const { nearWalls, fallingProps } = makeShaft(scene, textures);
  makeWoodland(scene, textures);
  const dust = makeDust(scene);
  const character = new THREE.Group();
  character.up.copy(UP);
  scene.add(character);
  const poses = [
    walkingPaper(character, textures.standing),
    paper(character, textures.reaching, 1.54, 0, .77, 0),
    paper(character, textures.falling, 1.54, 0, .77, 0),
    paper(character, textures.lookBack, 1.58, 0, .76, 0),
  ];
  // Shift the paper layers after projection so the scroll camera and painted sets stay fixed.
  const pointerOffset = { value: new THREE.Vector2() };
  const characterParallax = .68;
  for (const pose of poses) pose.userData.parallax = characterParallax;
  dust.userData.parallax = .42;
  scene.traverse(({ material, userData }) => {
    if (userData.parallax) addPointerParallax(material, pointerOffset, userData.parallax);
  });

  const shadowMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      strength: { value: .53 },
      pointerOffset,
      // Keep the ground shadow at floor height as Alice shifts vertically.
      parallaxWeight: { value: new THREE.Vector2(characterParallax, 0) },
    },
    vertexShader: `${pointerUniforms}
      varying vec2 positionUV;
      void main() {
        positionUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        ${shiftProjection}
      }`,
    fragmentShader: `varying vec2 positionUV; uniform float strength;
      void main() { vec2 d = positionUV - .50; gl_FragColor = vec4(.035, .022, .016,
        strength * exp(-23. * dot(d,d)) * (1. - smoothstep(.28, .49, length(d)))); }`,
  });
  const shadow = panel(scene, shadowMaterial, .88, .52, 0, .012, 0, -Math.PI / 2);
  return { hinge, nearWalls, fallingProps, dust, character, poses, shadow, pointerOffset: pointerOffset.value };
}
