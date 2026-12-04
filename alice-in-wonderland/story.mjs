import * as THREE from './vendor/three.module.min.js';
import { buildWorld, hallEye, hallFov, landingY } from './scenery.mjs?v=woodland-finale';

const story = document.getElementById('story');
const stage = story.querySelector('.stage');
const canvas = document.getElementById('scene');
const title = document.getElementById('title');
const caption = document.getElementById('caption');
const start = document.getElementById('start');
const restart = document.getElementById('restart');
const status = document.getElementById('status');
const chapterLinks = [...story.querySelectorAll('.chapters a')];
const motion = matchMedia('(prefers-reduced-motion: reduce)');

const art = {
  corridor: 'backgrounds/corridor.webp',
  shaft: 'backgrounds/rabbit-hole.webp',
  woodland: 'backgrounds/mushroom-woodland.webp',
  standing: 'alice/back-standing.png',
  reaching: 'alice/back-reaching.png',
  falling: 'alice/back-falling.png',
  lookBack: 'alice/look-back.webp',
  doorFrame: 'props/door-frame.png',
  doorLeaf: 'props/door-leaf.png',
  key: 'props/brass-key.png',
  watch: 'props/pocket-watch.png',
  scraps: 'props/paper-scraps.png',
  fern: 'props/fern-tuft.png',
  leftWall: 'foreground/shaft-wall-left.png',
  rightWall: 'foreground/shaft-wall-right.png',
  cave: 'foreground/cave-mouth.png',
  ledge: 'foreground/mossy-ledge.png',
  mushrooms: 'foreground/toadstools.png',
};

const route = [
  [0, 0, 0, 7.7],
  [.105, .035, 0, 5.70],
  [.22, .025, 0, 3.02],
  [.295, .012, 0, 1.29],
  [.34, 0, 0, .28],
  [.38, 0, 0, -1.06],
  [.416, 0, 0, -2.22],
  [.454, 0, -.91, -4.55],
  [.52, .035, -4.7, -5.69],
  [.605, -.055, -9.9, -5.74],
  [.678, .025, -16.4, -5.48],
  [.725, .11, -21.7, -5.43],
  [.767, .57, landingY, -5.63],
  [.808, 2.72, landingY, -6.03],
  [.862, 7.38, landingY, -6.20],
  [1, 25.1, landingY, -6.20],
];
const alicePath = new THREE.CatmullRomCurve3(
  route.map(([, x, y, z]) => new THREE.Vector3(x, y, z)),
);
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const smooth = (start, end, p) => smoothstep(p, start, end);
const finale = {
  brakeAt: .946,
  stopAt: .968,
  triggerAt: .982,
  rearmAt: .953,
  revealAt: .30,
  lineAt: .47,
  duration: .74,
};

function positionAt(progress, position) {
  if (progress > finale.brakeAt) {
    const brakingDistance = finale.stopAt - finale.brakeAt;
    const t = clamp((progress - finale.brakeAt) / brakingDistance, 0, 1);
    progress = finale.brakeAt + brakingDistance * (t - t * t / 2);
  }
  const upper = route.findIndex(([time]) => time > progress);
  if (upper < 0) return position.copy(alicePath.points.at(-1));
  const previous = route[upper - 1][0];
  const point = (upper - 1 + (progress - previous) / (route[upper][0] - previous)) / (route.length - 1);
  alicePath.getPoint(point, position);
  if (progress < .418) position.y = 0;
  if (progress >= .767) position.y = landingY;
  position.y = Math.max(landingY, position.y);
  return position;
}

const passages = [
  [.103, '長廊盡頭，有扇小得幾乎看不見的門。'],
  [.249, '她越變越小，直到能碰到門把。'],
  [.380, '門開了。她再往前一步，腳下便空了。'],
  [.510, '她往下墜。懷錶和紙片在身邊打轉。'],
  [.735, '她終於碰到地面。右邊透進一線光。'],
  [.851, '她循著光走出去。蘑菇高得像樹。'],
  [finale.stopAt, '她忽然停住了。'],
];
let activePassage = -2;
let activeChapter = -1;

