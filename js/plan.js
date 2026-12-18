// SW MacroForge - Data-Only Build Plan Module (schema: macroforge.buildplan/1)
// Contains zero VBA strings; feeds VbaWriter (and future executors such as C#).
(function (root) {
  'use strict';

  const PLAN_SCHEMA = 'macroforge.buildplan/1';
  const PLAN_GENERATOR_VERSION = '2.7.0';

  function round6(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return val;
    const r = Number(n.toFixed(6));
    return Object.is(r, -0) ? 0 : r;
  }

  function sanitizeNumbersDeep(obj) {
    if (typeof obj === 'number') return round6(obj);
    if (Array.isArray(obj)) return obj.map(sanitizeNumbersDeep);
    if (obj && typeof obj === 'object') {
      const out = {};
      for (const k of Object.keys(obj)) {
        out[k] = sanitizeNumbersDeep(obj[k]);
      }
      return out;
    }
    return obj;
  }

  function computeSpecFingerprint(spec) {
    const s = JSON.stringify({
      shape: spec.shape, plane: spec.plane, od: spec.od, bore: spec.bore, thk: spec.thk,
      width: spec.width, height: spec.height, pockets: spec.pockets,
      points: spec.points, holes: spec.holes, holeQty: spec.holeQty, holeDia: spec.holeDia
    });
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  function computeExpectedMassKg(spec) {
    if (spec.shape === 'PROFILE' && spec.profileGeom) {
      return Math.max(0.0001, spec.profileGeom.massKg);
    }
    const density = Number(spec.density || 2.7);
    let volMm3 = 0;
    if (spec.shape === 'CIRCULAR') {
      volMm3 = Math.PI * (Math.pow(spec.od / 2, 2) - Math.pow((spec.bore || 0) / 2, 2)) * spec.thk;
    } else {
      volMm3 = spec.width * spec.height * spec.thk;
    }
    if (spec.pockets && spec.pockets.n > 0) {
      const p = spec.pockets;
      const halfSec = (Math.PI / p.n) - (p.rib / (2 * p.rin));
      if (halfSec > 0) {
        volMm3 -= p.n * halfSec * (Math.pow(p.rout, 2) - Math.pow(p.rin, 2)) * p.depth;
      }
    }
    if (spec.holes && spec.holes.length > 0) {
      spec.holes.forEach(h => {
        const qty = Array.isArray(h.angles) ? h.angles.length : Number(h.qty || 0);
        const dep = Number(h.depth || spec.thk);
        volMm3 -= qty * Math.PI * Math.pow(Number(h.dia) / 2, 2) * dep;
      });
    }
    if (spec.shape === 'RECTANGULAR' && spec.holeQty > 0) {
      volMm3 -= spec.holeQty * Math.PI * Math.pow(spec.holeDia / 2, 2) * spec.thk;
      if (spec.cbDia > 0 && spec.cbDepth > 0) {
        volMm3 -= spec.holeQty * Math.PI * (Math.pow(spec.cbDia / 2, 2) - Math.pow(spec.holeDia / 2, 2)) * spec.cbDepth;
      }
    }
    if (spec.shape === 'RECTANGULAR' && spec.rectHoles && spec.rectHoles.length > 0) {
      spec.rectHoles.forEach(rh => {
        volMm3 -= Number(rh.qty || 2) * Math.PI * Math.pow(Number(rh.dia || 10) / 2, 2) * spec.thk;
      });
    }
    return Math.max(0.01, volMm3 * density * 1e-6);
  }

  function mapMaterialName(mat) {
    const m = String(mat || '').toUpperCase();
    if (m.includes('7075')) return '7075-T6 (SS)';
    if (m.includes('6061')) return '6061-T6 (SS)';
    if (m.includes('316')) return 'AISI 316';
    if (m.includes('304')) return 'AISI 304';
    if (m.includes('TI-6AL') || m.includes('TITANIUM')) return 'Ti-6Al-4V';
    if (m.includes('CARBON') || m.includes('STEEL')) return 'Plain Carbon Steel';
    return '6061-T6 (SS)';
  }

  function getExpectedEnvelope(spec) {
    const expX = spec.shape === 'CIRCULAR' ? Number(spec.od) : Number(spec.width);
    const expY = spec.shape === 'CIRCULAR' ? Number(spec.od) : Number(spec.height);
    const expT = Number(spec.thk);
    const isProf = spec.shape === 'PROFILE' && spec.profileGeom;
    const plane = isProf ? (spec.plane || 'Front Plane') : 'Top Plane';
    if (plane === 'Top Plane') return { plane, x: expX, y: expT, z: expY };
    if (plane === 'Right Plane') return { plane, x: expT, y: expY, z: expX };
    return { plane: 'Front Plane', x: expX, y: expY, z: expT };
  }

  function classifyNote(note, spec) {
    const s = String(note || '').trim();
    const l = s.toLowerCase();
    if (!s) return 'general';
    if (
      /\b(material|drawn\s*by|part\s*number|revision|rev\s+[a-z0-9]|units?\s*[:=]?\s*mm|all\s+dimensions\s+in\s+mm)\b/.test(l) ||
      (spec && spec.material && l.includes(String(spec.material).toLowerCase()))
    ) {
      return 'covered';
    }
    if (spec && spec.pockets && spec.pockets.n && /\blightening\s+pocket|pocket\b/.test(l) && !/\b(front|side|flatten)\s+view\b/.test(l)) {
      return 'covered';
    }
    if (/\b(break\s+all\s+sharp\s+edges|sharp\s+edges|edge[\s-]?break)\b/.test(l)) {
      return (spec && spec.edgeBreakChamfer) ? 'covered' : 'feature';
    }
    if (/\b(anodi[sz]e|powder\s*coat|paint|plat(e|ing)|nickel|zinc|chrom|bead\s*blast|polish|passivat|black\s*oxide|surface\s+finish|finish\s*:|ra\s*\d|heat\s*treat|harden|coating|galvani[sz]|deburr)\b/.test(l)) {
      return 'finish';
    }
    if (/\b(inspect|cmm|gauge|gage|ndt|x-?ray|ultrasonic|verify|certificat|\bcoc\b|pressure\s+test|leak\s+test|iso\s*2768|gd&t|tolerance|flatness|concentricity|perpendicularity|parallelism|runout|fit\s*:|h7|g6|f7|class\s+[23][ab])\b/.test(l)) {
      return 'inspection';
    }
    if (/\b(feature|fillet|chamfer|bend|flange|rib|slot|pocket|cutout|boss|ear|tab|thread|tap|counterbore|countersink|weld|groove|knurl|keyway|o-?ring|sheet\s*metal|k-?factor|flatten\s+view|front\s+view|side\s+view|top\s+view|hole|arc|radius|dia\s*\d)\b/.test(l)) {
      return 'feature';
    }
    return 'general';
  }

  function categorizeNotes(spec) {
    const groups = { feature: [], finish: [], inspection: [], general: [], covered: [] };
    if (Array.isArray(spec.notes)) {
      spec.notes.forEach(n => {
        const s = String(n || '').trim();
        if (!s) return;
        groups[classifyNote(s, spec)].push(s);
      });
    }
    if (spec.shape === 'RECTANGULAR' && Number(spec.fillet) > 0) {
      groups.feature.push(`Edge fillet R${spec.fillet} mm (comment only; not applied automatically)`);
    }
    return groups;
  }

  function parseEdgeBreak(spec, opts) {
    const rawC = spec.edgeBreakChamfer || (opts && opts.edgeBreakChamfer);
    if (!rawC) return null;
    const size = (rawC === true) ? 0.5 : (typeof rawC === 'object' ? Number(rawC.size || 0.5) : Number(rawC));
    const angle = (typeof rawC === 'object' && rawC.angle) ? Number(rawC.angle) : 45;
    if (!(size > 0)) return null;
    return { size, angle };
  }

  const PlanModule = {
    SCHEMA: PLAN_SCHEMA,
    computeSpecFingerprint,
    computeExpectedMassKg,
    mapMaterialName,
    getExpectedEnvelope,
    classifyNote,
    categorizeNotes,

    fromSpec(spec, opts = {}) {
      const o = {
        useErr: opts.useErr !== false,
        useProps: opts.useProps !== false,
        useConvert: opts.useConvert !== false,
        useStepExport: Boolean(opts.useStepExport),
        instr: opts.instr ? String(opts.instr).trim() : '',
        exportDir: opts.exportDir ? String(opts.exportDir).trim() : 'C:\\Temp\\',
        multiCfgRaw: opts.multiCfgRaw ? String(opts.multiCfgRaw).trim() : '',
        checksPassed: Array.isArray(opts.checksPassed) && opts.checksPassed.length
          ? [...opts.checksPassed]
          : ['Dimensions > 0', 'Syntax Valid'],
        edgeBreakChamfer: opts.edgeBreakChamfer || null
      };

      const isProf = spec.shape === 'PROFILE' && spec.profileGeom;
      const fp = computeSpecFingerprint(spec);
      const env = getExpectedEnvelope(spec);
      const ng = categorizeNotes(spec);
      const notBuilt = ng.feature;
      const documented = { finish: ng.finish, inspection: ng.inspection, general: ng.general };
      const expMass = computeExpectedMassKg(spec);
      const envTol = isProf ? 0.05 : 1.0;
      const massTol = isProf ? Math.max(0.002, expMass * 0.01) : Math.max(0.05, expMass * 0.01);
      const expVol = isProf ? Number(spec.profileGeom.volumeMm3) : null;
      const volTol = expVol !== null ? Math.max(10, expVol * 0.01) : null;
      const eb = parseEdgeBreak(spec, o);

      const steps = [];
      let stepSeq = 0;
      const add = (op, label, data = {}) => {
        stepSeq += 1;
        steps.push({ id: `s${String(stepSeq).padStart(3, '0')}`, op, label, ...data });
      };

      // Document setup
      add('doc.newPart', 'Creating New Part Document');
      add('doc.setUnitsMMGS', 'Setting MMGS units');
      add('doc.suppressDimPrompt', 'Suppressing dimension input dialog');

      // Equations
      if (spec.shape === 'CIRCULAR') {
        add('eq.add', 'Setting Equations Manager', { name: 'Base_OD', value: Number(spec.od) });
        if (spec.bore > 0) add('eq.add', 'Setting Equations Manager', { name: 'Base_Bore', value: Number(spec.bore) });
      } else {
        add('eq.add', 'Setting Equations Manager', { name: 'Base_Width', value: Number(spec.width) });
        add('eq.add', 'Setting Equations Manager', { name: 'Base_Length', value: Number(spec.height) });
      }
      add('eq.add', 'Setting Equations Manager', { name: 'Base_Thk', value: Number(spec.thk) });

      // Custom properties + material
      if (o.useProps) {
        add('prop.add', 'Populating Custom Properties', { name: 'PartNumber', value: String(spec.partNumber) });
        add('prop.add', 'Populating Custom Properties', { name: 'Revision', value: String(spec.rev) });
        add('prop.add', 'Populating Custom Properties', { name: 'Title', value: String(spec.title) });
        add('prop.add', 'Populating Custom Properties', { name: 'MaterialSpec', value: String(spec.material) });
        add('prop.add', 'Populating Custom Properties', { name: 'DrawnBy', value: String(spec.drawn) });
        add('prop.add', 'Populating Custom Properties', { name: 'Date', value: String(spec.date) });
        if (spec.tolerance) add('prop.add', 'Populating Custom Properties', { name: 'ToleranceStandard', value: String(spec.tolerance) });
        if (ng.finish.length) add('prop.add', 'Populating Custom Properties', { name: 'FinishNotes', value: ng.finish.join(' | ') });
        if (ng.inspection.length) add('prop.add', 'Populating Custom Properties', { name: 'InspectionNotes', value: ng.inspection.join(' | ') });
        if (ng.general.length) add('prop.add', 'Populating Custom Properties', { name: 'GeneralNotes', value: ng.general.join(' | ') });
        if (spec.notes && spec.notes.length) add('prop.add', 'Populating Custom Properties', { name: 'DesignNotes', value: spec.notes.join(' | ') });
        add('prop.add', 'Populating Custom Properties', { name: 'GeneratorVersion', value: PLAN_GENERATOR_VERSION });
        add('prop.add', 'Populating Custom Properties', { name: 'SpecFingerprint', value: fp });
        add('material.assign', `Assigning Material (${spec.material})`, {
          name: mapMaterialName(spec.material),
          displayName: String(spec.material),
          databases: ['SolidWorks Materials', 'SOLIDWORKS Materials.sldmat', '']
        });
      }

      // Base geometry
      const expectedFeatures = [];
      const expectedHoleFeats = [];

      if (isProf) {
        const planeName = spec.plane || 'Front Plane';
        add('plane.select', `Selecting ${planeName} for Sketch_Profile`, { name: planeName, byIndex: false, index: 0, errorCode: 103 });
        add('sketch.begin', `Drawing Sketch_Profile (${spec.profileGeom.segments.length} segments)`, { name: 'Sketch_Profile', addToDb: true });
        for (const seg of spec.profileGeom.segments) {
          if (seg.kind === 'line') {
            add('sketch.line', `Drawing Sketch_Profile (${spec.profileGeom.segments.length} segments)`, {
              x1: Number(seg.x1), y1: Number(seg.y1), x2: Number(seg.x2), y2: Number(seg.y2)
            });
          } else {
            add('sketch.arc', `Drawing Sketch_Profile (${spec.profileGeom.segments.length} segments)`, {
              cx: Number(seg.cx), cy: Number(seg.cy), x1: Number(seg.x1), y1: Number(seg.y1), x2: Number(seg.x2), y2: Number(seg.y2), dir: Number(seg.dir)
            });
          }
        }
        add('sketch.end', 'Closing Sketch_Profile', { name: 'Sketch_Profile', fixAll: true, constraint: 'sgFIXED' });
        add('feature.boss', `Extruding Base_Boss (${spec.thk} mm along ${planeName} normal)`, {
          name: 'Base_Boss', depth: Number(spec.thk), reverse: false, planeName
        });
        expectedFeatures.push('Base_Boss');
      } else {
        add('plane.select', 'Selecting Top Plane for Base Feature', { name: 'Top Plane', byIndex: true, index: 2, errorCode: 103 });
        add('sketch.begin', 'Opening Sketch_Base', { name: 'Sketch_Base', addToDb: true });
        if (spec.shape === 'CIRCULAR') {
          add('sketch.circle', `Sketching OD (${spec.od} mm) & Bore (${spec.bore} mm)`, {
            tag: 'OD', cx: 0, cy: 0, r: round6(Number(spec.od) / 2), dia: round6(Number(spec.od)),
            fixCenter: true, centerConstraint: 'sgFIXED',
            addDimension: true, dimOffsetFactor: 0.45,
            dimPos: { x: round6(Number(spec.od) * 0.45), y: round6(Number(spec.od) * 0.45), z: 0 }
          });
          if (spec.bore > 0) {
            add('sketch.circle', `Sketching OD (${spec.od} mm) & Bore (${spec.bore} mm)`, {
              tag: 'Bore', cx: 0, cy: 0, r: round6(Number(spec.bore) / 2), dia: round6(Number(spec.bore)),
              fixCenter: true, centerConstraint: 'sgFIXED',
              addDimension: true, dimOffsetFactor: -0.45,
              dimPos: { x: round6(-Number(spec.bore) * 0.45), y: round6(Number(spec.bore) * 0.45), z: 0 }
            });
          }
        } else {
          add('sketch.centerRect', `Sketching Rectangle (${spec.width} x ${spec.height} mm)`, {
            cx: 0, cy: 0, hw: round6(Number(spec.width) / 2), hh: round6(Number(spec.height) / 2),
            width: round6(Number(spec.width)), height: round6(Number(spec.height)),
            dimensions: [
              { target: 'width', x: 0, y: round6(Number(spec.height) * 0.6), z: 0, factor: 0.6 },
              { target: 'height', x: round6(Number(spec.width) * 0.6), y: 0, z: 0, factor: 0.6 }
            ]
          });
        }
        add('sketch.end', 'Closing Sketch_Base', { name: 'Sketch_Base', fixAll: spec.shape !== 'CIRCULAR', constraint: spec.shape !== 'CIRCULAR' ? 'sgFIXED' : null });
        add('feature.boss', `Extruding Base (${spec.thk} mm)`, {
          name: 'Base_Body', depth: Number(spec.thk), reverse: true, planeName: 'Top Plane'
        });
        expectedFeatures.push('Base_Body');
      }

      // Pockets
      if (spec.pockets && spec.pockets.n) {
        const p = spec.pockets;
        add('plane.select', `Creating Pocket Cut (${p.n}x pockets)`, { name: 'Top Plane', byIndex: true, index: 2, errorCode: 105 });
        add('feature.cutBlind', `Creating Pocket Cut (${p.n}x pockets)`, {
          name: 'Lightening_Pockets', sketchName: 'Sketch_Pockets',
          kind: 'annularPockets', n: Number(p.n), rin: Number(p.rin), rout: Number(p.rout), depth: Number(p.depth), rib: Number(p.rib), errorCode: 106
        });
        expectedFeatures.push('Lightening_Pockets');
      }

      // Holes
      if (spec.shape === 'PROFILE') {
        if (spec.holes && spec.holes.length > 0) {
          const planeName = spec.plane || 'Front Plane';
          add('plane.select', 'Creating Holes_Profile', { name: planeName, byIndex: false, index: 0, errorCode: 115 });
          add('feature.cutThrough', 'Creating Holes_Profile', {
            name: 'Holes_Profile', bothDirections: true, errorCode: 116,
            circles: spec.holes.map(h => ({ cx: Number(h.x), cy: Number(h.y), dia: Number(h.dia), r: Number(h.dia) / 2 }))
          });
          expectedHoleFeats.push('Holes_Profile');
          expectedFeatures.push('Holes_Profile');
        }
      } else if (spec.holes && spec.holes.length > 0) {
        spec.holes.forEach((h, idx) => {
          const tag = String(h.tag || (idx + 1));
          const isThru = !h.depth;
          const featName = `Holes_${tag}`;
          const pcdR = Number(h.pcd) / 2;
          const anglesDeg = Array.isArray(h.angles)
            ? h.angles.map(a => Number(a))
            : Array.from({ length: Number(h.qty) }, (_, i) => Number(h.start || 0) + i * Number(h.step || (360 / Number(h.qty))));
          add('plane.select', `Creating Hole Group ${tag}`, { name: 'Top Plane', byIndex: true, index: 2, errorCode: 110 + idx });
          const cutData = {
            name: featName,
            sketchName: `Sketch_Holes_${tag}`,
            kind: 'pcdHoles',
            idx,
            tag,
            qty: Number(h.qty),
            dia: Number(h.dia),
            pcd: Number(h.pcd),
            start: Number(h.start || 0),
            step: Number(h.step || (360 / Number(h.qty))),
            anglesDeg: Array.isArray(h.angles) ? anglesDeg : null,
            computedCenters: anglesDeg.map(a => ({
              x: Number((pcdR * Math.cos(a * Math.PI / 180)).toFixed(6)),
              y: Number((pcdR * Math.sin(a * Math.PI / 180)).toFixed(6))
            })),
            errorCode: 120 + idx
          };
          if (isThru) {
            add('feature.cutThrough', `Creating Hole Group ${tag}`, { ...cutData, bothDirections: true });
          } else {
            add('feature.cutBlind', `Creating Hole Group ${tag}`, { ...cutData, depth: Number(h.depth) });
          }
          expectedHoleFeats.push(featName);
          expectedFeatures.push(featName);
        });
      } else if (spec.shape === 'RECTANGULAR' && spec.rectHoles && spec.rectHoles.length > 0) {
        spec.rectHoles.forEach((rh, idx) => {
          const tag = rh.tag || String.fromCharCode(65 + idx);
          const inset = Number(rh.inset || 20);
          const dia = Number(rh.dia || 10);
          const qty = Number(rh.qty || 2);
          const side = String(rh.side || 'left').toLowerCase();
          const rx = Number(spec.width) / 2 - inset;
          const ry = Number(spec.height) / 2 - inset;
          const centers = qty === 4
            ? [{ x: rx, y: ry }, { x: -rx, y: ry }, { x: -rx, y: -ry }, { x: rx, y: -ry }]
            : (side === 'right' ? [{ x: rx, y: ry }, { x: rx, y: -ry }] : [{ x: -rx, y: ry }, { x: -rx, y: -ry }]);
          const featName = `Holes_${tag}`;
          add('plane.select', `Creating Rect Hole Group ${tag}`, { name: 'Top Plane', byIndex: true, index: 2, errorCode: 0 });
          add('feature.cutThrough', `Creating Rect Hole Group ${tag}`, {
            name: featName, kind: 'rectHoles', idx, tag, qty, dia, inset, side,
            width: Number(spec.width), height: Number(spec.height),
            computedCenters: centers, bothDirections: true, errorCode: 130 + idx
          });
          expectedHoleFeats.push(featName);
          expectedFeatures.push(featName);
        });
      } else if (spec.shape === 'RECTANGULAR' && spec.holeQty === 4) {
        const hx = Number(spec.width) / 2 - Number(spec.holeInset);
        const hy = Number(spec.height) / 2 - Number(spec.holeInset);
        add('plane.select', 'Creating 4x Corner Thru Holes', { name: 'Top Plane', byIndex: true, index: 2, errorCode: 0 });
        add('feature.cutThrough', 'Creating 4x Corner Thru Holes', {
          name: 'Corner_Holes', kind: 'cornerHoles',
          width: Number(spec.width), height: Number(spec.height),
          inset: Number(spec.holeInset), dia: Number(spec.holeDia),
          computedCenters: [{ x: hx, y: hy }, { x: -hx, y: hy }, { x: -hx, y: -hy }, { x: hx, y: -hy }],
          bothDirections: true, errorCode: 125
        });
        expectedHoleFeats.push('Corner_Holes');
        expectedFeatures.push('Corner_Holes');
        if (spec.cbDia > 0 && spec.cbDepth > 0) {
          add('plane.select', 'Creating 4x Counterbore Cuts', { name: 'Top Plane', byIndex: true, index: 2, errorCode: 0 });
          add('feature.cutBlind', 'Creating 4x Counterbore Cuts', {
            name: 'Counterbore_Cuts', kind: 'counterboreHoles',
            dia: Number(spec.cbDia), depth: Number(spec.cbDepth),
            computedCenters: [{ x: hx, y: hy }, { x: -hx, y: hy }, { x: -hx, y: -hy }, { x: hx, y: -hy }],
            errorCode: 126
          });
          expectedHoleFeats.push('Counterbore_Cuts');
          expectedFeatures.push('Counterbore_Cuts');
        }
      }

      // Edge-break chamfer
      if (eb) {
        add('feature.chamferEdgeBreak', `Applying Edge-Break Chamfer (${eb.size} x ${eb.angle} deg)`, {
          name: 'EdgeBreak_Chamfer', size: eb.size, angle: eb.angle, edges: 'all'
        });
        expectedFeatures.push('EdgeBreak_Chamfer');
      }

      // View & checks
      add('view.rebuild', 'Rebuilding Part & Zooming to Fit');
      add('view.zoomFit', 'Rebuilding Part & Zooming to Fit');

      const expectedCutFeats = expectedHoleFeats.length + (spec.pockets && spec.pockets.n ? 1 : 0);
      const checkItems = [
        { id: 'envelope.x', expected: Number(env.x.toFixed(2)), tol: envTol, unit: 'mm' },
        { id: 'envelope.y', expected: Number(env.y.toFixed(2)), tol: envTol, unit: 'mm' },
        { id: 'envelope.z', expected: Number(env.z.toFixed(2)), tol: envTol, unit: 'mm' }
      ];
      if (isProf) checkItems.push({ id: 'volume', expected: Number(expVol.toFixed(1)), tol: Number(volTol.toFixed(1)), unit: 'mm3' });
      const massDec = isProf ? 4 : 2;
      checkItems.push({ id: 'mass', expected: Number(expMass.toFixed(massDec)), tol: Number(massTol.toFixed(massDec)), unit: 'kg' });
      if (expectedHoleFeats.length > 0) checkItems.push({ id: 'holeFeatures', expected: expectedHoleFeats.length, tol: 0, unit: 'count', names: expectedHoleFeats });
      checkItems.push({ id: 'cutCount', expected: expectedCutFeats, tol: 0, unit: 'count' });
      if (isProf) {
        checkItems.push({ id: 'feature.Base_Boss', expected: 1, tol: 0, unit: 'bool', name: 'Base_Boss' });
        checkItems.push({ id: 'sketchState', expected: 'Fully Defined', tol: 0, unit: 'state', name: 'Sketch_Profile' });
      }
      if (eb) {
        checkItems.push({ id: 'feature.EdgeBreak_Chamfer', expected: 1, tol: 0, unit: 'bool', name: 'EdgeBreak_Chamfer' });
      }
      add('check.group', 'Self-Check Verification', { checks: checkItems });

      // Populate explicit run-order dependsOn references
      const bossStepObj = steps.find(s => s.op === 'feature.boss');
      const sketchEndObj = steps.find(s => s.op === 'sketch.end');
      if (bossStepObj && sketchEndObj) bossStepObj.dependsOn = [sketchEndObj.id];
      const cutStepIds = [];
      for (const st of steps) {
        if (st.op === 'feature.cutBlind' || st.op === 'feature.cutThrough') {
          if (bossStepObj) st.dependsOn = [bossStepObj.id];
          cutStepIds.push(st.id);
        }
      }
      const ebStepObj = steps.find(s => s.op === 'feature.chamferEdgeBreak');
      if (ebStepObj) {
        ebStepObj.dependsOn = cutStepIds.length > 0 ? [...cutStepIds] : (bossStepObj ? [bossStepObj.id] : []);
      }
      const rebuildObj = steps.find(s => s.op === 'view.rebuild');
      const zoomObj = steps.find(s => s.op === 'view.zoomFit');
      const checkObj = steps.find(s => s.op === 'check.group');
      const lastGeomId = ebStepObj ? ebStepObj.id : (cutStepIds.length > 0 ? cutStepIds[cutStepIds.length - 1] : (bossStepObj ? bossStepObj.id : null));
      if (rebuildObj && lastGeomId) rebuildObj.dependsOn = [lastGeomId];
      if (zoomObj && rebuildObj) zoomObj.dependsOn = [rebuildObj.id];
      if (checkObj && zoomObj) checkObj.dependsOn = [zoomObj.id];

      return sanitizeNumbersDeep({
        schema: PLAN_SCHEMA,
        meta: {
          generatorVersion: PLAN_GENERATOR_VERSION,
          fingerprint: fp,
          partNumber: String(spec.partNumber),
          title: String(spec.title),
          revision: String(spec.rev),
          material: String(spec.material),
          density: Number(spec.density || (isProf ? 2.81 : 2.7)),
          units: 'mm',
          shape: String(spec.shape),
          plane: env.plane,
          thk: Number(spec.thk),
          width: Number(spec.width || 0),
          height: Number(spec.height || 0),
          od: Number(spec.od || 0),
          bore: Number(spec.bore || 0),
          filletSpec: Number(spec.fillet || 0),
          chamferSpec: Number(spec.chamfer || 0),
          shellSpec: Number(spec.shell || 0),
          drawn: String(spec.drawn || 'Engineer'),
          date: String(spec.date || ''),
          tolerance: spec.tolerance ? String(spec.tolerance) : '',
          exportPdf: Boolean(spec.exportPdf),
          exportDxf: Boolean(spec.exportDxf),
          profileAreaMm2: isProf ? Number(spec.profileGeom.areaMm2) : null,
          checksPassed: o.checksPassed
        },
        steps,
        expected: {
          envelope: { x: env.x, y: env.y, z: env.z, tol: envTol },
          volumeMm3: expVol,
          massKg: Number(expMass.toFixed(massDec)),
          massTol: Number(massTol.toFixed(massDec)),
          features: expectedFeatures,
          holeFeatures: expectedHoleFeats,
          cutCount: expectedCutFeats
        },
        notBuilt,
        documented
      });
    },

    validate(plan) {
      const errors = [];
      if (!plan || typeof plan !== 'object') return { ok: false, errors: ['Plan must be an object'] };
      if (plan.schema !== PLAN_SCHEMA) errors.push(`Invalid schema: expected ${PLAN_SCHEMA}`);
      if (!plan.meta || typeof plan.meta !== 'object') errors.push('Missing meta object');
      if (!Array.isArray(plan.steps) || plan.steps.length === 0) errors.push('Plan must contain a non-empty steps array');
      if (Array.isArray(plan.steps)) {
        const seen = new Set();
        let prevNum = 0;
        for (const s of plan.steps) {
          if (!s.id || !/^s\d{3,}$/.test(s.id)) errors.push(`Invalid step id: ${s.id}`);
          if (seen.has(s.id)) errors.push(`Duplicate step id: ${s.id}`);
          seen.add(s.id);
          const n = Number(String(s.id || '').slice(1));
          if (n <= prevNum) errors.push(`Step ids out of order at: ${s.id}`);
          prevNum = n;
          if (!s.op || typeof s.op !== 'string') errors.push(`Step ${s.id} missing op`);
          if (typeof s.label !== 'string') errors.push(`Step ${s.id} missing label`);
        }
      }
      if (!plan.expected || !plan.expected.envelope) errors.push('Missing expected.envelope');
      if (!Array.isArray(plan.notBuilt)) errors.push('notBuilt must be an array');
      if (!plan.documented || !Array.isArray(plan.documented.finish) || !Array.isArray(plan.documented.inspection) || !Array.isArray(plan.documented.general)) {
        errors.push('documented must contain finish, inspection, and general arrays');
      }
      if (Array.isArray(plan.steps) && plan.steps.length > 0) {
        const idxByOp = (op) => plan.steps.findIndex(s => s.op === op);
        const allIdxByOp = (op) => plan.steps.reduce((acc, s, i) => (s.op === op ? [...acc, i] : acc), []);
        const newPartIdx = idxByOp('doc.newPart');
        const unitsIdx = idxByOp('doc.setUnitsMMGS');
        const dimPromptIdx = idxByOp('doc.suppressDimPrompt');
        const skBeginIdx = idxByOp('sketch.begin');
        const skEndIdx = idxByOp('sketch.end');
        const bossIdx = idxByOp('feature.boss');
        const ebIdx = idxByOp('feature.chamferEdgeBreak');
        const rebuildIdx = idxByOp('view.rebuild');
        const zoomIdx = idxByOp('view.zoomFit');
        const checkIdx = idxByOp('check.group');
        const cutIndices = [...allIdxByOp('feature.cutBlind'), ...allIdxByOp('feature.cutThrough')];

        if (newPartIdx < 0 || unitsIdx < newPartIdx || dimPromptIdx < unitsIdx) {
          errors.push('Document setup order invalid: doc.newPart -> doc.setUnitsMMGS -> doc.suppressDimPrompt required');
        }
        if (skBeginIdx < 0 || skEndIdx <= skBeginIdx) {
          errors.push('Sketch lifecycle invalid: sketch.begin must precede sketch.end');
        }
        if (bossIdx <= skEndIdx) {
          errors.push('Run-order violation: feature.boss must follow sketch.end');
        }
        for (const ci of cutIndices) {
          if (ci <= bossIdx) errors.push(`Run-order violation: cut at index ${ci} must follow feature.boss`);
        }
        if (ebIdx >= 0) {
          if (ebIdx <= bossIdx) errors.push('Run-order violation: feature.chamferEdgeBreak must follow feature.boss');
          for (const ci of cutIndices) {
            if (ebIdx <= ci) errors.push(`Run-order violation: feature.chamferEdgeBreak must follow all cuts (cut at index ${ci})`);
          }
          if (rebuildIdx >= 0 && ebIdx >= rebuildIdx) {
            errors.push('Run-order violation: feature.chamferEdgeBreak must precede view.rebuild');
          }
        }
        if (rebuildIdx >= 0 && zoomIdx >= 0 && zoomIdx <= rebuildIdx) {
          errors.push('Run-order violation: view.zoomFit must follow view.rebuild');
        }
        if (zoomIdx >= 0 && checkIdx >= 0 && checkIdx <= zoomIdx) {
          errors.push('Run-order violation: check.group must follow view.zoomFit');
        }
        // Validate dependsOn IDs exist and appear earlier in steps
        const posById = {};
        plan.steps.forEach((s, i) => { posById[s.id] = i; });
        plan.steps.forEach((s, i) => {
          if (Array.isArray(s.dependsOn)) {
            for (const depId of s.dependsOn) {
              if (posById[depId] === undefined) {
                errors.push(`Step ${s.id} dependsOn unknown step id: ${depId}`);
              } else if (posById[depId] >= i) {
                errors.push(`Step ${s.id} dependsOn non-preceding step id: ${depId}`);
              }
            }
          }
        });
      }
      return { ok: errors.length === 0, errors };
    }
  };

  root.PlanModule = PlanModule;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PlanModule };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
