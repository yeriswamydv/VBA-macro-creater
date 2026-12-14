// SW MacroForge - VBA Highlighter, 2D SVG Schematic & Guarded Three.js 3D Preview
// =========================================================================
    // VBA SYNTAX HIGHLIGHTER
    // =========================================================================
    let highlightedVbaLines = new Set();
    function highlightVBA(code) {
      const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return code.split('\n').map(line => {
        let out = esc(line);
        const cmtIdx = out.indexOf("'");
        let codePart = cmtIdx >= 0 ? out.slice(0, cmtIdx) : out;
        let cmtPart = cmtIdx >= 0 ? `<span class="vba-cmt">${out.slice(cmtIdx)}</span>` : '';

        codePart = codePart.replace(/"([^"]*)"/g, '<span class="vba-str">"$1"</span>');
        codePart = codePart.replace(/\b(Option Explicit|Sub|End Sub|Exit Sub|Dim|As|Const|Private|If|Then|Else|For|To|Next|Not|On Error GoTo|Nothing|True|False|Array|LBound|UBound|Set|MsgBox|Debug\.Print|Err\.Raise)\b/g, '<span class="vba-kw">$1</span>');
        codePart = codePart.replace(/\b(Double|Long|String|Boolean|Variant)\b/g, '<span class="vba-type">$1</span>');
        codePart = codePart.replace(/\b(SldWorks\.SldWorks|SldWorks\.ModelDoc2|SldWorks\.PartDoc|SldWorks\.AssemblyDoc|SldWorks\.DrawingDoc|SldWorks\.SketchManager|SldWorks\.FeatureManager|SldWorks\.CustomPropertyManager|SldWorks\.Feature|SldWorks\.SelectionMgr|FeatureExtrusion2|FeatureCut4|FeatureRevolve2|FeatureFillet3|FeatureChamfer|FeatureCircularPattern4|FeatureLinearPattern4|HoleWizard5|SelectByID2|CreateCircleByRadius|CreateCenterRectangle|CreateLine|CreateArc|CreatePolygon|CreateSlot|InsertSketch|ViewZoomtofit2|ForceRebuild3|EditRebuild3|AddComponent5|AddMate5|CreateDrawViewFromModelView3|InsertBomTable4|SetMaterialPropertyName2|SaveAs|Add3|InsertProtrusionBlend|InsertProtrusionSwept4|InsertFeatureShell|InsertRib2|InsertDraft|FeatureMirror|InsertRefPlane|InsertAxis2|GetEquationMgr|AddConfiguration3|GetMassProperties2|InsertSheetMetalBaseFlange2|InsertSheetMetalEdgeFlange|ExportFlatPatternView|InsertStructuralWeldment4|SetSuppression2|ReplaceComponents2|ToolsCheckInterference2|AddDimension2|InsertBalloon2|CreateSectionViewAt5|CreateDetailViewAt4|SetupSheet5|GetSelectedObject6|FirstFeature|GetNextFeature|GetBodies2|SldWorks\.EquationMgr|SketchFillet2|InsertHelix|InsertOffsetSurface|InsertSewRefSurface|InsertTrimSurface|InsertPartingLine|CreateExplodedView|GetPackAndGo|SavePackAndGo|InsertGtol|InsertWeldSymbol3|InsertSurfaceFinishSymbol3|InsertRevisionTable2|GetExportFileData)\b/g, '<span class="vba-api">$1</span>');
        return codePart + cmtPart;
      }).map((htmlLine, idx) => `<div class="vba-line ${highlightedVbaLines.has(idx + 1) ? 'vba-line-changed' : ''}"><span class="vba-ln">${idx + 1}</span><span class="vba-lc">${htmlLine || ' '}</span></div>`).join('');
    }

