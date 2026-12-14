// SW MacroForge - Input Parser Module (JSON / CSV / YAML / Free-Style Text)
(function (root) {
  const stripUnitNum = (typeof require !== 'undefined' && !root.stripUnitNum)
    ? require('./data.js').stripUnitNum
    : root.stripUnitNum;

// =========================================================================
    // MODULE 1: PARSER MODULE (JSON / CSV / YAML / FREE-STYLE TEXT)
    // =========================================================================
    const ParserModule = {
      parseDesignData(raw) {
        const trimmed = String(raw || '').trim();
        if (!trimmed) {
          return { ok: false, format: 'EMPTY', error: 'Input is empty. Paste design data or upload a file.' };
        }

        // 1. Try JSON strictly (never fall back to defaults on broken JSON)
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const obj = JSON.parse(trimmed);
            const data = Array.isArray(obj) ? obj[0] : obj;
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
              return { ok: false, format: 'JSON', error: 'JSON root must be an object with part dimensions.' };
            }
            return { ok: true, format: 'JSON', data, fieldCount: Object.keys(data).length };
          } catch (err) {
            return { ok: false, format: 'JSON', error: 'Invalid JSON syntax: ' + err.message };
          }
        }

        // 2. Try CSV (2+ lines with matching comma counts and clean header tokens, not prose)
        const lines = trimmed.split(/\r?\n/).filter(l => l.trim().length > 0);
        if (lines.length >= 2 && lines[0].includes(',') && lines[1].includes(',')) {
          const headers = lines[0].split(',').map(h => h.trim());
          const vals = lines[1].split(',').map(v => v.trim());
          const looksLikeCsvHeaders = headers.length === vals.length && headers.every(h => /^[A-Za-z0-9_.\-\s]{1,28}$/.test(h) && !/\d+\s*(?:mm|cm|in)\b/i.test(h));
          if (looksLikeCsvHeaders) {
            const data = {};
            headers.forEach((h, idx) => {
              data[h] = stripUnitNum(vals[idx] ?? '');
            });
            return { ok: true, format: 'CSV', data, fieldCount: headers.length };
          }
        }

        // 3. Try Key-Value / YAML-like (key: value or key = value)
        const kvData = {};
        let kvCount = 0;
        for (const line of lines) {
          const m = line.match(/^\s*([A-Za-z0-9_.\-]+)\s*[:=]\s*(.+?)\s*$/);
          if (m) {
            const k = m[1];
            const v = m[2].replace(/^["']|["']$/g, '');
            kvData[k] = stripUnitNum(v);
            kvCount++;
          }
        }
        if (kvCount >= 2 && kvCount === lines.length) {
          return { ok: true, format: 'TEXT/YAML', data: kvData, fieldCount: kvCount };
        }

        // 4. Free-Style Natural Engineering Text Parser (captures signed numbers so <=0 can be rejected)
        const free = {};
        const matchNum = (regex) => {
          const m = trimmed.match(regex);
          return m ? Number(m[1]) : undefined;
        };
        const matchStr = (regex) => {
          const m = trimmed.match(regex);
          return m ? m[1].trim() : undefined;
        };
        const isBlankVal = (v) => !v || /^(?:not\s*(?:explicitly\s*)?specified|missing|none|n\/a|-)$/i.test(v.trim());

        const titleVal = matchStr(/^(?:part\s*name|title)\s*[:=]\s*(.+)$/im);
        if (titleVal && !isBlankVal(titleVal)) free.title = titleVal.replace(/\s*\(Not explicitly stated\)/i, '').trim();

        const w = matchNum(/^(?:overall\s*)?(?:width|w)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/im)
          ?? matchNum(/(?<!slot\s|rib\s|notch\s)\bwidth\s+(?:is\s+)?(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/i);
        const l = matchNum(/^(?:overall\s*)?(?:length|height|len|h|l)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/im)
          ?? matchNum(/(?<!slot\s|notch\s|side\s|section\s|bevel\s)\b(?:length|height)\s+(?:is\s+)?(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/i);
        const od = matchNum(/^(?:overall\s*)?(?:od|outer\s*dia(?:meter)?|diameter)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/im);
        const bore = matchNum(/^(?:bore|inner\s*dia(?:meter)?)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/im);
        const thk = matchNum(/^(?:overall\s*)?(?:thickness|thk|thick)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/im)
          ?? matchNum(/\b(?:thickness|thk)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm|cm|in)?\b/i);
        const fillet = matchNum(/\b(?:fillet|corner\s*radius)\s*(?:is|of|4x|:|=|R)?\s*R?(-?\d+(?:\.\d+)?)\s*(?:mm)?\b/i);
        const chamfer = matchNum(/\b(?:chamfer|edge\s*break)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm)?\b/i);
        const shell = matchNum(/\b(?:shell|wall)\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:mm)?\b/i);
        const pn = matchStr(/\b(?:part\s*number|partnumber|part\s*no|pn)\s*(?:is|:|=)?\s*([A-Za-z0-9_\-]+)/i);
        const drawnBy = matchStr(/^drawn\s*by\s*[:=]\s*(.+)$/im);
        const genTol = matchStr(/^(?:general\s*)?tolerances?\s*[:=]\s*(.+)$/im);
        const mat = matchStr(/^(?:material|mat)\s*(?:is|:|=)?\s*(.+)$/im) || matchStr(/\b(?:material|mat)\s+(?:is|:|=)?\s*([A-Za-z0-9\s\-\/]+?)(?=,|\n|$)/i);

        if (w !== undefined) free.width = w;
        else if (/^(?:overall\s*)?width\s*[:=]\s*missing|\bmissing\s*(?:overall\s*)?width\b/im.test(trimmed)) free.width = null;
        if (l !== undefined) free.height = l;
        else if (/^(?:overall\s*)?height\s*[:=]\s*missing/im.test(trimmed)) free.height = null;
        if (od !== undefined && w === undefined && l === undefined) free.od = od;
        if (bore !== undefined) free.bore = bore;
        if (thk !== undefined) free.thk = thk;
        else if (/^(?:overall\s*)?thickness\s*[:=]\s*missing|\bmissing\s*(?:overall\s*)?thickness\b/im.test(trimmed)) free.thk = null;
        if (fillet !== undefined) free.fillet = fillet;
        if (chamfer !== undefined) free.chamfer = chamfer;
        if (shell !== undefined) free.shell = shell;
        if (pn !== undefined && !isBlankVal(pn)) free.partNumber = pn;
        if (mat !== undefined && !isBlankVal(mat)) free.material = mat;
        if (drawnBy !== undefined && !isBlankVal(drawnBy)) free.drawn = drawnBy;
        if (genTol !== undefined && !isBlankVal(genTol)) free.tolerance = genTol;

        // Counterbore & Hole patterns
        const noHoles = /\bhole\s*counts?\s*[:=]\s*none\b/i.test(trimmed);
        if (!noHoles) {
          const hasCB = /counter\s*bore|c\s*bore|cbore/i.test(trimmed);
          const has4Corners = /4\s*corners?/i.test(trimmed);
          const edgeInset = matchNum(/\b(?:inset|edge(?:\s*typ)?|distance[^\d]{0,20})\s*(?:is|of|:|=)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\b/i);
          const cbPair = trimmed.match(/\b(\d+(?:\.\d+)?)\s*[*x×]\s*(\d+(?:\.\d+)?)\b/i);
          const cbUpto = matchNum(/\b(\d+(?:\.\d+)?)\s*mm\s*(?:upto|up\s*to|deep|dp)\b/i);
          const remDia = matchNum(/\bremaining\s+\d+(?:\.\d+)?\s*mm\s*(?:of|dia)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\b/i);

          const holeQty = matchNum(/^hole\s*counts?\s*[:=]\s*(\d+)/im)
            ?? matchNum(/\b(\d+)\s*(?:x\s*)?(?:[A-Za-z]+\s+){0,3}?holes?\b/i);
          const holeDia = matchNum(/\bholes?[^\n]*?(?:dia(?:meter)?|ø|d)[^:\n]{0,12}[:=]?\s*(\d+(?:\.\d+)?)\s*(?:m{2,3}|cm|in)?\b/i)
            || matchNum(/\b(?:dia(?:meter)?|ø)[^:\n]{0,12}[:=]?\s*(\d+(?:\.\d+)?)\s*(?:m{2,3}|cm|in)?\b/i);
          const holePcd = matchNum(/\bpcd\s*(?:is|of|:|=)?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\b/i);

          const splitMatches = [...trimmed.matchAll(/(\d+(?:\.\d+)?)\s*mm\b[^.\n]{0,50}?\bfor\s*(\d+)\s*holes?\b/gi)];

          if (splitMatches.length >= 2) {
            const sides = ['left', 'right'];
            free.rectHoles = splitMatches.map((m, i) => ({
              tag: String.fromCharCode(65 + i),
              qty: Number(m[2]),
              dia: holeDia || 10,
              inset: Number(m[1]),
              side: sides[i % 2]
            }));
          } else if (hasCB && (has4Corners || holeQty === 4)) {
            free.holeQty = 4;
            free.holeInset = edgeInset || 25;
            free.cbDia = cbPair ? Number(cbPair[1]) : (matchNum(/counter\s*bore[^\d]{0,20}(\d+(?:\.\d+)?)/i) || 20);
            free.cbDepth = cbPair ? Number(cbPair[2]) : (cbUpto || 10);
            free.holeDia = remDia || holeDia || 10;
          } else if (holeQty !== undefined && holeQty > 0) {
            if (holePcd !== undefined) {
              free.holes = [{ tag: 'A', qty: holeQty, dia: holeDia || 10, pcd: holePcd, start: 0, step: 360 / holeQty }];
            } else {
              free.holeQty = holeQty;
              free.holeDia = holeDia || 10;
              free.holeInset = edgeInset || 20;
            }
          }
        }

        const explicitShape = matchStr(/^shape\s*[:=]\s*(CIRCULAR|RECTANGULAR)/im);
        if (explicitShape) free.shape = explicitShape.toUpperCase();
        else if (/\bcircular|flange|ring|disc\b/i.test(trimmed)) free.shape = 'CIRCULAR';
        else if (w !== undefined || l !== undefined || /\brect|plate|bracket|block\b/i.test(trimmed)) free.shape = 'RECTANGULAR';

        if (/\bstep\s*export|export\s*step\b/i.test(trimmed)) free.exportStep = true;
        if (/\bdxf\b/i.test(trimmed)) free.exportDxf = true;

        const noteLines = [];
        lines.forEach(ln => {
          const t = ln.trim();
          if (/^(?:top|front|flatten|bend|middle|bottom|upper|lower|central|side|slots?|v-?grooves?|chamfers?|bevels?|fillets?|features?|notes?|dimensions?)/i.test(t) && !/^(?:part\s*name|shape|material|overall|thickness|hole\s*counts?|diameters?|pcds?)/i.test(t)) {
            if (!/^dimensions?:$/i.test(t) && !/^notes?:$/i.test(t)) noteLines.push(t.replace(/^-\s*/, ''));
          }
        });
        if (noteLines.length > 0) free.notes = noteLines;

        const count = Object.keys(free).length;
        if (count > 0) {
          return { ok: true, format: 'FREE-STYLE', data: free, fieldCount: count };
        }

        return { ok: false, format: 'UNRECOGNIZED', error: 'No valid engineering dimensions found. Enter width/length/thickness or OD/thickness.' };
      },

      computeSegmentTable(points, closeLoop = true) {
        if (!Array.isArray(points) || points.length < 2) return [];
        const rows = [];
        const count = closeLoop ? points.length : points.length - 1;
        for (let i = 0; i < count; i++) {
          const p1 = points[i];
          const p2 = points[(i + 1) % points.length];
          const dx = Number(p2.x) - Number(p1.x);
          const dy = Number(p2.y) - Number(p1.y);
          const length = Math.hypot(dx, dy);
          let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (angle < 0) angle += 360;
          if (angle >= 359.99995) angle = 0;
          rows.push({
            segment: i + 1,
            x: Number(Number(p2.x).toFixed(4)),
            y: Number(Number(p2.y).toFixed(4)),
            length: Number(length.toFixed(2)),
            angle: Number(angle.toFixed(2))
          });
        }
        return rows;
      },

      draftProfileFromText(raw) {
        const text = String(raw || '');
        if (!text.trim()) {
          return {
            ok: false,
            error: 'Enter one step per line (e.g. x+20,y+15, dx 20 dy 15, right 20, 25<36.87, or angle 36.87 length 25).'
          };
        }

        const rawLines = text.split(/\r?\n|;/);
        let cx = 0, cy = 0;
        const pts = [{ x: 0, y: 0, fillet: 0, chamfer: 0 }];
        const segments = [];
        let thk = 50;

        for (let i = 0; i < rawLines.length; i++) {
          const lineNum = i + 1;
          const tok = rawLines[i].trim();
          if (!tok || tok.startsWith('#') || tok.startsWith('//')) continue;

          // Reject ambiguous phrases or bare coordinates that could be absolute or relative
          if (/\b(start\s+at|take\s+the\s+angle|go\s+to|move\s+to|from\s+\(|at\s+\(|approx|about|around|maybe)\b/i.test(tok) || /[?~]/.test(tok)) {
            return { ok: false, error: `Line ${lineNum}: "${tok}" is unclear — write an explicit relative move (e.g. x+20,y+15, right 20, 25<36.87, or angle 36.87 length 25).` };
          }
          if (/^\(?\s*-?\d+(?:\.\d+)?\s*[,\s]\s*-?\d+(?:\.\d+)?\s*\)?$/.test(tok)) {
            return { ok: false, error: `Line ${lineNum}: "${tok}" is ambiguous (could be absolute or relative) — use x+dx,y+dy or dx ... dy ... instead.` };
          }

          // Optional thickness directive
          const zMatch = tok.match(/^(?:thk|thickness|z)\s*[:=]?\s*([0-9]+(?:\.[0-9]+)?)\s*(?:mm)?$/i);
          if (zMatch) {
            thk = Number(zMatch[1]);
            continue;
          }

          let dx = null, dy = null;

          // 1. Diagonal move: x+20,y+15 or x+20 y+15 (explicit +/- required)
          const diagXY = tok.match(/^x\s*([+-]\s*\d+(?:\.\d+)?)\s*(?:mm)?(?:\s*,\s*|\s+)y\s*([+-]\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
          const diagYX = !diagXY && tok.match(/^y\s*([+-]\s*\d+(?:\.\d+)?)\s*(?:mm)?(?:\s*,\s*|\s+)x\s*([+-]\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
          const diagDxDy = !diagXY && !diagYX && tok.match(/^dx\s*[:=]?\s*([+-]?\s*\d+(?:\.\d+)?)\s*(?:mm)?(?:\s*,\s*|\s+)dy\s*[:=]?\s*([+-]?\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
          const diagDyDx = !diagXY && !diagYX && !diagDxDy && tok.match(/^dy\s*[:=]?\s*([+-]?\s*\d+(?:\.\d+)?)\s*(?:mm)?(?:\s*,\s*|\s+)dx\s*[:=]?\s*([+-]?\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);

          if (diagXY) {
            dx = Number(diagXY[1].replace(/\s+/g, ''));
            dy = Number(diagXY[2].replace(/\s+/g, ''));
          } else if (diagYX) {
            dy = Number(diagYX[1].replace(/\s+/g, ''));
            dx = Number(diagYX[2].replace(/\s+/g, ''));
          } else if (diagDxDy) {
            dx = Number(diagDxDy[1].replace(/\s+/g, ''));
            dy = Number(diagDxDy[2].replace(/\s+/g, ''));
          } else if (diagDyDx) {
            dy = Number(diagDyDx[1].replace(/\s+/g, ''));
            dx = Number(diagDyDx[2].replace(/\s+/g, ''));
          }

          // 2. Single-axis move: x+20, y-15, dx 20, dy -15, right 20, left 20, up 20, down 20
          if (dx === null) {
            const relX = tok.match(/^x\s*([+-]\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
            const relY = !relX && tok.match(/^y\s*([+-]\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
            const dX = !relX && !relY && tok.match(/^dx\s*[:=]?\s*([+-]?\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
            const dY = !relX && !relY && !dX && tok.match(/^dy\s*[:=]?\s*([+-]?\s*\d+(?:\.\d+)?)\s*(?:mm)?$/i);
            const dirMove = !relX && !relY && !dX && !dY && tok.match(/^(right|left|up|down)\s+(\d+(?:\.\d+)?)\s*(?:mm)?$/i);

            if (relX) { dx = Number(relX[1].replace(/\s+/g, '')); dy = 0; }
            else if (relY) { dx = 0; dy = Number(relY[1].replace(/\s+/g, '')); }
            else if (dX) { dx = Number(dX[1].replace(/\s+/g, '')); dy = 0; }
            else if (dY) { dx = 0; dy = Number(dY[1].replace(/\s+/g, '')); }
            else if (dirMove) {
              const dir = dirMove[1].toLowerCase();
              const val = Number(dirMove[2]);
              if (dir === 'right') { dx = val; dy = 0; }
              else if (dir === 'left') { dx = -val; dy = 0; }
              else if (dir === 'up') { dx = 0; dy = val; }
              else if (dir === 'down') { dx = 0; dy = -val; }
            }
          }

          // 3. Polar move: 25<36.87, @25<36.87, angle 36.87 length 25 (0 deg = +X, CCW+)
          if (dx === null) {
            const polarSym = tok.match(/^@?\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*<\s*(-?\d+(?:\.\d+)?)\s*(?:°|deg)?$/i);
            const polarWords1 = !polarSym && tok.match(/^angle\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*(?:°|deg)?[\s,]+(?:len|length)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:mm)?$/i);
            const polarWords2 = !polarSym && !polarWords1 && tok.match(/^(?:len|length)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:mm)?[\s,]+angle\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*(?:°|deg)?$/i);

            let len = null, degVal = null;
            if (polarSym) { len = Number(polarSym[1]); degVal = Number(polarSym[2]); }
            else if (polarWords1) { degVal = Number(polarWords1[1]); len = Number(polarWords1[2]); }
            else if (polarWords2) { len = Number(polarWords2[1]); degVal = Number(polarWords2[2]); }

            if (len !== null) {
              const rad = (degVal * Math.PI) / 180;
              dx = len * Math.cos(rad);
              dy = len * Math.sin(rad);
            }
          }

          if (dx === null || dy === null || !Number.isFinite(dx) || !Number.isFinite(dy)) {
            return {
              ok: false,
              error: `Line ${lineNum}: "${tok}" is unclear — use x+dx,y+dy, dx ... dy ..., right/left/up/down, 25<36.87, @25<36.87, or angle A length L.`
            };
          }

          const segLen = Math.hypot(dx, dy);
          if (segLen < 0.01) {
            return { ok: false, error: `Line ${lineNum}: "${tok}" has zero length (< 0.01 mm).` };
          }
          let segAngle = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (segAngle < 0) segAngle += 360;
          if (segAngle >= 359.99995) segAngle = 0;

          cx = Number((cx + dx).toFixed(4));
          cy = Number((cy + dy).toFixed(4));
          pts.push({ x: cx, y: cy, fillet: 0, chamfer: 0 });
          segments.push({
            segment: segments.length + 1,
            x: cx,
            y: cy,
            length: Number(segLen.toFixed(2)),
            angle: Number(segAngle.toFixed(2))
          });
        }

        if (pts.length < 3) {
          return { ok: false, error: 'Enter at least 2 moves from the origin (3 points) to draft a profile.' };
        }

        const last = pts[pts.length - 1];
        const gapX = Number(last.x.toFixed(2));
        const gapY = Number(last.y.toFixed(2));
        const closed = Math.hypot(last.x, last.y) <= 0.01;
        const closureMessage = closed
          ? 'Closed at origin (0, 0)'
          : `Does not close: gap X = ${gapX.toFixed(2)}, Y = ${gapY.toFixed(2)} mm`;

        return {
          ok: true,
          closed,
          gapX,
          gapY,
          closureMessage,
          angleConvention: '0° = +X, counter-clockwise positive',
          segments,
          profile: {
            type: 'PROFILE',
            units: 'mm',
            plane: 'Front Plane',
            partNumber: 'SW-PROF-DRAFT',
            rev: 'A',
            title: 'DRAFT_PROFILE',
            material: 'AL 7075-T6',
            density: 2.81,
            thk,
            points: pts,
            holes: []
          }
        };
      }
    };

    function parseDesignData(raw) {
      return ParserModule.parseDesignData(raw);
    }

  root.ParserModule = ParserModule;
  root.parseDesignData = parseDesignData;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ParserModule, parseDesignData };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
