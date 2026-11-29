/* Three.js teaching scenes for chapters 7–12. X follows the line, Z crosses it. */
(function () {
  'use strict';

  window._STAGE_BUILDERS = window._STAGE_BUILDERS || {};

  function spanPoint(point, a, b, sag, u) {
    point.lerpVectors(a, b, u);
    point.y -= 4 * sag * u * (1 - u);
    return point;
  }

  function addSpan(ctx, parent, a, b, sag, mat, radius = 0.19, segments = 30) {
    const points = Array.from({ length: segments + 1 }, (_, i) =>
      spanPoint(ctx.V(0, 0, 0), a, b, sag, i / segments));
    const tube = ctx.assets.createDynamicConductor(parent, segments, radius, mat, { radialSegs: 7 });
    tube.update(points);
    return { points, tube };
  }

  function addShieldSpans(ctx, parent, supports, sag = 2.5, skip) {
    supports.slice(1).forEach((next, bay) => {
      next.shields.forEach((to, side) => {
        if (!skip || !skip(bay, side)) {
          addSpan(ctx, parent, supports[bay].shields[side], to, sag, ctx.assets.mats.steelCore, 0.12);
        }
      });
    });
  }

  // Keep the clamp with the lower fitting as the suspended string swings.
  function suspension(ctx, parent, phase, withClamp = true) {
    const { makeInsulatorString, makeSuspensionClamp } = ctx.assets;
    const length = phase.top.distanceTo(phase.wire);
    const group = makeInsulatorString(parent, ...phase.top.toArray(), length, 13);
    const localEnd = ctx.V(0, -length, 0);
    if (withClamp) makeSuspensionClamp(group, localEnd.toArray(), [0, Math.PI / 2, 0]).scale.setScalar(0.7);
    return {
      group, localEnd,
      end(out) { return out.copy(localEnd).applyQuaternion(group.quaternion).add(phase.top); }
    };
  }

  window._STAGE_BUILDERS.ch07 = function (ctx) {
    const { assets, scene, V, T } = ctx;
    const { mats, addMesh, addLine, makeDioramaPlinth, makePine, makeStrainTower,
      getTowerAnchors, makeInsulatorString, makeTensionClamp, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 156, depth: 64, segX: 38, segZ: 18, baseY: -4.8 });
    makePine(root, -60, 0, -20, 0.95);
    makePine(root, 58, 0, 18, 1.0);

    const supports = [-48, 48].map(x => getTowerAnchors(makeStrainTower(root, x, -10, () => 0)));
    addShieldSpans(ctx, root, supports);
    // The eye of the anchor clamp lies on its local +Z axis, the conductor enters from -Z.
    function termination(top, sign) {
      const length = 5.2;
      const string = makeInsulatorString(root, ...top.toArray(), length, 13, 0, 0, { double: true });
      const clamp = makeTensionClamp(root, [0, 0, 0]);
      const direction = V(0, 0, 0);
      const eye = V(0, 0, 0);
      const conductor = V(0, 0, 0);
      return {
        top, eye, conductor,
        aim(slope) {
          direction.set(sign, -slope, 0).normalize();
          string.quaternion.setFromUnitVectors(V(0, -1, 0), direction);
          eye.copy(top).addScaledVector(direction, length);
          clamp.quaternion.setFromUnitVectors(V(0, 0, -1), direction);
          clamp.position.copy(eye).addScaledVector(direction, 1.24);
          conductor.copy(clamp.position).addScaledVector(direction, 0.72);
        }
      };
    }
    const circuits = supports[0].phases.map((phase, i) => ({
      left: termination(phase.front, 1),
      right: termination(supports[1].phases[i].back, -1),
      ...addSpan(ctx, root, phase.front, supports[1].phases[i].back, 5.2, mats.aluminum, 0.21, 36)
    }));
    const focus = circuits[2];
    const load = addMesh(root, new T.SphereGeometry(0.85, 14, 10), mats.accentOrange);
    const projH = addLine(root, [focus.left.top, focus.left.top], 0xe8692b);
    const projV = addLine(root, [focus.left.top, focus.left.top], 0x215d3f);

    return {
      applyState(s = {}) {
        const isLoaded = s.mode === 'pointLoad';
        circuits.forEach(bay => {
          const drop = isLoaded && bay === focus ? (s.pointDrop ?? 5.8) : 0;
          const sag = 4.8;
          // Match the clamp direction to the end tangent including the point-load term.
          let slope = 0.25;
          for (let i = 0; i < 4; i++) {
            bay.left.aim(slope);
            bay.right.aim(slope);
            slope = (4 * sag + 2 * drop) / (bay.right.conductor.x - bay.left.conductor.x);
          }
          bay.points.forEach((p, i) => {
            const u = i / (bay.points.length - 1);
            spanPoint(p, bay.left.conductor, bay.right.conductor, sag, u);
            p.y -= drop * (1 - Math.abs(2 * u - 1));
          });
          bay.tube.update(bay.points);
        });
        load.visible = isLoaded;
        load.position.copy(focus.points[(focus.points.length - 1) / 2]);
        load.position.y -= 0.75;
        const { top, eye } = focus.left;
        const elbow = V(eye.x, top.y, eye.z);
        projH.geometry.setFromPoints([top, elbow]);
        projV.geometry.setFromPoints([elbow, eye]);
        projH.visible = projV.visible = s.mode === 'projection';
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  window._STAGE_BUILDERS.ch08 = function (ctx) {
    const { assets, scene, V, T } = ctx;
    const { mats, addMesh, makeDioramaPlinth, makeCatHeadTower, getTowerAnchors,
      makeSuspensionClamp, makeBundleSpacer, makePine, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 224, depth: 72, segX: 46, segZ: 20, baseY: -5.5 });
    makePine(root, -72, 0, 22, 1.0);
    makePine(root, 68, 0, -22, 1.1);

    const supports = [-95, -35, 35, 95].map(x =>
      getTowerAnchors(makeCatHeadTower(root, x, -10, () => 0, { omitPhases: [2] })));
    supports.slice(1).forEach((next, bay) => {
      for (const i of [0, 1]) addSpan(ctx, root, supports[bay].phases[i].wire, next.phases[i].wire, 3.6, mats.aluminum);
    });
    addShieldSpans(ctx, root, supports, 2.3, (bay, side) => bay === 0 && side === 1);

    const halfSpacing = 0.58;
    const strings = supports.map(({ phases }) => {
      const item = suspension(ctx, root, phases[2], false);
      item.single = makeSuspensionClamp(item.group, item.localEnd.toArray(), [0, Math.PI / 2, 0]);
      item.single.scale.setScalar(0.7);
      item.bundle = new T.Group();
      item.group.add(item.bundle);
      const end = item.localEnd;
      addMesh(item.bundle, new T.BoxGeometry(0.24, 0.30, 2 * halfSpacing + 0.25), mats.steelHardware,
        { pos: [0, end.y, 0] });
      for (const sign of [-1, 1]) {
        makeSuspensionClamp(item.bundle, [0, end.y, sign * halfSpacing], [0, Math.PI / 2, 0]).scale.setScalar(0.7);
      }
      return item;
    });
    const ends = strings.map((_, i) => supports[i].phases[2].wire.clone());
    const tracks = ends.slice(1).map((p, i) => ({
      main: addSpan(ctx, root, ends[i], p, 3.6, mats.aluminum),
      second: addSpan(ctx, root, ends[i], p, 3.6, mats.aluminum),
      spacer: makeBundleSpacer(root, [0, 0, 0], [0, Math.PI / 2, 0], 2 * halfSpacing)
    }));
    const looseMain = addSpan(ctx, root, ends[0], ends[1], 0, mats.accentOrange);
    const shieldA = supports[0].shields[1], shieldB = supports[1].shields[1];
    const shield = addSpan(ctx, root, shieldA, shieldB, 2.3, mats.steelCore, 0.12);
    const looseShield = addSpan(ctx, root, shieldA, shieldB, 0, mats.accentOrange, 0.12);
    function brokenTail(track, attached, towards, dz) {
      const dx = towards.x - attached.x;
      track.points.forEach((p, i) => {
        const u = i / (track.points.length - 1);
        p.set(attached.x + dx * 0.31 * u, attached.y - 22 * u * u, attached.z + dz);
      });
      track.tube.update(track.points);
    }

    return {
      applyState(s = {}) {
        const bundle = s.mode === 'bundleBreak';
        const phaseBroken = bundle || s.mode === 'singleBreak';
        strings[1].group.rotation.z = bundle ? 0.34 : (phaseBroken ? 0.85 : 0);
        strings.forEach((string, i) => {
          string.end(ends[i]);
          string.single.visible = !bundle;
          string.bundle.visible = bundle;
        });
        tracks.forEach(({ main, second, spacer }, bay) => {
          const a = ends[bay], b = ends[bay + 1];
          const sag = bay === 1 && phaseBroken ? (bundle ? 4.5 : 6.0) : 3.6;
          const offset = bundle ? -halfSpacing : 0;
          if (bay === 0 && phaseBroken) {
            brokenTail(main, a, b, offset);
            brokenTail(looseMain, b, a, offset);
          } else {
            main.points.forEach((p, i) => { spanPoint(p, a, b, sag, i / 30); p.z += offset; });
            main.tube.update(main.points);
          }
          main.tube.mesh.material = bay === 0 && phaseBroken ? mats.accentOrange : mats.aluminum;
          second.tube.mesh.visible = bundle;
          spacer.visible = bundle && bay !== 0;
          if (bundle) {
            second.points.forEach((p, i) => { spanPoint(p, a, b, sag, i / 30); p.z += halfSpacing; });
            second.tube.update(second.points);
            spanPoint(spacer.position, a, b, sag, 0.5);
          }
        });
        looseMain.tube.mesh.visible = phaseBroken;
        const shieldBroken = s.mode === 'shieldBreak';
        looseShield.tube.mesh.visible = shieldBroken;
        if (shieldBroken) {
          brokenTail(shield, shieldA, shieldB, 0);
          brokenTail(looseShield, shieldB, shieldA, 0);
        } else {
          shield.points.forEach((p, i) => spanPoint(p, shieldA, shieldB, 2.3, i / 30));
          shield.tube.update(shield.points);
        }
        shield.tube.mesh.material = shieldBroken ? mats.accentOrange : mats.steelCore;
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  window._STAGE_BUILDERS.ch09 = function (ctx) {
    const { assets, scene, V, T } = ctx;
    const { mats, addLine, makeDioramaPlinth, makeCatHeadTower, getTowerAnchors,
      createDynamicConductor, makeStockbridgeDamper, makePine, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 176, depth: 72, segX: 44, segZ: 20, baseY: -5.5 });
    makePine(root, -52, 0, -24, 1);
    makePine(root, 48, 0, 24, 1.1);
    const supports = [-75, 75].map(x =>
      getTowerAnchors(makeCatHeadTower(root, x, -10, () => 0, { noInsulators: true })));
    const phases = supports[0].phases.map((phase, i) => {
      const other = supports[1].phases[i];
      return {
        a: suspension(ctx, root, phase), b: suspension(ctx, root, other),
        start: phase.wire.clone(), end: other.wire.clone(),
        ...addSpan(ctx, root, phase.wire, other.wire, 6.4, mats.aluminum, 0.21, 60)
      };
    });
    const shields = supports[0].shields.map((a, i) => ({
      a, b: supports[1].shields[i], ...addSpan(ctx, root, a, supports[1].shields[i], 3.1, mats.steelCore, 0.12)
    }));
    const ice = createDynamicConductor(root, 60, 0.43, mats.ice, { radialSegs: 10 });
    const damper = makeStockbridgeDamper(root, [0, 0, 0], [0, Math.PI / 2, 0]);
    const streaks = Array.from({ length: 7 }, (_, i) => {
      const line = addLine(root, [V(0, 0, 0), V(0, 0, 12)], 0x5c94a6, 0.68);
      line.position.set(-54 + i * 18, 18 + i % 3 * 4, 0);
      return line;
    });
    let mode = 'aeolian';
    let sheddingStart;
    return {
      applyState(s = {}) {
        mode = s.windMode || 'aeolian';
        if (mode === 'shedding') sheddingStart = undefined;
      },
      update(t) {
        if (mode === 'shedding' && sheddingStart === undefined) sheddingStart = t;
        const timeSinceRelease = mode === 'shedding' ? t - sheddingStart - 0.65 : 0;
        const iced = mode === 'galloping' || (mode === 'shedding' && timeSinceRelease < 0);
        // Start at the iced shape, then oscillate about the lighter bare-wire equilibrium.
        const rebound = 2.4 * Math.exp(-0.85 * timeSinceRelease) *
          (Math.cos(4 * timeSinceRelease) + 0.85 / 4 * Math.sin(4 * timeSinceRelease));
        const blowing = mode === 'blowout';
        const swing = blowing ? -0.48 - 0.035 * Math.sin(t * 2.2) : 0;
        streaks.forEach((line, i) => { line.position.z = ((t * 18 + i * 8) % 36) - 22; });
        phases.forEach(({ a, b, start, end, points, tube }, phaseIndex) => {
          a.group.rotation.x = b.group.rotation.x = swing;
          a.end(start);
          b.end(end);
          const focus = phaseIndex === 2;
          points.forEach((p, i) => {
            const u = i / (points.length - 1);
            spanPoint(p, start, end, iced && focus ? 8.8 : 6.4, u);
            if (blowing) {
              p.z += 4.8 * 4 * u * (1 - u);
            } else if (focus && (mode === 'aeolian' || mode === 'aeolianDamped')) {
              const amplitude = mode === 'aeolianDamped' ? 0.19 : 0.65;
              p.y += amplitude * Math.sin(u * Math.PI * 14) * Math.sin(t * 15);
            } else if (focus && mode === 'galloping') {
              p.y += 4.6 * Math.sin(u * Math.PI) * Math.sin(t * 3.1);
              p.z += 2.6 * Math.sin(u * Math.PI) * Math.cos(t * 3.1);
            } else if (focus && mode === 'shedding' && timeSinceRelease >= 0) {
              p.y -= rebound * 4 * u * (1 - u);
            }
          });
          tube.update(points);
        });
        shields.forEach(({ a, b, points, tube }) => {
          points.forEach((p, i) => {
            const u = i / (points.length - 1);
            spanPoint(p, a, b, 3.1, u);
            if (blowing) p.z += 2.4 * 4 * u * (1 - u);
          });
          tube.update(points);
        });
        const points = phases[2].points;
        ice.mesh.visible = iced;
        if (ice.mesh.visible) ice.update(points, 0.43, true);
        damper.visible = mode === 'aeolianDamped';
        damper.position.copy(points[5]);
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  window._STAGE_BUILDERS.ch10 = function (ctx) {
    const { assets, scene, V, T } = ctx;
    const { mats, addMesh, addLine, makeDioramaPlinth, makePine,
      makeCatHeadTower, makeDoubleCircuitTower, getTowerAnchors, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 176, depth: 92, segX: 44, segZ: 24, baseY: -5.5 });

    const routeGroup = new T.Group();
    const sensitiveArea = mats.accentRed.clone();
    sensitiveArea.userData.shared = false;
    sensitiveArea.transparent = true;
    sensitiveArea.opacity = 0.40;
    addMesh(routeGroup, new T.CylinderGeometry(14, 15, 0.5, 20), sensitiveArea, { pos: [0, 0.26, 0], edge: true });
    addLine(routeGroup, [V(-65, 1, -15), V(-20, 1, 18), V(22, 1, 18), V(65, 1, 13)], 0xe8692b);
    addLine(routeGroup, [V(-65, 1, -15), V(65, 1, 13)], 0x8d877e, 0.85, true);
    makePine(routeGroup, -5, 0, -4, 1.3);
    makePine(routeGroup, 6, 0, 3, 1.1);
    root.add(routeGroup);

    const crossingGroup = new T.Group();
    addMesh(crossingGroup, new T.BoxGeometry(20, 0.3, 88), mats.asphalt, { pos: [0, 0.16, 0] });
    for (let z = -38; z <= 38; z += 10) {
      addMesh(crossingGroup, new T.BoxGeometry(0.45, 0.03, 4.5), mats.roadStripe, { pos: [0, 0.33, z] });
    }
    root.add(crossingGroup);

    const singleGroup = new T.Group(), doubleGroup = new T.Group();
    root.add(singleGroup, doubleGroup);
    function install(group, builder, colors) {
      const supports = [-48, 48].map(x => getTowerAnchors(builder(group, x, 0, () => 0)));
      const wires = supports[0].phases.map((phase, i) =>
        addSpan(ctx, group, phase.wire, supports[1].phases[i].wire, 3.6, colors[i]));
      addShieldSpans(ctx, group, supports, 2.1);
      return wires;
    }
    const { yellowSheave: phaseA, accentGreen: phaseB, accentRed: phaseC } = mats;
    const wires = install(singleGroup, makeCatHeadTower, [phaseA, phaseB, phaseC]);
    // The anchor arrays run bottom to top on each side. Display ABC / CBA top to bottom.
    const drumColors = [phaseC, phaseB, phaseA, phaseA, phaseB, phaseC];
    const drums = [-48,48].map(x => getTowerAnchors(makeDoubleCircuitTower(doubleGroup,x,0,()=>0,{noInsulators:true})));
    const seats = drums.map(tower => tower.phases.map(phase =>
      assets.makeDrumSuspension(doubleGroup,phase).seats.map(p => phase.top.clone().add(p))));
    seats[0].forEach((pair,i) => pair.forEach((a,j) => {
      const wire = addSpan(ctx,doubleGroup,a,seats[1][i][j],3.6,drumColors[i],0.0169);
      addLine(doubleGroup,wire.points,drumColors[i].color.getHex());
    }));
    addShieldSpans(ctx,doubleGroup,drums,2.1);
    const crossingWire = wires[2].points[15];
    const roadPoint = V(crossingWire.x, 0.31, crossingWire.z);
    addLine(crossingGroup, [roadPoint, crossingWire], 0x215d3f, 1, true);
    for (const p of [roadPoint, crossingWire]) {
      addLine(crossingGroup, [V(p.x - 1.9, p.y, p.z), V(p.x + 1.9, p.y, p.z)], 0x215d3f);
    }
    return {
      applyState(s = {}) {
        const mode = s.mode || 'single';
        routeGroup.visible = mode === 'route';
        crossingGroup.visible = mode === 'crossing';
        singleGroup.visible = ['single', 'crossing', 'insulator'].includes(mode);
        doubleGroup.visible = mode === 'double';
        wires.forEach((wire, i) => {
          wire.tube.mesh.material = mode === 'single' ? [phaseA, phaseB, phaseC][i] : mats.aluminum;
        });
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  window._STAGE_BUILDERS.ch11 = function (ctx) {
    const { assets, scene, V, T } = ctx;
    const { mats, addLine, makeDioramaPlinth, makePine, makeCatHeadTower,
      getTowerAnchors, addVectorArrow, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);
    const groundY = x => Math.max(0, (-x - 20) * 14 / 55, (x - 25) * 11 / 55);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 196, depth: 72, segX: 48, segZ: 20, baseY: -5.5, heightFn: groundY });
    const supports = [-55, 0, 60].map((x, i) =>
      getTowerAnchors(makeCatHeadTower(root, x, -10, groundY, { yLift: groundY(x), omitPhases: i === 1 ? [2] : [] })));
    const middle = supports[1].phases[2];
    const trialString = suspension(ctx, root, middle);
    const nominalPosition = addLine(root, [middle.top, middle.wire], 0x5e7167, 0.92, true);
    const upliftArrow = addVectorArrow(root, middle.wire, V(middle.wire.x, middle.wire.y + 6.5, middle.wire.z), 0xe8692b, 0.3);
    const working = new T.Group(), coldTrial = new T.Group(), template = new T.Group();
    root.add(working, coldTrial, template);
    supports.slice(1).forEach((next, bay) => {
      next.phases.forEach((phase, index) => {
        const a = supports[bay].phases[index].wire, b = phase.wire;
        const sag = 0.00135 * (b.x - a.x) ** 2;
        if (index === 2) {
          const curve = addSpan(ctx, working, a, b, sag, mats.aluminum);
          // The template lower edge is the sag curve displaced by a sample clearance.
          addLine(template, curve.points.map(p => V(p.x, p.y - 7.5, p.z)), 0x215d3f, 0.95, true);
          // At the nominal middle clamp the outward tangent of each cold span now points uphill.
          const coldSag = 0.00030 * (b.x - a.x) ** 2;
          const trial = curve.points.map((p, j) => spanPoint(p.clone(), a, b, coldSag, j / 30));
          addLine(coldTrial, trial, 0xd26326, 1, true);
        } else {
          addSpan(ctx, root, a, b, sag, mats.aluminum);
        }
      });
    });
    addShieldSpans(ctx, root, supports, 2.2);
    const ecoForest = new T.Group();
    [[12, middle.wire.z, 1.5], [22, -6, 1.15], [-16, 10, 1.2], [4, 14, 1]].forEach(([x, z, scale]) =>
      makePine(ecoForest, x, groundY(x), z, scale));
    const treeClearance = spanPoint(V(0, 0, 0), middle.wire, supports[2].phases[2].wire, 0.00135 * 60 ** 2, 12 / 60);
    const treeTip = V(12, groundY(12) + 7.85 * 1.5, middle.wire.z);
    addLine(ecoForest, [treeTip, treeClearance], 0x215d3f, 0.95, true);
    root.add(ecoForest);
    return {
      applyState(s = {}) {
        const mode = s.mode || 'template';
        const uplift = mode === 'uplift';
        coldTrial.visible = uplift;
        nominalPosition.visible = uplift;
        upliftArrow.visible = uplift;
        trialString.group.visible = working.visible = !uplift;
        template.visible = mode === 'template';
        ecoForest.visible = mode === 'eco';
      },
      dispose() { disposeGroup(root, scene); }
    };
  };

  window._STAGE_BUILDERS.ch12 = function (ctx) {
    const { assets, scene, V, T } = ctx;
    const { mats, addMesh, addLine, makeDioramaPlinth, makeCatHeadTower, getTowerAnchors,
      makeCrossingScaffold, makeStringingSheave, makeRunningBoard, makePine, makeIndustrialUAV, disposeGroup } = assets;
    const root = new T.Group();
    scene.add(root);
    makeDioramaPlinth(root, { cx: 0, cz: 0, width: 116, depth: 66, segX: 36, segZ: 20, baseY: -4.8 });
    const positions = [], colors = [];
    for (let i = 0; i < 96; i++) {
      const x = 8 + (i % 12) * 2.4, z = 8 + Math.floor(i / 12) * 2;
      const y = 2.1 + Math.sin(x * 0.2) * 1.2 + Math.cos(z * 0.25) * 0.8 + (i % 3) * 0.9;
      positions.push(x, y, z);
      const t = Math.min(1, y / 5);
      colors.push(0.15 + t * 0.75, 0.55 - t * 0.15, 0.28 - t * 0.15);
    }
    const cloudGeo = new T.BufferGeometry();
    cloudGeo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    cloudGeo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    const cloud = new T.Points(cloudGeo, new T.PointsMaterial({ vertexColors: true, size: 0.95 }));
    root.add(cloud);

    const supports = [-36, 36].map(x =>
      getTowerAnchors(makeCatHeadTower(root, x, -10, () => 0, { omitPhases: [2] })));
    addShieldSpans(ctx, root, supports, 2);
    for (const index of [0, 1]) {
      addSpan(ctx, root, supports[0].phases[index].wire, supports[1].phases[index].wire, 6.5, mats.aluminum);
    }
    const service = new T.Group(), construction = new T.Group();
    root.add(service, construction);
    const active = supports.map(({ phases }) => phases[2]);
    active.forEach(phase => suspension(ctx, service, phase));
    const span = addSpan(ctx, service, active[0].wire, active[1].wire, 6.5, mats.aluminum, 0.22);
    const envelope = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(span.points), 32, 2.9, 10, false),
      new T.MeshBasicMaterial({ color: 0xe8692b, transparent: true, opacity: 0.18, wireframe: true }));
    service.add(envelope);

    // Temporary running blocks support the hauling rope and the twin conductors at this stage.
    const blockPoints = active.map((phase, side) => {
      suspension(ctx, construction, phase, false);
      const pin = phase.wire;
      const tracks = side === 0 ? [-0.58, 0.58] : [0];
      addMesh(construction, new T.BoxGeometry(0.30, 0.25, side === 0 ? 1.7 : 0.55), mats.steelHardware,
        { pos: pin.toArray() });
      const axleY = pin.y - 1.4;
      tracks.forEach(dz => makeStringingSheave(construction, [pin.x, axleY, pin.z + dz]));
      const cableRadius = side === 0 ? 0.16 : 0.12;
      return V(pin.x, axleY + 0.84 + cableRadius, pin.z);
    });
    const boardX = 16;
    const [a, b] = blockPoints;
    const onPull = x => spanPoint(V(0, 0, 0), a, b, 6.5, (x - a.x) / (b.x - a.x));
    const boardPoint = onPull(boardX);
    const slope = 4 * 6.5 * (2 * (boardX - a.x) / (b.x - a.x) - 1) / (b.x - a.x);
    const board = makeRunningBoard(construction, boardPoint.toArray());
    board.rotation.z = Math.atan(slope);
    const boardEndDx = 1.4 * Math.cos(board.rotation.z);
    function pullSegment(x0, x1, dz, material, radius) {
      const start = onPull(x0), end = onPull(x1);
      const span = addSpan(ctx, construction, start, end, 0, material, radius);
      span.points.forEach((p, i) => {
        const x = x0 + (x1 - x0) * i / (span.points.length - 1);
        p.copy(onPull(x));
        p.z += dz;
      });
      span.tube.update(span.points);
    }
    [-0.58, 0.58].forEach(z => pullSegment(a.x, boardX - boardEndDx, z, mats.aluminum, 0.16));
    pullSegment(boardX + boardEndDx, b.x, 0, mats.steelCore, 0.12);
    makeCrossingScaffold(construction, [0, 0, 0]);
    makePine(root, 24, 0, 6, 1.9);

    const drone = makeIndustrialUAV(0xe8692b);
    drone.position.set(24, 29, 12);
    root.add(drone);
    const target = V(36, 30, 0), goal = V(0, 0, 0);
    const scanRay = addLine(root, [drone.position, target], 0xe8692b, 0.85, true);
    return {
      applyState(s = {}) {
        const id = s.selectedId || 'digital-evolution';
        if (s.tagAnchor) target.fromArray(s.tagAnchor);
        construction.visible = id === 'stringing-tech';
        service.visible = !construction.visible;
        envelope.visible = id === 'bim-case';
        drone.visible = scanRay.visible = id === 'uav-inspect';
        cloud.visible = id === 'daoheng-route' || id === 'uav-inspect';
      },
      update(t, dt) {
        if (!drone.visible) return;
        drone.userData.rotors.forEach((r, i) => { r.rotation.y += dt * 18 * (i % 2 ? 1 : -1); });
        goal.copy(target);
        goal.x += 8; goal.y += 5; goal.z += 10;
        drone.position.lerp(goal, 1 - Math.exp(-dt * 4));
        drone.lookAt(target);
        scanRay.geometry.setFromPoints([drone.position, target]);
      },
      dispose() { disposeGroup(root, scene); }
    };
  };
})();
