// The 3D room: a living room seen from above one corner, like a doll's house with the two
// nearest walls taken away. The phone asks for things by name (commands.js); what each name
// does is at the end of this file.
//
// Lengths are in metres. x runs along the back wall, z out from it into the room, y up.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ITEMS } from "./commands.js";

const W = 8; // along the back wall
const D = 6.4; // from the back wall to the front
const H = 4.2; // to the top of the walls
const WALL = 0.22; // thickness of a wall, and of the floor

const INK = "#15130f";
const MARIGOLD = "#ffc400";
const BLUE = "#2440ff";

// ---------------------------------------------------------------------------------------------
// The picture
// ---------------------------------------------------------------------------------------------

const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
// Everything is built with the back left corner of the floor at 0, then moved so that the
// middle of the floor is the middle of the scene.
const room = new THREE.Group();
room.position.set(-W / 2, 0, -D / 2);
scene.add(room);

// Without perspective, as in a drawing: things far away are as big as things near.
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
// What the camera looks at: lower than the middle of the room, so that the room stands in
// the upper part of the picture and the switches of the page have the strip below it.
const CENTRE = new THREE.Vector3(0, 1.45, 0);
const FAR = 40; // how far the camera stands from the middle of the room

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.copy(CENTRE);
controls.minZoom = 0.6;
controls.maxZoom = 5;
controls.maxPolarAngle = THREE.MathUtils.degToRad(88); // never from under the floor

// ---------------------------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------------------------

// The colours of the room by day and by night. `day` runs from 1 to 0 and back.
const SKY = { day: new THREE.Color("#ffffff"), night: new THREE.Color("#0c0b09") };
const GLASS = { day: new THREE.Color("#dfe5ff"), night: new THREE.Color("#1b2b8f") };
const WINDOW_LIGHT = { day: new THREE.Color("#fff2cc"), night: new THREE.Color("#8fa2ff") };
const AIR = { day: new THREE.Color("#ffffff"), night: new THREE.Color("#b9c4ff") };
scene.background = SKY.day.clone();

// Light from everywhere, so that nothing is black.
const ambient = new THREE.AmbientLight("#ffffff", 0);
scene.add(ambient);

