/* Unified Three.js r186 PBR + Studio IBL + Soft-Shadow Diorama Engine (ch01-ch06 + core engine). */
(function () {
  'use strict';

  const T = window.THREE;
  window._STAGE_BUILDERS = window._STAGE_BUILDERS || {};

  // Each span is sampled from its physical seats. Moving a string moves the seat
  // and both adjacent spans together.
  function makeSpan(ctx, parent, radius, mat, segments = 32) {
    const tube = ctx.assets.createDynamicConductor(parent, segments, radius, mat);
    const pts = Array.from({ length: segments + 1 }, () => ctx.V(0, 0, 0));
    return {
      mesh: tube.mesh,
      update(a, b, sag, blowout = 0, r = radius, eccentric = false) {
        pts.forEach((p, i) => {
          const u = i / segments;
          const shape = 4 * u * (1 - u);
          p.lerpVectors(a, b, u);
          p.y -= sag * shape;
          p.z += blowout * shape;
        });
        tube.update(pts, r, eccentric);
      }
    };
  }

  function makeHangingSet(ctx, parent, phase) {
    const { makeInsulatorString, makeSuspensionClamp } = ctx.assets;
    const length = phase.top.distanceTo(phase.wire);
    const g = makeInsulatorString(parent, ...phase.top.toArray(), length, 13);
    const clamp = makeSuspensionClamp(g, [0, -length, 0], [0, Math.PI / 2, 0]);
    const seat = phase.wire.clone();
    return {
      group: g, clamp, length, seat,
      pose(across, along, drop = 0) {
        g.rotation.set(across, 0, along);
        seat.set(0, -length - drop, 0).applyQuaternion(g.quaternion).add(g.position);
      }
    };
  }

  function shieldSpan(ctx, parent, a, b, sag) {
    const tube = makeSpan(ctx, parent, 0.1, ctx.assets.mats.steelCore);
    tube.update(a, b, sag);
    return tube;
  }

  function makeStrainEnd(ctx, parent, pin, sign, double = false) {
    const { makeInsulatorString, makeTensionClamp } = ctx.assets;
    const dir = ctx.V(sign, -0.16, 0).normalize();
    const length = 4;
    const g = makeInsulatorString(parent, ...pin.toArray(), length, 13, 0, 0, { double });
    g.rotation.z = Math.atan2(dir.x, -dir.y);
    const eye = pin.clone().addScaledVector(dir, length);
    const body = eye.clone().addScaledVector(dir, 1.23);
    const clamp = makeTensionClamp(parent, body.toArray());
    clamp.quaternion.setFromUnitVectors(ctx.V(0, 0, 1), dir.clone().negate());
    const seat = body.clone().addScaledVector(dir, 0.72);
    const jumper = ctx.V(0, -0.44, -0.32).applyQuaternion(clamp.quaternion).add(body);
    return { pin, eye, body, seat, jumper };
  }

  function makeWeatherSpan(ctx, parent, left, right) {
    const { mats } = ctx.assets;
    const sets = left.phases.map((phase, i) => ({
      a: makeHangingSet(ctx, parent, phase),
      b: makeHangingSet(ctx, parent, right.phases[i]),
      conductor: makeSpan(ctx, parent, i === 2 ? 0.20 : 0.13, mats.aluminum),
      ice: makeSpan(ctx, parent, 0.4, mats.ice)
    }));
    left.shields.forEach((p, i) => shieldSpan(ctx, parent, p, right.shields[i], 3));
    return {
      sets,
      update(sag, drift, tilt, iceRadius) {
        for (const { a, b, conductor, ice } of sets) {
          a.pose(tilt, 0);
          b.pose(tilt, 0);
          conductor.update(a.seat, b.seat, sag, drift);
          ice.mesh.visible = iceRadius > 0;
          if (iceRadius) ice.update(a.seat, b.seat, sag, drift, iceRadius, true);
        }
      }
    };
  }
  // Project the actual steel triangle faces onto the transverse tower elevation.
  // This gives a conservative 2-D distance, including both angle flanges, gussets
  // and bolts through the tower depth. Edge-on triangles remain line segments.
  function steelElevation(tower, pivot, reach) {
    const faces = [], matrix = new T.Matrix4(), placement = new T.Matrix4();
    const bounds = new T.Box3(), vertex = new T.Vector3();
    tower.updateWorldMatrix(true, true);
    tower.traverse(mesh => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry, pos = geometry.attributes.position;
      geometry.computeBoundingBox();
      const yz = new Float64Array(pos.count * 2);
      const index = geometry.index;
      for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
        matrix.copy(mesh.matrixWorld);
        if (mesh.isInstancedMesh) { mesh.getMatrixAt(k, placement); matrix.multiply(placement); }
        bounds.copy(geometry.boundingBox).applyMatrix4(matrix);
        // The suspension pin is itself on the grounded tower. Any steel that
        // can be closer than the pin must lie inside this search region.
        if (bounds.max.y < pivot.y - reach || bounds.min.y > pivot.y + reach ||
            bounds.max.z < pivot.z - reach || bounds.min.z > pivot.z + reach) continue;
        for (let i = 0; i < pos.count; i++) {
          vertex.fromBufferAttribute(pos, i).applyMatrix4(matrix);
          yz[2 * i] = vertex.y; yz[2 * i + 1] = vertex.z;
        }
        for (let i = 0; i < (index ? index.count : pos.count); i++) {
          const j = 2 * (index ? index.getX(i) : i);
          faces.push(yz[j], yz[j + 1]);
        }
      }
    });
    const triangles = Float64Array.from(faces);
    return point => {
      let best = Infinity, y, z;
      function edge(ay, az, by, bz) {
        const dy = by - ay, dz = bz - az, sq = dy * dy + dz * dz;
        const u = sq ? Math.max(0, Math.min(1, ((point.y - ay) * dy + (point.z - az) * dz) / sq)) : 0;
        const py = ay + u * dy, pz = az + u * dz;
        const dist = (py - point.y) ** 2 + (pz - point.z) ** 2;
        if (dist < best) { best = dist; y = py; z = pz; }
      }
      for (let i = 0; i < triangles.length; i += 6) {
        const ay = triangles[i], az = triangles[i + 1], by = triangles[i + 2], bz = triangles[i + 3];
        const cy = triangles[i + 4], cz = triangles[i + 5];
        const area = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
        if (Math.abs(area) > 1e-12) {
          const u = (by - ay) * (point.z - az) - (bz - az) * (point.y - ay);
          const v = (cy - by) * (point.z - bz) - (cz - bz) * (point.y - by);
          const w = (ay - cy) * (point.z - cz) - (az - cz) * (point.y - cy);
          if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) return point.clone();
        }
        edge(ay, az, by, bz); edge(by, bz, cy, cz); edge(cy, cz, ay, az);
      }
      return new T.Vector3(point.x, y, z);
    };
  }

  window._STAGE_BUILDERS.ch01 = function (ctx) {
    const { assets, scene, V } = ctx;
    const { mats, addMesh, addStrutCylinders, makeDioramaPlinth, makeCatHeadTower, makeStrainTower,
      getTowerAnchors, makeInsulatorString, makeSuspensionClamp, makeStockbridgeDamper,
      disposeGroup } = assets;
    const root = new T.Group();
    const straight = new T.Group();
    const strain = new T.Group();
    root.add(straight, strain);
    scene.add(root);
    const land = makeDioramaPlinth(root, { width: 48, depth: 37, segX: 12, segZ: 10, baseY: -3.6 });
    // Expose the buried steps down to their bearing surface.
    const exposed = makeDioramaPlinth(root, { width: 48, depth: 37, segX: 2, segZ: 2, baseY: -3.6, heightFn: () => -1.625 });

    const tower = makeCatHeadTower(straight, 0, 0, () => 0, { noInsulators: true });
    const anchors = getTowerAnchors(tower);
    const strainTower = makeStrainTower(strain, 0, 0, () => 0);
    const deadEnd = getTowerAnchors(strainTower);
    const near = anchors.phases[2];
    const tags = {};
    function tag(id, point, a, b) {
      tags[id] = { tag: point.toArray(), features: [a.toArray(), b.toArray()] };
    }
    // A cut length on either side of each tower represents the adjacent spans.
    const sectionEnd = 22;
    const sectionWires = [];
    const atWire = (p, x) => {
      const free = Math.max(0, Math.abs(x) - 0.68);
      const run = free - 0.55 * (1 - Math.exp(-free / 0.55));
      return V(p.x + x, p.y - 0.14 * run + 0.0018 * run * run, p.z);
    };
    function cutWire(parent, p, sign, radius, mat, hairline = false, inWindow = false) {
      const path = new T.Curve();
      path.getPoint = (t, target = V()) => target.copy(atWire(p, sign * sectionEnd * t));
      const line = hairline ? assets.addLine(parent, path.getPoints(60), 0x707f7e) : null;
      const tube = addMesh(parent, new T.TubeGeometry(path, hairline ? 96 : 32, radius, 8, false), mat);
      if (inWindow) sectionWires.push({ line, tube });
      return tube;
    }
    function alongWire(p, from, to) {
      return Array.from({ length: 33 }, (_, i) => atWire(p, from + (to - from) * i / 32));
    }
    // 220KE22D-ZMC3A project profile: four JL/LHA1-210/220 subconductors
    // in a square, 400 mm between adjacent axes, radius 13.4 mm.
    const halfBundle = 0.20, conductorRadius = 0.0134, gradingRadius = 0.34;
    const middle = anchors.phases[1];
    const carrier = new T.Group();
    const carriedFittings = new T.Group();
    carrier.position.copy(middle.top);
    carriedFittings.position.copy(middle.top).negate();
    carrier.add(carriedFittings);
    straight.add(carrier);
    const middleWires = [];
    let middleSpacer;
    function livePart(obj, role, tracked) {
      if (tracked) obj.userData.clearanceRole = role;
      return obj;
    }
    function quadSpacer(at) {
      const group = new T.Group();
      straight.add(group);
      group.position.copy(at);
      const members = [];
      for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const inner = V(0, sy * 0.10, sz * 0.10);
        const corner = V(0, sy * halfBundle, sz * halfBundle);
        members.push(inner, corner);
        if (sy > 0) members.push(inner, V(0, -inner.y, inner.z));
        if (sz > 0) members.push(inner, V(0, inner.y, -inner.z));
        addMesh(group, new T.TorusGeometry(0.028, 0.014, 8, 16), mats.steelHardware, {
          pos: corner.toArray(), rot: [0, Math.PI / 2, 0]
        });
      }
      addStrutCylinders(group, members, 0.015, mats.aluminum);
      return group;
    }
    function yokePlate(parent, wire, topY, pinY) {
      // Triangular equalising plates feed the two clamps of each horizontal row.
      const outline = new T.Shape();
      outline.moveTo(-0.027, topY + 0.023); outline.lineTo(0.027, topY + 0.023);
      outline.lineTo(0.222, pinY + 0.023); outline.lineTo(0.222, pinY - 0.023);
      outline.lineTo(-0.222, pinY - 0.023); outline.lineTo(-0.222, pinY + 0.023); outline.closePath();
      return addMesh(parent, new T.ExtrudeGeometry(outline, { depth: 0.032, bevelEnabled: false }), mats.steelHardware, {
        pos: [wire.x + 0.016, wire.y, wire.z], rot: [0, -Math.PI / 2, 0]
      });
    }
    for (const phase of anchors.phases) {
      const { top, wire } = phase;
      const tracked = phase === middle;
      const fittings = tracked ? carriedFittings : straight;
      const yoke = wire.clone().add(V(0, 0.45, 0));
      makeInsulatorString(fittings, ...top.toArray(), top.distanceTo(yoke), 13, 0, 0, { gradingRing: true, ringRadius: gradingRadius, trackClearance: tracked });
      livePart(yokePlate(fittings, wire, 0.45, 0.30), 'hardware', tracked);
      livePart(yokePlate(fittings, wire, 0.06, -0.10), 'hardware', tracked);
      const links = [wire.clone().add(V(0, 0.30, 0)), wire.clone().add(V(0, 0.06, 0))];
      for (const dy of [-halfBundle, halfBundle]) for (const dz of [-halfBundle, halfBundle]) {
        const shoe = wire.clone().add(V(0, dy, dz));
        links.push(shoe.clone().add(V(0, 0.10, 0)), shoe);
        const clamp = livePart(makeSuspensionClamp(fittings, shoe.toArray(), [0, Math.PI / 2, 0], { armorConductorRadius: conductorRadius / 0.40 }), 'hardware', tracked);
        clamp.scale.setScalar(0.40);
        const span = new T.Group();
        straight.add(span);
        if (tracked) middleWires.push({ span, shoe });
        for (const sign of [-1, 1]) livePart(cutWire(span, shoe, sign, conductorRadius, mats.aluminum, true, tracked), 'conductor', tracked);
        const damperX = dy > 0 ? 3 : 4.5;
        livePart(makeStockbridgeDamper(span, atWire(shoe, damperX).toArray(), [0, Math.PI / 2, 0]), 'hardware', tracked).scale.setScalar(0.36);
      }
      livePart(addStrutCylinders(fittings, links, 0.025, mats.steelHardware), 'hardware', tracked);
      const spacer = quadSpacer(atWire(wire, 12));
      if (tracked) middleSpacer = livePart(spacer, 'hardware', true);
    }
    const inspection = new T.Group();
    inspection.name = '中相塔窗横断面';
    root.add(inspection);
    const pivot = middle.top, restingCenter = middle.wire;
    const length = pivot.distanceTo(restingCenter);
    const xAxis = V(1, 0, 0);
    const spacerRest = middleSpacer.position.clone(), spacerOrientation = middleSpacer.quaternion.clone();
    const posePoint = (p, rotation) => p.clone().sub(pivot).applyAxisAngle(xAxis, rotation).add(pivot);
    function diagramLine(color, dashed, count) {
      const style = { color, depthTest: false, depthWrite: false };
      const material = dashed ? new T.LineDashedMaterial({ ...style, dashSize: 0.16, gapSize: 0.1 }) : new T.LineBasicMaterial(style);
      const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(new Float32Array(3 * count), 3));
      const line = new T.Line(geometry, material);
      line.renderOrder = 20; line.frustumCulled = false; inspection.add(line);
      return points => {
        points.forEach((p, i) => geometry.attributes.position.setXYZ(i, p.x, p.y, p.z));
        geometry.attributes.position.needsUpdate = true;
        if (dashed) line.computeLineDistances();
      };
    }
    const diagramMat = color => new T.MeshBasicMaterial({ color, depthTest: false, depthWrite: false });
    function sectionDot(radius, color) {
      const dot = new T.Mesh(new T.CircleGeometry(radius, 18), diagramMat(color));
      dot.rotation.y = Math.PI / 2; dot.renderOrder = 22; inspection.add(dot);
      return dot;
    }
    const neutralAxis = diagramLine(0x56756e, true, 2);
    const swingArc = diagramLine(0x267263, true, 33);
    const clearanceMeasure = diagramLine(0x205d78, false, 2);
    const circleRadius = diagramLine(0xb65529, false, 2);
    neutralAxis([pivot, restingCenter]);
    sectionDot(0.095, 0x203c39).position.copy(pivot);
    sectionDot(0.065, 0x507369).position.copy(restingCenter);
    const sourceMark = new T.LineSegments(new T.BufferGeometry().setFromPoints([
      V(0, -0.13, 0), V(0, -0.035, 0), V(0, 0.035, 0), V(0, 0.13, 0),
      V(0, 0, -0.13), V(0, 0, -0.035), V(0, 0, 0.035), V(0, 0, 0.13)
    ]), new T.LineBasicMaterial({ color: 0xa64118, depthTest: false, depthWrite: false }));
    sourceMark.renderOrder = 23; inspection.add(sourceMark);
    const conductorSections = middleWires.map(() => sectionDot(conductorRadius, 0x334b4d));
    const steelMark = sectionDot(0.075, 0x205d78);
    const clearanceRing = new T.Mesh(new T.TorusGeometry(1, 0.014, 6, 96), diagramMat(0xc25b2a));
    clearanceRing.rotation.y = Math.PI / 2; clearanceRing.renderOrder = 21; inspection.add(clearanceRing);
    tag('clearance-circle', restingCenter, pivot, restingCenter);
    let nearestSteel, lastPoseKey;
    function showClearance(enabled, key, side) {
      inspection.visible = enabled;
      const condition = window.TOWER_CLEARANCE_CASES[key] || window.TOWER_CLEARANCE_CASES.power;
      const angleDeg = enabled ? condition.angle * side : 0;
      const poseKey = enabled ? angleDeg + '/' + condition.radius : 'rest';
      if (lastPoseKey === poseKey) return;
      lastPoseKey = poseKey;
      const rotation = -angleDeg * Math.PI / 180;
      carrier.rotation.x = rotation;
      middleWires.forEach(({ span, shoe }, i) => {
        const posed = posePoint(shoe, rotation);
        span.position.copy(posed).sub(shoe);
        conductorSections[i].position.copy(posed);
      });
      // In elevation, show the cross section at the clamp, omitting the sagging
      // span beyond it. The complete physical tube is retained for 3-D views.
      sectionWires.forEach(({ line, tube }) => {
        tube.geometry.setDrawRange(0, enabled ? 2 * 8 * 6 : Infinity);
        line.geometry.setDrawRange(0, enabled ? 2 : Infinity);
      });
      const center = posePoint(restingCenter, rotation);
      middleSpacer.position.copy(spacerRest).add(center).sub(restingCenter);
      middleSpacer.quaternion.setFromAxisAngle(xAxis, rotation).multiply(spacerOrientation);
      if (!enabled) return;

      if (!nearestSteel) nearestSteel = steelElevation(tower, pivot, 2 * (length + halfBundle + conductorRadius));
      // Compare both rows on the displaced side of the square bundle.
      const sign = side < 0 ? -1 : 1;
      const candidates = middleWires.filter(({ shoe }) => sign * (shoe.z - restingCenter.z) > 0).map(({ shoe, span }) => {
        const source = shoe.clone().add(span.position), steel = nearestSteel(source);
        return { source, steel, centerDistance: source.distanceTo(steel) };
      });
      const { source, steel, centerDistance } = candidates.sort((a, b) => a.centerDistance - b.centerDistance)[0];
      const steelGap = Math.max(0, centerDistance - conductorRadius);
      const surface = source.clone().lerp(steel, centerDistance ? Math.min(1, conductorRadius / centerDistance) : 0);
      const radius = condition.radius + conductorRadius;
      clearanceRing.scale.setScalar(radius);
      clearanceRing.position.copy(source);
      sourceMark.position.copy(source);
      steelMark.position.copy(steel);
      clearanceMeasure([surface, steel]);
      circleRadius([source, source.clone().add(V(0, -0.8 * radius, side * 0.6 * radius))]);
      swingArc(Array.from({ length: 33 }, (_, i) => posePoint(restingCenter, rotation * i / 32)));
      tag('clearance-circle', source, pivot, surface.clone().lerp(steel, 0.5));
      tags['clearance-circle'].reading = { angleDeg, requiredGap: condition.radius, steelGap, conductorRadius, centerDistance };
    }
    const loadPath = anchors.loadPath;
    const groundedLeg = loadPath[loadPath.length - 1];
    const groundElbow = groundedLeg.clone().add(V(0.82, -1.4, 0.82));
    const buriedEnd = groundElbow.clone().add(V(4.5, 0, 4.5));
    for (const foot of anchors.feet) {
      const sx = Math.sign(foot.x), sz = Math.sign(foot.z);
      const terminal = foot.clone().add(V(0, 0.24, 0));
      const outside = foot.clone().add(V(sx * 0.76, 0.14, sz * 0.76));
      const bend = foot.clone().add(V(sx * 0.82, -1.4, sz * 0.82));
      const tip = bend.clone().add(V(sx * 4.5, 0, sz * 4.5));
      addStrutCylinders(straight, [terminal, outside, outside, bend, bend, tip], 0.069, mats.steelHardware);
    }

    const straightSeat = near.wire.clone().add(V(0, halfBundle, halfBundle));
    const straightForce = [...alongWire(straightSeat, 14, 0), straightSeat.clone().add(V(0, 0.10, 0)), near.wire.clone().add(V(0, 0.45, 0)), ...loadPath];
    const straightCurrent = [...alongWire(straightSeat, -22, 0), ...alongWire(straightSeat, 0, 22)];
    const ring = near.wire.clone().add(V(0, 1.10, gradingRadius));
    const disk = near.top.clone().lerp(near.wire, 0.48);
    tag('overview-tower', loadPath[Math.floor(loadPath.length / 2)], near.top, groundedLeg.clone().lerp(loadPath[loadPath.length - 2], 0.6));
    tag('conductor', atWire(straightSeat, 7), atWire(near.wire, 7), atWire(straightSeat, -5));
    tag('suspension', disk, disk, near.top);
    tag('clamp-grading', ring, straightSeat, ring);
    const damper = atWire(straightSeat, 3).add(V(0, -0.55 * 0.36, 0));
    tag('damper', damper, damper, atWire(near.wire, 12));
    tag('foundation-ground', groundedLeg, groundedLeg, groundElbow.clone().lerp(buriedEnd, 0.55));

    // Illustrative 16-degree line turn, with the inner-angle side at -z.
    const vertical = V(0,1,0);
    function strainEnd(pin, sign) {
      const side = new T.Group();
      strain.add(side);
      side.position.copy(pin);
      side.rotation.y = sign*8*Math.PI/180;
      const end = makeStrainEnd(ctx, side, V(), sign, true);
      cutWire(side,end.seat,sign,0.016,mats.aluminum,true);
      for (const p of Object.values(end)) p.applyQuaternion(side.quaternion).add(pin);
      return end;
    }
    function strainWire(p, from, to, sign) {
      return alongWire(V(),from,to).map(v => v.applyAxisAngle(vertical,sign*8*Math.PI/180).add(p));
    }
    for (const [group, pins] of [[straight, anchors], [strain, deadEnd]]) {
      for (const peak of pins.shields) {
        for (const sign of [-1, 1]) {
          const arm = new T.Group();
          group.add(arm); arm.position.copy(peak);
          if (group === strain) arm.rotation.y = sign*8*Math.PI/180;
          cutWire(arm,V(),sign,0.085,mats.steelCore);
        }
      }
    }
    tag('shield', anchors.shields[1], anchors.shields[1], atWire(anchors.shields[1], 7));

    // The two outer ends and the V-string clamp constrain the lower bypass.
    // Rotate the sag component around each fixed chord to preserve its length.
    function jumperHalf(a, b, angle) {
      const axis = b.clone().sub(a).normalize();
      const sag = V(0,-1,0);
      sag.addScaledVector(axis, -sag.dot(axis)).normalize().applyAxisAngle(axis, angle);
      return Array.from({length:17}, (_, i) => {
        const u = i/16;
        return a.clone().lerp(b,u).addScaledVector(sag, 1.3*4*u*(1-u));
      });
    }
    let strainCurrent, strainForce, lowerJumper, poseLower, jumperRest;
    for (const [i, ph] of deadEnd.phases.entries()) {
      const back = strainEnd(ph.back.clone(),-1);
      const front = strainEnd(ph.front.clone(),1);
      let points;
      if (i !== 2) {
        const pins = i === 1 ? deadEnd.jumperTop : deadEnd.sideJumperTop;
        const raised = pins.map(top => {
          const p = top.clone().add(V(0, -3.1, 0));
          makeInsulatorString(strain, ...top.toArray(), 3.1, 11);
          makeSuspensionClamp(strain, p.toArray(), [0, Math.PI / 2, 0]).scale.setScalar(0.55);
          return p;
        });
        const approach = V(-0.65,0.5,0.55*(raised[0].z-back.jumper.z));
        points = [back.jumper, back.jumper.clone().add(approach), raised[0], raised[0].clone().lerp(raised[1], 0.5).add(V(0,-0.35,0)), raised[1], front.jumper.clone().add(V(-approach.x,approach.y,approach.z)), front.jumper];
        const jumper = new T.CatmullRomCurve3(points);
        const wire = addMesh(strain, new T.TubeGeometry(jumper, 64, 0.016, 10, false), mats.aluminum);
        wire.name = i === 1 ? '中相上跳线' : '内角侧上跳线';
        assets.addLine(strain,jumper.getPoints(64),0x5c7273);
      } else {
        const joint = V(0,27.5,8.9);
        for (const pin of deadEnd.vJumperTop) {
          const leg = makeInsulatorString(strain,...pin.toArray(),pin.distanceTo(joint),11);
          leg.quaternion.setFromUnitVectors(V(0,-1,0),joint.clone().sub(pin).normalize());
        }
        makeSuspensionClamp(strain,joint.toArray(),[0,Math.PI/2,0]).scale.setScalar(0.55);
        const tube = assets.createDynamicConductor(strain,32,0.016,mats.aluminum,{radialSegs:12});
        lowerJumper = tube.mesh;
        lowerJumper.name = '外角侧下跳线';
        const outline = assets.addLine(strain,Array.from({length:33},()=>V()),0x516d72);
        poseLower = angle => {
          const path = [...jumperHalf(back.jumper,joint,angle),...jumperHalf(joint,front.jumper,angle).slice(1)];
          tube.update(path);
          outline.geometry.setFromPoints(path);
          outline.geometry.computeBoundingSphere();
          return path;
        };
        points = poseLower(0);
        jumperRest = assets.addLine(strain,points,0x68857e,0.85,true);
        jumperRest.material.dashSize = 0.28;
        jumperRest.material.gapSize = 0.20;
        jumperRest.visible = false;
        strainCurrent = [...strainWire(back.seat,-15,0,-1),back.body,...points,front.body,...strainWire(front.seat,0,15,1)];
        strainForce = [...strainWire(front.seat,15,0,1),front.body,front.eye,...deadEnd.loadPath];
        tag('tension', front.pin.clone().lerp(front.eye, 0.6), front.pin.clone().lerp(front.eye, 0.5), joint);
      }
    }

    tags.tension.features.push(deadEnd.jumperTop[0].clone().add(V(0,-1.55,0)).toArray(),
      deadEnd.sideJumperTop[0].clone().add(V(0,-1.55,0)).toArray());
    const drum = new T.Group(), ruler = new T.Group();
    root.add(drum,ruler);
    const gapLine = assets.addLine(ruler,[V(),V()],0x145e87);
    gapLine.material.depthTest = false;
    gapLine.renderOrder = 20;
    const marks = [0xca5925,0x145e87].map(color => {
      const m = addMesh(ruler,new T.SphereGeometry(0.11,14,10),diagramMat(color));
      m.renderOrder = 21;
      return m;
    });
    const drumSets = [];
    const neutralDrum = assets.addLine(drum,[V(),V()],0x527b72,0.85,true);
    neutralDrum.material.dashSize = 0.18;
    neutralDrum.material.gapSize = 0.14;
    let drumTower, drumMeasure, jumperMeasure;
    function buildDrum() {
      drumTower = assets.makeDoubleCircuitTower(drum,0,0,()=>0,{noInsulators:true});
      const pins = getTowerAnchors(drumTower);
      for (const pin of pins.shields) for (const sign of [-1,1]) cutWire(drum,pin,sign,0.06,mats.steelCore);
      for (const phase of pins.phases) {
        const {group:pivotGroup,seats} = assets.makeDrumSuspension(drum,phase);
        const conductors = seats.map(p => {
          const wireGroup = new T.Group();
          drum.add(wireGroup);
          const rest = phase.top.clone().add(p);
          const spans = [-1,1].map(sign => cutWire(wireGroup,rest,sign,0.0169,mats.aluminum,true));
          return {wireGroup,rest,spans,p};
        });
        drumSets.push({pivotGroup,conductors});
      }
      drumMeasure = window.makeSteelRuler(drumTower);
    }
    const spatialResults = new Map();
    const freeArc = assets.addLine(ruler,Array.from({length:9},()=>V()),0xc56629);
    function showRuler(id, degrees, tier, localArc) {
      const isDrum = id === 'drum-gap';
      ruler.visible = isDrum || id === 'jumper-gap';
      drum.visible = isDrum;
      freeArc.visible = id === 'jumper-gap' && localArc;
      jumperRest.visible = id === 'jumper-gap' && degrees !== 0;
      if (!ruler.visible) { if (id === 'tension') poseLower(0); return; }
      const angle = degrees*Math.PI/180;
      let measure, live;
      if (isDrum) {
        if (!drumTower) buildDrum();
        for (const {pivotGroup,conductors} of drumSets) {
          pivotGroup.rotation.x = angle;
          for (const {wireGroup,rest,p} of conductors) {
            wireGroup.position.copy(p).applyQuaternion(pivotGroup.quaternion).add(pivotGroup.position).sub(rest);
          }
        }
        live = drumSets[3+tier].conductors.flatMap(c => c.spans);
        const selected = drumSets[3+tier];
        neutralDrum.visible = degrees !== 0;
        neutralDrum.geometry.setFromPoints([selected.pivotGroup.position,
          selected.conductors[0].rest.clone().lerp(selected.conductors[1].rest,0.5)]);
        neutralDrum.geometry.computeBoundingSphere();
        neutralDrum.computeLineDistances();
        measure = drumMeasure;
      } else {
        const path = poseLower(angle);
        freeArc.geometry.setFromPoints(path.slice(20,29));
        freeArc.geometry.computeBoundingSphere();
        jumperMeasure ||= window.makeSteelRuler(strainTower);
        measure = jumperMeasure;
        live = [lowerJumper];
      }
      const key = [id,degrees,isDrum ? tier : localArc].join('/');
      // Middle eight intervals of the front free arc, 12 quads per interval.
      const range = !isDrum && localArc ? [20*12*6,28*12*6] : undefined;
      if (!spatialResults.has(key)) spatialResults.set(key,measure(live,range));
      const {start,end,gap,member} = spatialResults.get(key);
      marks[0].position.copy(start); marks[1].position.copy(end);
      gapLine.geometry.setFromPoints([start,end]);
      gapLine.geometry.computeBoundingSphere();
      tag(id,start.clone().lerp(end,0.5),start,end);
      tags[id].reading = {gap,member,degrees,tier};
    }

    // Keep load and current markers on connected members, including sharp corners.
    function motion(points, mat) {
      const path = new T.CurvePath();
      points.slice(1).forEach((p, i) => {
        if (p.distanceToSquared(points[i]) > 1e-9) path.add(new T.LineCurve3(points[i], p));
      });
      const markers = new T.Group();
      root.add(markers);
      const bead = new T.SphereGeometry(0.21, 8, 6);
      for (let i = 0; i < 7; i++) addMesh(markers, bead, mat, { castShadow: false });
      return { markers, update(t) {
        if (markers.visible) markers.children.forEach((m, i) => m.position.copy(path.getPoint((t * 0.18 + i / 7) % 1)));
      } };
    }
    const straightPaths = [motion(straightForce, mats.accentOrange), motion(straightCurrent, mats.accentGreen)];
    const strainPaths = [motion(strainForce, mats.accentOrange), motion(strainCurrent, mats.accentGreen)];
    const controller = {
      anchorsFor(id) { return tags[id]; },
      isCrossSection() { return inspection.visible; },
      applyState(s = {}) {
        const useStrain = s.selectedId === 'tension' || s.selectedId === 'jumper-gap';
        const showSection = s.selectedId === 'clearance-circle';
        showClearance(showSection, s.clearanceCase, Math.sign(s.windSide ?? 1));
        showRuler(s.selectedId, s.spatialAngle ?? 20, s.drumTier ?? 0, s.jumperLocal ?? false);
        straight.visible = !useStrain && !drum.visible;
        strain.visible = useStrain;
        exposed.visible = s.selectedId === 'foundation-ground';
        land.visible = !exposed.visible;
        [straightPaths, strainPaths].forEach(([f, c], i) => {
          const visible = !showSection && !ruler.visible && i === Number(useStrain);
          f.markers.visible = visible && s.showForcePath !== false;
          c.markers.visible = visible && s.showCurrentPath !== false;
        });
      },
      update(t) { straightPaths.concat(strainPaths).forEach(p => p.update(t)); },
      dispose() { disposeGroup(root, scene); }
    };
    controller.applyState();
    return controller;
  };
  /* ==========================================================================
     CH02: DESIGN METEOROLOGICAL CONDITIONS (Cutaway Plinth + Dynamic 3D Cable)
     ========================================================================== */
  window._STAGE_BUILDERS.ch02 = function (ctx) {
    const { assets, scene, V } = ctx;
    const {
      mats, addMesh, addLine, makeDioramaPlinth, makeCatHeadTower, makePine, makeStone, disposeGroup
    } = assets;

    const root = new T.Group();
    scene.add(root);

    const hFn = (x, z) => 2.5 * Math.exp(-Math.pow((x + 30) / 40, 2)) * Math.exp(-Math.pow((z + 18) / 24, 2)) + 0.35 * Math.sin(x * 0.05);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 170, depth: 70, segX: 44, segZ: 20, baseY: -5.5, heightFn: hFn });
    makePine(root, -48, hFn(-48, -22), -22, 1.05);
    makePine(root, 48, hFn(48, 22), 22, 1.15);
    makeStone(root, 20, hFn(20, -18), -18, 2.4, 1.4, 1.9);

    const towers = [-65, 65].map(x => assets.getTowerAnchors(makeCatHeadTower(root, x, -10, hFn, { noInsulators: true })));
    const span = makeWeatherSpan(ctx, root, ...towers);
    const sunDisc = addMesh(root, new T.SphereGeometry(4.0, 16, 12), mats.accentOrange, { pos: [0, 44, -22] });

    const streaks = Array.from({ length: 8 }, (_, i) => {
      const l = addLine(root, [V(0, 0, 0), V(0, 0, 14)], 0x5c94a6, 0.72);
      l.userData.bx = -45 + i * 13;
      l.userData.by = 17 + (i % 3) * 4;
      return l;
    });

    let previousPose = null;
    let weather = 'hot';
    return {
      applyState(s) { weather = (s && s.weather) || 'hot'; },
      update(t) {
        const isWind = weather === 'wind' || weather === 'windHeight';
        const isIce = weather === 'ice' || weather === 'iceHeavy';
        const sagAmt = weather === 'cold' ? 3.4 : weather === 'hot' ? 8.8 : weather === 'iceHeavy' ? 10.2 : isIce ? 8.2 : 5.8;
        const swingZ = isWind ? 5.2 + 0.8 * Math.sin(t * 2.5) : 0;

        sunDisc.visible = weather === 'hot';
        streaks.forEach((st, idx) => {
          st.visible = isWind;
          const speed = weather === 'windHeight' ? 24 : 18;
          st.position.set(st.userData.bx, st.userData.by + (weather === 'windHeight' ? 5 : 0), ((t * speed + idx * 7) % 36) - 22);
        });

        if (isWind || previousPose !== weather) {
          const tilt = isWind ? -0.52 - 0.05 * Math.sin(t * 2.5) : 0;
          span.update(sagAmt, swingZ, tilt, isIce ? (weather === 'iceHeavy' ? 0.53 : 0.38) : 0);
          previousPose = weather;
        }
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  /* ==========================================================================
     CH03: 48/7 ACSR specimen and load vectors
     ========================================================================== */
  window._STAGE_BUILDERS.ch03 = function (ctx) {
    const { assets, scene, V } = ctx;
    const { addLine, makeHelicalACSR, addVectorArrow, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);

    const { iceCollar } = makeHelicalACSR(root);

    const tensionGroup = new T.Group();
    addVectorArrow(tensionGroup, V(-12.5, 10, 0), V(-18.5, 10, 0), 0xe8692b, 0.26);
    addVectorArrow(tensionGroup, V(14.5, 10, 0), V(20.5, 10, 0), 0xe8692b, 0.26);
    root.add(tensionGroup);

    const loadGroup = new T.Group();
    addVectorArrow(loadGroup, V(-4, 7.8, 0), V(-4, 4.4, 0), 0xe8692b, 0.24);
    addVectorArrow(loadGroup, V(-4, 4.4, 0), V(-4, 1.6, 0), 0x6296a6, 0.24);
    const windVec = addVectorArrow(loadGroup, V(-4, 7.8, 0), V(-4, 7.8, 5.6), 0x3b7a8c, 0.24);
    const resVec = addVectorArrow(loadGroup, V(-4, 7.8, 0), V(-4, 1.6, 5.6), 0x215d3f, 0.28);
    const guides = addLine(loadGroup, [V(-4, 1.6, 0), V(-4, 1.6, 5.6), V(-4, 7.8, 5.6)], 0x2c4a37, 0.72, true);
    root.add(loadGroup);

    return {
      applyState(s) {
        const focus = (s && s.focus) || 'structure';
        tensionGroup.visible = focus === 'tension' || focus === 'limits';
        loadGroup.visible = focus === 'vertical' || focus === 'resultant';
        iceCollar.visible = focus === 'vertical' || focus === 'resultant';
        windVec.visible = focus === 'resultant';
        resVec.visible = focus === 'resultant';
        guides.visible = resVec.visible;
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  /* ==========================================================================
     CH04: VALLEY SAG & CLEARANCE LAB (Exact SAG_MODEL + Cutaway Plinth)
     ========================================================================== */
  window._STAGE_BUILDERS.ch04 = function (ctx, camera) {
    const { assets, scene, V, clamp } = ctx;
    const {
      mats, addLine, makeDioramaPlinth, makePine, makeStone, makeCatHeadTower, getTowerAnchors, disposeGroup
    } = assets;
    const model = window.SAG_MODEL;
    const root = new T.Group();
    scene.add(root);

    let terrainKey = null;
    let unequalFlag = null;
    let landGroup = null;
    let towerGroups = [];
    let wireGroup = null;
    let phaseSpans = [], stillAir = null;
    let state = { x: 100, terrain: 'ridge', showDatum: true, showRulers: true, unequal: false };

    const gaussian = (v, c, ext) => Math.exp(-Math.pow((v - c) / ext, 2));
    function surface(x, z, key) {
      const base = model.ground(clamp(x, 0, 200), key);
      if (key === 'flat') return base;
      const north = clamp(-z / 40, 0, 1);
      // Keep the measured strip flat transverse to the profile so a displaced
      // wire and its vertical projection share the same surveyed ground height.
      const south = clamp((z - 5) / 29, 0, 1);
      const ridgeCrest = -40 - 9 * Math.sin(x * 0.021);
      return (
        base +
        north * north * (2 + 18 * gaussian(x, 26, 48) * gaussian(z, ridgeCrest, 23) + 11 * gaussian(x, 169, 46) * gaussian(z, -43, 22)) +
        south * south * (1 + 7 * gaussian(x, 161, 40) * gaussian(z, 33, 26))
      );
    }

    function rebuildTerrain(key, unequal) {
      if (landGroup) disposeGroup(landGroup, scene);
      towerGroups.forEach(g => disposeGroup(g, scene));
      towerGroups = [];
      if (wireGroup) disposeGroup(wireGroup, scene);
      terrainKey = key;
      unequalFlag = unequal;

      const g = new T.Group();
      makeDioramaPlinth(g, {
        // Every survey station falls on an integer metre. Include those stations
        // in the mesh so the ruler meets the ridge crest and each slope break.
        cx: 100, cz: 0, width: 280, depth: 140, segX: 280, segZ: 28, baseY: -9.5,
        heightFn: (x, z) => surface(x, z, key)
      });

      [[16, -34, 1.0], [28, -42, 1.2], [44, -30, 0.95], [152, -40, 1.15], [166, -33, 0.9], [92, 27, 0.85], [140, 38, 0.95]].forEach(
        ([tx, tz, sc]) => makePine(g, tx, surface(tx, tz, key), tz, sc)
      );
      [[39, 11, 2.0, 1.2, 1.6], [116, 23, 2.3, 1.5, 1.9], [154, -22, 1.9, 1.2, 1.5]].forEach(
        ([sx, sz, a, b, c]) => makeStone(g, sx, surface(sx, sz, key), sz, a, b, c)
      );

      scene.add(g);
      landGroup = g;

      towerGroups = [
        makeCatHeadTower(scene, 0, -9.7, (x, z) => surface(x, z, key)),
        makeCatHeadTower(scene, 200, -9.7, (x, z) => surface(x, z, key), { yLift: unequal ? 10 : 0 })
      ];

      wireGroup = new T.Group();
      scene.add(wireGroup);
      const [a, b] = towerGroups.map(getTowerAnchors);
      phaseSpans = a.phases.map(({ wire }, i) => ({
        a: wire, b: b.phases[i].wire, span: makeSpan(ctx, wireGroup, i === 2 ? 0.23 : 0.13, i === 2 ? mats.accentGreen : mats.aluminum, 50)
      }));
      a.shields.forEach((p, i) => shieldSpan(ctx, wireGroup, p, b.shields[i], model.sag(model.L / 2) * 0.72));
      stillAir = addLine(wireGroup, Array.from({ length: 51 }, (_, i) => V(i * 4, model.wire(i * 4, unequal), 0)), 0x59615a, 0.8, true);
    }

    const datumLine = addLine(root, [V(0, 30, 0), V(200, 30, 0)], 0xe8692b, 0.85, true);
    const windOffset = addLine(root, [V(0, 0, 0), V(0, 0, 1)], 0xe8692b, 0.8, true);

    const meterGroup = new T.Group();
    root.add(meterGroup);
    const flatMat = c => new T.MeshBasicMaterial({ color: c, transparent: true, depthTest: false, depthWrite: false });
    const unitTube = new T.CylinderGeometry(0.42, 0.42, 1, 10);
    const ruleSag = new T.Mesh(unitTube, flatMat(0xe8692b));
    const ruleClear = new T.Mesh(unitTube, flatMat(0x215d3f));
    const caps = [0xe8692b, 0x215d3f, 0x215d3f].map(c => {
      const m = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 3.0, 8), flatMat(c));
      m.rotation.z = Math.PI / 2;
      return m;
    });
    meterGroup.add(ruleSag, ruleClear, ...caps);

    const handleSurf = document.createElement('canvas');
    handleSurf.width = handleSurf.height = 80;
    const hCtx = handleSurf.getContext('2d');
    hCtx.beginPath(); hCtx.arc(40, 40, 30, 0, Math.PI * 2); hCtx.fillStyle = '#fffaf0'; hCtx.fill();
    hCtx.lineWidth = 8; hCtx.strokeStyle = '#e8692b'; hCtx.stroke();
    hCtx.beginPath(); hCtx.arc(40, 40, 11, 0, Math.PI * 2); hCtx.fillStyle = '#2c4a37'; hCtx.fill();
    const handleTex = new T.CanvasTexture(handleSurf); handleTex.colorSpace = T.SRGBColorSpace;
    const dotSprite = new T.Sprite(new T.SpriteMaterial({ map: handleTex, transparent: true, depthTest: false, depthWrite: false }));
    dotSprite.scale.set(5.2, 5.2, 1); dotSprite.renderOrder = 6;
    meterGroup.add(dotSprite);
    [ruleSag, ruleClear, ...caps].forEach(o => (o.renderOrder = 5));

    function makeBadgeSprite(fg) {
      const surf = document.createElement('canvas'); surf.width = 256; surf.height = 96;
      const ctx2 = surf.getContext('2d');
      const tex = new T.CanvasTexture(surf); tex.colorSpace = T.SRGBColorSpace;
      const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
      sp.scale.set(17.5, 6.6, 1); sp.renderOrder = 7;
      meterGroup.add(sp);
      let prev = '';
      return {
        sp,
        write(txt) {
          if (txt === prev) return;
          prev = txt;
          ctx2.clearRect(0, 0, 256, 96);
          ctx2.fillStyle = 'rgba(247, 241, 227, 0.96)';
          ctx2.strokeStyle = fg; ctx2.lineWidth = 5;
          ctx2.beginPath(); ctx2.roundRect(8, 16, 240, 64, 12); ctx2.fill(); ctx2.stroke();
          ctx2.fillStyle = fg; ctx2.textAlign = 'center'; ctx2.textBaseline = 'middle';
          ctx2.font = 'bold 42px ui-monospace, Consolas, monospace';
          ctx2.fillText(txt, 128, 49);
          tex.needsUpdate = true;
        }
      };
    }
    const sagTag = makeBadgeSprite('#e8692b');
    const clearTag = makeBadgeSprite('#215d3f');

    function updateMeters() {
      const x = clamp(state.x, 0, 200);
      const y = model.wire(x, state.unequal);
      const f = model.sag(x);
      const g = model.ground(x, state.terrain);
      const clearance = y - g;

      datumLine.geometry.setFromPoints([V(0, model.chord(0, state.unequal), 0), V(model.L, model.chord(model.L, state.unequal), 0)]);
      datumLine.computeLineDistances();
      datumLine.visible = state.showDatum !== false;
      windOffset.visible = Boolean(state.blowout && datumLine.visible && state.showRulers !== false);
      if (windOffset.visible) {
        windOffset.geometry.setFromPoints([V(x, y + f, 0), V(x, y + f, f)]);
        windOffset.geometry.computeBoundingSphere();
        windOffset.computeLineDistances();
      }

      const showRulers = state.showRulers !== false;
      ruleSag.visible = showRulers && state.showDatum !== false;
      ruleClear.visible = showRulers;
      caps[0].visible = ruleSag.visible;
      caps[1].visible = showRulers;
      caps[2].visible = showRulers;
      sagTag.sp.visible = ruleSag.visible;
      clearTag.sp.visible = showRulers;

      meterGroup.position.set(x, 0, state.blowout ? f : 0);
      ruleSag.position.y = y + f / 2; ruleSag.scale.y = Math.max(f, 0.01);
      ruleClear.position.y = (y + g) / 2; ruleClear.scale.y = Math.max(clearance, 0.01);
      caps[0].position.y = y + f; caps[1].position.y = y; caps[2].position.y = g;
      dotSprite.position.y = y;
      sagTag.sp.position.set(x > 165 ? -11 : 11, y + f + 3.4, 0);
      clearTag.sp.position.set(x > 165 ? -12 : 12, (y + g) / 2, 0);
      sagTag.write(f.toFixed(1) + ' m');
      clearTag.write(clearance.toFixed(1) + ' m');
    }

    return {
      applyState(next) {
        const beforeWind = state.blowout;
        Object.assign(state, next || {});
        const rebuild = terrainKey !== state.terrain || unequalFlag !== Boolean(state.unequal);
        if (rebuild) {
          rebuildTerrain(state.terrain || 'ridge', Boolean(state.unequal));
        }
        if (rebuild || beforeWind !== state.blowout) {
          const sag = model.sag(model.L / 2);
          phaseSpans.forEach(({ a, b, span }) => span.update(a, b, sag, state.blowout ? sag : 0));
          stillAir.visible = Boolean(state.blowout);
        }
        updateMeters();
      },
      hitHandle(clientX, clientY, rect) {
        const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
        const p = V(state.x, model.wire(state.x, state.unequal), state.blowout ? model.sag(state.x) : 0).project(camera);
        return Math.hypot(((p.x - ndcX) * rect.width) / 2, ((p.y - ndcY) * rect.height) / 2) < 28;
      },
      pickFromPointer(clientX, clientY, rect) {
        const targetX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const projectionX = x => V(x, model.wire(x, state.unequal), state.blowout ? model.sag(x) : 0).project(camera).x;
        let lo = 0, hi = 200;
        const increasing = projectionX(hi) > projectionX(lo);
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2;
          if ((projectionX(mid) < targetX) === increasing) lo = mid;
          else hi = mid;
        }
        return clamp(Math.round((lo + hi) / 2), 0, 200);
      },
      dispose() {
        if (landGroup) disposeGroup(landGroup, scene);
        towerGroups.forEach(g => disposeGroup(g, scene));
        if (wireGroup) disposeGroup(wireGroup, scene);
        disposeGroup(root, scene);
      }
    };
  };

  /* ==========================================================================
     CH05: STATE EQUATION SPAN & HORIZONTAL / VERTICAL SPAN BRACKETS
     ========================================================================== */
  window._STAGE_BUILDERS.ch05 = function (ctx) {
    const { assets, scene, V } = ctx;
    const { mats, addLine, makeDioramaPlinth, makeCatHeadTower, makePine, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);

    makeDioramaPlinth(root, { cx: -18, cz: 0, width: 245, depth: 70, segX: 46, segZ: 20, baseY: -5.5 });
    makePine(root, -52, 0, -24, 1.0);
    makePine(root, 48, 0, 24, 1.1);
    const halfSpan = window.STATE_SOLVER.l / 2;
    const towers = [-halfSpan - 45, -halfSpan, halfSpan].map((x, i) => assets.getTowerAnchors(makeCatHeadTower(root, x, -9.7, () => 0, {
      noInsulators: true, yLift: i === 0 ? 0.4 : 0
    })));
    const span = makeWeatherSpan(ctx, root, towers[1], towers[2]);
    const left = towers[0].phases.map(phase => makeHangingSet(ctx, root, phase));
    const shortSpans = left.map(() => makeSpan(ctx, root, 0.13, mats.aluminum));
    towers[0].shields.forEach((p, i) => shieldSpan(ctx, root, p, towers[1].shields[i], 0.5));
    const bracket = addLine(root, Array.from({ length: 4 }, () => V(0, 0, 0)), 0xe8692b);
    const elevation = 31.2;
    return {
      applyState(s = {}) {
        const solver = window.STATE_SOLVER;
        const result = solver.solve(s.weather || 'avg');
        // The solver reports sag in the resultant-load plane. The bare windy
        // case supplies both its resultant and its vertical specific load.
        const windy = s.weather === 'wind';
        const sag = result.verticalSag;
        const drift = result.transverseSag;
        // A suspension set has its own force balance, including hardware weight,
        // wind on the string, and the adjacent wind and weight spans. These inputs
        // are outside the state equation; 30 degrees is the illustrated position.
        const stringAngle = windy ? -Math.PI / 6 : 0;
        span.update(sag, drift, stringAngle, result.iceMm ? 0.43 : 0);
        const ratio = Math.pow(45 / solver.l, 2);
        left.forEach((set, i) => {
          set.pose(stringAngle, 0);
          shortSpans[i].update(set.seat, span.sets[i].a.seat, sag * ratio, drift * ratio);
        });
        const mode = s.showSpanBracket;
        bracket.visible = mode === 'lh' || mode === 'lv';
        if (bracket.visible) {
          const a = left[2].seat, b = span.sets[2].a.seat, c = span.sets[2].b.seat;
          const low = (first, last, f) => first.x + (last.x - first.x) * (0.5 - (last.y - first.y) / (8 * f));
          const x0 = mode === 'lh' ? (a.x + b.x) / 2 : low(a, b, sag * ratio);
          const x1 = mode === 'lh' ? (b.x + c.x) / 2 : low(b, c, sag);
          bracket.material.color.setHex(mode === 'lh' ? 0xe8692b : 0x215d3f);
          bracket.geometry.setFromPoints([V(x0, elevation - 1, b.z), V(x0, elevation, b.z), V(x1, elevation, b.z), V(x1, elevation - 1, b.z)]);
          bracket.geometry.computeBoundingSphere();
        }
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  /* ==========================================================================
     CH06: CONTINUOUS SPANS, SHEAVES, OVERPULL & REBUILD
     ========================================================================== */
  window._STAGE_BUILDERS.ch06 = function (ctx) {
    const { assets, scene, V } = ctx;
    const { mats, makeDioramaPlinth, makeCatHeadTower, makeStringingSheave, makePine, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);

    const hFn = x => 1.5 * Math.sin(x * 0.035);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 240, depth: 76, segX: 48, segZ: 20, baseY: -5.5, heightFn: hFn });
    makePine(root, -72, hFn(-72), -24, 1.0);
    makePine(root, 60, hFn(60), 22, 1.1);

    const towers = [-100, -42, 20, 100].map((x, i) => (
      i === 0 || i === 3 ? assets.makeStrainTower(root, x, -9.7, hFn)
        : makeCatHeadTower(root, x, -9.7, hFn, { noInsulators: true })
    ));
    const pins = towers.map(assets.getTowerAnchors);
    const [a, b, c, d] = pins;
    let raisedTower = null;
    let raisedPins = null;
    const shields = [];
    const phases = a.phases.map((ph, i) => {
      const endA = makeStrainEnd(ctx, root, ph.front, 1);
      const fittingsD = new T.Group();
      root.add(fittingsD);
      const endD = makeStrainEnd(ctx, fittingsD, d.phases[i].back, -1);
      const middle = [b, c].map(tower => {
        const set = makeHangingSet(ctx, root, tower.phases[i]);
        const wheel = makeStringingSheave(set.group, [0, -set.length - 1.4, 0]);
        return { set, wheel };
      });
      return { endA, endD, fittingsD, middle, spans: Array.from({ length: 3 }, () => makeSpan(ctx, root, i === 2 ? 0.19 : 0.13, mats.aluminum)) };
    });
    // The ruling-span example uses a common w/(8H) for the phase conductors.
    // Measure between actual conductor seats, including the setback at each dead end.
    const phaseSag = (from, to) => 0.001 * (to.x - from.x) ** 2;
    for (let j = 0; j < 3; j++) {
      pins[j].shields.forEach((p, i) => {
        const next = pins[j + 1].shields[i];
        shields.push({ j, i, span: shieldSpan(ctx, root, p, next, phaseSag(p, next) * 0.7) });
      });
    }
    const fixedPin = phases[2].endD.pin;
    const gap = -1.5;
    const overpull = assets.addVectorArrow(root, fixedPin.clone().add(V(gap, 0.55, 0)), fixedPin.clone().add(V(0, 0.55, 0)), 0xe8692b, 0.14);

    return {
      applyState(s = {}) {
        const mode = s.mode || 'rep';
        const rebuilt = mode === 'rebuild';
        if (rebuilt && !raisedTower) {
          raisedTower = makeCatHeadTower(root, 20, -9.7, hFn, { noInsulators: true, yLift: 5 });
          raisedPins = assets.getTowerAnchors(raisedTower);
        }
        towers[2].visible = !rebuilt;
        if (raisedTower) raisedTower.visible = rebuilt;
        const currentPins = [a, b, rebuilt ? raisedPins : c, d];
        phases.forEach(({ endA, endD, fittingsD, middle, spans }, phaseIndex) => {
          const measuring = phaseIndex === 2;
          const useWheel = measuring && mode === 'sheaves';
          const seats = [endA.seat];
          middle.forEach(({ set, wheel }, j) => {
            wheel.visible = useWheel;
            set.clamp.visible = !useWheel;
            const swing = measuring && mode === 'exactSwing' ? (j === 0 ? 0.24 : -0.18) : 0;
            set.group.position.copy(currentPins[j + 1].phases[phaseIndex].top);
            set.pose(0, swing, useWheel ? 0.42 : 0);
            seats.push(set.seat);
          });
          fittingsD.position.x = measuring && mode === 'overpull' ? gap : 0;
          seats.push(endD.seat.clone().add(fittingsD.position));
          spans.forEach((span, j) => {
            span.mesh.material = measuring && mode === 'repHighlight' && j === 2 ? mats.accentOrange : mats.aluminum;
            span.update(seats[j], seats[j + 1], phaseSag(seats[j], seats[j + 1]));
          });
        });
        overpull.visible = mode === 'overpull';
        shields.forEach(({ j, i, span }) => {
          span.mesh.material = mode === 'groundWire' ? mats.accentOrange : mats.steelCore;
          const start = currentPins[j].shields[i], end = currentPins[j + 1].shields[i];
          span.update(start, end, phaseSag(start, end) * 0.7);
        });
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  /* ==========================================================================
     MAIN STAGE ENGINE WRAPPER (PBR + Studio Env + Soft PCF Shadows)
     ========================================================================== */
  window.createStageEngine = function createStageEngine(canvas, callbacks) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;

    const assets = window.createStageAssets(T, renderer);
    const scene = new T.Scene();
    scene.environment = assets.envMap;

    const camera = new T.PerspectiveCamera(36, 1, 0.5, 1600);
    // A true elevation through the tower head. Limit the longitudinal view
    // depth so the out-of-plane span cannot obscure its cross-section.
    const sectionCamera = new T.OrthographicCamera(-1, 1, 1, -1, 97.5, 102.5);
    scene.add(new T.HemisphereLight(0xfff9e6, 0xb8af93, 0.72));

    const sun = new T.DirectionalLight(0xfff7e2, 1.55);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -145;
    sun.shadow.camera.right = 145;
    sun.shadow.camera.top = 145;
    sun.shadow.camera.bottom = -145;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 480;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    sun.position.set(110, 210, 140);
    scene.add(sun, sun.target);

    const rim = new T.DirectionalLight(0xd9e8df, 0.55);
    rim.position.set(-140, 80, -120);
    scene.add(rim);

    const { V, clamp } = assets;
    const lerp = (a, b, t) => a + (b - a) * t;
    const ctx = { T, assets, scene, V, clamp, lerp };
    const DEG = Math.PI / 180;
    let width = 1, height = 1, viewOffsetX = 0, viewOffsetY = 0;
    let activeController = null, activeLessonId = null, activeCallout = null, activeTags = [];
    let sectionPreset = null;
    const inSection = () => Boolean(activeController?.isCrossSection?.());
    const viewCamera = () => inSection() ? sectionCamera : camera;

    const camCurrent = { az: 24, el: 22, dist: 160, target: V(0, 14, 0) };
    const camGoal = { az: 24, el: 22, dist: 160, target: V(0, 14, 0) };
    let defaultCameraPreset = { az: 24, el: 22, dist: 160, target: [0, 14, 0] };

    function applyCamera() {
      const az = camCurrent.az * DEG;
      const el = camCurrent.el * DEG;
      const cosEl = Math.cos(el);
      camera.position.set(
        camCurrent.target.x + camCurrent.dist * cosEl * Math.sin(az),
        camCurrent.target.y + camCurrent.dist * Math.sin(el),
        camCurrent.target.z + camCurrent.dist * cosEl * Math.cos(az)
      );
      camera.lookAt(camCurrent.target);
      camera.updateMatrixWorld();
      if (inSection()) {
        const halfHeight = Math.max(camCurrent.dist * Math.tan(18 * DEG), 6.5 / camera.aspect);
        sectionCamera.top = halfHeight; sectionCamera.bottom = -halfHeight;
        sectionCamera.right = halfHeight * camera.aspect; sectionCamera.left = -sectionCamera.right;
        sectionCamera.position.copy(camCurrent.target);
        sectionCamera.position.x += 100;
        sectionCamera.lookAt(camCurrent.target);
        sectionCamera.updateMatrixWorld();
        sectionCamera.updateProjectionMatrix();
      }
    }

    function setCameraGoal(preset, immediate = false) {
      if (!preset) return;
      if (inSection()) { sectionPreset = preset; immediate = true; }
      camGoal.az = preset.az !== undefined ? preset.az : camGoal.az;
      camGoal.el = inSection() ? 0 : clamp(preset.el !== undefined ? preset.el : camGoal.el, 8, 76);
      camGoal.dist = clamp(preset.dist !== undefined ? preset.dist : camGoal.dist, 14, 480);
      if (preset.target) camGoal.target.set(preset.target[0], preset.target[1], preset.target[2]);
      if (immediate) {
        camCurrent.az = camGoal.az; camCurrent.el = camGoal.el; camCurrent.dist = camGoal.dist;
        camCurrent.target.copy(camGoal.target);
        applyCamera();
      }
    }

    function updateCameraProjection() {
      if (width < 2 || height < 2) return;
      camera.aspect = width / height;
      for (const view of [camera, sectionCamera]) {
        if (viewOffsetX !== 0 || viewOffsetY !== 0) view.setViewOffset(width, height, viewOffsetX, viewOffsetY, width, height);
        else view.clearViewOffset();
      }
      camera.updateProjectionMatrix();
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      width = rect.width; height = rect.height;
      renderer.setSize(width, height, false);
      updateCameraProjection();
    }

    let pointerId = null, pointerMode = null, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || pointerId !== null || inSection()) return;
      const rect = canvas.getBoundingClientRect();
      if (activeLessonId === 'ch04' && activeController && activeController.hitHandle(e.clientX, e.clientY, rect)) {
        pointerMode = 'handle'; pointerId = e.pointerId; canvas.setPointerCapture(pointerId);
        callbacks.onSagPick && callbacks.onSagPick(activeController.pickFromPointer(e.clientX, e.clientY, rect));
        return;
      }
      pointerMode = 'orbit'; pointerId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
      canvas.setPointerCapture(pointerId);
    });

    canvas.addEventListener('pointermove', e => {
      const rect = canvas.getBoundingClientRect();
      if (pointerId === null && activeLessonId === 'ch04' && activeController) {
        canvas.parentElement && canvas.parentElement.classList.toggle('is-handle-hover', activeController.hitHandle(e.clientX, e.clientY, rect));
      }
      if (e.pointerId !== pointerId) return;
      if (pointerMode === 'handle' && activeController) {
        callbacks.onSagPick && callbacks.onSagPick(activeController.pickFromPointer(e.clientX, e.clientY, rect));
      } else if (pointerMode === 'orbit') {
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        camGoal.az -= dx * 0.35;
        camGoal.el = clamp(camGoal.el + dy * 0.25, 8, 76);
      }
    });

    function endPointer(e) { if (e.pointerId === pointerId) { pointerId = null; pointerMode = null; } }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('lostpointercapture', endPointer);

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      camGoal.dist = clamp(camGoal.dist * (e.deltaY > 0 ? 1.08 : 0.92), 14, 480);
    }, { passive: false });

    function projectPoint(anchor) {
      const v = V(anchor[0], anchor[1], anchor[2]).project(viewCamera());
      if (v.z > 1 || v.z < -1) return null;
      return { x: (v.x + 1) * 0.5 * width, y: (1 - v.y) * 0.5 * height };
    }

    let lastTime = performance.now(), elapsed = 0, lastHeading = null, rafId = 0;
    function tick(now) {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now; elapsed += dt;

      const k = 1 - Math.exp(-dt * 8);
      camCurrent.az = lerp(camCurrent.az, camGoal.az, k);
      camCurrent.el = lerp(camCurrent.el, camGoal.el, k);
      camCurrent.dist = lerp(camCurrent.dist, camGoal.dist, k);
      camCurrent.target.lerp(camGoal.target, k);
      applyCamera();

      if (Math.round(camCurrent.az) !== lastHeading) {
        lastHeading = Math.round(camCurrent.az);
        callbacks.onHeadingChange && callbacks.onHeadingChange(camCurrent.az);
      }
      if (activeController && activeController.update) activeController.update(elapsed, dt);
      if (width > 1 && height > 1) renderer.render(scene, viewCamera());

      if (callbacks.onProject) {
        callbacks.onProject({
          callout: activeCallout && activeCallout.anchor ? { label: activeCallout.label, pt: projectPoint(activeCallout.anchor) } : null,
          tags: activeTags.map(t => ({ id: t.id, name: t.name, pt: projectPoint(t.anchor) })),
          width, height
        });
      }
    }

    resize();
    rafId = requestAnimationFrame(tick);

    return {
      loadLesson(lessonId, defaultCam) {
        if (activeController) activeController.dispose();
        activeLessonId = lessonId;
        defaultCameraPreset = defaultCam || { az: 28, el: 20, dist: 160, target: [0, 15, 0] };
        if (lessonId === 'ch04') {
          sun.position.set(190, 220, 130);
          sun.target.position.set(100, 0, 0);
        } else {
          sun.position.set(110, 210, 140);
          sun.target.position.set(0, 0, 0);
        }
        sun.target.updateMatrixWorld();

        const builder = window._STAGE_BUILDERS[lessonId] || window._STAGE_BUILDERS.ch01;
        activeController = builder(ctx, camera);
        setCameraGoal(defaultCameraPreset, true);
      },
      applyState(state) { activeController && activeController.applyState && activeController.applyState(state); },
      anchorsFor(id) { return activeController && activeController.anchorsFor ? activeController.anchorsFor(id) : null; },
      setCamera(preset, immediate) { setCameraGoal(preset, immediate); },
      rotateStep(deltaDeg) { if (!inSection()) camGoal.az += deltaDeg; },
      resetCamera() { setCameraGoal(inSection() && sectionPreset ? sectionPreset : defaultCameraPreset, false); },
      setFramingOffset(ox, oy) { viewOffsetX = ox; viewOffsetY = oy; updateCameraProjection(); },
      setCallout(c) { activeCallout = c || null; },
      setTags(t) { activeTags = t || []; },
      resize,
      destroy() { cancelAnimationFrame(rafId); if (activeController) activeController.dispose(); renderer.dispose(); }
    };
  };
})();
