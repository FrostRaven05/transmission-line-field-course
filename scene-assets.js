/* Procedural PBR materials, studio IBL envMap, LatheGeometry fittings, dynamic 3D conductors,
   helical ACSR specimen, architectural lattice towers, and cutaway geological terrain plinths. */
(function () {
  'use strict';

  window.createStageAssets = function createStageAssets(T, renderer) {
    const V = (x, y, z) => new T.Vector3(x, y, z);
    const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

    /* ---------------- 1. Studio IBL Environment ---------------- */
    function buildStudioEnv() {
      const envScene = new T.Scene();
      envScene.background = new T.Color(0xf4ecd9);

      const skyDome = new T.Mesh(
        new T.SphereGeometry(60, 16, 12),
        new T.MeshBasicMaterial({ color: 0xf7f0de, side: T.BackSide })
      );
      envScene.add(skyDome);

      const keyPanel = new T.Mesh(
        new T.PlaneGeometry(36, 24),
        new T.MeshBasicMaterial({ color: 0xfff8e6, side: T.DoubleSide })
      );
      keyPanel.position.set(28, 34, 24);
      keyPanel.lookAt(0, 0, 0);
      envScene.add(keyPanel);

      const coolRim = new T.Mesh(
        new T.PlaneGeometry(32, 22),
        new T.MeshBasicMaterial({ color: 0xdbe9e2, side: T.DoubleSide })
      );
      coolRim.position.set(-32, 20, -28);
      coolRim.lookAt(0, 0, 0);
      envScene.add(coolRim);

      const soilBounce = new T.Mesh(
        new T.PlaneGeometry(60, 60),
        new T.MeshBasicMaterial({ color: 0xb9ae8e, side: T.DoubleSide })
      );
      soilBounce.rotation.x = -Math.PI / 2;
      soilBounce.position.y = -18;
      envScene.add(soilBounce);

      const pmrem = new T.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromScene(envScene, 0.04);
      pmrem.dispose();
      [skyDome, keyPanel, coolRim, soilBounce].forEach(m => {
        m.geometry.dispose();
        m.material.dispose();
      });
      return rt.texture;
    }

    /* ---------------- 2. Procedural Canvas Textures ---------------- */
    function makeNoiseTex(size, drawFn, repeatX = 2, repeatY = 2, isColor = false) {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d');
      drawFn(ctx, size);
      const tex = new T.CanvasTexture(c);
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      if (isColor) tex.colorSpace = T.SRGBColorSpace;
      tex.userData.shared = true;
      return tex;
    }

    const galvBump = makeNoiseTex(128, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      let seed = 42;
      const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 240; i++) {
        const shade = Math.floor(105 + rand() * 50);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.beginPath();
        ctx.moveTo(rand() * s, rand() * s);
        ctx.lineTo(rand() * s, rand() * s);
        ctx.lineTo(rand() * s, rand() * s);
        ctx.fill();
      }
    }, 3, 3);

    const aluBump = makeNoiseTex(128, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        const v = 115 + ((y * 17) % 26);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, s, 1);
      }
    }, 6, 1);

    const concBump = makeNoiseTex(128, (ctx, s) => {
      ctx.fillStyle = '#868686';
      ctx.fillRect(0, 0, s, s);
      let seed = 99;
      const rand = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < 650; i++) {
        const v = Math.floor(95 + rand() * 75);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rand() * s, rand() * s, 2, 2);
      }
    }, 2, 2);

    const strataMap = makeNoiseTex(256, (ctx, s) => {
      const bands = [
        [0, 0.14, '#7d8868'],
        [0.14, 0.34, '#c7b896'],
        [0.34, 0.62, '#b39f79'],
        [0.62, 0.85, '#928365'],
        [0.85, 1.0, '#6e644e']
      ];
      bands.forEach(([a, b, col]) => {
        ctx.fillStyle = col;
        ctx.fillRect(0, a * s, s, (b - a) * s + 1);
      });
      ctx.strokeStyle = 'rgba(55,46,32,0.28)';
      ctx.lineWidth = 2;
      for (let y = 24; y < s; y += 28) {
        ctx.beginPath();
        for (let x = 0; x <= s; x += 16) {
          const py = y + Math.sin(x * 0.08 + y) * 3;
          if (x === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.stroke();
      }
    }, 2, 1, true);

    /* ---------------- 3. Curated PBR Material Palette ---------------- */
    function stdMat(props) {
      const m = new T.MeshStandardMaterial(props);
      m.userData.shared = true;
      return m;
    }

    function physMat(props) {
      const m = new T.MeshPhysicalMaterial(props);
      m.userData.shared = true;
      return m;
    }

    const mats = {
      steelMain: stdMat({ color: 0x526774, metalness: 0.64, roughness: 0.56, envMapIntensity: 0.28, bumpMap: galvBump, bumpScale: 0.012 }),
      steelBrace: stdMat({ color: 0x657882, metalness: 0.59, roughness: 0.59, envMapIntensity: 0.33, bumpMap: galvBump, bumpScale: 0.008 }),
      steelHardware: stdMat({ color: 0x819099, metalness: 0.67, roughness: 0.43, envMapIntensity: 0.52, bumpMap: galvBump, bumpScale: 0.018 }),
      aluminum: stdMat({ color: 0xd0d9d4, metalness: 0.80, roughness: 0.28, bumpMap: aluBump, bumpScale: 0.02 }),
      steelCore: stdMat({ color: 0x626c6b, metalness: 0.78, roughness: 0.34 }),
      glassInsulator: physMat({
        color: 0x6cbda9,
        roughness: 0.14,
        metalness: 0.05,
        clearcoat: 0.92,
        clearcoatRoughness: 0.10,
        reflectivity: 0.85
      }),
      damagedInsulator: stdMat({ color: 0x5a3026, roughness: 0.78, metalness: 0.1 }),
      ironCap: stdMat({ color: 0x76827f, metalness: 0.72, roughness: 0.34 }),
      copper: stdMat({ color: 0xc96e3b, metalness: 0.74, roughness: 0.32 }),
      concrete: stdMat({ color: 0xc0baa6, roughness: 0.88, metalness: 0.03, bumpMap: concBump, bumpScale: 0.05 }),
      ice: physMat({
        color: 0xd8eefc,
        roughness: 0.16,
        metalness: 0.02,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14,
        transparent: true,
        opacity: 0.76
      }),
      accentOrange: stdMat({ color: 0xe8692b, roughness: 0.36, metalness: 0.16 }),
      accentGreen: stdMat({ color: 0x215d3f, roughness: 0.42, metalness: 0.12 }),
      accentRed: stdMat({ color: 0xad3826, roughness: 0.40, metalness: 0.12 }),
      yellowSheave: stdMat({ color: 0xebb038, roughness: 0.38, metalness: 0.25 }),
      woodBark: stdMat({ color: 0x6e563c, roughness: 0.90, metalness: 0.02 }),
      foliage0: stdMat({ color: 0x395a40, roughness: 0.82, metalness: 0.02 }),
      foliage1: stdMat({ color: 0x486b4a, roughness: 0.82, metalness: 0.02 }),
      foliage2: stdMat({ color: 0x2f4b34, roughness: 0.84, metalness: 0.02 }),
      rock: stdMat({ color: 0xa7a089, roughness: 0.88, metalness: 0.04, flatShading: true }),
      strata: stdMat({ map: strataMap, roughness: 0.90, metalness: 0.02 }),
      asphalt: stdMat({ color: 0x5c5d58, roughness: 0.88, metalness: 0.04 }),
      roadStripe: stdMat({ color: 0xf4ecd6, roughness: 0.7 }),
      darkInk: stdMat({ color: 0x272e28, roughness: 0.65, metalness: 0.2 }),
      edgeLineMat: new T.LineBasicMaterial({ color: 0x222923, transparent: true, opacity: 0.38 })
    };
    mats.edgeLineMat.userData.shared = true;

    function addMesh(parent, geometry, mat, opts = {}) {
      const m = new T.Mesh(geometry, mat);
      if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
      if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      if (opts.scale) m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      m.castShadow = opts.castShadow !== false;
      m.receiveShadow = opts.receiveShadow !== false;
      if (opts.edge) {
        const edgeMat = opts.edgeOpacity !== undefined
          ? new T.LineBasicMaterial({ color: 0x222923, transparent: true, opacity: opts.edgeOpacity })
          : mats.edgeLineMat;
        const lines = new T.LineSegments(new T.EdgesGeometry(geometry, opts.edgeThreshold || 28), edgeMat);
        m.add(lines);
      }
      parent.add(m);
      return m;
    }

    function addLine(parent, pts, color, opacity = 1, dashed = false) {
      const geom = new T.BufferGeometry().setFromPoints(pts);
      const mat = dashed
        ? new T.LineDashedMaterial({ color, dashSize: 2.2, gapSize: 1.8, transparent: opacity < 1, opacity })
        : new T.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
      const line = new T.Line(geom, mat);
      if (dashed) line.computeLineDistances();
      parent.add(line);
      return line;
    }

    function addSegments(parent, flatPositions, color, opacity = 1) {
      const geom = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(flatPositions, 3));
      const mat = new T.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
      const segs = new T.LineSegments(geom, mat);
      parent.add(segs);
      return segs;
    }

    function addStrutCylinders(parent, pairs, radius, mat) {
      if (!pairs.length) return null;
      const geom = new T.CylinderGeometry(radius, radius, 1, 6);
      const inst = new T.InstancedMesh(geom, mat, pairs.length / 2);
      inst.castShadow = true;
      inst.receiveShadow = true;
      const up = V(0, 1, 0);
      const tmp = new T.Object3D();
      for (let i = 0; i < pairs.length; i += 2) {
        const p = pairs[i];
        const q = pairs[i + 1];
        const dir = q.clone().sub(p);
        const len = Math.max(dir.length(), 0.001);
        tmp.position.copy(p).lerp(q, 0.5);
        tmp.scale.set(1, len, 1);
        tmp.quaternion.setFromUnitVectors(up, dir.normalize());
        tmp.updateMatrix();
        inst.setMatrixAt(i / 2, tmp.matrix);
      }
      parent.add(inst);
      return inst;
    }

    /* ---------------- 4. Dynamic Continuous 3D Conductor Tube ---------------- */
    function createDynamicConductor(parent, segs, defaultRadius, mat, opts = {}) {
      const radialSegs = opts.radialSegs || 8;
      const ringSize = radialSegs + 1;
      const vertCount = (segs + 1) * ringSize;
      const posArr = new Float32Array(vertCount * 3);
      const normArr = new Float32Array(vertCount * 3);
      const indices = [];

      for (let i = 0; i < segs; i++) {
        for (let j = 0; j < radialSegs; j++) {
          const a = i * ringSize + j;
          const b = (i + 1) * ringSize + j;
          const c = (i + 1) * ringSize + (j + 1);
          const d = i * ringSize + (j + 1);
          indices.push(a, b, d, b, c, d);
        }
      }

      const geom = new T.BufferGeometry();
      geom.setAttribute('position', new T.BufferAttribute(posArr, 3));
      geom.setAttribute('normal', new T.BufferAttribute(normArr, 3));
      geom.setIndex(indices);

      const mesh = new T.Mesh(geom, mat);
      mesh.castShadow = opts.castShadow !== false;
      mesh.receiveShadow = opts.receiveShadow !== false;
      mesh.frustumCulled = false;
      parent.add(mesh);

      const tVec = V(1, 0, 0);
      const upRef = V(0, 1, 0);
      const nVec = V(0, 0, 1);
      const bVec = V(0, 1, 0);

      function update(points, radius = defaultRadius, eccentric = false) {
        const count = points.length;
        for (let i = 0; i < count; i++) {
          const p = points[i];
          const pPrev = points[Math.max(0, i - 1)];
          const pNext = points[Math.min(count - 1, i + 1)];
          tVec.subVectors(pNext, pPrev);
          if (tVec.lengthSq() < 1e-8) tVec.set(1, 0, 0);
          else tVec.normalize();

          if (Math.abs(tVec.y) > 0.94) upRef.set(1, 0, 0);
          else upRef.set(0, 1, 0);

          nVec.crossVectors(upRef, tVec).normalize();
          bVec.crossVectors(tVec, nVec).normalize();

          for (let j = 0; j <= radialSegs; j++) {
            const ang = (j / radialSegs) * Math.PI * 2;
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            let r = radius;
            if (eccentric) {
              // Realistic eccentric crescent ice accretion airfoil
              r = radius * (1 + 0.55 * Math.max(0, -sa) + 0.35 * Math.max(0, ca));
            }
            const nx = nVec.x * ca + bVec.x * sa;
            const ny = nVec.y * ca + bVec.y * sa;
            const nz = nVec.z * ca + bVec.z * sa;
            const idx = (i * ringSize + j) * 3;
            posArr[idx] = p.x + nx * r;
            posArr[idx + 1] = p.y + ny * r;
            posArr[idx + 2] = p.z + nz * r;
            normArr[idx] = nx;
            normArr[idx + 1] = ny;
            normArr[idx + 2] = nz;
          }
        }
        geom.attributes.position.needsUpdate = true;
        geom.attributes.normal.needsUpdate = true;
      }

      return { mesh, update };
    }

    /* ---------------- 5. Sculpted LatheGeometry Insulators & Fittings ---------------- */
    // Shared Lathe profiles
    const skirtProfile = [
      new T.Vector2(0.06, -0.22),
      new T.Vector2(0.14, -0.20),
      new T.Vector2(0.15, -0.09),
      new T.Vector2(0.24, -0.13),
      new T.Vector2(0.32, -0.06),
      new T.Vector2(0.42, -0.11),
      new T.Vector2(0.49, -0.02),
      new T.Vector2(0.44, 0.08),
      new T.Vector2(0.26, 0.14),
      new T.Vector2(0.16, 0.14)
    ];
    const sharedSkirtGeo = new T.LatheGeometry(skirtProfile, 16);

    const capProfile = [
      new T.Vector2(0.0, 0.25),
      new T.Vector2(0.12, 0.24),
      new T.Vector2(0.17, 0.15),
      new T.Vector2(0.20, 0.10),
      new T.Vector2(0.08, 0.10)
    ];
    const sharedCapGeo = new T.LatheGeometry(capProfile, 14);

    function makeInsulatorString(parent, x, yTop, z, length = 3.8, discs = 8, rotX = 0, rotZ = 0, opts = {}) {
      const g = new T.Group();
      g.position.set(x, yTop, z);
      g.rotation.set(rotX, 0, rotZ);

      const double = Boolean(opts.double);
      const offsets = double ? [-0.45, 0.45] : [0];

      // Top clevis shackle
      if (discs > 0) {
        addMesh(g, new T.TorusGeometry(0.18, 0.055, 6, 12), mats.steelHardware, {
          pos: [0, -0.16, 0],
          rot: [0, Math.PI / 2, 0]
        });
      }

      if (double && discs > 0) {
        // Triangular galvanized yoke plates (联板)
        addMesh(g, new T.BoxGeometry(0.14, 0.34, 1.25), mats.steelHardware, { pos: [0, -0.35, 0], edge: true });
        addMesh(g, new T.BoxGeometry(0.14, 0.34, 1.25), mats.steelHardware, { pos: [0, -length + 0.32, 0], edge: true });
      }

      const startY = double ? -0.48 : -0.28;
      const spanLen = length + 2 * startY;
      const step = spanLen / Math.max(discs, 1);
      const discScale = step * 2.25;

      if (discs > 0) offsets.forEach(oz => {
        // One pin per unit. The glass separates each steel cap from its own pin.
        const damagedSet = opts.damagedDiscs || [];
        const skirtInst = new T.InstancedMesh(sharedSkirtGeo, mats.glassInsulator, discs - damagedSet.length);
        const capInst = new T.InstancedMesh(sharedCapGeo, mats.ironCap, discs);
        const pinInst = new T.InstancedMesh(new T.CylinderGeometry(0.09, 0.11, 1, 8), mats.ironCap, discs);
        if (opts.trackClearance) {
          pinInst.userData.clearanceRole = 'hardware';
          pinInst.userData.clearanceInstances = [discs - 1];
        }
        skirtInst.castShadow = true;
        capInst.castShadow = true;
        const dummy = new T.Object3D();
        let sIdx = 0;

        for (let i = 0; i < discs; i++) {
          const py = startY - i * step - step * 0.52;
          dummy.position.set(0, py, oz);
          dummy.scale.setScalar(discScale);
          dummy.updateMatrix();
          capInst.setMatrixAt(i, dummy.matrix);

          if (damagedSet.includes(i)) {
            addMesh(g, new T.CylinderGeometry(0.28 * discScale, 0.22 * discScale, 0.16, 6), mats.damagedInsulator, {
              pos: [0, py, oz],
              rot: [0.15, i * 0.7, 0.1]
            });
          } else {
            skirtInst.setMatrixAt(sIdx++, dummy.matrix);
          }
          dummy.position.y = py - step * 0.31;
          dummy.scale.set(discScale, step * 0.43, discScale);
          dummy.updateMatrix();
          pinInst.setMatrixAt(i, dummy.matrix);
        }
        g.add(skirtInst, capInst, pinInst);
      });

      if (discs > 0) {
        const lowerEye = addMesh(g, new T.TorusGeometry(0.15, 0.055, 6, 12), mats.steelHardware, {
          pos: [0, -length + 0.14, 0], rot: [0, Math.PI / 2, 0]
        });
        if (opts.trackClearance) lowerEye.userData.clearanceRole = 'hardware';
      }
      if (opts.gradingRing) {
        const ringRadius = opts.ringRadius ?? 1.12;
        const tubeRadius = ringRadius * (0.11 / 1.12);
        const ry = -length + 0.65;
        const ring = addMesh(g, new T.TorusGeometry(ringRadius, tubeRadius, 10, 32), mats.aluminum, {
          pos: [0, ry, 0],
          rot: [Math.PI / 2, 0, 0]
        });
        const brackets = addStrutCylinders(g, [V(0,-length+0.15,0),V(ringRadius,ry,0),
          V(0,-length+0.15,0),V(-ringRadius,ry,0)], 0.58 * tubeRadius, mats.steelHardware);
        if (opts.trackClearance) {
          ring.userData.clearanceRole = 'ring';
          brackets.userData.clearanceRole = 'ring';
        }
      }

      parent.add(g);
      return g;
    }

    function makeSuspensionClamp(parent, pos, rot = [0, 0, 0], opts = {}) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      g.rotation.set(rot[0], rot[1], rot[2]);

      // Boat-shaped clamp body
      addMesh(g, new T.BoxGeometry(0.55, 0.42, 1.55), mats.aluminum, { edge: true });
      // Twin U-bolt keeper plates
      for (const bz of [-0.42, 0.42]) {
        addMesh(g, new T.BoxGeometry(0.68, 0.14, 0.26), mats.steelHardware, { pos: [0, 0.26, bz] });
        addMesh(g, new T.CylinderGeometry(0.06, 0.06, 0.56, 6), mats.steelHardware, { pos: [0.22, 0.12, bz] });
        addMesh(g, new T.CylinderGeometry(0.06, 0.06, 0.56, 6), mats.steelHardware, { pos: [-0.22, 0.12, bz] });
      }
      // Helical armor rods (预绞丝) wrapping out on both ends
      const conductorRadius = opts.armorConductorRadius;
      const rodRadius = conductorRadius ? 0.14 * conductorRadius : 0.055;
      const windingRadius = conductorRadius ? conductorRadius + rodRadius : 0.22;
      const rodPts = Array.from({ length: 16 }, (_, i) => {
        const u = i / 15;
        const z = -1.6 + u * 3.2;
        const ang = u * Math.PI * 4;
        return V(Math.cos(ang) * windingRadius, Math.sin(ang) * windingRadius, z);
      });
      const rodGeometry = new T.TubeGeometry(new T.CatmullRomCurve3(rodPts), 36, rodRadius, 6, false);
      if (conductorRadius) {
        // Distribute the wires around the conductor circumference in a single draw.
        const count = Math.floor(Math.PI / Math.asin(rodRadius / windingRadius));
        const placements = Array.from({length: count}, (_, i) => new T.Matrix4().makeRotationZ(2 * Math.PI * i / count));
        addInstances(g,'预绞式护线条',rodGeometry,mats.aluminum,placements);
      } else {
        addMesh(g,rodGeometry,mats.aluminum);
      }
      parent.add(g);
      return g;
    }

    function makeTensionClamp(parent, pos, rot = [0, 0, 0]) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      g.rotation.set(rot[0], rot[1], rot[2]);
      // Hexagonal compression sleeve
      addMesh(g, new T.CylinderGeometry(0.28, 0.28, 1.45, 6), mats.aluminum, {
        rot: [Math.PI / 2, 0, 0],
        edge: true
      });
      // Steel dead-end eye clevis
      addMesh(g, new T.CylinderGeometry(0.14, 0.14, 0.65, 8), mats.steelHardware, {
        pos: [0, 0, 0.92],
        rot: [Math.PI / 2, 0, 0]
      });
      // Angled 4-bolt jumper pad
      addMesh(g, new T.BoxGeometry(0.16, 0.55, 0.65), mats.aluminum, {
        pos: [0, -0.36, -0.25],
        rot: [0.4, 0, 0],
        edge: true
      });
      parent.add(g);
      return g;
    }

    // Lathe bell weight for Stockbridge damper
    const weightProfile = [
      new T.Vector2(0.0, 0.34),
      new T.Vector2(0.14, 0.34),
      new T.Vector2(0.24, 0.26),
      new T.Vector2(0.32, 0.04),
      new T.Vector2(0.34, -0.24),
      new T.Vector2(0.26, -0.32),
      new T.Vector2(0.0, -0.32)
    ];
    const sharedWeightGeo = new T.LatheGeometry(weightProfile, 14);

    function makeStockbridgeDamper(parent, pos, rot = [0, 0, 0]) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      g.rotation.set(rot[0], rot[1], rot[2]);

      addMesh(g, new T.BoxGeometry(0.32, 0.56, 0.34), mats.aluminum, { pos: [0, -0.1, 0], edge: true });
      const cableCurve = new T.CatmullRomCurve3([V(0, -0.55, -0.95), V(0, -0.36, 0), V(0, -0.55, 0.95)]);
      addMesh(g, new T.TubeGeometry(cableCurve, 14, 0.06, 6, false), mats.steelHardware);

      // Asymmetric bell weights
      addMesh(g, sharedWeightGeo, mats.ironCap, { pos: [0, -0.55, -1.0], rot: [Math.PI / 2, 0, 0], scale: [1.08, 1.08, 1.08] });
      addMesh(g, sharedWeightGeo, mats.ironCap, { pos: [0, -0.55, 1.0], rot: [-Math.PI / 2, 0, 0], scale: [0.88, 0.88, 0.88] });
      parent.add(g);
      return g;
    }

    function makeBundleSpacer(parent, pos, rot = [0, 0, 0], spacing = 0.8) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      g.rotation.set(rot[0], rot[1], rot[2]);
      addMesh(g, new T.BoxGeometry(spacing + 0.35, 0.22, 0.24), mats.aluminum, { edge: true });
      [-spacing / 2, spacing / 2].forEach(ox => {
        addMesh(g, new T.CylinderGeometry(0.18, 0.18, 0.28, 10), mats.darkInk, {
          pos: [ox, 0, 0],
          rot: [Math.PI / 2, 0, 0]
        });
      });
      parent.add(g);
      return g;
    }

    function makeConcreteFooting(parent, x, y, z, opts = {}) {
      const g = new T.Group();
      g.position.set(x, y, z);
      // The spread base is buried; only the pedestal projects above grade.
      addMesh(g, new T.BoxGeometry(2.5, 0.55, 2.5), mats.concrete, { pos: [0, -1.35, 0] });
      addMesh(g, new T.BoxGeometry(1.75, 0.45, 1.75), mats.concrete, { pos: [0, -0.86, 0] });
      addMesh(g, new T.BoxGeometry(1.15, 1.35, 1.15), mats.concrete, { pos: [0, 0.03, 0], edge: true });
      // Steel baseplate + 4 anchor bolts
      addMesh(g, new T.BoxGeometry(0.76, 0.10, 0.76), mats.steelMain, { pos: [0, 0.75, 0] });
      for (const [bx, bz] of [[-0.28, -0.28], [0.28, -0.28], [0.28, 0.28], [-0.28, 0.28]]) {
        addMesh(g, new T.CylinderGeometry(0.055, 0.055, 0.18, 6), mats.steelHardware, { pos: [bx, 0.84, bz] });
      }
      if (opts.groundLead) {
        const sx = Math.sign(x) || 1, sz = Math.sign(z) || 1;
        addMesh(g, new T.TubeGeometry(new T.CatmullRomCurve3([V(0, 0.83, 0), V(sx * 0.6, 0.56, sz * 0.3), V(sx * 0.78, -0.22, sz * 0.48), V(sx, -0.65, sz)]), 10, 0.05, 5, false), mats.copper);
      }
      parent.add(g);
      return g;
    }


    /* Tower geometry is local to the tower. X follows the route, Y is elevation,
       and Z is transverse. All strings and span endpoints use these same nodes. */
    const angleShape = new T.Shape();
    angleShape.moveTo(-0.3, -0.3);
    angleShape.lineTo(0.7, -0.3);
    angleShape.lineTo(0.7, -0.16);
    angleShape.lineTo(-0.16, -0.16);
    angleShape.lineTo(-0.16, 0.7);
    angleShape.lineTo(-0.3, 0.7);
    angleShape.closePath();
    const angleSection = new T.ExtrudeGeometry(angleShape, { depth: 1, bevelEnabled: false });
    angleSection.translate(0, 0, -0.5).rotateX(-Math.PI / 2);
    angleSection.userData.shared = true;
    const jointPlate = new T.BoxGeometry(1, 1, 1);
    const jointBolt = new T.CylinderGeometry(1, 1, 1, 6);
    jointPlate.userData.shared = jointBolt.userData.shared = true;

    function addInstances(parent, name, geometry, material, matrices) {
      if (!matrices.length) return;
      const mesh = new T.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    }

    function towerFrame(parent, x, z, baseFn, opts, kind) {
      const tower = new T.Group();
      tower.name = kind;
      tower.position.set(x, opts.yLift || 0, z);
      parent.add(tower);
      const anchors = tower.userData.anchors = { phases: [], shields: [], feet: [], loadPath: [], jumperTop: [], sideJumperTop: [], vJumperTop: [] };
      const batches = { chord: [], web: [], tie: [] };
      const plates = [], bolts = [], joints = new Set(), members = new Set();
      const dummy = new T.Object3D();
      const key = p => p.toArray().map(n => Math.round(n * 1000)).join('/');
      const sectionWidth = { chord: 0.28, web: 0.155, tie: 0.105 };
      function member(p, q, size = 'web') {
        const pk = key(p), qk = key(q);
        const id = pk < qk ? pk + ' ' + qk : qk + ' ' + pk;
        if (pk === qk || members.has(id)) return;
        members.add(id);
        const up = q.clone().sub(p);
        const length = up.length();
        up.divideScalar(length);
        // Align one flange with the face of the lattice instead of twisting it along the bar.
        const ref = Math.abs(up.x) < 0.85 ? V(p.x + q.x < 0 ? 1 : -1, 0, 0) : V(0, 0, 1);
        const side = ref.addScaledVector(up, -ref.dot(up)).normalize();
        const depth = side.clone().cross(up);
        dummy.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(side, up, depth));
        dummy.position.copy(p).lerp(q, 0.5);
        dummy.scale.set(sectionWidth[size], length, sectionWidth[size]);
        dummy.updateMatrix();
        batches[size].push(dummy.matrix.clone());
      }
      function plate(p) {
        const id = key(p);
        if (joints.has(id)) return;
        joints.add(id);
        const outward = Math.sign(p.x) || 1;
        dummy.rotation.set(0, 0, 0);
        dummy.position.copy(p);
        dummy.position.x += outward * 0.07;
        dummy.scale.set(0.08, 0.54, 0.4);
        dummy.updateMatrix();
        plates.push(dummy.matrix.clone());
        for (const dy of [-0.14, 0.14]) {
          dummy.position.set(p.x + outward * 0.125, p.y + dy, p.z);
          dummy.rotation.set(0, 0, Math.PI / 2);
          dummy.scale.set(0.067, 0.07, 0.067);
          dummy.updateMatrix();
          bolts.push(dummy.matrix.clone());
        }
      }

      // Each station is a quadrilateral. Consecutive stations form a braced box truss.
      function truss(stations) {
        stations.forEach((a, i) => {
          for (let j = 0; j < 4; j++) {
            const next = (j + 1) % 4;
            member(a[j], a[next], 'tie');
            if (!i) continue;
            const prev = stations[i - 1];
            member(prev[j], a[j], 'chord');
            member(prev[(i + j) % 2 ? j : next], a[(i + j) % 2 ? next : j], 'web');
          }
          plate(a[0]);
          plate(a[3]);
        });
      }

      function ring(y, a, b) {
        return [V(-a, y, -b), V(a, y, -b), V(a, y, b), V(-a, y, b)];
      }
      function shaft(tiers, footDepth, footWidth, neckHeight) {
        const feet = ring(0, footDepth, footWidth);
        for (const p of feet) {
          p.y = baseFn(x + p.x, z + p.z) - tower.position.y + 0.8;
          makeConcreteFooting(tower, p.x, p.y - 0.8, p.z, { groundLead: opts.groundLead });
        }
        anchors.feet = feet;
        const rings = [feet];
        for (const [y, a, b] of tiers) {
          const r = ring(y, a, b);
          if (y < neckHeight) {
            r.forEach((p, j) => { p.y += (feet[j].y - 0.8) * (1 - y / neckHeight); });
          }
          const lower = rings[rings.length - 1];
          for (let j = 0; j < 4; j++) {
            const k = (j + 1) % 4;
            member(lower[j], r[j], 'chord');
            member(r[j], r[k], 'web');
            member(lower[j], r[k]);
            member(lower[k], r[j]);
            if (y <= 15) {
              // Secondary ties split the long lower-leg diagonals at their junction.
              const crossing = lower[j].clone().lerp(r[k], 0.5);
              member(lower[j].clone().lerp(r[j], 0.5), crossing, 'tie');
              member(lower[k].clone().lerp(r[k], 0.5), crossing, 'tie');
            }
            plate(r[j]);
          }
          if (rings.length % 2 === 0) {
            member(r[0], r[2], 'tie');
            member(r[1], r[3], 'tie');
          }
          rings.push(r);
        }
        return rings;
      }

      function finish(hangingSet) {
        addInstances(tower, '主材 · 等边角钢', angleSection, mats.steelMain, batches.chord);
        addInstances(tower, '斜材 · 等边角钢', angleSection, mats.steelBrace, batches.web);
        addInstances(tower, '辅助材 · 等边角钢', angleSection, mats.steelBrace, batches.tie);
        addInstances(tower, '节点板', jointPlate, mats.steelHardware, plates);
        addInstances(tower, '节点连接螺栓', jointBolt, mats.ironCap, bolts);
        anchors.phases.forEach((p, i) => {
          if (!p.wire || opts.noInsulators || opts.omitPhases?.includes(i)) return;
          if (hangingSet) { hangingSet(tower,p); return; }
          makeInsulatorString(tower, ...p.top.toArray(), p.top.distanceTo(p.wire), 13);
          const clampGroup = makeSuspensionClamp(tower, p.wire.toArray(), [0, Math.PI / 2, 0]);
          clampGroup.scale.setScalar(0.7);
        });
        for (const pin of anchors.shields) {
          addMesh(tower, new T.BoxGeometry(0.52, 0.22, 0.27), mats.steelHardware, { pos: pin.toArray() });
        }
        return tower;
      }
      return { tower, anchors, member, plate, truss, shaft, finish };
    }

    // Depths are along the line. Both end faces of a crossarm share the pin station.
    function station(z1, y1, d1, z2, y2, d2) {
      return [V(d1, y1, z1), V(d2, y2, z2), V(-d2, y2, z2), V(-d1, y1, z1)];
    }
    function interpolateSection(a, b, u) { return a.map((p, i) => p.clone().lerp(b[i], u)); }

    function makeCatHeadTower(parent, x, zCenter = 0, baseFn = () => 0, opts = {}) {
      const f = towerFrame(parent, x, zCenter, baseFn, opts, '单回猫头型直线塔');
      const rings = f.shaft([[7.2,3.35,3.65],[13.5,2.65,2.8],[19,1.95,2.05],[24,1.35,1.6]], 4.45, 4.95, 24);
      const outerTops = [];
      const centrePin = V(0,42.2,0);
      for (const s of [-1, 1]) {
        const S = (a,b,c,d,e,g) => station(s*a,b,c,s*d,e,g);
        // Two boxed curved arms surround the open central conductor window.
        const neck = S(0,24,1.35,1.6,24,1.35);
        const lower = S(1.55,27.1,1.32,3.15,27.1,1.32);
        const elbow = S(3.15,30.6,1.22,5.0,30.6,1.22);
        const shoulder = S(4.72,34,1.12,5.75,34,1.12);
        // The change of slope falls beside the wind-displaced live-end hardware.
        // The upper inner chord is nearly vertical up to the beam, as in the
        // 220 kV cat-head elevation in CN114815885B, figure 2. These are
        // classroom panel dimensions; the phase coordinates follow figure A-2.
        const upper = S(4.95,39.3,1.03,6.30,39.3,1.03);
        const roof = S(4.9,42.85,0.94,6.12,44.20,0.94);
        f.truss([neck, lower, elbow, shoulder, upper, roof]);
        const roofCenter = S(0,42.85,0.94,0,44.20,0.94);
        f.truss([roof, interpolateSection(roof, roofCenter, 0.5), roofCenter]);
        if (s > 0) {
          // Fore and aft attachment members meet at the I-string pivot below
          // the transverse beam. A swinging cap must clear the beam itself.
          f.member(roofCenter[0],centrePin,'web');
          f.member(roofCenter[3],centrePin,'web');
        }

        const armRoot = S(5.0,30.6,1.22,5.75,34,1.12);
        const armTip = S(9.7,34.8,0.27,9.7,35.02,0.27);
        const armMid = interpolateSection(armRoot, armTip, 0.53);
        f.truss([armRoot, armMid, armTip]);
        const top = V(0,34,s*9.7);
        // Set the suspension pin below the arm soffit so the first skirt clears
        // the lower chord when the string swings inwards.
        f.member(armTip[0],top,'web');
        f.member(armTip[3],top,'web');
        outerTops.push(top);
        // Outboard shield-wire brackets above the two sides of the tower window.
        const peak = S(9.9,46.65,0.22,9.9,46.9,0.22);
        f.truss([roof, interpolateSection(roof, peak, 0.54), peak]);
        f.anchors.shields.push(V(0,46.9,s*9.9));
        if (s > 0) {
          f.anchors.loadPath = [top, armTip[0], armMid[0], elbow[1], lower[1], neck[1],
            ...rings.slice(0, -1).reverse().map(r => r[2])];
        }
      }
      f.anchors.phases = [outerTops[0], centrePin, outerTops[1]].map(top => ({
        top, wire: top.clone().add(V(0,-4,0))
      }));
      return f.finish();
    }

    function makeDrumSuspension(parent, phase) {
      const group = new T.Group();
      group.position.copy(phase.top);
      parent.add(group);
      const length = phase.top.distanceTo(phase.wire);
      makeInsulatorString(group,0,0,0,length-0.30,13);
      const seats = [-0.25,0.25].map(z => V(0,-length,z));
      addStrutCylinders(group,seats.flatMap(p => [V(0,-length+0.30,0),p]),0.035,mats.steelHardware);
      for (const seat of seats) {
        makeSuspensionClamp(group,seat.toArray(),[0,Math.PI/2,0]).scale.setScalar(0.42);
      }
      return {group,seats};
    }

    function makeDoubleCircuitTower(parent, x, zCenter = 0, baseFn = () => 0, opts = {}) {
      const f = towerFrame(parent, x, zCenter, baseFn, opts, '同塔双回鼓型直线塔');
      // Three phase rows follow the Hengyang West 220 kV project, table 8-6.
      const rows = [[21,5.0,1.37,1.27,1.8],[27.2,6.25,1.14,1.05,1.8],[34,4.9,0.94,0.86,1.0]];
      const tiers = [[6,2.95,3.05],[11.5,2.34,2.45],[16.5,1.77,1.82]];
      rows.forEach(([y,,a,b,h]) => tiers.push([y,a,a],[y+h,b,b]));
      f.shaft(tiers, 3.95, 4.2, 21);
      for (const s of [-1,1]) {
        for (const [y,reach,a,b,h] of rows) {
          const root = station(s*a,y,a,s*b,y+h,b);
          const tip = station(s*reach,y,0.23,s*reach,y+0.20,0.23);
          if (y === 34) {
            // Table 8-6, elevation of 220-HA31S-ZC2. The upper crossarm
            // carries the shield bracket, whose peak is at 5.65 m and whose
            // outer pin is 0.60 m farther out and 0.50 m below that peak.
            const knee = station(s*2.55,y,0.66,s*3.52,y+h,0.55);
            f.truss([root,knee,tip]);
            const end = station(s*6.25,37,0.18,s*5.65,37.5,0.18);
            f.truss([knee,interpolateSection(knee,end,0.52),end]);
            f.anchors.shields.push(V(0,37,s*6.25));
          } else {
            f.truss([root, interpolateSection(root,tip,0.52), tip]);
          }
          f.anchors.phases.push({ top: V(0,y,s*reach), wire: V(0,y-3.5,s*reach) });
        }
      }
      return f.finish(makeDrumSuspension);
    }

    // The three phases terminate on opposite faces at the same elevation.
    // Two upper bypasses and a lower V-supported bypass follow fig. 2.
    function makeStrainTower(parent, x, zCenter = 0, baseFn = () => 0, opts = {}) {
      const f = towerFrame(parent, x, zCenter, baseFn, opts, '单回干字型耐张塔');
      const rings = f.shaft([[7.5,3.9,4.1],[14.2,3.1,3.3],[21,2.4,2.6],[26,1.98,2.1],
        [31,1.55,1.6],[34.4,1.38,1.42],[39,1.18,1.2],[41,1.08,1.1]], 5.2, 5.6, 31);
      for (const s of [-1,1]) {
        const root = station(s*1.6,31,1.55,s*1.42,34.4,1.38);
        const tip = station(s*10,31,0.90,s*10,31.55,0.90);
        const mid = interpolateSection(root,tip,0.5);
        f.truss([root,mid,tip]);
        if (s > 0) f.anchors.loadPath = [tip[0],mid[0],root[0],
          ...rings.slice(0,5).reverse().map(r => r[2])];
        const shieldRoot = station(s*1.2,39,1.18,s*1.1,41,1.08);
        const junction = station(s*5.8,39,0.7,s*5.8,40.1,0.7);
        const shieldTip = station(s*8.15,40.05,0.22,s*8.15,40.3,0.22);
        f.truss([shieldRoot,junction,shieldTip]);
        f.anchors.shields.push(V(0,40.3,s*8.15));
        // CN105155908A fig. 2: separate longitudinal brackets on the
        // two shield arms carry the middle and high-slope-side bypasses.
        for (const end of [-1,1]) {
          const p = V(end*2.65,39,s*5.8);
          const i = end < 0 ? 3 : 0;
          f.member(junction[i],p,'chord');
          f.member(junction[end < 0 ? 2 : 1],p,'chord');
          f.member(shieldRoot[i],p);
          f.plate(p);
          (s > 0 ? f.anchors.jumperTop : f.anchors.sideJumperTop).push(p);
        }
        if (s > 0) {
          // Two separated pins on the grounded crossarm support the V set.
          for (const reach of [7.8,10]) {
            const p = V(0,31,reach);
            if (reach < 10) {
              f.member(tip[0],p,'chord'); f.member(tip[3],p,'chord');
              f.member(mid[0],p); f.member(mid[3],p);
            }
            f.plate(p);
            f.anchors.vJumperTop.push(p);
          }
        }
      }
      f.anchors.phases = [-10,0,10].map(z => {
        const d = z === 0 ? 1.55 : 0.90;
        const front = V(d,31,z), back = V(-d,31,z);
        f.plate(front);
        f.plate(back);
        if (z === 0) {
          for (const [p,i,j] of [[front,1,2],[back,0,3]]) {
            f.member(p,rings[6][i]);
            f.member(p,rings[6][j]);
          }
        }
        return { front, back };
      });
      return f.finish();
    }

    function getTowerAnchors(tower) {
      tower.updateMatrix();
      const toParent = p => p.clone().applyMatrix4(tower.matrix);
      const a = tower.userData.anchors;
      return {
        phases: a.phases.map(phase => Object.fromEntries(Object.entries(phase).map(([k,p]) => [k,toParent(p)]))),
        shields: a.shields.map(toParent), feet: a.feet.map(toParent),
        loadPath: a.loadPath.map(toParent), jumperTop: a.jumperTop.map(toParent),
        sideJumperTop: a.sideJumperTop.map(toParent), vJumperTop: a.vJumperTop.map(toParent)
      };
    }

    /* ---------------- 7. Multi-Tier Pines, Granite Boulders & Cutaway Terrain Plinth ---------------- */
    function makePine(parent, x, y, z, scale = 1) {
      const g = new T.Group();
      g.position.set(x, y, z);
      addMesh(g, new T.CylinderGeometry(0.24 * scale, 0.44 * scale, 2.3 * scale, 7), mats.woodBark, {
        pos: [0, 1.1 * scale, 0],
        edge: true,
        edgeOpacity: 0.25
      });
      const foliageMats = [mats.foliage2, mats.foliage0, mats.foliage1, mats.foliage0, mats.foliage1];
      [
        [2.3 * scale, 2.6 * scale, 2.5 * scale],
        [1.95 * scale, 2.4 * scale, 3.7 * scale],
        [1.58 * scale, 2.2 * scale, 4.9 * scale],
        [1.18 * scale, 2.0 * scale, 6.0 * scale],
        [0.78 * scale, 1.7 * scale, 7.0 * scale]
      ].forEach(([r, h, py], idx) => {
        addMesh(g, new T.ConeGeometry(r, h, 8), foliageMats[idx], {
          pos: [0, py, 0],
          rot: [0, idx * 0.48, 0],
          edge: true,
          edgeThreshold: 32,
          edgeOpacity: 0.22
        });
      });
      parent.add(g);
      return g;
    }

    function makeStone(parent, x, y, z, sx = 2.2, sy = 1.4, sz = 1.8) {
      const g = new T.Group();
      g.position.set(x, y, z);
      addMesh(g, new T.DodecahedronGeometry(1, 0), mats.rock, {
        pos: [0, sy * 0.42, 0],
        scale: [sx, sy, sz],
        rot: [0.24, x * 0.37, 0.12],
        edge: true,
        edgeOpacity: 0.3
      });
      addMesh(g, new T.DodecahedronGeometry(0.65, 0), mats.rock, {
        pos: [sx * 0.55, sy * 0.22, sz * 0.35],
        scale: [sx * 0.65, sy * 0.6, sz * 0.7],
        rot: [0.1, z * 0.25, 0.3],
        edge: true,
        edgeOpacity: 0.25
      });
      parent.add(g);
      return g;
    }

    function makeDioramaPlinth(parent, opts) {
      const cx = opts.cx || 0;
      const cz = opts.cz || 0;
      const width = opts.width || 160;
      const depth = opts.depth || 72;
      const segX = opts.segX || 48;
      const segZ = opts.segZ || 24;
      const baseY = opts.baseY !== undefined ? opts.baseY : -5.5;
      const heightFn = opts.heightFn || (() => 0);

      const g = new T.Group();
      const x0 = cx - width / 2;
      const z0 = cz - depth / 2;
      const grid = [];

      for (let ix = 0; ix <= segX; ix++) {
        const col = [];
        const x = x0 + (ix / segX) * width;
        for (let iz = 0; iz <= segZ; iz++) {
          const z = z0 + (iz / segZ) * depth;
          col.push(V(x, heightFn(x, z), z));
        }
        grid.push(col);
      }

      // Top terrain surface + contour lines
      const positions = [];
      const colors = [];
      const contours = [];
      const indexContours = [];
      const meadow = new T.Color(0xe3dbba);
      const forest = new T.Color(0x9fb28a);
      const ridgeRock = new T.Color(0xc8be9e);

      function pushTri(a, b, c) {
        for (const p of [a, b, c]) {
          const slope = Math.abs(heightFn(p.x + 1, p.z) - heightFn(p.x - 1, p.z)) + Math.abs(heightFn(p.x, p.z + 1) - heightFn(p.x, p.z - 1));
          const hum = clamp(0.18 + p.y * 0.025 + 0.04 * Math.sin(p.x * 0.08 + p.z * 0.1), 0, 1);
          const col = meadow.clone().lerp(forest, hum).lerp(ridgeRock, clamp(slope * 0.45, 0, 0.5));
          positions.push(p.x, p.y, p.z);
          colors.push(col.r, col.g, col.b);
        }
        const low = Math.min(a.y, b.y, c.y);
        const high = Math.max(a.y, b.y, c.y);
        for (let lv = Math.ceil(low / 1.5) * 1.5; lv < high; lv += 1.5) {
          const hits = [];
          for (const [p, q] of [[a, b], [b, c], [c, a]]) {
            if ((p.y <= lv) !== (q.y <= lv)) hits.push(p.clone().lerp(q, (lv - p.y) / (q.y - p.y)));
          }
          if (hits.length === 2) {
            const list = Math.round(lv / 1.5) % 4 === 0 ? indexContours : contours;
            hits.forEach(pt => list.push(pt.x, pt.y + 0.07, pt.z));
          }
        }
      }

      for (let ix = 1; ix <= segX; ix++) {
        for (let iz = 1; iz <= segZ; iz++) {
          pushTri(grid[ix - 1][iz - 1], grid[ix - 1][iz], grid[ix][iz - 1]);
          pushTri(grid[ix][iz - 1], grid[ix - 1][iz], grid[ix][iz]);
        }
      }

      const topGeom = new T.BufferGeometry();
      topGeom.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      topGeom.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      topGeom.computeVertexNormals();
      const topMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 });
      const topMesh = new T.Mesh(topGeom, topMat);
      topMesh.receiveShadow = true;
      topMesh.castShadow = false;
      g.add(topMesh);

      if (contours.length) addSegments(g, contours, 0x868565, 0.42);
      if (indexContours.length) addSegments(g, indexContours, 0x676d4c, 0.62);

      // Cutaway geological strata skirt walls on all 4 sides
      const skirtPos = [];
      const skirtUv = [];
      function addSkirtQuad(p0, p1) {
        const b0 = V(p0.x, baseY, p0.z);
        const b1 = V(p1.x, baseY, p1.z);
        skirtPos.push(p0.x, p0.y, p0.z, b0.x, b0.y, b0.z, p1.x, p1.y, p1.z);
        skirtPos.push(p1.x, p1.y, p1.z, b0.x, b0.y, b0.z, b1.x, b1.y, b1.z);
        skirtUv.push(0, 1, 0, 0, 0.25, 1, 0.25, 1, 0, 0, 0.25, 0);
      }

      for (let ix = 1; ix <= segX; ix++) {
        addSkirtQuad(grid[ix - 1][segZ], grid[ix][segZ]); // front
        addSkirtQuad(grid[ix][0], grid[ix - 1][0]); // back
      }
      for (let iz = 1; iz <= segZ; iz++) {
        addSkirtQuad(grid[0][iz - 1], grid[0][iz]); // left
        addSkirtQuad(grid[segX][iz], grid[segX][iz - 1]); // right
      }

      const skirtGeom = new T.BufferGeometry();
      skirtGeom.setAttribute('position', new T.Float32BufferAttribute(skirtPos, 3));
      skirtGeom.setAttribute('uv', new T.Float32BufferAttribute(skirtUv, 2));
      skirtGeom.computeVertexNormals();
      const skirtMesh = new T.Mesh(skirtGeom, mats.strata);
      skirtMesh.receiveShadow = true;
      g.add(skirtMesh);

      // Crisp plinth rim outline
      const rimPts = [];
      for (let ix = 0; ix <= segX; ix++) rimPts.push(grid[ix][segZ].clone().add(V(0, 0.08, 0)));
      for (let iz = segZ; iz >= 0; iz--) rimPts.push(grid[segX][iz].clone().add(V(0, 0.08, 0)));
      for (let ix = segX; ix >= 0; ix--) rimPts.push(grid[ix][0].clone().add(V(0, 0.08, 0)));
      for (let iz = 0; iz <= segZ; iz++) rimPts.push(grid[0][iz].clone().add(V(0, 0.08, 0)));
      addLine(g, rimPts, 0x45493a, 0.55);

      parent.add(g);
      return g;
    }

    /* ---------------- 8. Museum-Grade Helical ACSR Specimen (ch03) ---------------- */
    function makeHelicalACSR(parent) {
      const g = new T.Group();

      // Machined lab plinth & dual cradle supports
      addMesh(g, new T.BoxGeometry(28, 1.1, 14), mats.concrete, { pos: [0, 0.55, 0], edge: true, edgeOpacity: 0.25 });
      for (const cx of [-9.5, 6.5]) {
        addMesh(g, new T.BoxGeometry(1.4, 8.2, 4.2), mats.steelMain, { pos: [cx, 4.8, 0], edge: true });
        addMesh(g, new T.CylinderGeometry(2.1, 2.1, 1.5, 16), mats.steelHardware, {
          pos: [cx, 10, 0],
          rot: [0, 0, Math.PI / 2],
          edge: true
        });
      }

      const acsr = new T.Group();
      acsr.position.set(0, 10, 0);
      g.add(acsr);

      // Magnified JL/G1A-400/35 specimen. Transverse dimensions share a scale;
      // the longitudinal cutbacks expose the layers and the lay pitches are illustrative.
      const scale = 0.14;
      const steelRadius = 2.50 * scale / 2;
      const aluminumRadius = 3.22 * scale / 2;
      addMesh(acsr, new T.CylinderGeometry(steelRadius, steelRadius, 25.5, 12), mats.steelCore, {
        pos: [1.75, 0, 0], rot: [0, 0, Math.PI / 2]
      });
      function strandLayer(count, orbit, radius, end, turns, material) {
        for (let k = 0; k < count; k++) {
          const points = Array.from({ length: 61 }, (_, i) => {
            const t = i / 60;
            const angle = 2 * Math.PI * (k / count + turns * t);
            return V(-11 + (end + 11) * t, orbit * Math.cos(angle), orbit * Math.sin(angle));
          });
          addMesh(acsr, new T.TubeGeometry(new T.CatmullRomCurve3(points), 60, radius, 8, false), material);
        }
      }
      strandLayer(6, 2 * steelRadius, steelRadius, 11, 1.2, mats.steelCore);
      const firstOrbit = 3 * steelRadius + aluminumRadius;
      strandLayer(10, firstOrbit, aluminumRadius, 8, -1, mats.aluminum);
      strandLayer(16, firstOrbit + 2 * aluminumRadius, aluminumRadius, 5, 0.85, mats.aluminum);
      strandLayer(22, firstOrbit + 4 * aluminumRadius, aluminumRadius, 2, -0.7, mats.aluminum);

      // Eccentric crescent ice collar
      const iceCollar = addMesh(acsr, new T.CylinderGeometry(2.45, 2.35, 9.2, 18), mats.ice, {
        pos: [-4.2, -0.25, 0],
        rot: [0, 0, Math.PI / 2],
        edge: true,
        edgeOpacity: 0.25
      });

      parent.add(g);
      return { group: g, iceCollar };
    }

    /* ---------------- 9. Industrial 6-Rotor LiDAR UAV & Stringing Equipment ---------------- */
    function makeIndustrialUAV(color = 0xe8692b) {
      const g = new T.Group();
      const bodyMat = color === 0xe8692b ? mats.accentOrange : mats.accentGreen;
      // Octagonal hub & GPS mast
      addMesh(g, new T.CylinderGeometry(1.05, 0.9, 0.55, 8), bodyMat, { edge: true });
      addMesh(g, new T.CylinderGeometry(0.06, 0.06, 0.65, 6), mats.steelHardware, { pos: [0, 0.55, 0] });
      addMesh(g, new T.CylinderGeometry(0.24, 0.24, 0.14, 10), mats.darkInk, { pos: [0, 0.88, 0] });

      // Dual landing skids
      for (const sz of [-0.85, 0.85]) {
        addMesh(g, new T.CylinderGeometry(0.06, 0.06, 2.0, 6), mats.darkInk, { pos: [0, -0.75, sz], rot: [0, 0, Math.PI / 2] });
        addMesh(g, new T.CylinderGeometry(0.05, 0.05, 0.75, 6), mats.darkInk, { pos: [0.4, -0.45, sz * 0.8], rot: [0.2, 0, -0.2] });
        addMesh(g, new T.CylinderGeometry(0.05, 0.05, 0.75, 6), mats.darkInk, { pos: [-0.4, -0.45, sz * 0.8], rot: [0.2, 0, 0.2] });
      }

      // Underside LiDAR scanner pod + EO/IR gimbal
      addMesh(g, new T.CylinderGeometry(0.36, 0.36, 0.45, 12), mats.steelHardware, { pos: [0.35, -0.42, 0] });
      addMesh(g, new T.SphereGeometry(0.32, 10, 8), mats.darkInk, { pos: [-0.35, -0.44, 0.15] });

      const rotors = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const ax = Math.cos(a) * 2.1;
        const az = Math.sin(a) * 2.1;
        addMesh(g, new T.CylinderGeometry(0.06, 0.08, 1.35, 6), mats.darkInk, {
          pos: [ax * 0.62, 0.08, az * 0.62],
          rot: [0, -a, Math.PI / 2]
        });
        addMesh(g, new T.CylinderGeometry(0.2, 0.2, 0.22, 8), mats.steelHardware, { pos: [ax, 0.22, az] });
        const bladeGroup = new T.Group();
        bladeGroup.position.set(ax, 0.36, az);
        addMesh(bladeGroup, new T.BoxGeometry(1.55, 0.03, 0.14), mats.darkInk, { castShadow: false });
        const blur = new T.Mesh(
          new T.CylinderGeometry(0.82, 0.82, 0.02, 16),
          new T.MeshBasicMaterial({ color: 0xd6e7ec, transparent: true, opacity: 0.35 })
        );
        bladeGroup.add(blur);
        g.add(bladeGroup);
        rotors.push(bladeGroup);
      }
      g.userData.rotors = rotors;
      return g;
    }

    function makeStringingSheave(parent, pos, rot = [0, 0, 0]) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      g.rotation.set(rot[0], rot[1], rot[2]);
      // A grooved rim rides on a transverse axle. The open centre of the
      // suspension frame leaves room for the cable to enter and leave the groove.
      const rim = [[0.73,-0.23],[1.12,-0.23],[1.12,-0.17],[0.88,-0.11],
        [0.84,0],[0.88,0.11],[1.12,0.17],[1.12,0.23],[0.73,0.23],[0.73,-0.23]];
      addMesh(g, new T.LatheGeometry(rim.map(([r,h]) => new T.Vector2(r,h)),32),
        mats.yellowSheave, { rot: [Math.PI / 2,0,0] });
      addMesh(g, new T.CylinderGeometry(0.24,0.24,0.98,12), mats.steelHardware, { rot: [Math.PI / 2,0,0] });
      const spokes = [];
      for (let i=0; i<6; i++) {
        const a = i*Math.PI/3;
        spokes.push(V(0,0,0), V(0.78*Math.cos(a),0.78*Math.sin(a),0));
      }
      addStrutCylinders(g,spokes,0.09,mats.yellowSheave);
      for (const side of [-0.40,0.40]) {
        addMesh(g, new T.BoxGeometry(0.23,1.54,0.12), mats.steelMain, { pos: [0,0.65,side] });
      }
      addMesh(g, new T.BoxGeometry(0.24,0.16,0.92), mats.steelHardware, { pos: [0,1.4,0] });
      parent.add(g);
      return g;
    }

    function makeCrossingScaffold(parent, pos) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      for (const sx of [-11, 11]) {
        for (const sz of [-9, 9]) {
          addMesh(g, new T.CylinderGeometry(0.26, 0.28, 11.5, 8), mats.accentGreen, { pos: [sx, 5.75, sz] });
        }
        addMesh(g, new T.CylinderGeometry(0.14, 0.14, 18, 6), mats.steelBrace, { pos: [sx, 8.8, 0], rot: [Math.PI / 2, 0, 0] });
        addMesh(g, new T.CylinderGeometry(0.12, 0.12, 20, 6), mats.steelBrace, { pos: [sx, 5.8, 0], rot: [0.98, 0, 0] });
      }
      addMesh(g, new T.BoxGeometry(23.5, 0.38, 19.5), mats.yellowSheave, { pos: [0, 11.4, 0], opacity: 0.78, edge: true });
      parent.add(g);
      return g;
    }

    function makeTensionerMachine(parent, pos) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      addMesh(g, new T.BoxGeometry(6.8, 1.4, 4.4), mats.steelMain, { pos: [0, 0.7, 0], edge: true });
      addMesh(g, new T.CylinderGeometry(1.75, 1.75, 2.2, 16), mats.copper, { pos: [-1.4, 2.8, 0], rot: [Math.PI / 2, 0, 0], edge: true });
      addMesh(g, new T.CylinderGeometry(1.35, 1.35, 1.8, 16), mats.yellowSheave, { pos: [1.8, 2.4, 0], rot: [Math.PI / 2, 0, 0], edge: true });
      parent.add(g);
      return g;
    }

    function makePullerMachine(parent, pos) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      addMesh(g, new T.BoxGeometry(6.2, 2.6, 4.2), mats.accentOrange, { pos: [0, 1.3, 0], edge: true });
      addMesh(g, new T.CylinderGeometry(1.2, 1.2, 2.4, 14), mats.steelHardware, { pos: [-1.4, 3.0, 0], rot: [Math.PI / 2, 0, 0], edge: true });
      parent.add(g);
      return g;
    }

    function makeRunningBoard(parent, pos) {
      const g = new T.Group();
      g.position.set(pos[0], pos[1], pos[2]);
      addMesh(g, new T.BoxGeometry(2.8, 0.38, 2.0), mats.accentOrange, { edge: true });
      addMesh(g, new T.ConeGeometry(0.45, 1.6, 6), mats.steelHardware, { pos: [0, -0.95, 0], rot: [Math.PI, 0, 0] });
      parent.add(g);
      return g;
    }

    function addVectorArrow(parent, from, to, colorHex, radius = 0.24) {
      const mat = colorHex === 0xe8692b ? mats.accentOrange : colorHex === 0x215d3f ? mats.accentGreen : mats.steelHardware;
      const dir = to.clone().sub(from);
      const len = Math.max(dir.length(), 0.25);
      const g = new T.Group();
      const shaftLen = Math.max(len - 1.15, 0.25);
      addMesh(g, new T.CylinderGeometry(radius, radius, shaftLen, 10), mat, { pos: [0, shaftLen / 2, 0] });
      addMesh(g, new T.ConeGeometry(radius * 2.3, 1.15, 10), mat, { pos: [0, shaftLen + 0.57, 0] });
      g.position.copy(from);
      g.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
      parent.add(g);
      return g;
    }

    function disposeGroup(group, scene) {
      if (!group) return;
      const geoms = new Set();
      const matsToDispose = new Set();
      const texsToDispose = new Set();
      group.traverse(obj => {
        if (obj.geometry && !obj.geometry.userData?.shared) geoms.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach(m => {
            if (!m.userData?.shared) {
              if (m.map && !m.map.userData?.shared) texsToDispose.add(m.map);
              matsToDispose.add(m);
            }
          });
        }
        if (obj.isInstancedMesh) obj.dispose();
      });
      geoms.forEach(g => g.dispose());
      matsToDispose.forEach(m => m.dispose());
      texsToDispose.forEach(t => t.dispose());
      scene.remove(group);
    }

    sharedSkirtGeo.userData.shared = true;
    sharedCapGeo.userData.shared = true;
    sharedWeightGeo.userData.shared = true;

    const envMap = buildStudioEnv();
    for (const steel of [mats.steelMain, mats.steelBrace, mats.steelHardware]) {
      steel.envMap = envMap;
    }

    return {
      T, V, clamp, envMap, mats, addMesh, addLine, addSegments, addStrutCylinders,
      createDynamicConductor, makeInsulatorString, makeSuspensionClamp, makeTensionClamp,
      makeStockbridgeDamper, makeBundleSpacer, makeConcreteFooting, makeCatHeadTower,
      makeDoubleCircuitTower, makeDrumSuspension, makeStrainTower, getTowerAnchors, makePine, makeStone, makeDioramaPlinth, makeHelicalACSR,
      makeIndustrialUAV, makeStringingSheave, makeCrossingScaffold, makeTensionerMachine,
      makePullerMachine, makeRunningBoard, addVectorArrow, disposeGroup
    };
  };
})();
