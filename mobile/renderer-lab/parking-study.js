import { createStudyModel, studyCoordinates } from './parking-study-model.js?v=6b3';

const viewer = document.querySelector('#study');
const params = new URLSearchParams(location.search);
const palette = {};
const motion = params.get('motion') === '1';
const notify = (type, value) => window.ReactNativeWebView?.postMessage(JSON.stringify({ type, value }));
const presets = { axonometric: { yaw: 18, tilt: 36, radius: 62 }, overhead: { yaw: 0, tilt: .1, radius: 61 } };
let preset = 'axonometric';
let mode = 'orbit';
let objectUrl;
let closed = false;
let chooseBay;
let updateAssignment;
let focusBay;
let drag;
let pressed;
let panFrame = 0;
let layoutFrame = 0;
let labelTimer = 0;
let lastCameraChange = 0;
let moving = false;
let refreshLabels;

const resize = new ResizeObserver(() => { if (!moving && viewer.loaded) refreshLabels?.(); });
resize.observe(viewer);

function reset(next = preset) {
  preset = next;
  const { yaw, tilt, radius } = presets[preset];
  const fit = radius * Math.max(1, 1.10 * viewer.clientHeight / viewer.clientWidth);
  viewer.cameraTarget = preset === 'axonometric' ? '.2m 0m 3.2m' : '0m 0m 0m';
  viewer.cameraOrbit = `${yaw}deg ${tilt}deg ${fit}m`;
  viewer.fieldOfView = '32deg';
  if (!motion) viewer.jumpCameraToGoal();
}

viewer.addEventListener('camera-change', () => {
  if (!viewer.loaded || closed) return;
  lastCameraChange = performance.now();
  if (!moving) {
    moving = true;
    refreshLabels?.();
  }
  if (!labelTimer) labelTimer = setTimeout(settleLabels, 140);
});

function settleLabels() {
  const wait = 140 - (performance.now() - lastCameraChange);
  if (wait > 0) {
    labelTimer = setTimeout(settleLabels, wait);
    return;
  }
  labelTimer = 0;
  moving = false;
  refreshLabels?.();
}

function reportReady(stats) {
  requestAnimationFrame(() => {
    if (closed) return;
    performance.mark('parking-study-ready', { detail: stats });
    notify('ready', stats);
  });
}

function dispose(suspended) {
  if (closed) return;
  closed = true;
  clearTimeout(labelTimer);
  cancelAnimationFrame(panFrame);
  cancelAnimationFrame(layoutFrame);
  resize.disconnect();
  viewer.remove();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  if (suspended) notify('suspended');
}

window.parkingStudyCommand = (action, value) => {
  if (!viewer.loaded || closed) return;
  if (action === 'camera' && Object.hasOwn(presets, value)) reset(value);
  if (action === 'reset') reset();
  if (action === 'select') chooseBay?.(value, false);
  if (action === 'assignment') updateAssignment?.(value);
  if (action === 'focus') focusBay?.(value);
  if (action === 'pan') {
    mode = value ? 'pan' : 'orbit';
    viewer.toggleAttribute('camera-controls', !value);
  }
};

viewer.addEventListener('pointerdown', event => {
  pressed = event.isPrimary ? { x: event.clientX, y: event.clientY, moved: false } : undefined;
  if (mode !== 'pan' || !event.isPrimary || !viewer.loaded) return;
  const { radius, theta } = viewer.getCameraOrbit();
  const span = 2 * radius * Math.tan(viewer.getFieldOfView() * Math.PI / 360);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0,
    target: viewer.getCameraTarget(), unit: span / viewer.clientHeight, cos: Math.cos(theta), sin: Math.sin(theta) };
  viewer.setPointerCapture(event.pointerId);
});
viewer.addEventListener('pointermove', event => {
  if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) pressed.moved = true;
  if (!drag || drag.id !== event.pointerId || mode !== 'pan') return;
  drag.dx = drag.x - event.clientX;
  drag.dy = drag.y - event.clientY;
  if (!panFrame) panFrame = requestAnimationFrame(applyPan);
});
function applyPan() {
  panFrame = 0;
  if (!drag || closed || mode !== 'pan') return;
  const {dx, dy, target, unit, cos, sin} = drag;
  const bounded = value => Math.max(-15, Math.min(15, value));
  viewer.cameraTarget = `${bounded(target.x + unit * (dx * cos + dy * sin))}m ${target.y}m ${bounded(target.z + unit * (-dx * sin + dy * cos))}m`;
  viewer.jumpCameraToGoal();
}
function finishPan(event) {
  if (drag?.id !== event.pointerId) return;
  if (panFrame) { cancelAnimationFrame(panFrame); applyPan(); }
  drag = undefined;
}
viewer.addEventListener('pointerup', finishPan);
viewer.addEventListener('pointercancel', event => { finishPan(event); pressed = undefined; });

