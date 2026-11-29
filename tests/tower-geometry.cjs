'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = vm.createContext({ console, URL, performance });
page.window = page;
function load(file) {
  vm.runInContext(readFileSync(path.join(__dirname, '..', file), 'utf8'), page, { filename: file });
}
load('vendor/three.min.js');
// Only texture painting and environment rendering need a browser. Every model and matrix is real.
const paint = new Proxy({}, { get: () => () => {} });
page.document = { createElement: () => ({ getContext: () => paint }) };
const T = page.THREE = {
  ...page.THREE,
  PMREMGenerator: class { compileEquirectangularShader() {} fromScene() { return {}; } dispose() {} }
};
for (const file of ['curriculum.js', 'curriculum-part2.js', 'scene-assets.js', 'scene-clearance.js', 'scene-engine.js', 'scene-scenes-2.js']) load(file);
const assets = page.createStageAssets(T, {});
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const flat = () => 0;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`);

test('第 3 章实物剖面共 48 股铝丝、7 股钢丝，金属面积与示例线型相符', () => {
  const { group } = assets.makeHelicalACSR(new T.Group());
  const strands = [];
  group.traverse(mesh => { if (mesh.isMesh) strands.push(mesh); });
  const aluminum = strands.filter(m => m.material === assets.mats.aluminum && m.geometry.type === 'TubeGeometry');
  const steel = strands.filter(m => m.material === assets.mats.steelCore);
  assert.equal(aluminum.length, 48);
  assert.equal(steel.length, 7);
  const area = Math.PI * (48 * 3.22 ** 2 + 7 * 2.5 ** 2) / 4;
  assert.equal(area.toFixed(2), '425.24');
});

test('第 4、5 章的最低点、山肩净空、正应力根及风偏分量可独立复算', () => {
  const profile = page.SAG_MODEL, solver = page.STATE_SOLVER;
  const points = Array.from({ length: 201 }, (_, x) => x);
  for (const [terrain, expected] of [['ridge', 50], ['other', 150]]) {
    const gaps = points.map(x => profile.wire(x) - profile.ground(x, terrain));
    assert.equal(gaps.indexOf(Math.min(...gaps)), expected);
    close(Math.min(...gaps), 19);
  }
  close(profile.wire(37.4, true), profile.wire(37.6, true));
  assert.ok(profile.wire(37.5, true) < profile.wire(37.4, true));
  close(solver.l, 150);
  close(solver.solve('avg').sigma, solver.sigmam);
  for (const key of solver.order) {
    const s = solver.solve(key);
    assert.ok(s.sigma > 0 && s.residual < 1e-6);
    close(Math.hypot(s.verticalSag, s.transverseSag), s.sag);
    close(s.verticalSag, (s.windSpeed ? solver.gm : s.g) * 150 ** 2 / (8 * s.sigma));
    assert.equal(s.transverseSag > 0, s.windSpeed > 0);
  }
});

test('第 5 章三相实际挂点跨距、档中下垂与横移和面板用同一算例', () => {
  const profiles = [];
  const inspectedAssets = { ...assets, createDynamicConductor(parent, segments, radius, mat, ...rest) {
    const tube = assets.createDynamicConductor(parent, segments, radius, mat, ...rest);
    const render = tube.update;
    tube.update = (points, ...args) => {
      if (mat === assets.mats.aluminum) profiles.push(points.map(p => p.clone()));
      return render(points, ...args);
    };
    return tube;
  }};
  const controller = page._STAGE_BUILDERS.ch05({ T, V, scene: new T.Scene(), assets: inspectedAssets });
  for (const key of page.STATE_SOLVER.order) {
    profiles.length = 0;
    controller.applyState({ weather: key });
    const main = profiles.filter(p => Math.abs(p.at(-1).x - p[0].x - 150) < 1e-6);
    assert.equal(main.length, 3);
    const result = page.STATE_SOLVER.solve(key);
    for (const points of main) {
      const chord = points[0].clone().lerp(points.at(-1), 0.5);
      const centre = points[(points.length - 1) / 2];
      close(chord.y - centre.y, result.verticalSag);
      close(centre.z - chord.z, result.transverseSag);
    }
  }
  controller.dispose();
});

test('全课逐项载入真实三维场景并检查可见几何及各章自测内容', () => {
  const lessons = Object.values(page.CURRICULUM.lessons);
  assert.equal(lessons.length, 12);
  for (const lesson of lessons) {
    for (const key of ['title', 'explanation', 'question', 'answer']) assert.ok(lesson.fieldLesson[key], lesson.id);
    const scene = new T.Scene();
    const controller = page._STAGE_BUILDERS[lesson.id]({
      T, V, assets, scene, clamp: T.MathUtils.clamp, lerp: T.MathUtils.lerp
    }, new T.PerspectiveCamera());
    const states = lesson.items ? lesson.items.map(item => ({ selectedId: item.id, tagAnchor: item.tagAnchor }))
      : lesson.phases.flatMap(phase => phase.steps.map(step => step.sceneState || step.sagState || { windMode: step.windMode, stage: step.stage }));
    for (const state of states) {
      controller.applyState(state);
      controller.update?.(1, 1 / 60);
      scene.updateMatrixWorld(true);
      let meshes = 0;
      scene.traverseVisible(node => {
        if (!node.isMesh) return;
        meshes++;
        assert.ok(node.matrixWorld.elements.every(Number.isFinite), lesson.id);
        assert.ok(node.geometry.attributes.position?.count > 0, lesson.id);
      });
      assert.ok(meshes > 0, lesson.id);
    }
    controller.dispose();
  }
});

test('单回猫头、双回鼓型的相间距，以及干字型耐张塔的前后挂点', () => {
  const root = new T.Group();
  const build = factory => assets.getTowerAnchors(factory(root, 0, 0, flat));
  const single = build(assets.makeCatHeadTower), drum = build(assets.makeDoubleCircuitTower);
  const strain = build(assets.makeStrainTower);
  for (const tower of [single, drum, strain]) {
    assert.equal(tower.shields.length, 2);
    assert.equal(tower.feet.length, 4);
  }
  // Dimensions specified in the reference layouts; the model's absolute elevation is illustrative.
  assert.equal(single.phases.length, 3);
  const [left, centre, right] = single.phases;
  close(right.top.z - left.top.z, 19.4);
  close(centre.top.y - left.top.y, 8.2);
  close(centre.top.z, (left.top.z + right.top.z) / 2);
  close(left.top.y, right.top.y);
  assert.equal(drum.phases.length, 6);
  for (const side of [-1, 1]) {
    const rows = drum.phases.filter(p => Math.sign(p.wire.z) === side);
    assert.equal(rows.length, 3);
    [5, 6.25, 4.9].forEach((reach, i) => close(rows[i].top.z, side * reach));
    close(rows[1].top.y - rows[0].top.y, 6.2);
    close(rows[2].top.y - rows[1].top.y, 6.8);
  }
  assert.equal(strain.phases.length, 3);
  assert.equal(strain.jumperTop.length, 2);
  assert.equal(strain.sideJumperTop.length,2);
  assert.equal(strain.vJumperTop.length,2);
  assert.ok(strain.jumperTop.every(p => p.z > 0 && p.y > strain.phases[1].front.y));
  assert.ok(strain.sideJumperTop.every(p => p.z < 0 && p.y > strain.phases[0].front.y));
  assert.ok(strain.vJumperTop.every(p => p.z > 0 && p.y === strain.phases[2].front.y));
  for (const p of strain.phases) {
    assert.ok(p.front.x > 0 && p.back.x < 0);
    close(p.front.x, -p.back.x);
    close(p.front.z, p.back.z);
    close(p.front.y, p.back.y);
    assert.equal(p.wire, undefined);
  }
});

test('三维量尺还原已知斜向净距，并能检出相交表面', () => {
  const tower = new T.Group();
  const bar = new T.InstancedMesh(new T.BoxGeometry(2,2,2),assets.mats.steelMain,1);
  bar.name = '试算角点';
  bar.setMatrixAt(0,new T.Matrix4().makeTranslation(0,3,0)); tower.add(bar);
  const live = new T.Mesh(new T.BoxGeometry(2,2,2));
  live.position.set(5,9,0);
  const ruler = page.makeSteelRuler(tower);
  close(ruler([live]).gap,5);
  live.position.set(5,3,0);
  close(ruler([live]).gap,3);
  live.position.set(0.5,3.5,0.5);
  close(ruler([live]).gap,0);
});

test('风偏量尺连接两处实体表面，三层双分裂导线与受约束下跳线分别随姿态更新', () => {
  const scene = new T.Scene(), controller = page._STAGE_BUILDERS.ch01({T,V,scene,assets});
  const measure = page.makeSteelRuler(scene.getObjectByName('单回干字型耐张塔'));
  for (const name of ['中相上跳线','内角侧上跳线']) {
    const wire = scene.getObjectByName(name);
    assert.ok(measure([wire]).gap > 0.5,name+'与模型钢材净距过小');
  }
  for (const id of ['drum-gap','jumper-gap']) {
    for (const tier of id === 'drum-gap' ? [0,1,2] : [0]) {
      const gaps = [], ends = [];
      for (const angle of [20,0,-20]) {
        controller.applyState({selectedId:id,spatialAngle:angle,drumTier:tier});
        const {reading,features} = controller.anchorsFor(id);
        assert.ok(reading.gap > 0 && Number.isFinite(reading.gap));
        assert.ok(reading.member.length > 0);
        close(V(...features[0]).distanceTo(V(...features[1])),reading.gap);
        gaps.push(reading.gap);
        if (id === 'jumper-gap') {
          const p = scene.getObjectByName('外角侧下跳线').geometry.attributes.position;
          ends.push([0,16,32].map(i => V().fromBufferAttribute(p,i*13).lerp(V().fromBufferAttribute(p,i*13+6),0.5)));
        }
      }
      if (id === 'drum-gap') assert.ok(gaps[0] < gaps[2]);
      else {
        close(gaps[0],gaps[2]);
        const localGaps = [20,0,-20].map(spatialAngle => {
          controller.applyState({selectedId:id,spatialAngle,jumperLocal:true});
          return controller.anchorsFor(id).reading.gap;
        });
        assert.ok(Math.max(...localGaps)-Math.min(...localGaps) > 0.01);
        assert.ok(localGaps.every(g => g >= gaps[0]));
      }
      if (ends.length) ends[0].forEach((p,i) => assert.ok(p.distanceTo(ends[2][i]) < 1e-5));
    }
  }
  controller.dispose();
});

test('坡地四个塔脚分别贴合基础，转塔后的挂点在父组坐标内', () => {
  const ground = (x, z) => 0.31 * x - 0.19 * z;
  const tower = assets.makeCatHeadTower(new T.Group(), 8, -3, ground, { yLift: 3 });
  const original = assets.getTowerAnchors(tower);
  for (const foot of original.feet) close(foot.y, ground(foot.x, foot.z) + 0.8);
  tower.rotation.y = Math.PI / 2;
  const rotated = assets.getTowerAnchors(tower);
  for (const [i, phase] of rotated.phases.entries()) {
    const old = original.phases[i].wire;
    close(phase.wire.x, 8 + old.z + 3);
    close(phase.wire.z, -3 - (old.x - 8));
    close(phase.wire.y, old.y);
  }
});

function eachInstance(mesh, visit) {
  const matrix = new T.Matrix4();
  for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count : 1); i++) {
    if (mesh.isInstancedMesh) {
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
    } else matrix.copy(mesh.matrixWorld);
    visit(matrix, i);
  }
}

// The actual end-cap triangles define the L profile. A rectangular bound alone would fill its open corner.
function angleMembers(scene) {
  const members = [];
  scene.traverseVisible(mesh => {
    if (!mesh.isInstancedMesh || !mesh.name.includes('角钢')) return;
    const geometry = mesh.geometry;
    geometry.computeBoundingBox();
    const base = geometry.boundingBox.min.y;
    const triangles = [], pos = geometry.attributes.position;
    const index = geometry.index;
    const vertex = i => V().fromBufferAttribute(pos, index ? index.getX(i) : i);
    for (let i = 0; i < (index ? index.count : pos.count); i += 3) {
      const triangle = new T.Triangle(vertex(i), vertex(i + 1), vertex(i + 2));
      if ([triangle.a, triangle.b, triangle.c].every(p => Math.abs(p.y - base) < 1e-6)) triangles.push(triangle);
    }
    assert.ok(triangles.length > 0, 'angle extrusion must have end caps');
    eachInstance(mesh, matrix => members.push({
      bounds: geometry.boundingBox.clone().applyMatrix4(matrix), localBounds: geometry.boundingBox,
      inverse: matrix.clone().invert(), triangles, base
    }));
  });
  assert.ok(members.length > 0);
  return members;
}

function checkFitting(mesh, members) {
  mesh.geometry.computeBoundingBox();
  const positions = mesh.geometry.attributes.position;
  eachInstance(mesh, matrix => {
    const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
    for (const member of members.filter(m => m.bounds.intersectsBox(bounds))) {
      const toBar = member.inverse.clone().multiply(matrix);
      const p = V();
      for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i).applyMatrix4(toBar);
        if (!member.localBounds.containsPoint(p)) continue;
        p.y = member.base;
        if (member.triangles.some(triangle => triangle.containsPoint(p))) {
          const hit = V().fromBufferAttribute(positions, i).applyMatrix4(matrix);
          assert.fail(`${mesh.geometry.type} enters an angle member at ${hit.toArray().map(n => n.toFixed(3))}`);
        }
      }
    }
  });
}

for (const [id, state, peakTime] of [
  ['ch02', { weather: 'wind' }, Math.PI / (2 * 2.5)],
  ['ch05', { weather: 'wind' }, 0],
  ['ch09', { windMode: 'blowout' }, Math.PI / (2 * 2.2)]
]) {
  test(`${id} 最大风偏时绝缘子玻璃裙及悬垂线夹不穿塔材`, () => {
    const scene = new T.Scene(), clamps = [];
    const inspectedAssets = { ...assets, makeSuspensionClamp(...args) {
      const clamp = assets.makeSuspensionClamp(...args);
      clamps.push(clamp);
      return clamp;
    }};
    const lesson = page._STAGE_BUILDERS[id]({ T, V, lerp: T.MathUtils.lerp, scene, assets: inspectedAssets });
    lesson.applyState(state);
    lesson.update?.(peakTime, 0.016);
    scene.updateMatrixWorld(true);
    const members = angleMembers(scene);
    const skirts = [];
    scene.traverseVisible(mesh => { if (mesh.material === assets.mats.glassInsulator) skirts.push(mesh); });
    assert.ok(skirts.length && clamps.length);
    for (const skirt of skirts) checkFitting(skirt, members);
    for (const clamp of clamps) clamp.traverseVisible(mesh => { if (mesh.isMesh) checkFitting(mesh, members); });
    lesson.dispose();
  });
}


// Return conservative separation of two boxes. Every face, including its interior,
// lies inside its box. Subdivide ambiguous faces instead of testing vertices alone.
function boxGap2(a, b) {
  const dx = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
  const dy = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
  const dz = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
  return dx * dx + dy * dy + dz * dz;
}

function face(a, b, c) {
  return { a, b, c, box: new T.Box3().setFromPoints([a, b, c]) };
}

function faceParts(f) {
  let { a, b, c } = f;
  const ab = a.distanceToSquared(b), bc = b.distanceToSquared(c), ca = c.distanceToSquared(a);
  if (bc > ab && bc >= ca) [a, b, c] = [b, c, a];
  else if (ca > ab) [a, b, c] = [c, a, b];
  const mid = a.clone().lerp(b, 0.5);
  return [face(a, mid, c), face(mid, b, c)];
}

function facesClear(a, b, limit2, depth = 0) {
  if (boxGap2(a.box, b.box) >= limit2) return true;
  if (depth === 22) return false; // Unresolved pairs fail conservatively.
  const diagonal2 = f => f.box.min.distanceToSquared(f.box.max);
  if (diagonal2(a) < diagonal2(b)) [a, b] = [b, a];
  return faceParts(a).every(part => facesClear(part, b, limit2, depth + 1));
}

test('投影重叠的平行面间距不足时，无需发生穿模也能检出', () => {
  const a = face(V(-3, 0, -1), V(3, 0, -1), V(0, 0, 3));
  const b = face(V(-3, 0.5, 1), V(3, 0.5, 1), V(0, 0.5, -3));
  assert.equal(facesClear(a, b, 0.49 ** 2), true);
  assert.equal(facesClear(a, b, 0.51 ** 2), false);
});

function solids(mesh, role) {
  const g = mesh.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const result = [];
  eachInstance(mesh, (transform, i) => {
    if (mesh.userData.clearanceInstances && !mesh.userData.clearanceInstances.includes(i)) return;
    const matrix = transform.clone();
    const box = g.boundingBox.clone().applyMatrix4(matrix);
    let triangles;
    result.push({ role, box, faces() {
      if (!triangles) {
        const p = g.attributes.position;
        const vertices = Array.from({ length: p.count }, (_, i) => V().fromBufferAttribute(p, i).applyMatrix4(matrix));
        const at = i => vertices[g.index ? g.index.getX(i) : i];
        triangles = [];
        for (let i = 0; i < (g.index ? g.index.count : p.count); i += 3) {
          triangles.push(face(at(i), at(i + 1), at(i + 2)));
        }
      }
      return triangles;
    }});
  });
  return result;
}

function checkAirGap(live, steel, gap, message) {
  for (const part of live) {
    const gap2 = (gap + part.rounding) ** 2;
    for (const member of steel) {
      if (boxGap2(part.box, member.box) >= gap2) continue;
      for (const a of part.faces()) {
        if (boxGap2(a.box, member.box) >= gap2) continue;
        for (const b of member.faces()) {
          if (!facesClear(a, b, gap2)) {
            assert.fail(`${message}: ${part.role} / ${member.role} cannot certify ${gap.toFixed(3)} m`);
          }
        }
      }
    }
  }
}

// Controlled baseline replay using the same four-conductor assembly and both wind directions.
// The previous window's inner half-widths were 4.02, 4.15 and 3.35 at y=34, 38.4 and 42.2 m.
// In power / switching / lightning order, certified swept lower bounds (m) were
// 1.30 / 2.30 / 2.40 for that window and 2.15 / 2.55 / 2.60 for the enlarged window.
// Actual vertex-to-opposing-face pairs at the tighter of the two extreme angles were
// 1.579 / 2.575 / 2.650 and 2.423 / 2.813 / 2.824 m respectively (rounded upper witnesses).
// Neither the conservative certificates nor those point pairs represent surveyed construction dimensions.
test('猫头塔中相四分裂导线、均压环及带电金具在三种风偏包络内保持规定净距', () => {
  const scene = new T.Scene();
  const controller = page._STAGE_BUILDERS.ch01({ T, V, scene, assets });
  scene.updateMatrixWorld(true);
  const tower = scene.getObjectByName('单回猫头型直线塔');
  const phase = assets.getTowerAnchors(tower).phases[1], pivot = phase.top;
  const steel = [];
  tower.traverse(mesh => { if (mesh.isMesh) steel.push(...solids(mesh, mesh.name || mesh.geometry.type)); });

  function pose(caseId, degrees) {
    // Exercise the actual classroom fittings and sagged conductor segments in the isolated page.
    page.TOWER_CLEARANCE_CASES[caseId].angle = Math.abs(degrees);
    controller.applyState({ selectedId: 'clearance-circle', clearanceCase: caseId, windSide: Math.sign(degrees) || 1 });
    const reading = controller.anchorsFor('clearance-circle').reading;
    close(reading.conductorRadius, 0.0134);
    close(reading.requiredGap, page.TOWER_CLEARANCE_CASES[caseId].radius);
    assert.ok(reading.steelGap >= reading.requiredGap);
    close(reading.steelGap, reading.centerDistance - reading.conductorRadius);
    scene.updateMatrixWorld(true);
    const live = [], seats = [];
    scene.traverseVisible(node => {
      if (!node.userData.clearanceRole) return;
      if (node.userData.clearanceRole === 'conductor') {
        close(node.geometry.parameters.radius, 0.0134);
        const curve = node.geometry.parameters.path;
        const seat = node.localToWorld(curve.getPoint(0));
        const surface = node.localToWorld(V().fromBufferAttribute(node.geometry.attributes.position, 0));
        assert.ok(Math.abs(surface.distanceTo(seat) - reading.conductorRadius) < 5e-6);
        assert.ok(node.localToWorld(curve.getPoint(0.5)).y < seat.y, 'each half-span must sag');
        seats.push(seat);
      }
      node.traverseVisible(mesh => {
        if (!mesh.isMesh) return;
        const role = node.userData.clearanceRole;
        const g = mesh.geometry.parameters;
        // Cover the ideal circular subconductor between vertices of its rendered polygon.
        const rounding = role === 'conductor' ? g.radius * (1 - Math.cos(Math.PI / g.radialSegments)) : 0;
        for (const solid of solids(mesh, role)) live.push({ ...solid, rounding });
      });
    });
    for (const role of ['ring', 'hardware', 'conductor']) assert.ok(live.some(s => s.role === role), role);
    assert.equal(seats.length, 8, 'four subconductors in the two adjoining half-spans');
    const unique = seats.filter((p, i) => seats.findIndex(q => q.distanceToSquared(p) < 1e-12) === i);
    assert.equal(unique.length, 4);
    const spans = unique.flatMap((p, i) => unique.slice(i + 1).map(q => p.distanceTo(q))).sort((a, b) => a - b);
    spans.forEach((d, i) => close(d, i < 4 ? 0.400 : Math.SQRT2 * 0.400));
    const meanSeat = seats.reduce((sum, p) => sum.add(p), V()).divideScalar(seats.length);
    const rotation = -T.MathUtils.degToRad(degrees);
    close(meanSeat.y, pivot.y + (phase.wire.y - pivot.y) * Math.cos(rotation));
    close(meanSeat.z, pivot.z + (phase.wire.y - pivot.y) * Math.sin(rotation));
    return live;
  }

  assert.deepEqual(Object.keys(page.TOWER_CLEARANCE_CASES).sort(), ['lightning', 'power', 'switching']);
  // GB 50545—2010 Table 7.0.9-1, 220 kV, normal altitude. Independent of the course data.
  for (const [id, minimum] of Object.entries({ power: 0.55, switching: 1.45, lightning: 1.90 })) {
    close(page.TOWER_CLEARANCE_CASES[id].radius, minimum);
  }
  // The three swing angles belong to this classroom example.
  for (const [id, degrees] of Object.entries({ power: 30, switching: 15, lightning: 8 })) {
    close(page.TOWER_CLEARANCE_CASES[id].angle, degrees);
  }
  for (const [id, condition] of Object.entries(page.TOWER_CLEARANCE_CASES)) {
    const { radius, angle } = condition;
    try {
      const still = pose(id, 0);
      // Rigid fittings turn about the longitudinal pin axis. The four sagged wires
      // and their dampers translate with their respective seats; the spacer turns
      // at the displaced span midpoint. The neutral radial extent bounds all three motions.
      const maxLever = Math.max(...still.map(({ box }) => Math.hypot(
        Math.max(Math.abs(box.min.y - pivot.y), Math.abs(box.max.y - pivot.y)),
        Math.max(Math.abs(box.min.z - pivot.z), Math.abs(box.max.z - pivot.z)))));
      const steps = Math.ceil(angle / 2);
      const step = angle / steps;
      const unsampledTravel = 2 * maxLever * Math.sin(T.MathUtils.degToRad(step / 4));
      for (let i = -steps; i <= steps; i++) {
        const live = pose(id, i * step);
        checkAirGap(live, steel, radius + unsampledTravel, `${id} at ${i * step}°`);
      }
    } finally { condition.angle = angle; }
  }
  controller.dispose();
});