// =========================================================================
    // 2D SCHEMATIC & PARAMETER CARDS RENDERER
    // =========================================================================
    let previewMode = 'iso';
    let showEdgeAngles = false;
    let isoYaw = 45;    // degrees around Z
    let isoPitch = 35;  // degrees tilt

    function isoPt(x, y, z) {
      const yRad = (isoYaw * Math.PI) / 180;
      const pRad = (isoPitch * Math.PI) / 180;
      const x1 = x * Math.cos(yRad) - y * Math.sin(yRad);
      const y1 = x * Math.sin(yRad) + y * Math.cos(yRad);
      const y2 = y1 * Math.sin(pRad) - z * Math.cos(pRad);
      return [x1, y2];
    }

    function renderIsoSvg(spec) {
      let svg = '';
      if (spec.shape === 'CIRCULAR') {
        const rOut = spec.od / 2;
        const rIn = spec.bore / 2;
        const thk = Math.max(spec.thk, 5);
        const s = 260 / Math.max(rOut, thk, 20);
        const R = rOut * s;
        const r = rIn * s;
        const Z = Math.min(thk * s, 140);

        const ellipsePath = (rad, zOff) => {
          const pts = [];
          for (let i = 0; i <= 48; i++) {
            const a = (i / 48) * Math.PI * 2;
            const [px, py] = isoPt(rad * Math.cos(a), rad * Math.sin(a), zOff);
            pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
          }
          return pts.join(' ') + ' Z';
        };

        // Side wall cylinder shell (front half)
        const sidePts = [];
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI + Math.PI * 0.25;
          const [px, py] = isoPt(R * Math.cos(a), R * Math.sin(a), Z / 2);
          sidePts.push([px, py]);
        }
        const [pL1x, pL1y] = isoPt(R * Math.cos(Math.PI * 0.25), R * Math.sin(Math.PI * 0.25), -Z / 2);
        const [pR1x, pR1y] = isoPt(R * Math.cos(Math.PI * 1.25), R * Math.sin(Math.PI * 1.25), -Z / 2);
        svg += `<path d="${ellipsePath(R, -Z / 2)}" fill="#0f172a" stroke="#1e3a5f" stroke-width="1.5" />`;
        svg += `<path d="M ${pL1x.toFixed(1)} ${pL1y.toFixed(1)} L ${sidePts[0][0].toFixed(1)} ${sidePts[0][1].toFixed(1)} ` +
          sidePts.map(p => `L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') +
          ` L ${pR1x.toFixed(1)} ${pR1y.toFixed(1)} Z" fill="#162235" stroke="#38bdf8" stroke-width="1.5" />`;

        // Top ring face
        svg += `<path d="${ellipsePath(R, Z / 2)}" fill="#1e293b" stroke="#38bdf8" stroke-width="2.2" />`;
        if (r > 0) {
          svg += `<path d="${ellipsePath(r, -Z / 2)}" fill="#020617" stroke="#334155" stroke-width="1.2" stroke-dasharray="4 3" />`;
          svg += `<path d="${ellipsePath(r, Z / 2)}" fill="#020617" stroke="#60a5fa" stroke-width="2" />`;
        }

        // Pockets on top face
        if (spec.pockets && spec.pockets.n) {
          const p = spec.pockets;
          for (let i = 0; i < p.n; i++) {
            const cA = (i * 2 * Math.PI) / p.n;
            const halfS = (Math.PI / p.n) - (p.rib / (2 * p.rin));
            const r1 = p.rin * s, r2 = p.rout * s;
            const pts = [];
            for (let k = 0; k <= 6; k++) {
              const a = (cA - halfS) + (k / 6) * (2 * halfS);
              pts.push(isoPt(r2 * Math.cos(a), r2 * Math.sin(a), Z / 2));
            }
            for (let k = 6; k >= 0; k--) {
              const a = (cA - halfS) + (k / 6) * (2 * halfS);
              pts.push(isoPt(r1 * Math.cos(a), r1 * Math.sin(a), Z / 2));
            }
            svg += `<polygon points="${pts.map(pt => pt.map(v => v.toFixed(1)).join(',')).join(' ')}" fill="#0f172a" stroke="#94a3b8" stroke-width="1.3" />`;
          }
        }

        // Holes on top face
        if (spec.holes) {
          spec.holes.forEach((h, idx) => {
            const pcdR = (h.pcd / 2) * s;
            const hr = Math.max((h.dia / 2) * s, 3);
            const color = idx === 0 ? '#34d399' : '#fbbf24';
            const count = Array.isArray(h.angles) ? h.angles.length : h.qty;
            for (let i = 0; i < count; i++) {
              const deg = Array.isArray(h.angles) ? h.angles[i] : ((h.start || 0) + i * (h.step || 360 / count));
              const rad = (deg * Math.PI) / 180;
              const [hx, hy] = isoPt(pcdR * Math.cos(rad), pcdR * Math.sin(rad), Z / 2);
              svg += `<ellipse cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" rx="${hr.toFixed(1)}" ry="${(hr * 0.58).toFixed(1)}" fill="#020617" stroke="${color}" stroke-width="1.4" />`;
            }
          });
        }
        svg += `<text x="0" y="290" text-anchor="middle" fill="#38bdf8" font-size="22" font-family="monospace">ISO · OD ${spec.od} · THK ${spec.thk} mm</text>`;
      } else {
        const W = spec.width, H = spec.height, T = Math.max(spec.thk, 5);
        const s = 280 / Math.max(W, H, T, 20);
        const hw = (W * s) / 2, hh = (H * s) / 2, Z = Math.min(T * s, 120);

        const t1 = isoPt(-hw, -hh, Z / 2), t2 = isoPt(hw, -hh, Z / 2), t3 = isoPt(hw, hh, Z / 2), t4 = isoPt(-hw, hh, Z / 2);
        const b2 = isoPt(hw, -hh, -Z / 2), b3 = isoPt(hw, hh, -Z / 2), b4 = isoPt(-hw, hh, -Z / 2);
        const poly = (pts) => pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');

        // Right face & Front face
        svg += `<polygon points="${poly([t2, t3, b3, b2])}" fill="#162235" stroke="#38bdf8" stroke-width="1.8" />`;
        svg += `<polygon points="${poly([t4, t3, b3, b4])}" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8" />`;
        // Top face
        svg += `<polygon points="${poly([t1, t2, t3, t4])}" fill="#1e293b" stroke="#38bdf8" stroke-width="2.2" />`;

        if (spec.rectHoles && spec.rectHoles.length > 0) {
          spec.rectHoles.forEach((rh, idx) => {
            const hx = (W / 2 - Number(rh.inset || 20)) * s;
            const hy = (H / 2 - Number(rh.inset || 20)) * s;
            const hr = Math.max((Number(rh.dia || 10) / 2) * s, 4);
            const color = idx === 0 ? '#34d399' : '#fbbf24';
            const pts = rh.qty === 4 ? [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]]
              : (String(rh.side).toLowerCase() === 'right' ? [[hx,-hy],[hx,hy]] : [[-hx,-hy],[-hx,hy]]);
            pts.forEach(([x,y]) => {
              const [px, py] = isoPt(x, y, Z / 2);
              svg += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${hr.toFixed(1)}" ry="${(hr * 0.58).toFixed(1)}" fill="#020617" stroke="${color}" stroke-width="1.8" />`;
            });
          });
        }
        if (spec.holeQty === 4) {
          const hx = (W / 2 - spec.holeInset) * s;
          const hy = (H / 2 - spec.holeInset) * s;
          const hr = Math.max((spec.holeDia / 2) * s, 4);
          [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]].forEach(([x,y]) => {
            const [px, py] = isoPt(x, y, Z / 2);
            if (spec.cbDia > 0) {
              const cbr = Math.max((spec.cbDia / 2) * s, hr + 4);
              svg += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${cbr.toFixed(1)}" ry="${(cbr * 0.58).toFixed(1)}" fill="#0f172a" stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="3 2" />`;
            }
            svg += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${hr.toFixed(1)}" ry="${(hr * 0.58).toFixed(1)}" fill="#020617" stroke="#34d399" stroke-width="1.8" />`;
          });
        }
        svg += `<text x="0" y="280" text-anchor="middle" fill="#38bdf8" font-size="22" font-family="monospace">ISO · ${spec.width} × ${spec.height} × ${spec.thk} mm</text>`;
      }
      const ox = -290, oy = 240, ax = 42;
      const [xx, xy] = isoPt(ax, 0, 0), [yx, yy] = isoPt(0, ax, 0), [zx, zy] = isoPt(0, 0, ax);
      svg += `<g>`;
      svg += `<line x1="${ox}" y1="${oy}" x2="${ox + xx}" y2="${oy + xy}" stroke="#f87171" stroke-width="2" />`;
      svg += `<text x="${ox + xx + 8}" y="${oy + xy + 4}" fill="#f87171" font-size="16" font-weight="bold">X</text>`;
      svg += `<line x1="${ox}" y1="${oy}" x2="${ox + yx}" y2="${oy + yy}" stroke="#34d399" stroke-width="2" />`;
      svg += `<text x="${ox + yx - 16}" y="${oy + yy + 4}" fill="#34d399" font-size="16" font-weight="bold">Y</text>`;
      svg += `<line x1="${ox}" y1="${oy}" x2="${ox + zx}" y2="${oy + zy}" stroke="#60a5fa" stroke-width="2" />`;
      svg += `<text x="${ox + zx - 5}" y="${oy + zy - 6}" fill="#60a5fa" font-size="16" font-weight="bold">Z</text>`;
      svg += `</g>`;
      return svg;
    }

    // =========================================================================
    // THREE.JS REAL 3D SHADED SOLID MODEL PREVIEW (WITH POCKETS & COUNTERBORES)
    // =========================================================================
    let threeScene = null, threeCamera = null, threeRenderer = null, threeGroup = null;
    let orbitTheta = 0.75, orbitPhi = 0.95, orbitDist = 2.6;

    function initThreeIfNeeded() {
      const wrap = document.getElementById('threePreviewWrap');
      if (!wrap || typeof THREE === 'undefined') return false;
      if (threeRenderer) return true;
      try {
        threeScene = new THREE.Scene();
        const isLightTheme = (typeof document !== 'undefined' && document.body.getAttribute('data-theme') === 'light');
        threeScene.background = new THREE.Color(isLightTheme ? 0xe2e8f0 : 0x020617);
        const w = wrap.clientWidth || 560, h = wrap.clientHeight || 360;
        threeCamera = new THREE.PerspectiveCamera(40, w / h, 0.01, 100);
        threeRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
        threeRenderer.localClippingEnabled = true;
        if (!sectionClipPlane) sectionClipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10);
        threeRenderer.setSize(w, h);
        threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        wrap.innerHTML = '';
        wrap.appendChild(threeRenderer.domElement);

        threeScene.add(new THREE.AmbientLight(0xcbd5e1, 0.65));
        const dir1 = new THREE.DirectionalLight(0xffffff, 0.9);
        dir1.position.set(3, 5, 4);
        threeScene.add(dir1);
        const dir2 = new THREE.DirectionalLight(0x38bdf8, 0.4);
        dir2.position.set(-4, -3, 2);
        threeScene.add(dir2);

        threeGroup = new THREE.Group();
        threeScene.add(threeGroup);
        threeScene.add(new THREE.AxesHelper(0.35));
        window.swThreeGrid = new THREE.GridHelper(2.2, 16, isLightTheme ? 0x94a3b8 : 0x334155, isLightTheme ? 0xcbd5e1 : 0x1e293b);
        window.swThreeGrid.position.y = -0.35;
        threeScene.add(window.swThreeGrid);

        window.addEventListener('resize', () => {
          if (!threeRenderer || !wrap.clientWidth) return;
          threeCamera.aspect = wrap.clientWidth / (wrap.clientHeight || 360);
          threeCamera.updateProjectionMatrix();
          threeRenderer.setSize(wrap.clientWidth, wrap.clientHeight || 360);
          renderThreeScene();
        });
        return true;
      } catch (e) {
        return false;
      }
    }

    function updateThreeCamera() {
      if (!threeCamera) return;
      const dist = orbitDist / Math.max(previewZoom, 0.35);
      threeCamera.position.set(
        dist * Math.sin(orbitPhi) * Math.cos(orbitTheta),
        dist * Math.cos(orbitPhi),
        dist * Math.sin(orbitPhi) * Math.sin(orbitTheta)
      );
      threeCamera.lookAt(0, 0, 0);
    }

    function renderThreeScene() {
      if (!threeRenderer || !threeScene || !threeCamera) return;
      updateThreeCamera();
      threeRenderer.render(threeScene, threeCamera);
    }

    function makeCirclePath(cx, cy, r, cw = true) {
      const p = new THREE.Path();
      p.absarc(cx, cy, r, 0, Math.PI * 2, cw);
      return p;
    }

    let threeDisplayMode = 'shaded';
    let sectionCutPct = 100;
    let sectionClipPlane = null;

    function addExtrudedLayer(shape, depth, zStart, colorHex) {
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 });
      const isWire = threeDisplayMode === 'wire';
      const isXray = threeDisplayMode === 'xray';
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        metalness: 0.42,
        roughness: 0.38,
        wireframe: isWire,
        transparent: isXray,
        opacity: isXray ? 0.38 : 1.0,
        side: THREE.DoubleSide,
        clippingPlanes: (sectionCutPct < 100 && sectionClipPlane) ? [sectionClipPlane] : []
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = zStart;
      threeGroup.add(mesh);

      const edges = new THREE.EdgesGeometry(geo, 25);
      const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, clippingPlanes: (sectionCutPct < 100 && sectionClipPlane) ? [sectionClipPlane] : [] }));
      line.rotation.x = -Math.PI / 2;
      line.position.y = zStart;
      threeGroup.add(line);
    }

    // =========================================================================
    // VBA-TO-3D GEOMETRY PARSER (RENDERS CUSTOM AI/MANUAL VBA IN 3D PREVIEW)
    // =========================================================================
    function evalVbaExpr(expr, vars) {
      let e = String(expr || '').trim().replace(/#/g, '');
      if (!e) return NaN;
      // Replace known variables longest-first
      const keys = Object.keys(vars).sort((a, b) => b.length - a.length);
      for (const k of keys) {
        e = e.replace(new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'g'), String(vars[k]));
      }
      e = e.replace(/\bCos\s*\(/gi, 'Math.cos(').replace(/\bSin\s*\(/gi, 'Math.sin(').replace(/\bAtn\s*\(/gi, 'Math.atan(');
      if (!/^[0-9eE.+\-*/()\sMathcosinab.]+$/.test(e)) return NaN;
      try {
        const v = Function('"use strict"; return (' + e + ');')();
        return typeof v === 'number' && isFinite(v) ? v : NaN;
      } catch (err) {
        return NaN;
      }
    }

    function parseVbaFor3D(code) {
      if (!code) return null;
      const vars = { MM_TO_M: 0.001, PI: Math.PI };
      const lines = code.split(/\r?\n/);
      const segments = [];
      const circles = [];
      const slots = [];
      const extrudeDepths = [];
      let extrudeDepth = NaN;

      // Join line continuations (" _")
      const joined = [];
      let buf = '';
      for (const raw of lines) {
        const t = raw.split("'")[0].trim();
        if (!t) continue;
        if (t.endsWith(' _')) {
          buf += t.slice(0, -1) + ' ';
        } else {
          joined.push(buf + t);
          buf = '';
        }
      }

      for (const line of joined) {
        // Const / Variable assignment: e.g. x1 = 60 * MM_TO_M : y1 = 0
        const parts = line.split(':');
        for (const p of parts) {
          const mConst = p.trim().match(/^(?:Private\s+|Public\s+)?Const\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:As\s+\w+\s*)?=\s*(.+)$/i);
          if (mConst) {
            const val = evalVbaExpr(mConst[2], vars);
            if (!isNaN(val)) vars[mConst[1]] = val;
            continue;
          }
          const mAssign = p.trim().match(/^(?:Let\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/i);
          if (mAssign && !/^(?:Set|If|For|Dim|On|Exit|Sub|Function)$/i.test(mAssign[1])) {
            const val = evalVbaExpr(mAssign[2], vars);
            if (!isNaN(val)) vars[mAssign[1]] = val;
          }
        }

        // CreateLine (6 args or 4 args)
        const mLine = line.match(/\.CreateLine\s+(.+)$/i);
        if (mLine) {
          const args = mLine[1].split(',').map(a => evalVbaExpr(a, vars));
          if (args.length >= 6 && !isNaN(args[0]) && !isNaN(args[1]) && !isNaN(args[3]) && !isNaN(args[4])) {
            segments.push({ x1: args[0], y1: args[1], x2: args[3], y2: args[4] });
          } else if (args.length >= 4 && !isNaN(args[0]) && !isNaN(args[1]) && !isNaN(args[2]) && !isNaN(args[3])) {
            segments.push({ x1: args[0], y1: args[1], x2: args[2], y2: args[3] });
          }
        }

        // CreateArc cx, cy, cz, x1, y1, z1, x2, y2, z2, dir
        const mArc = line.match(/\.CreateArc\s+(.+)$/i);
        if (mArc) {
          const a = mArc[1].split(',').map(v => evalVbaExpr(v, vars));
          if (a.length >= 10 && !isNaN(a[0]) && !isNaN(a[1]) && !isNaN(a[3]) && !isNaN(a[4]) && !isNaN(a[6]) && !isNaN(a[7])) {
            const cx = a[0], cy = a[1], r = Math.hypot(a[3] - cx, a[4] - cy);
            let ang1 = Math.atan2(a[4] - cy, a[3] - cx);
            let ang2 = Math.atan2(a[7] - cy, a[6] - cx);
            const ccw = a[9] >= 0;
            if (ccw && ang2 <= ang1) ang2 += Math.PI * 2;
            if (!ccw && ang2 >= ang1) ang2 -= Math.PI * 2;
            const steps = 12;
            let px = a[3], py = a[4];
            for (let k = 1; k <= steps; k++) {
              const ang = ang1 + (k / steps) * (ang2 - ang1);
              const nx = cx + r * Math.cos(ang), ny = cy + r * Math.sin(ang);
              segments.push({ x1: px, y1: py, x2: nx, y2: ny });
              px = nx; py = ny;
            }
          }
        }

        // CreateCircle cx, cy, cz, px, py, pz
        const mCircPt = line.match(/\.CreateCircle\s+(.+)$/i);
        if (mCircPt) {
          const a = mCircPt[1].split(',').map(v => evalVbaExpr(v, vars));
          if (a.length >= 6 && !isNaN(a[0]) && !isNaN(a[1]) && !isNaN(a[3]) && !isNaN(a[4])) {
            const r = Math.hypot(a[3] - a[0], a[4] - a[1]);
            if (r > 0) circles.push({ x: a[0], y: a[1], r });
          }
        }

        // CreateCircleByRadius cx, cy, cz, r
        const mCirc = line.match(/\.CreateCircleByRadius\s+(.+)$/i);
        if (mCirc) {
          const args = mCirc[1].split(',').map(a => evalVbaExpr(a, vars));
          if (args.length >= 4 && !isNaN(args[0]) && !isNaN(args[1]) && !isNaN(args[3]) && args[3] > 0) {
            circles.push({ x: args[0], y: args[1], r: args[3] });
          }
        }

        // CreateSlot x1, y1, z1, x2, y2, z2, px, py, pz
        const mSlot = line.match(/\.CreateSlot\s+(.+)$/i);
        if (mSlot) {
          const a = mSlot[1].split(',').map(v => evalVbaExpr(v, vars));
          if (a.length >= 8 && !isNaN(a[0]) && !isNaN(a[1]) && !isNaN(a[3]) && !isNaN(a[4])) {
            const w = (!isNaN(a[6]) && !isNaN(a[7])) ? Math.hypot(a[6] - a[3], a[7] - a[4]) : 0.005;
            slots.push({ x1: a[0], y1: a[1], x2: a[3], y2: a[4], r: Math.max(w, 0.002) });
          }
        }

        // FeatureExtrusion2 depth (6th arg, index 5)
        const mExt = line.match(/\.FeatureExtrusion2\s*\(?(.+?)\)?$/i);
        if (mExt) {
          const args = mExt[1].split(',').map(a => evalVbaExpr(a, vars));
          if (args.length >= 6 && !isNaN(args[5]) && args[5] > 0) {
            extrudeDepths.push(args[5]);
            if (isNaN(extrudeDepth)) extrudeDepth = args[5];
          }
        }
      }

      if (segments.length < 3) return null;

      // Chain segments into closed polygon(s)
      const remaining = segments.map(s => ({ ...s }));
      const loops = [];
      const eps = 1e-6;
      const eq = (a, b) => Math.abs(a - b) < eps;

      while (remaining.length > 0) {
        const first = remaining.shift();
        const poly = [[first.x1, first.y1], [first.x2, first.y2]];
        let guard = 0;
        while (guard++ < 200) {
          const [cx, cy] = poly[poly.length - 1];
          if (poly.length >= 3 && eq(cx, poly[0][0]) && eq(cy, poly[0][1])) break;
          const idx = remaining.findIndex(seg => (eq(seg.x1, cx) && eq(seg.y1, cy)) || (eq(seg.x2, cx) && eq(seg.y2, cy)));
          if (idx === -1) break;
          const nxt = remaining.splice(idx, 1)[0];
          if (eq(nxt.x1, cx) && eq(nxt.y1, cy)) poly.push([nxt.x2, nxt.y2]);
          else poly.push([nxt.x1, nxt.y1]);
        }
        if (poly.length >= 4) loops.push(poly);
      }

      if (loops.length === 0) return null;
      return { loops, circles, slots, depth: !isNaN(extrudeDepth) ? extrudeDepth : 0.02, extrudeDepths };
    }

    function render3DSolidModel(spec) {
      if (!initThreeIfNeeded()) return false;
      while (threeGroup.children.length > 0) {
        const c = threeGroup.children.pop();
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      }

      // If active VBA script defines a custom CreateLine profile (e.g., L-bracket or V-block from AI Mode / Manual Edit), render that exact VBA geometry!
      const vbaGeo = (state.mode === 'ai' || /Edit Mode|Upgraded/i.test(scriptMetaLabel.textContent)) ? parseVbaFor3D(state.vbaCode) : null;
      if (vbaGeo && vbaGeo.loops.length > 0) {
        const allPts = vbaGeo.loops.flat();
        const xs = allPts.map(p => p[0]), ys = allPts.map(p => p[1]);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        const span = Math.max(maxX - minX, maxY - minY, vbaGeo.depth, 1e-4);
        const SV = 1.4 / span;
        const TV = Math.max(vbaGeo.depth * SV, 0.04);

        const outer = vbaGeo.loops[0];
        const shp = new THREE.Shape();
        outer.forEach(([x, y], i) => {
          const sx = (x - cx) * SV, sy = (y - cy) * SV;
          if (i === 0) shp.moveTo(sx, sy); else shp.lineTo(sx, sy);
        });
        shp.closePath();

        vbaGeo.circles.forEach(c => {
          shp.holes.push(makeCirclePath((c.x - cx) * SV, (c.y - cy) * SV, Math.max(c.r * SV, 0.008), true));
        });
        (vbaGeo.slots || []).forEach(sl => {
          const sx1 = (sl.x1 - cx) * SV, sy1 = (sl.y1 - cy) * SV;
          const sx2 = (sl.x2 - cx) * SV, sy2 = (sl.y2 - cy) * SV;
          const sr = Math.max(sl.r * SV, 0.008);
          const ang = Math.atan2(sy2 - sy1, sx2 - sx1);
          const nx = -Math.sin(ang) * sr, ny = Math.cos(ang) * sr;
          const sp = new THREE.Path();
          sp.moveTo(sx1 + nx, sy1 + ny);
          sp.lineTo(sx2 + nx, sy2 + ny);
          sp.absarc(sx2, sy2, sr, ang + Math.PI / 2, ang - Math.PI / 2, true);
          sp.lineTo(sx1 - nx, sy1 - ny);
          sp.absarc(sx1, sy1, sr, ang - Math.PI / 2, ang + Math.PI / 2, true);
          shp.holes.push(sp);
        });

        addExtrudedLayer(shp, TV, -TV / 2, 0x94a3b8);
        // Render any secondary boss loops (e.g., raised center boss)
        for (let li = 1; li < vbaGeo.loops.length; li++) {
          const bLoop = vbaGeo.loops[li];
          const bShp = new THREE.Shape();
          bLoop.forEach(([x, y], i) => {
            const sx = (x - cx) * SV, sy = (y - cy) * SV;
            if (i === 0) bShp.moveTo(sx, sy); else bShp.lineTo(sx, sy);
          });
          bShp.closePath();
          const bDepth = vbaGeo.extrudeDepths[li] ? Math.max(vbaGeo.extrudeDepths[li] * SV, 0.02) : TV * 0.5;
          addExtrudedLayer(bShp, bDepth, TV / 2, 0x64748b);
        }
        schematicDimLabel.textContent = `VBA 3D · ${((maxX - minX) * 1000).toFixed(1)} × ${((maxY - minY) * 1000).toFixed(1)} × ${(vbaGeo.depth * 1000).toFixed(1)} mm`;
        renderThreeScene();
        return true;
      }

      const maxDim = spec.shape === 'CIRCULAR' ? Math.max(spec.od, spec.thk, 20) : Math.max(spec.width, spec.height, spec.thk, 20);
      const S = 1.4 / maxDim; // normalize part to ~1.4 world units
      const T = Math.max(spec.thk * S, 0.04);

      if (spec.shape === 'PROFILE' && spec.profileGeom) {
        const g = spec.profileGeom;
        const cx = (g.bbox.minX + g.bbox.maxX) / 2;
        const cy = (g.bbox.minY + g.bbox.maxY) / 2;
        const shp = new THREE.Shape();
        if (g.segments.length > 0) {
          shp.moveTo((g.segments[0].x1 - cx) * S, (g.segments[0].y1 - cy) * S);
          for (const seg of g.segments) {
            if (seg.kind === 'line') {
              shp.lineTo((seg.x2 - cx) * S, (seg.y2 - cy) * S);
            } else {
              shp.absarc((seg.cx - cx) * S, (seg.cy - cy) * S, seg.r * S, seg.startAng, seg.endAng, seg.dir < 0);
            }
          }
        }
        (spec.holes || []).forEach(h => {
          shp.holes.push(makeCirclePath((h.x - cx) * S, (h.y - cy) * S, Math.max((h.dia / 2) * S, 0.008), true));
        });
        addExtrudedLayer(shp, T, -T / 2, 0x94a3b8);
      } else if (spec.shape === 'CIRCULAR') {
        const rOut = (spec.od / 2) * S;
        const rIn = (spec.bore / 2) * S;

        const addThruHoles = (shp, includeBlind) => {
          if (rIn > 0) shp.holes.push(makeCirclePath(0, 0, rIn, true));
          (spec.holes || []).forEach(h => {
            if (!includeBlind && h.depth) return;
            const pcdR = (h.pcd / 2) * S;
            const hr = Math.max((h.dia / 2) * S, 0.008);
            const count = Array.isArray(h.angles) ? h.angles.length : h.qty;
            for (let i = 0; i < count; i++) {
              const deg = Array.isArray(h.angles) ? h.angles[i] : ((h.start || 0) + i * (h.step || 360 / count));
              const rad = (deg * Math.PI) / 180;
              shp.holes.push(makeCirclePath(pcdR * Math.cos(rad), pcdR * Math.sin(rad), hr, true));
            }
          });
        };

        const p = spec.pockets;
        if (p && p.n && p.depth > 0 && p.depth < spec.thk) {
          const pDepth = p.depth * S;
          const floorH = T - pDepth;

          // Lower floor layer (with bore + thru holes)
          const floorShp = new THREE.Shape();
          floorShp.absarc(0, 0, rOut, 0, Math.PI * 2, false);
          addThruHoles(floorShp, false);
          addExtrudedLayer(floorShp, floorH, -T / 2, 0x64748b);

          // Upper pocketed layer (with bore + pockets + all holes)
          const upperShp = new THREE.Shape();
          upperShp.absarc(0, 0, rOut, 0, Math.PI * 2, false);
          addThruHoles(upperShp, true);

          const r1 = p.rin * S, r2 = p.rout * S, rib = p.rib * S;
          const halfS = (Math.PI / p.n) - (rib / (2 * Math.max(r1, 0.01)));
          for (let i = 0; i < p.n; i++) {
            const cA = (i * 2 * Math.PI) / p.n;
            const a1 = cA - halfS, a2 = cA + halfS;
            const pk = new THREE.Path();
            pk.moveTo(r1 * Math.cos(a1), r1 * Math.sin(a1));
            pk.lineTo(r2 * Math.cos(a1), r2 * Math.sin(a1));
            pk.absarc(0, 0, r2, a1, a2, false);
            pk.lineTo(r1 * Math.cos(a2), r1 * Math.sin(a2));
            pk.absarc(0, 0, r1, a2, a1, true);
            upperShp.holes.push(pk);
          }
          addExtrudedLayer(upperShp, pDepth, -T / 2 + floorH, 0x94a3b8);
        } else {
          const shp = new THREE.Shape();
          shp.absarc(0, 0, rOut, 0, Math.PI * 2, false);
          addThruHoles(shp, true);
          addExtrudedLayer(shp, T, -T / 2, 0x94a3b8);
        }
      } else {
        const hw = (spec.width / 2) * S, hh = (spec.height / 2) * S;
        const makeRectShape = () => {
          const shp = new THREE.Shape();
          shp.moveTo(-hw, -hh); shp.lineTo(hw, -hh); shp.lineTo(hw, hh); shp.lineTo(-hw, hh); shp.closePath();
          return shp;
        };

        const addRectThru = (shp, useCbDia) => {
          if (spec.rectHoles && spec.rectHoles.length > 0) {
            spec.rectHoles.forEach(rh => {
              const hx = (spec.width / 2 - Number(rh.inset || 20)) * S;
              const hy = (spec.height / 2 - Number(rh.inset || 20)) * S;
              const hr = Math.max((Number(rh.dia || 10) / 2) * S, 0.01);
              const pts = rh.qty === 4 ? [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]]
                : (String(rh.side).toLowerCase() === 'right' ? [[hx,-hy],[hx,hy]] : [[-hx,-hy],[-hx,hy]]);
              pts.forEach(([x, y]) => shp.holes.push(makeCirclePath(x, y, hr, true)));
            });
          } else if (spec.holeQty === 4) {
            const hx = (spec.width / 2 - spec.holeInset) * S;
            const hy = (spec.height / 2 - spec.holeInset) * S;
            const dia = useCbDia ? spec.cbDia : spec.holeDia;
            const hr = Math.max((dia / 2) * S, 0.01);
            [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]].forEach(([x, y]) => shp.holes.push(makeCirclePath(x, y, hr, true)));
          }
        };

        if (spec.holeQty === 4 && spec.cbDia > 0 && spec.cbDepth > 0 && spec.cbDepth < spec.thk) {
          const cbD = spec.cbDepth * S;
          const lowerH = T - cbD;
          const lowerShp = makeRectShape();
          addRectThru(lowerShp, false);
          addExtrudedLayer(lowerShp, lowerH, -T / 2, 0x64748b);

          const upperShp = makeRectShape();
          addRectThru(upperShp, true);
          addExtrudedLayer(upperShp, cbD, -T / 2 + lowerH, 0x94a3b8);
        } else {
          const shp = makeRectShape();
          addRectThru(shp, false);
          addExtrudedLayer(shp, T, -T / 2, 0x94a3b8);
        }
      }

      renderThreeScene();
      return true;
    }

    function renderParamsAndSchematic(spec) {
      const threeWrap = document.getElementById('threePreviewWrap');
      const anglesBtn = document.getElementById('toggleAnglesBtn');
      if (anglesBtn) {
        if (previewMode !== 'iso' && spec.shape === 'PROFILE' && spec.profileGeom) {
          anglesBtn.classList.remove('hidden');
        } else {
          anglesBtn.classList.add('hidden');
        }
      }
      if (previewMode === 'iso') {
        schematicDimLabel.textContent = spec.shape === 'CIRCULAR'
          ? `OD ${spec.od} × Bore ${spec.bore} × ${spec.thk} mm`
          : `${spec.width} × ${spec.height} × ${spec.thk} mm`;
        if (render3DSolidModel(spec)) {
          threeWrap.classList.remove('hidden');
          schematicSvg.classList.add('hidden');
        } else {
          threeWrap.classList.add('hidden');
          schematicSvg.classList.remove('hidden');
          schematicSvg.innerHTML = renderIsoSvg(spec);
        }
      } else {
        threeWrap.classList.add('hidden');
        schematicSvg.classList.remove('hidden');
      }
      if (previewMode !== 'iso' && spec.shape === 'PROFILE' && spec.profileGeom) {
        const g = spec.profileGeom;
        schematicDimLabel.textContent = `${g.bbox.width.toFixed(1)} × ${g.bbox.height.toFixed(1)} × ${spec.thk} mm (${spec.plane})`;
        const s = 560 / Math.max(g.bbox.width, g.bbox.height, 10);
        const cx = (g.bbox.minX + g.bbox.maxX) / 2;
        const cy = (g.bbox.minY + g.bbox.maxY) / 2;
        const sx = (x) => ((x - cx) * s).toFixed(2);
        const sy = (y) => (-(y - cy) * s).toFixed(2);

        let dPath = '';
        if (g.segments.length > 0) {
          dPath += `M ${sx(g.segments[0].x1)} ${sy(g.segments[0].y1)} `;
          for (const seg of g.segments) {
            if (seg.kind === 'line') {
              dPath += `L ${sx(seg.x2)} ${sy(seg.y2)} `;
            } else {
              const rSvg = (seg.r * s).toFixed(2);
              const sweepFlag = seg.dir > 0 ? 0 : 1; // Y is flipped in SVG
              dPath += `A ${rSvg} ${rSvg} 0 0 ${sweepFlag} ${sx(seg.x2)} ${sy(seg.y2)} `;
            }
          }
          dPath += 'Z';
        }
        let svg = `<path d="${dPath}" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round" />`;
        (spec.holes || []).forEach(h => {
          svg += `<circle cx="${sx(h.x)}" cy="${sy(h.y)}" r="${((h.dia / 2) * s).toFixed(2)}" fill="#020617" stroke="#f8fafc" stroke-width="2" />`;
        });
        if (showEdgeAngles) {
          g.segments.forEach((seg) => {
            if (seg.kind !== 'line') return;
            const dx = seg.x2 - seg.x1;
            const dy = seg.y2 - seg.y1;
            const len = Math.hypot(dx, dy);
            if (len < 1e-6) return;
            let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (deg < 0) deg += 360;
            if (deg >= 359.99995) deg = 0;
            const mx = (Number(sx(seg.x1)) + Number(sx(seg.x2))) / 2;
            const my = (Number(sy(seg.y1)) + Number(sy(seg.y2))) / 2;
            // Outward normal for CCW in math coords is (dy, -dx); in SVG Y-flipped it is (dy, dx)
            const nx = (dy / len);
            const ny = (dx / len);
            const ax = (mx + nx * 16).toFixed(2);
            const ay = (my + ny * 16).toFixed(2);
            svg += `<text class="profile-edge-angle" x="${ax}" y="${ay}" fill="#38bdf8" stroke="#020617" stroke-width="4" paint-order="stroke" font-size="15" font-weight="600" font-family="JetBrains Mono, monospace" text-anchor="middle" dominant-baseline="central">${deg.toFixed(1)}°</text>`;
          });
        }
        const nPts = g.points.length;
        g.points.forEach((pt, idx) => {
          const px = Number(sx(pt.x)), py = Number(sy(pt.y));
          const prev = g.points[(idx - 1 + nPts) % nPts];
          const next = g.points[(idx + 1) % nPts];
          const v1x = pt.x - prev.x, v1y = pt.y - prev.y;
          const v2x = next.x - pt.x, v2y = next.y - pt.y;
          const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
          const u1x = v1x / l1, u1y = v1y / l1;
          const u2x = v2x / l2, u2y = v2y / l2;
          // Outward normals for CCW polygon: (uy, -ux)
          let bx = u1y + u2y;
          let by = -u1x - u2x;
          const bl = Math.hypot(bx, by);
          if (bl < 1e-6) {
            bx = u1y;
            by = -u1x;
          } else {
            bx /= bl;
            by /= bl;
          }
          const cross = u1x * u2y - u1y * u2x;
          let offset = 24;
          if (pt.fillet > 0 && cross < 0) {
            const dot = Math.max(-0.999, Math.min(0.999, -(u1x * u2x + u1y * u2y)));
            const halfTheta = Math.acos(dot) / 2;
            const sinHalf = Math.max(0.2, Math.sin(halfTheta));
            const filletClear = pt.fillet * (1 / sinHalf - 1) * s;
            offset = Math.max(26, filletClear + 20);
          }
          const lx = (px + bx * offset).toFixed(2);
          const ly = (py - by * offset).toFixed(2);
          svg += `<circle class="profile-corner-dot" cx="${px}" cy="${py}" r="5.5" fill="${idx === 0 ? '#22c55e' : '#f8fafc'}" stroke="#020617" stroke-width="1.5" />`;
          svg += `<text class="profile-corner-label" x="${lx}" y="${ly}" fill="#ffffff" stroke="#020617" stroke-width="5" paint-order="stroke" font-size="22" font-weight="700" font-family="Inter, sans-serif" text-anchor="middle" dominant-baseline="central">${idx + 1}</text>`;
        });
        svg += `<text x="0" y="375" text-anchor="middle" fill="#94a3b8" font-size="14" font-family="Inter, sans-serif">Area: ${g.areaMm2.toFixed(2)} mm² · ${g.points.length} corners</text>`;
        schematicSvg.innerHTML = svg;
        return;
      } else if (previewMode !== 'iso' && spec.shape === 'CIRCULAR') {
        schematicDimLabel.textContent = `OD ${spec.od} × Bore ${spec.bore} mm`;
        const maxR = Math.max(spec.od / 2, 10);
        const s = 340 / maxR;
        let svg = `<circle cx="0" cy="0" r="${(spec.od / 2) * s}" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5" />`;
        if (spec.bore > 0) {
          svg += `<circle cx="0" cy="0" r="${(spec.bore / 2) * s}" fill="#020617" stroke="#60a5fa" stroke-width="2" />`;
        }
        if (spec.pockets && spec.pockets.n) {
          const p = spec.pockets;
          for (let i = 0; i < p.n; i++) {
            const centerAng = (i * 2 * Math.PI) / p.n;
            const halfSpan = (Math.PI / p.n) - (p.rib / (2 * p.rin));
            const a1 = centerAng - halfSpan;
            const a2 = centerAng + halfSpan;
            const r1 = p.rin * s;
            const r2 = p.rout * s;
            const x1 = r1 * Math.cos(a1), y1 = r1 * Math.sin(a1);
            const x2 = r2 * Math.cos(a1), y2 = r2 * Math.sin(a1);
            const x3 = r2 * Math.cos(a2), y3 = r2 * Math.sin(a2);
            const x4 = r1 * Math.cos(a2), y4 = r1 * Math.sin(a2);
            svg += `<path d="M ${x1} ${y1} L ${x2} ${y2} A ${r2} ${r2} 0 0 1 ${x3} ${y3} L ${x4} ${y4} A ${r1} ${r1} 0 0 0 ${x1} ${y1} Z" fill="#0f172a" stroke="#94a3b8" stroke-width="1.5" />`;
          }
        }
        if (spec.holes) {
          spec.holes.forEach((h, idx) => {
            const pcdR = (h.pcd / 2) * s;
            const hr = Math.max((h.dia / 2) * s, 3.5);
            const color = idx === 0 ? '#34d399' : '#fbbf24';
            svg += `<circle cx="0" cy="0" r="${pcdR}" fill="none" stroke="${color}" stroke-width="0.8" stroke-dasharray="4 4" opacity="0.5" />`;
            const count = Array.isArray(h.angles) ? h.angles.length : h.qty;
            for (let i = 0; i < count; i++) {
              const deg = Array.isArray(h.angles) ? h.angles[i] : ((h.start || 0) + i * (h.step || 360 / count));
              const rad = (deg * Math.PI) / 180;
              svg += `<circle cx="${pcdR * Math.cos(rad)}" cy="${pcdR * Math.sin(rad)}" r="${hr}" fill="#020617" stroke="${color}" stroke-width="1.5" />`;
            }
          });
        }
        svg += `<line x1="-370" y1="0" x2="370" y2="0" stroke="#334155" stroke-width="1" stroke-dasharray="6 4" />`;
        svg += `<line x1="0" y1="-370" x2="0" y2="370" stroke="#334155" stroke-width="1" stroke-dasharray="6 4" />`;
        schematicSvg.innerHTML = svg;
      } else if (previewMode !== 'iso') {
        schematicDimLabel.textContent = `${spec.width} × ${spec.height} × ${spec.thk} mm`;
        const maxD = Math.max(spec.width, spec.height, 20);
        const s = 560 / maxD;
        const w = spec.width * s, h = spec.height * s;
        let svg = `<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="6" fill="#1e293b" stroke="#38bdf8" stroke-width="2.5" />`;
        if (spec.rectHoles && spec.rectHoles.length > 0) {
          spec.rectHoles.forEach((rh, idx) => {
            const hx = (spec.width / 2 - Number(rh.inset || 20)) * s;
            const hy = (spec.height / 2 - Number(rh.inset || 20)) * s;
            const hr = Math.max((Number(rh.dia || 10) / 2) * s, 5);
            const color = idx === 0 ? '#34d399' : '#fbbf24';
            const pts = rh.qty === 4 ? [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]]
              : (String(rh.side).toLowerCase() === 'right' ? [[hx,-hy],[hx,hy]] : [[-hx,-hy],[-hx,hy]]);
            pts.forEach(([x,y]) => {
              svg += `<circle cx="${x}" cy="${y}" r="${hr}" fill="#020617" stroke="${color}" stroke-width="2" />`;
            });
          });
        }
        if (spec.holeQty === 4) {
          const hx = (spec.width / 2 - spec.holeInset) * s;
          const hy = (spec.height / 2 - spec.holeInset) * s;
          const hr = Math.max((spec.holeDia / 2) * s, 5);
          [[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]].forEach(([x,y]) => {
            if (spec.cbDia > 0) {
              const cbr = Math.max((spec.cbDia / 2) * s, hr + 4);
              svg += `<circle cx="${x}" cy="${y}" r="${cbr}" fill="#0f172a" stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="3 2" />`;
            }
            svg += `<circle cx="${x}" cy="${y}" r="${hr}" fill="#020617" stroke="#34d399" stroke-width="2" />`;
          });
        }
        svg += `<text x="0" y="${h/2 + 28}" text-anchor="middle" fill="#38bdf8" font-size="22" font-family="monospace">${spec.width} mm</text>`;
        svg += `<text x="${w/2 + 28}" y="6" text-anchor="start" fill="#38bdf8" font-size="22" font-family="monospace">${spec.height} mm</text>`;
        schematicSvg.innerHTML = svg;
      }

      const metaPairs = [
        ['Part Number', spec.partNumber],
        ['Revision', spec.rev],
        ['Material', spec.material],
        ['Thickness', `${spec.thk} mm`],
        ['Shape', spec.shape],
        ['Drawn / Date', `${spec.drawn} (${spec.date})`]
      ];
      parsedMetaGrid.innerHTML = metaPairs.map(([k, v]) => `
        <div class="bg-slate-900 border border-slate-800 rounded-lg p-2">
          <div class="text-[10px] uppercase tracking-wider text-slate-500">${k}</div>
          <div class="text-slate-200 font-medium truncate mt-0.5">${v}</div>
        </div>
      `).join('');

      const featItems = [];
      // Estimated Mass (cm3 * g/cm3 / 1000 = kg)
      let volMm3 = (spec.shape === 'PROFILE' && spec.profileGeom)
        ? spec.profileGeom.volumeMm3
        : (spec.shape === 'CIRCULAR'
          ? Math.PI * (Math.pow(spec.od / 2, 2) - Math.pow(spec.bore / 2, 2)) * spec.thk
          : spec.width * spec.height * spec.thk);
      if (spec.holeQty === 4) {
        volMm3 -= 4 * Math.PI * Math.pow(spec.holeDia / 2, 2) * spec.thk;
        if (spec.cbDia > 0 && spec.cbDepth > 0) volMm3 -= 4 * Math.PI * (Math.pow(spec.cbDia / 2, 2) - Math.pow(spec.holeDia / 2, 2)) * spec.cbDepth;
      }
      const estKg = Math.max(0.01, (volMm3 / 1000) * (spec.density || 2.7) / 1000);
      document.getElementById('estimatedMassBadge').textContent = `Est. Mass: ${estKg.toFixed(2)} kg`;

      if (spec.rectHoles && spec.rectHoles.length > 0) {
        spec.rectHoles.forEach((rh, idx) => {
          featItems.push(`Hole Group ${rh.tag || String.fromCharCode(65 + idx)}: ${rh.qty}× Ø${rh.dia} mm THRU (${rh.side || 'left'} edge inset ${rh.inset} mm)`);
        });
      }
      if (spec.cbDia > 0 && spec.holeQty === 4) {
        featItems.push(`4× Corner Counterbore — Ø${spec.cbDia} mm × ${spec.cbDepth} mm DP / Ø${spec.holeDia} mm THRU (Inset ${spec.holeInset} mm)`);
      } else if (spec.holeQty > 0) {
        featItems.push(`${spec.holeQty}× Corner Thru Holes — Ø${spec.holeDia} mm THRU (Edge Inset ${spec.holeInset} mm)`);
      }
      featItems.push(`Base ${spec.shape} Extrusion — ${spec.shape === 'CIRCULAR' ? `OD ${spec.od} mm, Bore ${spec.bore} mm` : `${spec.width} × ${spec.height} mm`}, Thickness ${spec.thk} mm`);
      if (spec.pockets && spec.pockets.n) {
        featItems.push(`${spec.pockets.n}× Annular Pockets — Rin ${spec.pockets.rin} mm, Rout ${spec.pockets.rout} mm, Depth ${spec.pockets.depth} mm, Rib ${spec.pockets.rib} mm`);
      }
      if (spec.shape === 'PROFILE' && spec.profileGeom) {
        featItems.push(`Profile Area: ${spec.profileGeom.areaMm2.toFixed(2)} mm² · Volume: ${spec.profileGeom.volumeMm3.toFixed(0)} mm³ · Plane: ${spec.plane}`);
        (spec.holes || []).forEach((h, idx) => {
          featItems.push(`Profile Hole ${idx + 1}: Ø${h.dia} mm THRU at (${h.x}, ${h.y}) mm`);
        });
      } else if (spec.holes) {
        spec.holes.forEach(h => {
          featItems.push(`Hole Group ${h.tag}: ${h.qty}× Ø${h.dia} mm on Ø${h.pcd} PCD (${h.depth ? h.depth + ' mm DP' : 'THRU'})`);
        });
      }
      parsedFeaturesList.innerHTML = featItems.map(f => `
        <div class="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-300">
          <span class="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0"></span>
          <span>${f}</span>
        </div>
      `).join('');
    }


    if (typeof window !== 'undefined') {
      window.addEventListener('beforeprint', () => {
        if (threeScene && threeRenderer && threeCamera) {
          threeScene.background = new THREE.Color(0xffffff);
          threeRenderer.render(threeScene, threeCamera);
        }
      });
      window.addEventListener('afterprint', () => {
        const theme = (typeof document !== 'undefined' && document.body.getAttribute('data-theme')) || 'slate';
        applyThreeTheme(theme);
      });
    }

    function applyThreeTheme(theme) {
      if (!threeScene || typeof THREE === 'undefined') return;
      const isLight = theme === 'light';
      threeScene.background = new THREE.Color(isLight ? 0xe2e8f0 : 0x020617);
      if (window.swThreeGrid) {
        const wasVisible = window.swThreeGrid.visible;
        threeScene.remove(window.swThreeGrid);
        window.swThreeGrid = new THREE.GridHelper(2.2, 16, isLight ? 0x94a3b8 : 0x334155, isLight ? 0xcbd5e1 : 0x1e293b);
        window.swThreeGrid.position.y = -0.002;
        window.swThreeGrid.visible = wasVisible;
        threeScene.add(window.swThreeGrid);
      }
      renderThreeScene();
    }
    window.__swGetThreeVertexCount = () => { let v = 0; if (threeGroup) threeGroup.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) v += o.geometry.attributes.position.count; }); return v; };