async function setup() {
  for (const key of ['paper', 'stone', 'rule', 'ink', 'muted', 'gold', 'plate']) {
    const color = params.get(key);
    if (!/^#[0-9a-f]{6}$/i.test(color ?? '')) throw new Error('Study palette unavailable');
    palette[key] = color;
    document.documentElement.style.setProperty('--' + key, color);
  }
  viewer.setAttribute('exposure', params.get('dark') === '1' ? '1.32' : '.83');
  viewer.setAttribute('interpolation-decay', motion ? '125' : '0');
  const response = await fetch('parkingStudy.json?v=6b3');
  if (!response.ok) throw new Error('Study layout unavailable');
  const layout = await response.json();
  if (layout.approvedFor3D !== true) throw new Error('The schematic is awaiting approval for 3D use');
  if (closed) return;
  const { x, z, bays } = studyCoordinates(layout);
  const markers = new Map();
  const contextMarkers = [];
  const roles = new Map();
  const result = createStudyModel(layout, palette);
  let selected;
  let assigned;
  const known = new Map(bays.map(bay => [bay.name, bay]));
  focusBay = name => {
    const bay = known.get(name);
    if (!bay) return;
    const { theta, phi } = viewer.getCameraOrbit();
    viewer.cameraTarget = `${x(bay.x+bay.width/2)}m .15m ${z(bay.y+bay.depth/2)}m`;
    viewer.cameraOrbit = `${theta}rad ${phi}rad 22m`;
    if (!motion) viewer.jumpCameraToGoal();
  };
  const isPartOf = (bay, name) => bay.name === name || (known.get(name)?.position === 'FULL' && bay.physical === name);
  refreshLabels = () => {
    cancelAnimationFrame(layoutFrame);
    const orbit = moving ? null : viewer.getCameraOrbit();
    const detail = orbit && (orbit.radius < 40 || orbit.phi < .24);
    const numbered = [];
    const context = moving ? [] : contextMarkers;
    for (const [id, marker] of markers) {
      const bay = known.get(id);
      const important = id === assigned || id === selected;
      const split = bay.position === 'A' || bay.position === 'B';
      if (important || (!moving && (!split || detail))) numbered.push({ marker, priority: id === assigned ? 0 : id === selected ? 1 : split ? 3 : 2 });
    }
    const ordered = numbered.sort((a,b)=>a.priority-b.priority).map(item=>item.marker).concat(context);
    const visible = new Set(ordered);
    for (const marker of [...markers.values(), ...contextMarkers]) if (marker.isConnected && !visible.has(marker)) marker.remove();
    const fragment = document.createDocumentFragment();
    for (const marker of ordered) {
      if (!marker.isConnected) fragment.append(marker);
      if (moving) marker.removeAttribute('data-occluded');
    }
    if (fragment.firstChild) viewer.append(fragment);
    if (moving) return;
    // Allow model-viewer to project newly attached hotspots before reading any boxes.
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = requestAnimationFrame(() => {
        const viewport = viewer.getBoundingClientRect();
        const boxes = ordered.map(marker => ({ marker, rect: marker.getBoundingClientRect() }));
        const accepted = [];
        for (const {marker, rect} of boxes) {
          const outside = rect.left < viewport.left || rect.right > viewport.right || rect.top < viewport.top || rect.bottom > viewport.bottom;
          const collision = accepted.some(other => rect.left < other.right + 2 && rect.right > other.left - 2 &&
            rect.top < other.bottom + 2 && rect.bottom > other.top - 2);
          const hidden = outside || collision;
          marker.toggleAttribute('data-occluded', hidden);
          if (!hidden) accepted.push(rect);
        }
      });
    });
  };

  function repaint() {
    for (const [id, marker] of markers) {
      const bay = known.get(id);
      const allocated = isPartOf(bay, assigned), chosen = isPartOf(bay, selected);
      const role = allocated ? 'assigned' : chosen ? 'inspected' : 'unmarked';
      if (roles.get(id) !== role) {
        const color = allocated ? result.accentColor : chosen ? result.selectionColor : result.bayColor;
        if (roles.has(id) || role !== 'unmarked') viewer.model.getMaterialByName('select:' + id)?.pbrMetallicRoughness.setBaseColorFactor(color);
        roles.set(id, role);
      }
      const pressed = String(id === selected);
      if (marker.getAttribute('aria-pressed') !== pressed) marker.setAttribute('aria-pressed', pressed);
      if (marker.dataset.assigned !== String(allocated)) marker.dataset.assigned = String(allocated);
      const caption = id === assigned || (bay.position !== 'A' && bay.position !== 'B') ? id : bay.position;
      if (marker.textContent !== caption) marker.textContent = caption;
    }
    refreshLabels();
  }
  chooseBay = (name, announce = true) => {
    if (!viewer.loaded || (name && !known.has(name))) return;
    if (selected === name) { if (announce && name) notify('bay', name); return; }
    selected = name;
    repaint();
    if (announce && name) notify('bay', name);
  };
  updateAssignment = name => {
    const next = known.has(name) ? name : undefined;
    if (next === assigned) return;
    const follows = !selected || selected === assigned;
    assigned = next;
    if (follows) selected = assigned;
    repaint();
  };

  for (const bay of bays) {
    const marker = document.createElement('button');
    const child = bay.position === 'A' || bay.position === 'B';
    marker.className = child ? 'bay tandem' : bay.area === 'Outdoor' ? 'bay outdoor' : 'bay';
    marker.textContent = child ? bay.position : bay.name;
    marker.slot = 'hotspot-' + bay.name.replace(' ', '-');
    const fraction = bay.area === 'Outdoor' ? (Number(bay.name.slice(-1)) % 2 ? .10 : .90) :
      bay.position === 'A' ? .64 : child ? .83 : bay.position === 'FULL' ? .19 : bay.name === 'SLOT 8' ? .26 : .50;
    const lane = bay.position === 'A' ? .14 : bay.position === 'B' ? .68 :
      bay.name === 'SLOT 8' ? .18 : bay.position === 'FULL' ? .96 : .50;
    marker.dataset.position = `${x(bay.x + bay.width * lane)}m 0.1m ${z(bay.y + bay.depth * fraction)}m`;
    marker.dataset.normal = '0m 1m 0m';
    marker.setAttribute('aria-label', bay.name + ', ' + bay.area);
    marker.setAttribute('aria-pressed', 'false');
    marker.addEventListener('click', event => {
      event.stopPropagation();
      if (!pressed?.moved && mode === 'orbit') chooseBay(bay.name);
    });
    markers.set(bay.name, marker);
  }
  const landmarks = [
    ['Entrance', layout.entrance, .05, .74, .35], ['Gate', layout.gate, .08],
    ['Walkway', layout.walkway, .06, .10, .40],
    ['Siddha-A', { ...layout.building, width: layout.building.width * .48 }, 4.08],
    ['Other building', layout.otherBuilding, .74],
  ];
  for (const [name, area, height, horizontal = .5, vertical = .5] of landmarks) {
    const marker = document.createElement('span');
    marker.className = 'aisle';
    marker.textContent = name;
    marker.slot = 'hotspot-' + name;
    marker.dataset.position = `${x(area.x + area.width * horizontal)}m ${height}m ${z(area.y + area.depth * vertical)}m`;
    marker.dataset.normal = '0m 1m 0m';
    contextMarkers.push(marker);
  }
  viewer.addEventListener('click', event => {
    if (pressed?.moved || mode === 'pan' || !viewer.loaded) return;
    const hit = viewer.positionAndNormalFromPoint(event.clientX, event.clientY)?.position;
    if (!hit || hit.y > .4) return;
    const hits = bays.filter(item => hit.x >= x(item.x) && hit.x <= x(item.x + item.width) &&
      hit.z >= z(item.y) && hit.z <= z(item.y + item.depth));
    const bay = hits.length > 1 && hit.z >= z(hits[0].y + hits[0].depth * .43) ? hits[1] : hits[0];
    if (bay) chooseBay(bay.name);
  });
  viewer.addEventListener('load', () => {
    reset();
    refreshLabels();
    reportReady({ triangles: result.triangles, bytes: result.model.size, primitives: result.primitives });
  }, { once: true });
  viewer.addEventListener('error', () => notify('error'), { once: true });
  objectUrl = URL.createObjectURL(result.model);
  viewer.setAttribute('src', objectUrl);
}

window.addEventListener('pagehide', () => dispose(false), { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) dispose(true); });
setup().catch(() => notify('error'));