// The light of the room itself. It stands above the viewer, so the two walls that are shown
// are lit and shadows fall away towards them. Walls throw no shadow.
const ceiling = new THREE.DirectionalLight("#ffffff", 0);
ceiling.castShadow = true;
ceiling.shadow.mapSize.set(2048, 2048);
Object.assign(ceiling.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
ceiling.shadow.bias = -0.0004;
ceiling.shadow.normalBias = 0.03;
scene.add(ceiling, ceiling.target);

// ---------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------

const objects = {}; // everything with a name, for the console: listAllObjects()
const paint = (colour, more = {}) => new THREE.MeshLambertMaterial({ color: colour, ...more });
const PAINT = {
  floor: paint("#ecebe6"),
  // Brighter than a colour can be, so that a wall in full light is exactly marigold.
  wall: paint(new THREE.Color(MARIGOLD).multiplyScalar(1.32)),
  // The top of a wall: a paler yellow
  cap: paint(new THREE.Color("#ffe58a").multiplyScalar(1.03)),
  soft: paint("#f7f5f0"),
  dark: paint("#2a2620"),
  ink: paint(INK),
  blue: paint(BLUE),
  gold: paint(MARIGOLD),
  cream: paint("#fff4c2"),
};

/** A box from one corner to the opposite one. */
function box(from, to, material, parent = room, shadow = true) {
  const size = to.map((v, i) => v - from[i]);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...from.map((v, i) => v + size[i] / 2));
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** A flat wall in the plane of x and y, with a hole for each window, pushed out to a thickness. */
function wallWithHoles(width, height, holes) {
  const outline = new THREE.Shape().moveTo(0, 0).lineTo(width, 0).lineTo(width, height).lineTo(0, height).closePath();
  for (const [x0, y0, x1, y1] of holes) {
    outline.holes.push(new THREE.Path().moveTo(x0, y0).lineTo(x0, y1).lineTo(x1, y1).lineTo(x1, y0).closePath());
  }
  return new THREE.ExtrudeGeometry(outline, { depth: WALL, bevelEnabled: false });
}

// ---------------------------------------------------------------------------------------------
// The room
// ---------------------------------------------------------------------------------------------

box([0, -WALL, 0], [W, 0, D], PAINT.floor, room, false);

// Four walls. The two between the viewer and the room are taken away, whichever they are.
// What hangs on a wall that is away is still there for the light: a drawn curtain keeps the
// light of the window out, seen from behind as well.
const pane = { from: [2.75, 1.75], to: [5.65, 3.45] };
const walls = [];
function fades(part, into) {
  // Its own paint, so that this wall can fade without the others
  part.material = part.material.clone();
  into.push(part.material);
}
function wall(name, outward, [x0, z0, x1, z1], build) {
  const group = new THREE.Group();
  group.name = name;
  room.add(group);
  build(group);
  // A paler strip along the top
  box([x0, H, z0], [x1, H + 0.004, z1], PAINT.cap, group, false);
  const materials = [];
  group.traverse((part) => part.isMesh && fades(part, materials));
  walls.push({ group, outward: new THREE.Vector3(...outward), materials, shown: 1 });
  objects[name] = group;
  return group;
}

const backWall = wall("backWall", [0, 0, -1], [-WALL, -WALL, W, 0], (group) => {
  const [x0, y0] = pane.from;
  const [x1, y1] = pane.to;
  const mesh = new THREE.Mesh(wallWithHoles(W + WALL, H, [[x0 + WALL, y0, x1 + WALL, y1]]), PAINT.wall);
  mesh.position.set(-WALL, 0, -WALL);
  mesh.receiveShadow = true;
  group.add(mesh);
  // The window: glass, a frame and a cross
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), new THREE.MeshBasicMaterial({ color: GLASS.day }));
  sheet.name = "glass";
  sheet.position.set((x0 + x1) / 2, (y0 + y1) / 2, -WALL / 2);
  group.add(sheet);
  const bar = 0.07;
  const cross = y0 + (y1 - y0) * 0.62;
  for (const [from, to] of [
    [[x0, y0, -WALL], [x0 + bar, y1, 0.03]],
    [[x1 - bar, y0, -WALL], [x1, y1, 0.03]],
    [[x0, y1 - bar, -WALL], [x1, y1, 0.03]],
    [[x0 - 0.08, y0 - bar, -WALL], [x1 + 0.08, y0, 0.12]], // the sill
    [[(x0 + x1 - bar) / 2, y0, -WALL / 2 - 0.02], [(x0 + x1 + bar) / 2, y1, -WALL / 2 + 0.02]],
    [[x0, cross, -WALL / 2 - 0.02], [x1, cross + bar, -WALL / 2 + 0.02]],
  ]) {
    box(from, to, PAINT.ink, group, false);
  }
});
const glass = backWall.getObjectByName("glass").material;

