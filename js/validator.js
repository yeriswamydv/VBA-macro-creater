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