function tell(progress, finalLine) {
  story.style.setProperty('--progress', progress.toFixed(4));
  const passage = finalLine ? passages.length : passages.findLastIndex(([at]) => progress >= at);
  if (passage !== activePassage) {
    title.classList.toggle('departed', passage >= 0);
    start.hidden = passage >= 0;
    caption.hidden = passage < 0;
    caption.textContent = finalLine ? '「你跟了我多久？」' : passages[passage]?.[1] ?? '';
    activePassage = passage;
  }
  const chapter = progress < .445 ? 0 : progress < .821 ? 1 : 2;
  if (chapter !== activeChapter) {
    chapterLinks.forEach((link, index) => {
      if (index === chapter) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    activeChapter = chapter;
  }
  restart.hidden = progress < .985 || !finalLine;
}

function scrollDistance() {
  return Math.max(story.offsetHeight - stage.offsetHeight, 1);
}

function scrollPosition() {
  return clamp((window.scrollY - story.offsetTop) / scrollDistance(), 0, 1);
}

function connectStoryLinks() {
  story.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const target = document.querySelector(link.getAttribute('href'));
      const progress = Number(target.style.getPropertyValue('--at'));
      event.preventDefault();
      window.scrollTo({
        top: story.offsetTop + scrollDistance() * progress,
        behavior: motion.matches ? 'instant' : 'smooth',
      });
    });
  });
}