// The light that comes in through the window: sun by day, moon by night. It is a lamp far
// outside that shines in the shape of the window, so it falls on the floor as a window does,
// and the curtains stop it when they are drawn.
const outside = new THREE.SpotLight("#ffffff", 0, 0, 0.076, 0.1, 0);
{
  const [x0, y0] = pane.from;
  const [x1, y1] = pane.to;
  const middle = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, -WALL / 2);
  const heading = new THREE.Vector3(0.2, -0.55, 1).normalize();
  outside.position.copy(middle).addScaledVector(heading, -25);
  outside.target.position.copy(middle).addScaledVector(heading, 5);
  outside.castShadow = true;
  outside.shadow.mapSize.set(1024, 1024);
  Object.assign(outside.shadow.camera, { near: 18, far: 40 });
  outside.shadow.bias = -0.0006;
  outside.shadow.normalBias = 0.03;
  room.add(outside, outside.target);

  // The shape: where the corners of the window are, seen from that lamp
  room.updateMatrixWorld(true);
  outside.shadow.updateMatrices(outside);
  const size = 512;
  const shape = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const pen = shape.getContext("2d");
  pen.fillStyle = "#000";
  pen.fillRect(0, 0, size, size);
  const seen = (x, y) => {
    const point = room.localToWorld(new THREE.Vector3(x, y, -WALL / 2)).project(outside.shadow.camera);
    return [((point.x + 1) / 2) * size, ((1 - point.y) / 2) * size];
  };
  const fill = (corners, colour) => {
    pen.fillStyle = colour;
    pen.beginPath();
    corners.forEach(([x, y], i) => pen[i ? "lineTo" : "moveTo"](...seen(x, y)));
    pen.fill();
  };
  fill([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], "#fff");
  // The cross of the window throws its own shadow
  const [bar, across] = [0.05, y0 + (y1 - y0) * 0.62 + 0.035];
  const half = (x0 + x1) / 2;
  fill([[half - bar, y0], [half + bar, y0], [half + bar, y1], [half - bar, y1]], "#000");
  fill([[x0, across - bar], [x1, across - bar], [x1, across + bar], [x0, across + bar]], "#000");
  outside.map = new THREE.CanvasTexture(shape);
  outside.map.colorSpace = THREE.SRGBColorSpace;
}
wall("leftWall", [-1, 0, 0], [-WALL, 0, 0, D], (group) => box([-WALL, 0, 0], [0, H, D], PAINT.wall, group, false));
// These two are away in the first view.
wall("frontWall", [0, 0, 1], [-WALL, D, W + WALL, D + WALL], (group) => box([-WALL, 0, D], [W + WALL, H, D + WALL], PAINT.wall, group, false));
wall("rightWall", [1, 0, 0], [W, -WALL, W + WALL, D], (group) => box([W, 0, -WALL], [W + WALL, H, D], PAINT.wall, group, false));

// The rug, with a white line round it just inside its edge
{
  const [x0, z0, x1, z1] = [1.7, 2.2, 7.1, 5.5];
  objects.rug = box([x0, 0, z0], [x1, 0.025, z1], PAINT.blue, room, false);
  const [inset, line, top] = [0.22, 0.035, 0.03];
  const white = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  for (const [from, to] of [
    [[x0 + inset, 0, z0 + inset], [x1 - inset, top, z0 + inset + line]],
    [[x0 + inset, 0, z1 - inset - line], [x1 - inset, top, z1 - inset]],
    [[x0 + inset, 0, z0 + inset], [x0 + inset + line, top, z1 - inset]],
    [[x1 - inset - line, 0, z0 + inset], [x1 - inset, top, z1 - inset]],
  ]) {
    box(from, to, white, room, false);
  }
}

// The shelves by the left wall, with a few things on them
{
  const shelf = new THREE.Group();
  const [z0, z1, depth, height, board] = [3.5, 5.6, 0.62, 2.5, 0.06];
  box([0, 0, z0], [0.04, height, z1], PAINT.soft, shelf);
  box([0, 0, z0], [depth, height, z0 + board], PAINT.soft, shelf);
  box([0, 0, z1 - board], [depth, height, z1], PAINT.soft, shelf);
  const levels = [0, 0.62, 1.25, 1.88, height - board];
  for (const y of levels) box([0, y, z0], [depth, y + board, z1], PAINT.soft, shelf);
  // [level, from, width, height, paint]
  const things = [
    [0, 3.62, 0.5, 0.34, PAINT.dark], [0, 4.6, 0.86, 0.22, PAINT.blue],
    [1, 3.64, 0.12, 0.44, PAINT.blue], [1, 3.77, 0.1, 0.4, PAINT.gold], [1, 3.88, 0.14, 0.46, PAINT.dark], [1, 4.9, 0.5, 0.3, PAINT.gold],
    [2, 4.2, 0.6, 0.16, PAINT.dark], [2, 4.24, 0.5, 0.3, PAINT.soft], [2, 5.1, 0.12, 0.42, PAINT.blue], [2, 5.23, 0.1, 0.38, PAINT.dark],
    [3, 3.7, 0.4, 0.36, PAINT.gold], [3, 4.7, 0.13, 0.4, PAINT.dark], [3, 4.84, 0.11, 0.44, PAINT.blue], [3, 4.96, 0.12, 0.36, PAINT.gold],
  ];
  for (const [level, from, width, tall, material] of things) {
    const y = levels[level] + board;
    box([0.1, y, from], [depth - 0.12, y + tall, from + width], material, shelf);
  }
  room.add(shelf);
  objects.shelf = shelf;
}

