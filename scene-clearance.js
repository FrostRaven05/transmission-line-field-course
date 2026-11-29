/* Closest surfaces of the displayed live mesh and grounded tower steel, in metres. */
(function (T) {
  'use strict';
  function boxDistance(a, b) {
    const x = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x);
    const y = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y);
    const z = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z);
    return x*x + y*y + z*z;
  }
  function faces(geometry, matrix, range) {
    const p = geometry.attributes.position, idx = geometry.index;
    const vertices = Array.from({length:p.count}, (_, i) =>
      new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(matrix));
    const at = i => vertices[idx ? idx.getX(i) : i];
    const result = [];
    for (let i = range?.[0] ?? 0; i < (range?.[1] ?? (idx ? idx.count : p.count)); i += 3) {
      const v = [at(i), at(i+1), at(i+2)], tri = new T.Triangle(...v);
      if (tri.getArea() > 1e-12) result.push({v, tri, box:new T.Box3().setFromPoints(v)});
    }
    return result;
  }
  window.makeSteelRuler = function (tower) {
    const parts = [], inst = new T.Matrix4();
    tower.updateWorldMatrix(true, true);
    tower.traverse(mesh => {
      // Tower-frame batches contain angle sections, joint plates and bolts.
      if (!mesh.isInstancedMesh || !mesh.name) return;
      const g = mesh.geometry;
      g.computeBoundingBox();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, inst);
        const matrix = new T.Matrix4().multiplyMatrices(mesh.matrixWorld, inst);
        parts.push({g, matrix, name:mesh.name, box:g.boundingBox.clone().applyMatrix4(matrix)});
      }
    });
    return (meshes, range) => {
      const start = new T.Vector3(), end = new T.Vector3();
      const p = new T.Vector3(), q = new T.Vector3(), ray = new T.Ray();
      let best = Infinity, member = '';
      function consider(a, b, name) {
        const d = a.distanceToSquared(b);
        if (d < best) { best = d; start.copy(a); end.copy(b); member = name; }
      }
      function compare(live, steel, name) {
        // A closest pair on disjoint triangles is vertex/face or edge/edge.
        // Also test edge/face intersections for a zero clearance.
        for (const [from, to, reverse] of [[live,steel,false],[steel,live,true]]) {
          for (let i = 0; i < 3; i++) {
            const a = from.v[i], b = from.v[(i+1)%3];
            to.tri.closestPointToPoint(a, q);
            if (reverse) consider(q, a, name); else consider(a, q, name);
            ray.origin.copy(a);
            ray.direction.subVectors(b,a).normalize();
            const lengthSq = a.distanceToSquared(b);
            if (ray.intersectTriangle(...to.v, false, p) && a.distanceToSquared(p) <= lengthSq) {
              consider(p, p, name);
              return;
            }
            if (reverse) continue;
            for (let j = 0; j < 3; j++) {
              ray.distanceSqToSegment(to.v[j], to.v[(j+1)%3], p, q);
              if (a.distanceToSquared(p) <= lengthSq) consider(p, q, name);
            }
          }
        }
      }
      for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        const live = faces(mesh.geometry, mesh.matrixWorld, range);
        mesh.geometry.computeBoundingBox();
        const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
        const nearby = parts.map(part => ({part, d:boxDistance(box, part.box)})).sort((a,b) => a.d-b.d);
        for (const {part, d} of nearby) {
          if (d >= best) break;
          part.faces ||= faces(part.g, part.matrix);
          for (const a of live) {
            if (boxDistance(a.box, part.box) >= best) continue;
            for (const b of part.faces) if (boxDistance(a.box, b.box) < best) compare(a,b,part.name);
          }
        }
      }
      return {start, end, member, gap:Math.sqrt(best)};
    };
  };
})(window.THREE);