function animateStory(world, renderer, scene, camera) {
  const feet = new THREE.Vector3();
  const previousFeet = positionAt(scrollPosition(), new THREE.Vector3());
  const aim = new THREE.Vector3();
  const shaftTint = new THREE.Color(0xbfc1d4);
  const woodlandAir = new THREE.Color(0x776d50);
  const [walking, reaching, falling, lookingBack] = world.poses;
  const pointer = new THREE.Vector2();
  const pointerTarget = new THREE.Vector2();
  let current = scrollPosition();
  let target = current;
  let finaleElapsed = current >= finale.triggerAt ? finale.duration : null;
  let timeBefore = performance.now();
  let gaitPhase = 0;
  let strideWeight = 0;
  let frame = 0;
  let dirty = true;
  let width = 0;
  let height = 0;

  function measure() {
    const size = stage.getBoundingClientRect();
    width = size.width;
    height = size.height;
    camera.aspect = width / Math.max(height, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    renderer.setSize(width, height, false);
    dirty = true;
    updateScroll();
  }

  function updateScroll() {
    target = scrollPosition();
    requestDraw();
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function movePointer(event) {
    if (event.pointerType !== 'mouse' || motion.matches || !width || !height) return;
    const { left, top } = stage.getBoundingClientRect();
    pointerTarget.set(
      clamp((event.clientX - left) / width * 2 - 1, -1, 1),
      clamp((event.clientY - top) / height * 2 - 1, -1, 1),
    );
    requestDraw();
  }

  function resetPointer() {
    pointerTarget.set(0, 0);
    requestDraw();
  }

  function draw(now) {
    frame = 0;
    const seconds = Math.min(.05, (now - timeBefore) / 1000);
    timeBefore = now;
    const previousProgress = current;
    current = motion.matches ? target : lerp(current, target, 1 - Math.exp(-seconds * 13.8));
    if (Math.abs(current - target) < .00015) current = target;
    if (motion.matches) pointer.copy(pointerTarget);
    else pointer.lerp(pointerTarget, 1 - Math.exp(-Math.min(seconds, .025) * 15));
    if (pointer.distanceToSquared(pointerTarget) < .000001) pointer.copy(pointerTarget);
    const edge = Math.min(width, height);
    world.pointerOffset.set(
      -pointer.x * 2 * Math.min(24, edge * .03) / Math.max(width, 1),
      pointer.y * 2 * Math.min(18, edge * .0225) / Math.max(height, 1),
    );
    const p = current;
    const previousFinaleElapsed = finaleElapsed;
    // Once the reader reaches the ending, play the turn at a fixed pace even if scrolling stops.
    if (p < finale.rearmAt) finaleElapsed = null;
    else if (finaleElapsed !== null || p >= finale.triggerAt) {
      finaleElapsed = motion.matches ? finale.duration : Math.min(finale.duration, (finaleElapsed ?? 0) + seconds);
    }
    const elapsed = finaleElapsed ?? 0;
    const showTurn = p >= finale.stopAt && elapsed >= finale.revealAt;
    const finalLine = showTurn && elapsed >= finale.lineAt;
    const motionScale = motion.matches ? 0 : 1;
    const jolt = showTurn * motionScale * smooth(finale.revealAt, .365, elapsed) * (1 - smooth(.425, finale.duration, elapsed));
    const close = showTurn * motionScale * .40 * smooth(.34, .58, elapsed);

    positionAt(p, feet);
    const movement = Math.hypot(feet.x - previousFeet.x, feet.z - previousFeet.z);
    previousFeet.copy(feet);

    // The chase camera stays in the half-space behind Alice, even while its pitch
    // follows the fall and its yaw swings around to the woodland path.
    const portal = smooth(.127, .336, p);
    const fall = smooth(.425, .504, p) * (1 - smooth(.713, .788, p));
    const exit = smooth(.739, .837, p);
    const turn = smooth(.692, .843, p) * Math.PI / 2;
    const portrait = clamp((.55 - camera.aspect) / .16, 0, 1);
    const forwardX = Math.sin(turn);
    const forwardZ = -Math.cos(turn);
    const shoulder = exit * lerp(.58, .34, portrait) * (1 - .85 * jolt);
    const distance = lerp(lerp(lerp(4.70, 1.69, portal), 3.29, fall), 3.72, exit) - 1.72 * jolt - close;
    const eye = lerp(lerp(lerp(hallEye, .697, portal), 2.75, fall), 1.67, exit);
    const focus = lerp(lerp(lerp(hallEye, .695, portal), -.57, fall), 1.24, exit);
    const lead = lerp(lerp(2.9, 4.05, exit) + fall * .86, .27, jolt);

    camera.position.set(
      feet.x - forwardX * distance - forwardZ * shoulder,
      feet.y + eye,
      feet.z - forwardZ * distance + forwardX * shoulder,
    );
    aim.set(feet.x + forwardX * lead, feet.y + lerp(focus, 1.35, jolt), feet.z + forwardZ * lead);
    camera.up.set(0, 1, 0);
    camera.lookAt(aim);
    camera.rotateZ(motionScale * (Math.sin(p * 28) * .068 * fall + .025 * Math.sin(exit * Math.PI)) + .047 * jolt);
    camera.fov = hallFov + fall * 10 + exit * 3 + portrait * (2.1 + fall * 6.2) - 6 * jolt;
    camera.updateProjectionMatrix();

    const normalSize = lerp(1, .42, smooth(.091, .251, p));
    const size = lerp(normalSize, 1, smooth(.431, .555, p));
    const feetOnGround = 1 - smooth(.438, .480, p) * (1 - smooth(.75, .78, p));
    let pose = walking;
    if (showTurn) pose = lookingBack;
    else if (p > .446 && p < .767) pose = falling;
    else if (p >= .27 && p < .348) pose = reaching;
    world.poses.forEach((mesh) => { mesh.visible = mesh === pose; });

    // Scrubbing the story can cover several strides at once. Limit the visible
    // cadence to a relaxed pace and ease both heels down when the scroll settles.
    const isWalking = pose === walking && !motion.matches;
    const cycle = isWalking ? Math.min(movement / 1.28, seconds * .68) : 0;
    gaitPhase += Math.sign(p - previousProgress) * cycle * Math.PI * 2;
    const stroll = smooth(.009, .026, p) * (1 - smooth(finale.brakeAt, finale.stopAt, p));
    const strideTarget = isWalking ? stroll * smooth(.06, .48, movement / Math.max(seconds, .001)) : 0;
    strideWeight = isWalking ? lerp(strideWeight, strideTarget, 1 - Math.exp(-seconds * 10)) : 0;
    if (strideWeight < .001) strideWeight = 0;
    const swing = Math.sin(gaitPhase);
    walking.morphTargetInfluences[0] = Math.cos(gaitPhase) * strideWeight;
    walking.morphTargetInfluences[1] = Math.max(0, -swing) * strideWeight;
    walking.morphTargetInfluences[2] = Math.max(0, swing) * strideWeight;

    world.character.position.copy(feet);
    world.character.scale.setScalar(size);
    world.character.rotation.set(
      -.29 * fall, -turn, motionScale * .09 * Math.sin(p * 39) * fall, 'YXZ',
    );
    pose.material.color.set(0xffffff).lerp(shaftTint, fall * .57);

    world.shadow.visible = feetOnGround > .05;
    world.shadow.position.set(feet.x, feet.y + .018, feet.z);
    world.shadow.scale.setScalar(size);
    world.shadow.material.uniforms.strength.value = feetOnGround * .58;
    world.hinge.rotation.y = smooth(.260, .372, p) * 1.78;

    const widthFactor = clamp((camera.aspect - .46) / 1.12, 0, 1);
    for (const [wall, x, side] of world.nearWalls) wall.position.x = x - side * (1 - widthFactor) * .28;
    for (const { mesh, x, y, index } of world.fallingProps) {
      mesh.position.x = x + Math.sin(p * 29 + index) * .25 * motionScale;
      mesh.position.y = y - Math.sin(p * 14 + index * 2) * .32 * motionScale;
      mesh.rotation.z = (p * (index % 2 ? -1 : 1) * 4.2 + index) * motionScale;
      mesh.rotation.y = Math.sin(p * 42 - index) * .65 * motionScale;
    }
    world.dust.position.y = p * .46 * motionScale;
    scene.background.set(0x151619).lerp(woodlandAir, exit * .75);

    renderer.render(scene, camera);
    if (p !== previousProgress || finaleElapsed !== previousFinaleElapsed || dirty) tell(p, finalLine);
    const playingFinale = finaleElapsed !== null && finaleElapsed < finale.duration;
    if (p !== target || strideWeight > 0 || playingFinale || dirty || !pointer.equals(pointerTarget)) requestDraw();
    dirty = false;
  }

  window.addEventListener('scroll', updateScroll, { passive: true });
  stage.addEventListener('pointermove', movePointer, { passive: true });
  stage.addEventListener('pointerleave', resetPointer);
  window.addEventListener('blur', resetPointer);
  const observer = new ResizeObserver(measure);
  observer.observe(stage);
  motion.addEventListener('change', resetPointer);
  measure();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener('scroll', updateScroll);
    stage.removeEventListener('pointermove', movePointer);
    stage.removeEventListener('pointerleave', resetPointer);
    window.removeEventListener('blur', resetPointer);
    motion.removeEventListener('change', resetPointer);
    observer.disconnect();
  };
}

function showFallback() {
  story.dataset.state = 'fallback';
  title.classList.remove('departed');
  caption.hidden = true;
  restart.hidden = true;
  status.textContent = '目前無法啟動 3D 場景。下方可閱讀故事分鏡。';
}

async function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    const loader = new THREE.TextureLoader();
    const textures = Object.fromEntries(await Promise.all(Object.entries(art).map(async ([name, file]) => {
      const texture = await loader.loadAsync(new URL(`./assets/${file}`, import.meta.url).href);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      return [name, texture];
    })));

    const camera = new THREE.PerspectiveCamera(hallFov, 1, .025, 110);
    const scene = new THREE.Scene();
    const world = buildWorld(scene, textures);
    const stop = animateStory(world, renderer, scene, camera);
    canvas.addEventListener('webglcontextlost', () => {
      stop();
      showFallback();
    }, { once: true });
    connectStoryLinks();
    story.dataset.state = 'ready';
  } catch (error) {
    renderer?.dispose();
    showFallback();
    console.error('The Wonderland scene could not be loaded.', error);
  }
}

init();