// A stool in the corner of the rug
objects.stool = box([6.05, 0, 4.2], [6.9, 0.55, 5.05], PAINT.gold);

// ---------------------------------------------------------------------------------------------
// The furniture that comes as 3D models
// ---------------------------------------------------------------------------------------------

const loader = new GLTFLoader();
const modelCount = { wanted: 0, loaded: 0, failed: [] };

// Tells on the page how far the models are
function showLoading() {
  const { wanted, loaded, failed } = modelCount;
  const line = document.getElementById("loading");
  if (!line) return;
  line.textContent = failed.length
    ? `Could not load ${failed.join(", ")}. Reload the page to try again.`
    : loaded < wanted
      ? `Loading the furniture: ${loaded} of ${wanted}`
      : "";
}

/**
 * Loads a model and stands it in a box of the room: `from` is the corner at the back, on the
 * left and at the bottom, `to` the opposite one. The model is turned by `turn` quarter turns,
 * then made to fill the box. With `keepShape` it keeps its proportions and fills the box's
 * width only, standing on the bottom, or hanging from the top with `hang`.
 */
function addModel(file, name, { from, to, turn = 0, keepShape = false, hang = false, parent = room, colours }) {
  modelCount.wanted++;
  showLoading();
  // Beside this file, wherever the page is
  return loader.loadAsync(new URL(file, import.meta.url).href).then(
    ({ scene: model }) => {
      model.traverse((part) => {
        if (!part.isMesh) return;
        part.castShadow = part.receiveShadow = true;
        // Some of the models come without the directions their faces look in
        if (!part.geometry.attributes.normal) part.geometry.computeVertexNormals();
        part.material = colours(part);
      });
      model.rotation.y = (turn * Math.PI) / 2;
      const holder = new THREE.Group();
      holder.add(model);
      const bounds = new THREE.Box3().setFromObject(holder);
      const size = bounds.getSize(new THREE.Vector3());
      const want = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
      const scale = keepShape ? new THREE.Vector3().setScalar(want.x / size.x) : want.clone().divide(size);
      holder.scale.copy(scale);
      const middle = bounds.getCenter(new THREE.Vector3()).multiply(scale);
      const low = bounds.min.y * scale.y;
      const high = bounds.max.y * scale.y;
      holder.position.set((from[0] + to[0]) / 2 - middle.x, hang ? to[1] - high : from[1] - low, (from[2] + to[2]) / 2 - middle.z);
      holder.name = name;
      parent.add(holder);
      objects[name] = holder;
      modelCount.loaded++;
      showLoading();
      wake();
      return holder;
    },
    (error) => {
      console.error("Could not load", file, error);
      modelCount.failed.push(file);
      showLoading();
      return null;
    },
  );
}

// The models are coloured point by point. This gives each point a colour of the room instead.
function recolour(part, choose) {
  const colours = part.geometry.attributes.color;
  if (!colours) return PAINT.soft;
  const colour = new THREE.Color();
  for (let i = 0; i < colours.count; i++) {
    colour.fromBufferAttribute(colours, i);
    colour.copy(choose(colour));
    colours.setXYZ(i, colour.r, colour.g, colour.b);
  }
  return new THREE.MeshLambertMaterial({ vertexColors: true });
}
const shade = (name) => PAINT[name].color;

