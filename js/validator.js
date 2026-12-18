// SW MacroForge - Geometry & Engineering Validator Module
(function (root) {
  const ValidatorModule = {
    readNumStrict(d, keys) {
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(d, k) && d[k] !== undefined && d[k] !== null && String(d[k]).trim() !== '') {
          const n = Number(d[k]);
          return { found: true, key: k, value: n, valid: Number.isFinite(n) };
        }
      }
      return { found: false, key: null, value: undefined, valid: false };
    },

    readStr(d, keys, def) {
      for (const k of keys) {
        if (Object.prototype.hasOwnProperty.call(d, k) && d[k] !== undefined && String(d[k]).trim() !== '') {
          return String(d[k]).trim();
        }
      }
      return def;
    },

    validateProfile(d) {
      const errors = [];
      const badFields = [];
      const warnings = [];
      const checksPassed = [];

      const thkProbe = this.readNumStrict(d, ['thk', 'thickness', 'height_z', 'depth']);
      if (!thkProbe.found || !thkProbe.valid || thkProbe.value <= 0) {
        errors.push('Invalid "thk": thickness must be > 0 mm.');
        badFields.push('thk');
      }
      const thk = thkProbe.found && thkProbe.valid ? thkProbe.value : 50;

      const planeRaw = this.readStr(d, ['plane'], 'Front Plane');
      const planeMap = {
        'front': 'Front Plane', 'front plane': 'Front Plane',
        'top': 'Top Plane', 'top plane': 'Top Plane',
        'right': 'Right Plane', 'right plane': 'Right Plane'
      };
      const plane = planeMap[planeRaw.toLowerCase()];
      if (!plane) {
        errors.push(`Invalid "plane": "${planeRaw}". Use Front Plane, Top Plane, or Right Plane.`);
        badFields.push('plane');
      }

      const rawPts = Array.isArray(d.points) ? d.points : null;
      if (!rawPts || rawPts.length < 3) {
        errors.push('Invalid "points": profile requires at least 3 points.');
        badFields.push('points');
        return { ok: false, errors, badFields, warnings, checksPassed };
      }

      let pts = [];
      for (let i = 0; i < rawPts.length; i++) {
        const pt = rawPts[i];
        if (!pt || typeof pt !== 'object' || !Number.isFinite(Number(pt.x)) || !Number.isFinite(Number(pt.y))) {
          errors.push(`Invalid "points[${i}]": x and y must be finite numbers.`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
        const fillet = pt.fillet !== undefined ? Number(pt.fillet) : 0;
        const chamfer = pt.chamfer !== undefined ? Number(pt.chamfer) : 0;
        if (!Number.isFinite(fillet) || fillet < 0 || !Number.isFinite(chamfer) || chamfer < 0) {
          errors.push(`Invalid "points[${i}]": fillet and chamfer must be >= 0.`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
        if (fillet > 0 && chamfer > 0) {
          errors.push(`Invalid "points[${i}]": a corner can have a fillet or a chamfer, never both.`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
        pts.push({ x: Number(pt.x), y: Number(pt.y), fillet, chamfer });
      }

      // Drop closing duplicate if within 0.01 mm of first point
      if (pts.length > 1 && Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y) <= 0.01) {
        pts.pop();
      }
      if (pts.length < 3) {
        errors.push('Invalid "points": at least 3 distinct points are required after closure.');
        badFields.push('points');
        return { ok: false, errors, badFields, warnings, checksPassed };
      }

      const n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 0.01) {
          errors.push(`Invalid "points": segment ${i + 1} is shorter than 0.01 mm (repeated or too-close neighbour).`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
      }

      // Shoelace area & CCW normalization
      let signedArea2 = 0;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        signedArea2 += (a.x * b.y - b.x * a.y);
      }
      const signedArea = signedArea2 / 2;
      if (Math.abs(signedArea) <= 1e-6) {
        errors.push('Invalid "points": polygon area is <= 1e-6 mm^2 (collinear or degenerate).');
        badFields.push('points');
        return { ok: false, errors, badFields, warnings, checksPassed };
      }
      if (signedArea < 0) {
        pts = pts.slice().reverse();
      }

      // Self-intersection & collinear overlap check
      const eps = 1e-9;
      const cross2 = (ax, ay, bx, by) => ax * by - ay * bx;
      const onSeg = (p, q, r) => (
        q.x <= Math.max(p.x, r.x) + 1e-7 && q.x >= Math.min(p.x, r.x) - 1e-7 &&
        q.y <= Math.max(p.y, r.y) + 1e-7 && q.y >= Math.min(p.y, r.y) - 1e-7
      );
      const segsIntersect = (p1, p2, q1, q2) => {
        const o1 = cross2(p2.x - p1.x, p2.y - p1.y, q1.x - p1.x, q1.y - p1.y);
        const o2 = cross2(p2.x - p1.x, p2.y - p1.y, q2.x - p1.x, q2.y - p1.y);
        const o3 = cross2(q2.x - q1.x, q2.y - q1.y, p1.x - q1.x, p1.y - q1.y);
        const o4 = cross2(q2.x - q1.x, q2.y - q1.y, p2.x - q1.x, p2.y - q1.y);
        if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) return true;
        if (Math.abs(o1) <= 1e-7 && onSeg(p1, q1, p2)) return true;
        if (Math.abs(o2) <= 1e-7 && onSeg(p1, q2, p2)) return true;
        if (Math.abs(o3) <= 1e-7 && onSeg(q1, p1, q2)) return true;
        if (Math.abs(o4) <= 1e-7 && onSeg(q1, p2, q2)) return true;
        return false;
      };

      for (let i = 0; i < n; i++) {
        const a1 = pts[i], a2 = pts[(i + 1) % n];
        for (let j = i + 1; j < n; j++) {
          if (j === i || j === (i + 1) % n || (i === 0 && j === n - 1)) continue;
          const b1 = pts[j], b2 = pts[(j + 1) % n];
          if (segsIntersect(a1, a2, b1, b2)) {
            errors.push(`Invalid "points": self-intersection or overlap between segment ${i + 1} and segment ${j + 1}.`);
            badFields.push('points');
            return { ok: false, errors, badFields, warnings, checksPassed };
          }
        }
      }

      // Corner angles, trims, and exact geometry
      const corners = [];
      for (let i = 0; i < n; i++) {
        const prev = pts[(i - 1 + n) % n];
        const P = pts[i];
        const next = pts[(i + 1) % n];
        const uLen = Math.hypot(prev.x - P.x, prev.y - P.y);
        const vLen = Math.hypot(next.x - P.x, next.y - P.y);
        const ux = (prev.x - P.x) / uLen, uy = (prev.y - P.y) / uLen;
        const vx = (next.x - P.x) / vLen, vy = (next.y - P.y) / vLen;
        const dot = Math.max(-1, Math.min(1, ux * vx + uy * vy));
        if (dot > 1 - 1e-9) {
          errors.push(`Invalid "points[${i}]": adjacent segments overlap colinearly (0 deg foldback).`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
        const theta = Math.acos(dot);
        if ((P.fillet > 0 || P.chamfer > 0) && Math.abs(theta - Math.PI) < (Math.PI / 180)) {
          errors.push(`Invalid "points[${i}]": corner angle is within 1 deg of 180 deg and cannot take a fillet/chamfer.`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
        const t = P.fillet > 0 ? (P.fillet / Math.tan(theta / 2)) : (P.chamfer > 0 ? P.chamfer : 0);
        const cr = cross2(P.x - prev.x, P.y - prev.y, next.x - P.x, next.y - P.y);
        corners.push({ P, ux, uy, vx, vy, theta, t, isConvex: cr > 0, arcDir: cr > 0 ? 1 : -1, fillet: P.fillet, chamfer: P.chamfer });
      }

      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        const t1 = corners[i].t;
        const t2 = corners[(i + 1) % n].t;
        if (t1 + t2 > L - 0.01) {
          errors.push(`Invalid fillet/chamfer on segment ${i + 1}: combined trim ${(t1 + t2).toFixed(2)} mm exceeds segment length ${L.toFixed(2)} - 0.01 mm.`);
          badFields.push('points');
          return { ok: false, errors, badFields, warnings, checksPassed };
        }
      }

      // Build exact lines & arcs + analytical area + true bbox
      let areaMm2 = Math.abs(signedArea);
      const segments = [];
      const cornerGeom = corners.map(c => {
        const T1 = { x: c.P.x + c.ux * c.t, y: c.P.y + c.uy * c.t };
        const T2 = { x: c.P.x + c.vx * c.t, y: c.P.y + c.vy * c.t };
        let arc = null;
        if (c.fillet > 0) {
          const R = c.fillet;
          const bx = c.ux + c.vx, by = c.uy + c.vy;
          const bLen = Math.hypot(bx, by);
          const distC = R / Math.sin(c.theta / 2);
          const cx = c.P.x + (bx / bLen) * distC;
          const cy = c.P.y + (by / bLen) * distC;
          const startAng = Math.atan2(T1.y - cy, T1.x - cx);
          const endAng = Math.atan2(T2.y - cy, T2.x - cx);
          arc = { kind: 'arc', cx, cy, x1: T1.x, y1: T1.y, x2: T2.x, y2: T2.y, r: R, dir: c.arcDir, startAng, endAng };
          const dA = R * R * (1 / Math.tan(c.theta / 2) - (Math.PI - c.theta) / 2);
          areaMm2 += c.isConvex ? -dA : dA;
        } else if (c.chamfer > 0) {
          const dA = 0.5 * c.chamfer * c.chamfer * Math.sin(c.theta);
          areaMm2 += c.isConvex ? -dA : dA;
        }
        return { ...c, T1, T2, arc };
      });

      const normAng = (a) => {
        let r = a % (2 * Math.PI);
        if (r < 0) r += 2 * Math.PI;
        return r;
      };
      const angOnArc = (ang, startAng, endAng, dir) => {
        const a = normAng(ang), s = normAng(startAng), e = normAng(endAng);
        if (dir > 0) {
          const sweep = (e - s + 2 * Math.PI) % (2 * Math.PI);
          const rel = (a - s + 2 * Math.PI) % (2 * Math.PI);
          return rel <= sweep + 1e-7;
        } else {
          const sweep = (s - e + 2 * Math.PI) % (2 * Math.PI);
          const rel = (s - a + 2 * Math.PI) % (2 * Math.PI);
          return rel <= sweep + 1e-7;
        }
      };

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const expandBox = (x, y) => {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      };

      for (let i = 0; i < n; i++) {
        const cur = cornerGeom[i];
        const nxt = cornerGeom[(i + 1) % n];
        if (cur.arc) {
          segments.push(cur.arc);
          expandBox(cur.arc.x1, cur.arc.y1);
          expandBox(cur.arc.x2, cur.arc.y2);
          for (const card of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
            if (angOnArc(card, cur.arc.startAng, cur.arc.endAng, cur.arc.dir)) {
              expandBox(cur.arc.cx + cur.arc.r * Math.cos(card), cur.arc.cy + cur.arc.r * Math.sin(card));
            }
          }
        } else if (cur.chamfer > 0) {
          segments.push({ kind: 'line', x1: cur.T1.x, y1: cur.T1.y, x2: cur.T2.x, y2: cur.T2.y });
          expandBox(cur.T1.x, cur.T1.y);
          expandBox(cur.T2.x, cur.T2.y);
        } else {
          expandBox(cur.P.x, cur.P.y);
        }
        const exitPt = cur.t > 0 ? cur.T2 : cur.P;
        const entryPt = nxt.t > 0 ? nxt.T1 : nxt.P;
        if (Math.hypot(entryPt.x - exitPt.x, entryPt.y - exitPt.y) > 1e-7) {
          segments.push({ kind: 'line', x1: exitPt.x, y1: exitPt.y, x2: entryPt.x, y2: entryPt.y });
        }
      }

      // Sampled boundary for accurate hole-inside-outline check (including arcs)
      const sampledPoly = [];
      for (const seg of segments) {
        if (seg.kind === 'line') {
          sampledPoly.push({ x: seg.x1, y: seg.y1 });
        } else {
          const steps = 16;
          const s = normAng(seg.startAng), e = normAng(seg.endAng);
          const sweep = seg.dir > 0 ? ((e - s + 2 * Math.PI) % (2 * Math.PI)) : -((s - e + 2 * Math.PI) % (2 * Math.PI));
          for (let k = 0; k < steps; k++) {
            const a = seg.startAng + (sweep * k) / steps;
            sampledPoly.push({ x: seg.cx + seg.r * Math.cos(a), y: seg.cy + seg.r * Math.sin(a) });
          }
        }
      }
      const pointInPoly = (qx, qy, poly) => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
          const intersect = ((yi > qy) !== (yj > qy)) && (qx < (xj - xi) * (qy - yi) / ((yj - yi) || 1e-12) + xi);
          if (intersect) inside = !inside;
        }
        return inside;
      };
      const distPointToSeg = (qx, qy, x1, y1, x2, y2) => {
        const dx = x2 - x1, dy = y2 - y1;
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((qx - x1) * dx + (qy - y1) * dy) / l2)) : 0;
        return Math.hypot(qx - (x1 + t * dx), qy - (y1 + t * dy));
      };
      const distPointToArc = (qx, qy, seg) => {
        const ang = Math.atan2(qy - seg.cy, qx - seg.cx);
        if (angOnArc(ang, seg.startAng, seg.endAng, seg.dir)) {
          return Math.abs(Math.hypot(qx - seg.cx, qy - seg.cy) - seg.r);
        }
        return Math.min(Math.hypot(qx - seg.x1, qy - seg.y1), Math.hypot(qx - seg.x2, qy - seg.y2));
      };

      const holes = [];
      if (Array.isArray(d.holes)) {
        for (let i = 0; i < d.holes.length; i++) {
          const h = d.holes[i];
          const hx = Number(h.x), hy = Number(h.y), dia = Number(h.dia);
          if (!Number.isFinite(hx) || !Number.isFinite(hy) || !Number.isFinite(dia) || dia <= 0) {
            errors.push(`Invalid "holes[${i}]": x, y, and dia (> 0) are required.`);
            badFields.push('holes');
            continue;
          }
          if (!pointInPoly(hx, hy, sampledPoly)) {
            errors.push(`Hole ${i + 1} at (${hx}, ${hy}) lies outside the profile outline.`);
            badFields.push('holes');
            continue;
          }
          let minEdgeDist = Infinity;
          for (const seg of segments) {
            const dist = seg.kind === 'line' ? distPointToSeg(hx, hy, seg.x1, seg.y1, seg.x2, seg.y2) : distPointToArc(hx, hy, seg);
            if (dist < minEdgeDist) minEdgeDist = dist;
          }
          if (minEdgeDist < (dia / 2) + 1.0 - 1e-6) {
            errors.push(`Hole ${i + 1} (dia ${dia} mm) requires >= 1.0 mm clearance to the boundary (found ${(minEdgeDist - dia / 2).toFixed(2)} mm).`);
            badFields.push('holes');
            continue;
          }
          holes.push({ x: hx, y: hy, dia });
          areaMm2 -= Math.PI * (dia / 2) * (dia / 2);
        }
        for (let i = 0; i < holes.length; i++) {
          for (let j = i + 1; j < holes.length; j++) {
            const cDist = Math.hypot(holes[i].x - holes[j].x, holes[i].y - holes[j].y);
            const minC = (holes[i].dia / 2) + (holes[j].dia / 2) + 1.0;
            if (cDist < minC - 1e-6) {
              errors.push(`Hole ${i + 1} and Hole ${j + 1} require >= 1.0 mm edge clearance.`);
              badFields.push('holes');
            }
          }
        }
      }

      const ebProf = this.parseEdgeBreakChamfer(d.edgeBreakChamfer, thk, null, errors, badFields);
      if (errors.length > 0) {
        return { ok: false, errors, badFields: [...new Set(badFields)], warnings, checksPassed };
      }

      const density = this.readNumStrict(d, ['density']).value || 2.81;
      const volumeMm3 = areaMm2 * thk;
      const massKg = (volumeMm3 / 1000) * (density / 1000);
      const spec = {
        shape: 'PROFILE',
        type: 'PROFILE',
        units: 'mm',
        plane,
        partNumber: this.readStr(d, ['partNumber', 'part_no', 'partNo', 'pn'], 'SW-PROF-001'),
        rev: this.readStr(d, ['rev', 'revision'], 'A'),
        title: this.readStr(d, ['title', 'name', 'partName'], 'PROFILE_PART'),
        subtitle: this.readStr(d, ['subtitle', 'description'], ''),
        material: this.readStr(d, ['material', 'materialSpec'], 'AL 7075-T6'),
        density,
        drawn: this.readStr(d, ['drawn', 'drawnBy'], 'Engineer'),
        date: this.readStr(d, ['date'], new Date().toISOString().slice(0, 10)),
        thk,
        width: Number((maxX - minX).toFixed(4)),
        height: Number((maxY - minY).toFixed(4)),
        points: pts,
        holes,
        edgeBreakChamfer: ebProf,
        profileGeom: {
          points: pts,
          segments,
          bbox: { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY },
          areaMm2: Number(areaMm2.toFixed(6)),
          volumeMm3: Number(volumeMm3.toFixed(4)),
          massKg: Number(massKg.toFixed(6))
        }
      };

      checksPassed.push('Dimensions > 0', 'Profile Closed & Non-Intersecting');
      if (holes.length > 0) checksPassed.push('Holes Fit (>= 1 mm Clearance)');
      return { ok: true, spec, warnings, checksPassed };
    },

    parseEdgeBreakChamfer(raw, thk, pockets, errors, badFields) {
      if (raw === undefined || raw === null || raw === false) return null;
      let size = 0.5;
      let angle = 45;
      if (raw === true) {
        size = 0.5;
        angle = 45;
      } else if (typeof raw === 'number') {
        size = raw;
        angle = 45;
      } else if (typeof raw === 'object' && !Array.isArray(raw)) {
        size = raw.size !== undefined ? Number(raw.size) : 0.5;
        angle = raw.angle !== undefined ? Number(raw.angle) : 45;
      } else {
        if (errors) errors.push('edgeBreakChamfer must be true, false, a positive number, or { size, angle }.');
        if (badFields) badFields.push('edgeBreakChamfer');
        return null;
      }
      if (!Number.isFinite(size) || size <= 0) {
        if (errors) errors.push(`edgeBreakChamfer size (${raw && typeof raw === 'object' ? raw.size : raw} mm) must be a number > 0.`);
        if (badFields) badFields.push('edgeBreakChamfer');
        return null;
      }
      if (!Number.isFinite(angle) || angle <= 0 || angle >= 90) {
        if (errors) errors.push(`edgeBreakChamfer angle (${angle}°) must be strictly between 0° and 90°.`);
        if (badFields) badFields.push('edgeBreakChamfer');
        return null;
      }
      const limits = [];
      if (Number.isFinite(thk) && thk > 0) {
        limits.push({ label: '25% of thickness', val: thk * 0.25 });
      }
      if (pockets && typeof pockets === 'object') {
        const rib = Number(pockets.rib);
        if (Number.isFinite(rib) && rib > 0) {
          limits.push({ label: '50% of rib width', val: rib * 0.5 });
        }
        const depth = Number(pockets.depth);
        if (Number.isFinite(depth) && depth > 0 && Number.isFinite(thk) && thk > depth) {
          limits.push({ label: '50% of pocket floor', val: (thk - depth) * 0.5 });
        }
      }
      if (limits.length > 0) {
        limits.sort((a, b) => a.val - b.val);
        const minLim = limits[0];
        if (size > minLim.val + 1e-9) {
          if (errors) errors.push(`edgeBreakChamfer size (${size} mm) exceeds max allowed ${minLim.val.toFixed(2)} mm (${minLim.label}).`);
          if (badFields) badFields.push('edgeBreakChamfer');
          return null;
        }
      }
      return { size, angle };
    },

    normalizeAndValidate(d, format) {
      const errors = [];
      const badFields = [];
      const warnings = [];
      const checksPassed = [];

      if (!d || typeof d !== 'object') {
        return { ok: false, errors: ['Design data object is empty or invalid.'], badFields: ['input'], warnings: [], checksPassed: [] };
      }

      const shapeRaw = this.readStr(d, ['shape', 'type', 'geometry'], '').toUpperCase();
      const wProbe = this.readNumStrict(d, ['width', 'w']);
      const hProbe = this.readNumStrict(d, ['height', 'h', 'length', 'len', 'l']);
      const odProbe = this.readNumStrict(d, ['od', 'outerDiameter', 'outer_dia', 'diameter']);
      const boreProbe = this.readNumStrict(d, ['bore', 'innerDiameter', 'inner_dia', 'innerDia']);
      const thkProbe = this.readNumStrict(d, ['thk', 'thickness', 'height_z', 'depth']);

      if (format !== 'FREE-STYLE' && Object.prototype.hasOwnProperty.call(d, 'id')) {
        warnings.push('Ambiguous field "id" ignored: use "partNumber" for part ID and "bore" for inner diameter.');
      }

      let shape = '';
      if (shapeRaw.includes('PROF') || Array.isArray(d.points)) return this.validateProfile(d);
      if (shapeRaw.includes('CIRC')) shape = 'CIRCULAR';
      else if (shapeRaw.includes('RECT')) shape = 'RECTANGULAR';
      else if (wProbe.found || hProbe.found) shape = 'RECTANGULAR';
      else if (odProbe.found) shape = 'CIRCULAR';
      else {
        errors.push('Cannot determine part shape: provide "width" & "length"/"height" (rectangular) or "od" (circular).');
        badFields.push('shape');
      }

      if (shape === 'RECTANGULAR') {
        if (!wProbe.found) {
          errors.push('Missing required "width" (mm).');
          badFields.push('width');
        } else if (!wProbe.valid || wProbe.value <= 0) {
          errors.push(`Invalid ${wProbe.key} (${d[wProbe.key]}): must be a number > 0.`);
          badFields.push(wProbe.key);
        }
        if (!hProbe.found) {
          errors.push('Missing required "length" or "height" (mm).');
          badFields.push('length');
        } else if (!hProbe.valid || hProbe.value <= 0) {
          errors.push(`Invalid ${hProbe.key} (${d[hProbe.key]}): must be a number > 0.`);
          badFields.push(hProbe.key);
        }
      } else if (shape === 'CIRCULAR') {
        if (!odProbe.found) {
          errors.push('Missing required "od" / outer diameter (mm).');
          badFields.push('od');
        } else if (!odProbe.valid || odProbe.value <= 0) {
          errors.push(`Invalid ${odProbe.key} (${d[odProbe.key]}): must be a number > 0.`);
          badFields.push(odProbe.key);
        }
        if (boreProbe.found) {
          if (!boreProbe.valid || boreProbe.value < 0) {
            errors.push(`Invalid ${boreProbe.key} (${d[boreProbe.key]}): must be >= 0.`);
            badFields.push(boreProbe.key);
          } else if (odProbe.valid && boreProbe.value >= odProbe.value) {
            errors.push(`Bore (${boreProbe.value} mm) must be smaller than OD (${odProbe.value} mm).`);
            badFields.push(boreProbe.key);
          }
        }
      }

      if (!thkProbe.found) {
        errors.push('Missing required "thickness" / "thk" (mm).');
        badFields.push('thickness');
      } else if (!thkProbe.valid || thkProbe.value <= 0) {
        errors.push(`Invalid ${thkProbe.key} (${d[thkProbe.key]}): must be a number > 0.`);
        badFields.push(thkProbe.key);
      }

      if (errors.length > 0) {
        return { ok: false, errors, badFields, warnings, checksPassed: [] };
      }

      const optPos = (keys, def) => {
        const r = this.readNumStrict(d, keys);
        if (!r.found) return def;
        if (!r.valid || r.value < 0) {
          errors.push(`Invalid ${r.key} (${d[r.key]}): must be >= 0.`);
          badFields.push(r.key);
          return def;
        }
        return r.value;
      };

      const spec = {
        shape,
        title: this.readStr(d, ['title', 'name', 'partName', 'description'], 'CUSTOM_SW_PART'),
        partNumber: this.readStr(d, ['partNumber', 'part_number', 'pn', 'partNo'], 'SW-PART-001'),
        rev: this.readStr(d, ['rev', 'revision'], 'A'),
        material: this.readStr(d, ['material', 'mat'], 'AL 6061-T6'),
        drawn: this.readStr(d, ['drawn', 'author', 'designer'], 'Engineer'),
        date: this.readStr(d, ['date'], '2026-12-11'),
        od: shape === 'CIRCULAR' ? odProbe.value : 0,
        bore: shape === 'CIRCULAR' && boreProbe.found ? boreProbe.value : 0,
        thk: thkProbe.value,
        width: shape === 'RECTANGULAR' ? wProbe.value : 0,
        height: shape === 'RECTANGULAR' ? hProbe.value : 0,
        density: optPos(['density'], 2.7),
        holeQty: optPos(['holeQty'], 0),
        holeDia: optPos(['holeDia'], 10),
        holeInset: optPos(['holeInset'], 20),
        cbDia: optPos(['cbDia', 'counterboreDia'], 0),
        cbDepth: optPos(['cbDepth', 'counterboreDepth'], 0),
        pockets: d.pockets || null,
        holes: Array.isArray(d.holes) ? d.holes : [],
        rectHoles: Array.isArray(d.rectHoles) ? d.rectHoles : [],
        notes: Array.isArray(d.notes) ? d.notes : [],
        fillet: optPos(['fillet', 'filletRadius', 'edgeFillet'], 0),
        chamfer: optPos(['chamfer', 'chamferSize', 'edgeBreak'], 0),
        edgeBreakChamfer: this.parseEdgeBreakChamfer(d.edgeBreakChamfer, thkProbe.value, d.pockets || null, errors, badFields),
        shell: optPos(['shell', 'wallThickness', 'shellThickness'], 0),
        equations: d.equations || d.globalVariables || null,
        configs: Array.isArray(d.configs || d.configurations) ? (d.configs || d.configurations) : [],
        sheetMetal: d.sheetMetal || null,
        components: Array.isArray(d.components) ? d.components : [],
        massCheck: Boolean(d.massCheck || d.checkMass || d.density),
        exportPdf: Boolean(d.exportPdf),
        exportDxf: Boolean(d.exportDxf),
        _rawMissing: []
      };

      if (spec.shape === 'RECTANGULAR') {
        const minSide = Math.min(spec.width, spec.height);
        if (spec.holeQty > 0) {
          if (spec.holeDia <= 0) {
            errors.push(`Hole diameter (${spec.holeDia} mm) must be > 0.`);
            badFields.push('holeDia');
          } else if (spec.holeDia >= minSide) {
            errors.push(`Hole diameter (${spec.holeDia} mm) does not fit inside ${spec.width} x ${spec.height} mm part.`);
            badFields.push('holeDia');
          } else if (spec.holeInset <= spec.holeDia / 2) {
            errors.push(`Hole inset (${spec.holeInset} mm) must be greater than hole radius (${spec.holeDia / 2} mm).`);
            badFields.push('holeInset');
          } else if (2 * spec.holeInset + spec.holeDia >= minSide) {
            errors.push(`Holes (dia ${spec.holeDia} mm at ${spec.holeInset} mm inset) overlap or exceed ${spec.width} x ${spec.height} mm part.`);
            badFields.push('holeDia');
          }
        }
        if (spec.cbDia > 0) {
          if (spec.cbDia < spec.holeDia) {
            errors.push(`Counterbore diameter (${spec.cbDia} mm) must be >= through-hole diameter (${spec.holeDia} mm).`);
            badFields.push('cbDia');
          } else if (spec.holeInset <= spec.cbDia / 2 || 2 * spec.holeInset + spec.cbDia >= minSide) {
            errors.push(`Counterbore (${spec.cbDia} mm) does not fit inside ${spec.width} x ${spec.height} mm part.`);
            badFields.push('cbDia');
          }
        }
        if (spec.rectHoles && spec.rectHoles.length > 0) {
          spec.rectHoles.forEach((rh, idx) => {
            const dia = Number(rh.dia || 10);
            const inset = Number(rh.inset || 20);
            if (dia <= 0 || dia >= minSide || inset <= dia / 2 || 2 * inset + dia >= minSide) {
              errors.push(`Rect hole group ${rh.tag || idx + 1} (dia ${dia} mm, inset ${inset} mm) does not fit inside ${spec.width} x ${spec.height} mm part.`);
              badFields.push('rectHoles');
            }
          });
        }
      }

      if (spec.shape === 'CIRCULAR' && spec.holes && spec.holes.length > 0) {
        spec.holes.forEach((h, idx) => {
          const dia = Number(h.dia);
          const pcd = Number(h.pcd);
          const qty = Number(h.qty || 1);
          if (!(dia > 0) || !(pcd > 0)) {
            errors.push(`Hole group ${h.tag || idx + 1}: dia and pcd must be > 0.`);
            badFields.push('holes');
            return;
          }
          if (pcd + dia >= spec.od) {
            errors.push(`Hole group ${h.tag || idx + 1}: PCD (${pcd} mm) + hole dia (${dia} mm) exceeds OD (${spec.od} mm).`);
            badFields.push('holes');
          }
          if (spec.bore > 0 && pcd - dia <= spec.bore) {
            errors.push(`Hole group ${h.tag || idx + 1}: PCD (${pcd} mm) - hole dia (${dia} mm) intersects bore (${spec.bore} mm).`);
            badFields.push('holes');
          }
          if (qty * dia >= Math.PI * pcd) {
            errors.push(`Hole group ${h.tag || idx + 1}: ${qty}x Ø${dia} mm holes overlap on Ø${pcd} mm PCD.`);
            badFields.push('holes');
          }
        });
      }

      if (spec.pockets) {
        if (spec.pockets.depth <= 0 || spec.pockets.depth >= spec.thk) {
          errors.push(`Pocket depth (${spec.pockets.depth} mm) must be > 0 and < thickness (${spec.thk} mm).`);
          badFields.push('pockets.depth');
        }
        if (spec.pockets.rout <= spec.pockets.rin) {
          errors.push(`Pocket Rout (${spec.pockets.rout} mm) must exceed Rin (${spec.pockets.rin} mm).`);
          badFields.push('pockets.rout');
        }
        if (spec.shape === 'CIRCULAR') {
          if (spec.pockets.rout >= spec.od / 2) {
            errors.push(`Pocket Rout (${spec.pockets.rout} mm) must be less than outer radius (${spec.od / 2} mm).`);
            badFields.push('pockets.rout');
          }
          if (spec.bore > 0 && spec.pockets.rin <= spec.bore / 2) {
            errors.push(`Pocket Rin (${spec.pockets.rin} mm) must be greater than bore radius (${spec.bore / 2} mm).`);
            badFields.push('pockets.rin');
          }
        }
        if (spec.shape === 'CIRCULAR' && spec.holes && spec.holes.length > 0 && spec.pockets.n > 0) {
          const nP = Number(spec.pockets.n);
          const halfSectorDeg = (180 / nP) - ((Number(spec.pockets.rib) / (2 * Number(spec.pockets.rin))) * (180 / Math.PI));
          spec.holes.forEach((h, idx) => {
            const hr = Number(h.pcd) / 2;
            const hrad = Number(h.dia) / 2;
            if (hr + hrad > spec.pockets.rin && hr - hrad < spec.pockets.rout) {
              const holeHalfDeg = (hrad / Math.max(hr, 1)) * (180 / Math.PI);
              const angles = Array.isArray(h.angles)
                ? h.angles.map(Number)
                : Array.from({ length: Number(h.qty || 1) }, (_, k) => Number(h.start || 0) + k * Number(h.step || (360 / Number(h.qty || 1))));
              const hitsPocket = angles.some(deg => {
                const a = ((deg % 360) + 360) % 360;
                for (let k = 0; k < nP; k++) {
                  const pCenter = (k * 360) / nP;
                  let diff = Math.abs(a - pCenter);
                  if (diff > 180) diff = 360 - diff;
                  if (diff < halfSectorDeg + holeHalfDeg) return true;
                }
                return false;
              });
              if (hitsPocket) {
                warnings.push(`Hole group ${h.tag || idx + 1} (R=${hr.toFixed(1)} mm) lands inside an annular pocket cutout (${spec.pockets.rin}–${spec.pockets.rout} mm).`);
              }
            }
          });
        }
      }

      if (spec.cbDepth > 0 && spec.cbDepth >= spec.thk) {
        errors.push(`Counterbore depth (${spec.cbDepth} mm) must be less than thickness (${spec.thk} mm).`);
        badFields.push('cbDepth');
      }

      if (errors.length > 0) {
        return { ok: false, errors, badFields, warnings, checksPassed: [] };
      }

      if (spec.shape === 'RECTANGULAR' && spec.holeQty > 0 && spec.holeInset < 1.5 * spec.holeDia) {
        warnings.push(`Edge distance (${spec.holeInset} mm) is less than 1.5× hole diameter (${(1.5 * spec.holeDia).toFixed(1)} mm).`);
      }
      if (!d.partNumber && !d.part_number && !d.pn && !d.partNo) {
        warnings.push('Company Standard: PartNumber is missing (using SW-PART-001).');
      }

      checksPassed.push('Dimensions > 0');
      checksPassed.push(shape === 'CIRCULAR' ? 'Bore < OD' : 'Width & Length Valid');
      if (spec.holeQty > 0 || (spec.holes && spec.holes.length) || (spec.rectHoles && spec.rectHoles.length) || spec.pockets) {
        checksPassed.push('Holes & Pockets Fit');
      }

      return { ok: true, spec, warnings, checksPassed };
    }
  };

  function normalizeSpec(d) {
    const res = ValidatorModule.normalizeAndValidate(d);
    return res.ok ? res.spec : null;
  }

  function runEngineeringSanityChecks(spec) {
    if (!spec) return { warnings: [], checksPassed: [] };
    const warnings = [];
    if (spec.partNumber === 'SW-PART-001') warnings.push('Company Standard: PartNumber is missing or default.');
    return { warnings, checksPassed: ['Dimensions > 0'] };
  }

  root.ValidatorModule = ValidatorModule;
  root.normalizeSpec = normalizeSpec;
  root.runEngineeringSanityChecks = runEngineeringSanityChecks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ValidatorModule, normalizeSpec, runEngineeringSanityChecks };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
