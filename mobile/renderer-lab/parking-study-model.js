// Map the same drawing coordinates used by the native plan into the study's local world.
export function studyCoordinates(layout) {
  const { drawing, positions } = layout;
  // Equal scale on both axes preserves the approved plan. These are model units.
  const scale = .068;
  const x = value => (value - drawing.width / 2) * scale;
  const z = value => (value - drawing.height / 2) * scale;
  return { x, z, bays: positions };
}

const toLinear = hex => hex.match(/\w{2}/g).map(pair => {
  const value = parseInt(pair, 16) / 255;
  return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
});

export function createStudyModel(layout, palette) {
  const { x, z, bays } = studyCoordinates(layout);
  const groups = new Map();
  const blend = (first, second, amount) => {
    const target = toLinear(second);
    return toLinear(first).map((value, i) => value * (1 - amount) + target[i] * amount);
  };
  const define = (name, color, roughnessFactor, metallicFactor = 0) => {
    const rgba = [...(typeof color === 'string' ? toLinear(color) : color), 1];
    groups.set(name, { positions: [], normals: [], pbrMetallicRoughness: { baseColorFactor: rgba, roughnessFactor, metallicFactor } });
  };
  define('foundation', blend(palette.rule, palette.muted, .65), .87);
  define('edge', blend(palette.plate, palette.muted, .27), .78);
  define('plaza', blend(palette.stone, palette.muted, .09), .96);
  define('bay', palette.paper, .84);
  define('column', blend(palette.stone, palette.muted, .36), .86);
  define('beam', blend(palette.rule, palette.muted, .50), .77);
  define('stripe', palette.muted, .78);
  define('joint', palette.rule, 1);
  define('accent', blend(palette.gold, palette.plate, .08), .55, .15);
  define('canopy', blend(palette.stone, palette.muted, .20), .81);
  define('contact', blend(palette.plate, palette.muted, .40), 1);
  define('road', blend(palette.plate, palette.muted, .42), .98);
  define('walk', blend(palette.stone, palette.gold, .13), .86);
  define('context', blend(palette.stone, palette.muted, .16), .93);
  define('carPaint', blend(palette.plate, palette.muted, .74), .38, .22);
  define('carBig', blend(palette.plate, palette.gold, .37), .44, .18);
  const glass = paramsColor(palette.paper, palette.ink);
  define('glass', glass.map(value => value * .55), .26, .20);
  define('rubber', glass.map(value => value * .28), .88);
  define('trim', blend(palette.plate, palette.rule, .32), .36, .38);

  function paramsColor(first, second) {
    const a = toLinear(first), b = toLinear(second);
    return a[0] < b[0] ? a : b;
  }

  function top(group, a, b, c, d) {
    const mesh = groups.get(group);
    mesh.positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let vertex = 0; vertex < 6; vertex++) mesh.normals.push(0, 1, 0);
  }

  function box(group, left, front, right, back, bottom, height) {
    const a = [x(left), bottom, z(front)], b = [x(right), bottom, z(front)];
    const c = [x(right), bottom, z(back)], d = [x(left), bottom, z(back)];
    const e = [a[0], height, a[2]], f = [b[0], height, b[2]], g = [c[0], height, c[2]], h = [d[0], height, d[2]];
    top(group, e, h, g, f);
    const mesh = groups.get(group);
    for (const [p, q, r, s, normal] of [[a,b,f,e,[0,0,-1]], [b,c,g,f,[1,0,0]], [c,d,h,g,[0,0,1]], [d,a,e,h,[-1,0,0]]]) {
      mesh.positions.push(...p, ...r, ...q, ...p, ...s, ...r);
      for (let vertex = 0; vertex < 6; vertex++) mesh.normals.push(...normal);
    }
  }

  function rectangle(group, shape, base, height) {
    box(group, shape.x, shape.y, shape.x + shape.width, shape.y + shape.depth, base, height);
  }

  const inset = (shape, horizontal, vertical) => ({ x: shape.x + horizontal, y: shape.y + vertical,
    width: shape.width - 2 * horizontal, depth: shape.depth - 2 * vertical });
  const { building, otherBuilding, drawing, walkway, entrance, gate, aisle } = layout;
  const plinth = { x: 6, y: 21, width: drawing.width - 12, depth: drawing.height - 26 };
  rectangle('foundation', plinth, -.76, -.22);
  rectangle('edge', inset(plinth, 1.5, 1.5), -.22, -.10);
  rectangle('plaza', inset(plinth, 3, 3), -.10, 0);
  rectangle('plaza', building, 0, .033);
  rectangle('road', entrance, 0, .028);
  rectangle('road', gate, 0, .027);
  rectangle('road', aisle, 0, .028);
  rectangle('walk', walkway, 0, .044);
  for (let x = walkway.x + 11; x < walkway.x + walkway.width - 4; x += 13) {
    box('joint', x, walkway.y + 2, x + .6, walkway.y + walkway.depth - 2, .044, .046);
  }
  box('stripe', gate.x + 4, gate.y + gate.depth / 2, gate.x + gate.width - 4, gate.y + gate.depth / 2 + .9, .029, .035);
  for (const x of [gate.x + 1, gate.x + gate.width - 4]) {
    box('beam', x, gate.y + 4, x + 3, gate.y + 8, .029, 1.25);
  }

  // An understated context mass stays entirely inside its outline and carries no parking.
  rectangle('context', otherBuilding, 0, .64);
  rectangle('plaza', inset(otherBuilding, 4, 4), .64, .70);
  for (const fraction of [.33, .67]) {
    const seam = otherBuilding.y + otherBuilding.depth * fraction;
    box('joint', otherBuilding.x + 4, seam, otherBuilding.x + otherBuilding.width - 4, seam + .7, .70, .703);
  }

  for (const bay of layout.bays) {
    const y = .046;
    rectangle('bay', bay, y, y + .011);
    const right = bay.x + bay.width, end = bay.y + bay.depth;
    for (const edge of [bay.y, end - .85]) box('stripe', bay.x, edge, right, edge + .85, y + .012, y + .020);
    for (const edge of [bay.x, right - .85]) box('stripe', edge, bay.y, edge + .85, end, y + .012, y + .020);
    if (bay.flex) {
      const mid = bay.x + bay.width / 2;
      for (const part of [.16, .40, .64]) box('stripe', mid, bay.y + bay.depth * part, mid + .8,
        bay.y + bay.depth * (part + .12), y + .012, y + .023);
    }
  }

  // Draw sectioned floors only over the free interior between the left bays. The
  // remaining floor plate stays visible beneath the exposed columns and edge beam.
  const upper = layout.bays.find(bay => bay.name === 'SLOT 8');
  const lower = layout.bays.find(bay => bay.name === 'SLOT 7');
  const roadside = layout.bays.filter(bay => bay.area === 'Covered' && bay.x > upper.x);
  const slab = { x: upper.x + 2, y: upper.y + upper.depth + 10, width: upper.width - 9,
    depth: lower.y - upper.y - upper.depth - 20 };
  for (const y of [slab.y + 5, slab.y + slab.depth - 5]) {
    for (const x of [slab.x + 5, slab.x + slab.width - 5]) {
      box('contact', x - 4, y - 3, x + 6, y + 5, .035, .039);
      box('beam', x - 2.75, y - 2.75, x + 2.75, y + 2.75, .039, .17);
      box('column', x - 2.2, y - 2.2, x + 2.2, y + 2.2, .039, 2.27);
      box('column', x - 1.8, y - 1.8, x + 1.8, y + 1.8, 2.45, 3.78);
    }
    box('beam', slab.x, y - 2.5, slab.x + slab.width, y + 2.5, 2.06, 2.30);
    box('beam', slab.x, y - 2.5, slab.x + slab.width, y + 2.5, 3.66, 3.87);
  }
  rectangle('canopy', slab, 2.27, 2.47);
  rectangle('canopy', inset(slab, 1, 1), 3.78, 4.04);
  rectangle('plaza', inset(slab, 2.7, 3), 4.04, 4.055);
  for (const fraction of [.33, .66]) {
    const seam = slab.y + slab.depth * fraction;
    box('joint', slab.x + 3, seam, slab.x + slab.width - 3, seam + .55, 4.055, 4.059);
  }

  const edgeX = building.x + building.width - 1.1;
  const columnLines = [roadside[0].y - 5, ...roadside.map(bay => bay.y + bay.depth + 2.8)];
  for (const y of columnLines) {
    box('contact', edgeX - 4, y - 3, edgeX + 1, y + 4, .034, .041);
    box('column', edgeX - 2.5, y - 1.6, edgeX + .2, y + 1.6, .041, 2.13);
  }
  box('beam', edgeX - 2.4, columnLines[0], edgeX + .2, columnLines.at(-1), 2.03, 2.22);

  // The divided aisle shows both directions within the approved driveway.
  for (const fraction of [.16, .32, .49, .66, .84]) {
    const zLine = aisle.y + aisle.depth * fraction;
    const centre = aisle.x + aisle.width / 2;
    box('joint', centre, zLine - 10, centre + 1, zLine + 10, .035, .042);
    for (const direction of [-1, 1]) {
      const lane = centre + direction * aisle.width / 4;
      box('stripe', lane - .7, zLine - 7, lane + .7, zLine + 7, .035, .042);
      const leads = direction === 1 ? [[lane - 3, zLine + 5], [lane, zLine + 13], [lane + 3, zLine + 5]]
        : [[lane + 3, zLine - 5], [lane, zLine - 13], [lane - 3, zLine - 5]];
      const mesh = groups.get('stripe');
      for (const [px, pz] of leads) { mesh.positions.push(x(px), .045, z(pz)); mesh.normals.push(0, 1, 0); }
    }
  }

  for (const bay of bays) {
    const background = groups.get('bay').pbrMetallicRoughness;
    groups.set('select:' + bay.name, { positions: [], normals: [], pbrMetallicRoughness: background });
    const insetBay = inset(bay, 2.5, 3);
    const level = ["A", "B"].includes(bay.position) ? .073 : .065;
    rectangle('select:' + bay.name, insetBay, level, level + .003);
  }

  // Static size examples are independent of allocation data. Orient the cars
  // across the bay depth (along the approved tandem axis), facing the driveway.
  function car(bay, paint, lengthRatio) {
    const cx = bay.x + bay.width / 2, cz = bay.y + bay.depth * .69;
    const length = bay.width * lengthRatio, width = bay.depth * .36;
    const point = (u, height, v) => [x(cx + u * length), height, z(cz + v * width)];
    const contour = [[-.5,-.33],[-.41,-.5],[.37,-.5],[.5,-.30],[.5,.30],[.37,.5],[-.41,.5],[-.5,.33]];
    function loft(group, bottom, height, baseScale, topScale, shift = 0) {
      const mesh = groups.get(group);
      const ring = (y, scale, dx) => contour.map(([u,v]) => point(u*scale[0]+dx,y,v*scale[1]));
      const base = ring(bottom, baseScale, shift), top = ring(height, topScale, shift);
      for (let i = 0; i < contour.length; i++) {
        const j = (i + 1) % contour.length;
        face(mesh, base[i], top[j], base[j]);
        face(mesh, base[i], top[i], top[j]);
      }
      for (let i = 1; i < top.length - 1; i++) face(mesh, top[0], top[i+1], top[i]);
    }
    function face(mesh, a, b, c) {
      const u = b.map((v,i)=>v-a[i]), v = c.map((n,i)=>n-a[i]);
      const normal = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const magnitude = Math.hypot(...normal) || 1;
      mesh.positions.push(...a,...b,...c);
      for (let i = 0; i < 3; i++) mesh.normals.push(...normal.map(n=>n/magnitude));
    }
    box('contact', cx-length*.53, cz-width*.57, cx+length*.53, cz+width*.57, .077, .081);
    loft(paint, .14, .30, [.94,.94], [1,1]);
    loft(paint, .30, .43, [1,1], [.90,.90]);
    loft('glass', .43, .70, [.56,.81], [.38,.59], -.05);
    loft(paint, .697, .74, [.38,.59], [.34,.54], -.05);
    for (const axle of [-.30,.32]) {
      for (const side of [-1,1]) {
        const wheel = groups.get('rubber');
        const circle = (angle, depth) => point(axle+Math.cos(angle)*.079, .20+Math.sin(angle)*.119, side*depth);
        for (let i=0; i<8; i++) {
          const angle = Math.PI*i/4, next = Math.PI*(i+1)/4;
          const [a,b,c,d] = [circle(angle,.53),circle(next,.53),circle(next,.39),circle(angle,.39)];
          const centre = point(axle,.20,side*.53);
          if(side>0) { face(wheel,a,b,centre); face(wheel,a,d,c); face(wheel,a,c,b); }
          else { face(wheel,b,a,centre); face(wheel,a,c,d); face(wheel,a,b,c); }
        }
      }
    }
    for (const side of [-1,1]) {
      box('trim', cx+length*.40, cz+width*(side*.32-.10), cx+length*.47, cz+width*(side*.32+.10), .38, .435);
      box('trim', cx-length*.47, cz+width*(side*.32-.09), cx-length*.42, cz+width*(side*.32+.09), .35, .399);
    }
  }
  for (const name of ['SLOT 5A','SLOT 5B']) car(bays.find(bay=>bay.name===name), 'carPaint', .78);
  car(bays.find(bay=>bay.name==='SLOT 6'), 'carBig', .69);

  const document = { asset: { version: '2.0', generator: 'ParkFair architectural study' }, scene: 0,
    scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [] }],
    materials: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] };
  const chunks = [];
  let offset = 0;
  function accessor(values, bounds) {
    const floats = Float32Array.from(values);
    const view = document.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: floats.byteLength, target: 34962 }) - 1;
    offset += floats.byteLength;
    chunks.push(new Uint8Array(floats.buffer));
    const entry = { bufferView: view, componentType: 5126, count: values.length / 3, type: 'VEC3' };
    if (bounds) {
      entry.min = [Infinity, Infinity, Infinity]; entry.max = [-Infinity, -Infinity, -Infinity];
      values.forEach((value, i) => {
        const axis = i % 3;
        entry.min[axis] = Math.min(entry.min[axis], value);
        entry.max[axis] = Math.max(entry.max[axis], value);
      });
    }
    return document.accessors.push(entry) - 1;
  }
  let triangles = 0;
  for (const [name, mesh] of groups) {
    if (!mesh.positions.length) continue;
    triangles += mesh.positions.length / 9;
    const material = document.materials.push({ name, pbrMetallicRoughness: mesh.pbrMetallicRoughness }) - 1;
    document.meshes[0].primitives.push({ material, attributes: { POSITION: accessor(mesh.positions, true), NORMAL: accessor(mesh.normals, false) } });
  }
  document.buffers[0].byteLength = offset;
  const manifest = new TextEncoder().encode(JSON.stringify(document));
  const jsonLength = (manifest.length + 3) & ~3;
  const header = new Uint32Array([0x46546c67, 2, 28 + jsonLength + offset, jsonLength, 0x4e4f534a]);
  const padding = new Uint8Array(jsonLength - manifest.length).fill(32);
  const bin = new Uint32Array([offset, 0x004e4942]);
  const model = new Blob([header, manifest, padding, bin, ...chunks], { type: 'model/gltf-binary' });
  return { model, triangles, primitives: document.meshes[0].primitives.length, bayColor: groups.get('bay').pbrMetallicRoughness.baseColorFactor,
    accentColor: groups.get('accent').pbrMetallicRoughness.baseColorFactor, selectionColor: [...blend(palette.paper, palette.muted, .22), 1] };
}