// The sofa under the window
addModel("kiti2.glb", "mySofa", { from: [2.2, 0, 0.3], to: [6.2, 1.75, 1.8], colours: () => PAINT.soft });

// The low table on the rug
addModel("glasstable.glb", "myGlassTable", { from: [3.95, 0, 2.95], to: [5.75, 0.5, 4.05], turn: 1, colours: () => PAINT.dark });

// The fan: dark blades, and a motor of gold. It hangs where the ceiling would be.
const fan = { at: [2.7, 2.75], reach: 1.3, speed: 0, wanted: 0, model: null };
addModel("fan.glb", "myFan", {
  from: [fan.at[0] - fan.reach, 0, fan.at[1] - fan.reach],
  to: [fan.at[0] + fan.reach, H, fan.at[1] + fan.reach],
  keepShape: true,
  hang: true,
  colours: (part) => (part.parent.name === "Cylinder001_1" ? PAINT.gold : PAINT.dark),
}).then((holder) => {
  if (!holder) return;
  // It turns about the rod it hangs from
  const pivot = new THREE.Group();
  pivot.position.set(fan.at[0], 0, fan.at[1]);
  room.add(pivot);
  pivot.attach(holder);
  fan.model = objects.myFan = pivot;
  window.myFan = pivot;
});

// The lamp beyond the sofa's far end, with a bulb in each of its two heads
const lamp = { at: [7.2, 0.85], top: 3.15, on: 0, wanted: 0 };
const bulb = new THREE.MeshBasicMaterial({ color: "#8a8577" });
const lampLight = new THREE.SpotLight("#ffd27a", 0, 9, 1.05, 0.7, 1.2);
lampLight.position.set(lamp.at[0], lamp.top - 0.25, lamp.at[1]);
lampLight.target.position.set(lamp.at[0] - 0.9, 0, lamp.at[1] + 1.3);
const lampGlow = new THREE.PointLight("#ffd27a", 0, 5.5, 1.6);
lampGlow.position.set(lamp.at[0] - 0.2, lamp.top - 0.5, lamp.at[1] + 0.3);
room.add(lampLight, lampLight.target, lampGlow);
addModel("lamp.glb", "myLampA", {
  from: [lamp.at[0] - 0.55, 0, lamp.at[1] - 0.12],
  to: [lamp.at[0] + 0.55, lamp.top, lamp.at[1] + 0.12],
  keepShape: true,
  // Its heads stay light, the rest goes dark
  colours: (part) => recolour(part, (colour) => (colour.r > 0.85 ? shade("cream") : shade("dark"))),
}).then((holder) => {
  if (!holder) return;
  for (const side of [-0.34, 0.34]) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), bulb);
    ball.position.set(lamp.at[0] + side, lamp.top - 0.31, lamp.at[1]);
    room.add(ball);
  }
});

// The curtains: one on each side of the window, on a rail. Open, each is gathered at its end
// of the rail. Drawn, the two meet in the middle.
const rail = { from: 2.25, to: 6.15, top: 3.78, bottom: 1.45, open: 0.55, drawn: 1.96 };
box([rail.from - 0.1, rail.top - 0.075, 0.07], [rail.to + 0.1, rail.top - 0.035, 0.11], PAINT.ink, backWall, false);
const curtains = [1, 2].map((number) => ({ number, drawn: 0, wanted: 0, from: 0, since: 0, cloth: null }));
for (const curtain of curtains) {
  const left = curtain.number === 1;
  // A holder with its fixed end at 0, so that it can be pulled out from there
  const pull = new THREE.Group();
  pull.position.set(left ? rail.from + 0.05 : rail.to - 0.05, 0, 0);
  backWall.add(pull);
  addModel("curtain.glb", `myCurtain${curtain.number}`, {
    from: [left ? 0 : -1, rail.bottom, 0.04],
    to: [left ? 1 : 0, rail.top, 0.2],
    parent: pull,
    // The cloth is blue, its rings stay gold
    colours: (part) => recolour(part, (colour) => (colour.g < 0.4 ? shade("blue") : shade("gold"))),
  }).then((holder) => {
    if (!holder) return;
    curtain.cloth = pull;
    objects[`myCurtain${curtain.number}`] = pull;
    // A model that arrives late joins its wall as the wall is at that moment
    const its = walls.find((each) => each.group === backWall);
    holder.traverse((part) => part.isMesh && fades(part, its.materials));
    showWall(its);
    setCurtains();
  });
}
function setCurtains() {
  for (const { cloth, drawn } of curtains) {
    if (cloth) cloth.scale.x = rail.open + (rail.drawn - rail.open) * drawn;
  }
}

// ---------------------------------------------------------------------------------------------
// What changes, and the loop that draws it
// ---------------------------------------------------------------------------------------------

const VIEWS = {
  // [degrees turned round the room from the front towards the right, degrees above the floor,
  // how much nearer than the first view]
  start: [40, 35, 1],
  front: [0, 24, 1.3],
  right: [90, 24, 1.2],
  back: [180, 24, 1.3],
  left: [-90, 24, 1.2],
  top: [0, 89.9, 1.2],
};
const view = { name: "start", move: null };
let day = 1;
let dayWanted = 1;

const smooth = (t) => t * t * (3 - 2 * t);
const towards = (value, target, step, pace) => {
  const next = value + (target - value) * (1 - Math.exp(-step / pace));
  return Math.abs(target - next) < 0.001 ? target : next;
};

function lookFrom(turned, height, zoom) {
  const [a, b] = [THREE.MathUtils.degToRad(turned), THREE.MathUtils.degToRad(height)];
  camera.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(FAR).add(controls.target);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
}
/** Where the camera is: degrees round the room, degrees above the floor, and how near. */
function looking() {
  const away = camera.position.clone().sub(controls.target);
  return {
    turned: THREE.MathUtils.radToDeg(Math.atan2(away.x, away.z)),
    height: THREE.MathUtils.radToDeg(Math.asin(away.y / away.length())),
    zoom: camera.zoom,
  };
}

function goTo(name, ms = 1400) {
  const [turned, height, zoom] = VIEWS[name];
  const from = looking();
  // The short way round
  const turn = ((((turned - from.turned) % 360) + 540) % 360) - 180;
  view.name = name;
  view.move = { from: { ...from, target: controls.target.clone() }, turn, height, zoom, since: performance.now(), ms };
  changed();
  wake();
}
// A hand on the mouse takes over from a move that is under way
controls.addEventListener("start", () => {
  view.move = null;
});
controls.addEventListener("change", () => wake());

function resize() {
  const [width, height] = [canvas.clientWidth, canvas.clientHeight];
  if (!width || !height) return;
  const ratio = renderer.getPixelRatio();
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    renderer.setSize(width, height, false);
  }
  // The whole room stays in the picture, upright or lying
  const half = Math.max(5.8, 5.7 / (width / height));
  Object.assign(camera, { left: (-half * width) / height, right: (half * width) / height, top: half, bottom: -half });
  camera.updateProjectionMatrix();
}

function light() {
  const night = 1 - day;
  ambient.intensity = Math.PI * (0.54 * day + 0.085 * night);
  ambient.color.copy(AIR.night).lerp(AIR.day, day);
  ceiling.intensity = Math.PI * 0.5 * day;
  outside.color.copy(WINDOW_LIGHT.night).lerp(WINDOW_LIGHT.day, day);
  outside.intensity = Math.PI * (0.5 * day + 0.7 * night);
  glass.color.copy(GLASS.night).lerp(GLASS.day, day);
  scene.background.copy(SKY.night).lerp(SKY.day, day);
  lampLight.intensity = lamp.on * 46;
  lampGlow.intensity = lamp.on * 7;
  bulb.color.set(lamp.on > 0.5 ? "#fff1b8" : "#8a8577");
}

const away = new THREE.Vector3();
function showWall({ materials, shown }) {
  for (const material of materials) {
    material.opacity = shown;
    material.transparent = shown < 1;
    // Away, it is not drawn, but it stays in the scene for its shadow
    material.depthWrite = shown > 0;
    material.colorWrite = shown > 0;
  }
}
function hideNearWalls(step) {
  away.copy(camera.position).sub(controls.target).normalize();
  let moving = false;
  for (const each of walls) {
    const wanted = away.dot(each.outward) > 0.12 ? 0 : 1;
    if (each.shown === wanted) continue;
    each.shown = wanted > each.shown ? Math.min(1, each.shown + step / 220) : Math.max(0, each.shown - step / 220);
    showWall(each);
    moving = true;
  }
  // The light of the room stands above the viewer's left shoulder, wherever the viewer is
  const round = Math.atan2(away.x, away.z) - 0.44;
  ceiling.position.set(Math.sin(round) * 5.4, 9, Math.cos(round) * 5.4);
  return moving;
}

let frame = 0;
let last = 0;
function wake() {
  if (frame) return;
  last = performance.now();
  frame = requestAnimationFrame(draw);
}
function draw(now) {
  frame = 0;
  const step = Math.max(now - last, 0);
  last = now;
  let moving = false;

  resize();
  if (view.move) {
    const { from, turn, height, zoom, since, ms } = view.move;
    const t = Math.min((now - since) / ms, 1);
    const eased = smooth(t);
    controls.target.lerpVectors(from.target, CENTRE, eased);
    lookFrom(from.turned + turn * eased, from.height + (height - from.height) * eased, from.zoom + (zoom - from.zoom) * eased);
    if (t === 1) view.move = null;
    moving = true;
  }
  if (controls.update()) moving = true;

  for (const curtain of curtains) {
    if (curtain.drawn === curtain.wanted) continue;
    // A full pull takes a second and a half, and a part of one its share of that
    const t = Math.min((now - curtain.since) / (1500 * Math.abs(curtain.wanted - curtain.from) || 1), 1);
    curtain.drawn = curtain.from + (curtain.wanted - curtain.from) * smooth(t);
    moving = true;
  }
  setCurtains();

  if (fan.speed !== fan.wanted) {
    fan.speed = towards(fan.speed, fan.wanted, step, 600);
    moving = true;
  }
  if (fan.model && fan.speed) {
    fan.model.rotation.y -= (fan.speed * 2 * Math.PI * step) / 1000;
    moving = true;
  }

  if (day !== dayWanted || lamp.on !== lamp.wanted) {
    day = towards(day, dayWanted, step, 220);
    lamp.on = towards(lamp.on, lamp.wanted, step, 120);
    moving = true;
  }
  light();
  if (hideNearWalls(step)) moving = true;

  renderer.render(scene, camera);
  // Nothing moves: the picture stays as it is until something is asked for
  if (moving) wake();
}
window.addEventListener("resize", wake);

// ---------------------------------------------------------------------------------------------
// What the room can be asked to do
// ---------------------------------------------------------------------------------------------

const listeners = new Set();
/** What the room is set to. The picture may still be on its way there. */
function state() {
  return {
    view: view.name,
    curtain1: curtains[0].wanted ? "close" : "open",
    curtain2: curtains[1].wanted ? "close" : "open",
    fan: fan.wanted,
    lamp: Boolean(lamp.wanted),
    day: Boolean(dayWanted),
  };
}
function changed() {
  for (const listener of listeners) listener(state());
}

function pullCurtain(number, drawn) {
  const curtain = curtains[number - 1];
  Object.assign(curtain, { wanted: drawn, from: curtain.drawn, since: performance.now() });
  changed();
  wake();
}
function runFan(speed) {
  fan.wanted = Math.max(0, Math.min(Number(speed) || 0, 4));
  changed();
  wake();
}
function setLamp(on) {
  lamp.wanted = on ? 1 : 0;
  changed();
  wake();
}
function setDay(on) {
  dayWanted = on ? 1 : 0;
  // The page round the picture follows
  document.documentElement.dataset.night = String(!on);
  changed();
  wake();
}

Object.assign(window, {
  switchToSettingView: () => goTo("start"),
  switchToFrontView: () => goTo("front"),
  switchToBackView: () => goTo("back"),
  switchToSideViewL: () => goTo("left"),
  switchToSideViewR: () => goTo("right"),
  switchToTopView: () => goTo("top"),

  // A drawn curtain is closed
  openCurtain1: () => pullCurtain(1, 0),
  closeCurtain1: () => pullCurtain(1, 1),
  openCurtain2: () => pullCurtain(2, 0),
  closeCurtain2: () => pullCurtain(2, 1),

  fanOn: () => runFan(1),
  fanSlow: () => runFan(0.5),
  fanFast: () => runFan(2),
  fanOff: () => runFan(0),
  toggleFan: () => runFan(fan.wanted ? 0 : 1),
  setFanSpeed: runFan, // turns per second

  lampAOn: () => setLamp(true),
  lampAOff: () => setLamp(false),
  toggleLampA: () => setLamp(!lamp.wanted),

  setDayMode: () => setDay(true),
  setNightMode: () => setDay(false),
  toggleDayNight: () => setDay(!dayWanted),

  logCameraPosition: () => console.log(looking()),
  listAllObjects: () => console.log("In the room:", Object.keys(objects)),
});

// For the console, the other script of the page, and the tests
window.T = {
  scene,
  renderer,
  activeCamera: camera,
  controls,
  objects,
  lights: { ambient, ceiling, outside, lampA: { spot: lampLight, glow: lampGlow } },
  modelCount,
  state,
  looking,
  /** How far the picture has got: curtains from 0, open, to 1, drawn; the fan in turns a second. */
  shown: () => ({ curtain1: curtains[0].drawn, curtain2: curtains[1].drawn, fan: fan.speed, lamp: lamp.on, day }),
  onChange: (listener) => {
    listeners.add(listener);
    listener(state());
  },
  /** Stands a model of your own in the room: T.addModel("chair.glb", "myChair", { from: [x, y, z], to: [x, y, z] }) */
  addModel: (file, name, options) => addModel(file, name, { colours: (part) => part.material, ...options }),
};

// ---------------------------------------------------------------------------------------------
// The switches on the page itself, for a room without a phone
// ---------------------------------------------------------------------------------------------

// Each switch: the commands it gives when it is turned on, and when it is turned off.
const SWITCHES = {
  curtains: { on: [["curtain1", "close"], ["curtain2", "close"]], off: [["curtain1", "open"], ["curtain2", "open"]], is: (now) => now.curtain1 === "close" && now.curtain2 === "close" },
  fan: { on: [["fan", "on"]], off: [["fan", "off"]], is: (now) => now.fan > 0 },
  lamp: { on: [["lamp", "on"]], off: [["lamp", "off"]], is: (now) => now.lamp },
  night: { on: [["light", "night"]], off: [["light", "day"]], is: (now) => !now.day },
};
for (const button of document.querySelectorAll("[data-switch]")) {
  const { on, off, is } = SWITCHES[button.dataset.switch];
  button.addEventListener("click", () => {
    for (const [item, name] of is(state()) ? off : on) {
      // Here at once, and through the database so that the phone hears of it
      window[ITEMS[item].commands[name][1]]();
      window.sendCommand?.(item, name);
    }
  });
  window.T.onChange((now) => button.setAttribute("aria-pressed", is(now)));
}

resize();
lookFrom(...VIEWS.start);
light();
wake();
