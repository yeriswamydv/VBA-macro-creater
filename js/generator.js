// SW MacroForge - Modular SolidWorks VBA Generator
(function (root) {
// =========================================================================
    // MODULE 3: MODULAR VBA GENERATOR (PER-FEATURE FUNCTIONS)
    // =========================================================================
    const MACROFORGE_VERSION = '2.7.0';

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

    function mapSwMaterial(mat) {
      const m = String(mat || '').toUpperCase();
      if (m.includes('7075')) return '7075-T6 (SS)';
      if (m.includes('6061')) return '6061-T6 (SS)';
      if (m.includes('316')) return 'AISI 316';
      if (m.includes('304')) return 'AISI 304';
      if (m.includes('TI-6AL') || m.includes('TITANIUM')) return 'Ti-6Al-4V';
      if (m.includes('CARBON') || m.includes('STEEL')) return 'Plain Carbon Steel';
      return '6061-T6 (SS)';
    }

    const VbaGeneratorModule = {
      VERSION: MACROFORGE_VERSION,

      getExpectedEnvelope(spec) {
        const expX = spec.shape === 'CIRCULAR' ? Number(spec.od) : Number(spec.width);
        const expY = spec.shape === 'CIRCULAR' ? Number(spec.od) : Number(spec.height);
        const expT = Number(spec.thk);
        const isProf = spec.shape === 'PROFILE' && spec.profileGeom;
        const plane = isProf ? (spec.plane || 'Front Plane') : 'Top Plane';
        // SolidWorks GetPartBox(True) returns (minX, minY, minZ, maxX, maxY, maxZ)
        // Front Plane = XY sketch, Z extrude -> ex=expX, ey=expY, ez=expT
        // Top Plane   = XZ sketch, Y extrude -> ex=expX, ey=expT, ez=expY
        // Right Plane = ZY sketch, X extrude -> ex=expT, ey=expY, ez=expX
        if (plane === 'Top Plane') {
          return { plane, ex: expX, ey: expT, ez: expY, boxU: 'bx', boxV: 'bz', boxT: 'by' };
        }
        if (plane === 'Right Plane') {
          return { plane, ex: expT, ey: expY, ez: expX, boxU: 'bz', boxV: 'by', boxT: 'bx' };
        }
        return { plane: 'Front Plane', ex: expX, ey: expY, ez: expT, boxU: 'bx', boxV: 'by', boxT: 'bz' };
      },

      classifyNote(note, spec) {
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
      },

      categorizeNotes(spec) {
        const groups = { feature: [], finish: [], inspection: [], general: [], covered: [] };
        if (Array.isArray(spec.notes)) {
          spec.notes.forEach(n => {
            const s = String(n || '').trim();
            if (!s) return;
            groups[this.classifyNote(s, spec)].push(s);
          });
        }
        if (spec.shape === 'RECTANGULAR' && Number(spec.fillet) > 0) {
          groups.feature.push(`Edge fillet R${spec.fillet} mm (comment only; not applied automatically)`);
        }
        return groups;
      },

      getNotBuiltItems(spec) {
        return this.categorizeNotes(spec).feature;
      },

      getDocumentedNotModelled(spec) {
        const g = this.categorizeNotes(spec);
        return [...g.finish, ...g.inspection, ...g.general];
      },
      getFingerprint: computeSpecFingerprint,
      getExpectedMassKg: computeExpectedMassKg,
      getDefaultOpts() {
        const getEl = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
        return {
          macroType: getEl('macroTypeSelect') ? getEl('macroTypeSelect').value : 'auto',
          useErr: getEl('optTroubleshoot') ? getEl('optTroubleshoot').checked : true,
          useProps: getEl('optCustProps') ? getEl('optCustProps').checked : true,
          useConvert: getEl('optUnitConvert') ? getEl('optUnitConvert').checked : true,
          useStepExport: getEl('optExportStep') ? getEl('optExportStep').checked : false,
          instr: getEl('userInstruction') ? getEl('userInstruction').value.trim() : '',
          exportDir: getEl('optExportPath') ? (getEl('optExportPath').value || 'C:\\Temp\\').trim() : 'C:\\Temp\\',
          multiCfgRaw: getEl('optMultiConfigs') ? getEl('optMultiConfigs').value.trim() : '',
          checksPassed: ['Dimensions > 0', 'Syntax Valid']
        };
      },

      genHeader(spec, opts) {
        const fp = computeSpecFingerprint(spec);
        const checksStr = (opts.checksPassed && opts.checksPassed.length) ? opts.checksPassed.join(', ') : 'Dimensions > 0';
        const nb = this.getNotBuiltItems(spec);
        const checksLine = nb.length > 0
          ? `' Checks: ${checksStr} | NOT BUILT: ${nb.length} item(s) ignored`
          : `' Checks Passed: ${checksStr}`;
        const lines = [
          `Option Explicit`,
          ``,
          `' ============================================================================`,
          `' SolidWorks VBA Macro: ${spec.title} (${spec.partNumber}, Rev ${spec.rev})`,
          `' Generated by SW MacroForge v${MACROFORGE_VERSION} | Fingerprint: ${fp}`,
          checksLine,
          `' NOTE: Review and test in a non-production SolidWorks part before use.`,
          `' ============================================================================`,
          ``
        ];
        if (opts.useConvert) lines.push(`Private Const MM_TO_M As Double = 0.001`);
        lines.push(`Private Const PI As Double = 3.14159265358979`);
        lines.push(``);
        lines.push(`Sub main()`);
        lines.push(`    Dim swApp As SldWorks.SldWorks`);
        lines.push(`    Dim swModel As SldWorks.ModelDoc2`);
        lines.push(`    Dim swSketchMgr As SldWorks.SketchManager`);
        lines.push(`    Dim swFeatMgr As SldWorks.FeatureManager`);
        lines.push(`    Dim swCustProp As SldWorks.CustomPropertyManager`);
        lines.push(`    Dim swFeat As SldWorks.Feature`);
        lines.push(`    Dim currentStep As String`);
        lines.push(`    Dim bRet As Boolean`);
        lines.push(`    Dim i As Long`);
        lines.push(``);
        if (opts.useErr) lines.push(`    On Error GoTo ErrHandler`);
        lines.push(``);
        lines.push(`    ' --- 1. PRE-FLIGHT CHECKS ---`);
        lines.push(`    currentStep = "Connecting to SolidWorks"`);
        lines.push(`    Set swApp = Application.SldWorks`);
        lines.push(`    If swApp Is Nothing Then Err.Raise vbObjectError + 100, , "SolidWorks instance not found."`);
        lines.push(``);
        lines.push(`    currentStep = "Creating New Part Document"`);
        lines.push(`    Dim partTpl As String`);
        lines.push(`    partTpl = swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplatePart)`);
        lines.push(`    If partTpl = "" Then partTpl = swApp.GetDocumentTemplate(swDocumentTypes_e.swDocPART, "", 0, 0, 0)`);
        lines.push(`    If partTpl <> "" Then Set swModel = swApp.NewDocument(partTpl, 0, 0, 0)`);
        lines.push(`    If swModel Is Nothing Then Set swModel = swApp.NewPart()`);
        lines.push(`    If swModel Is Nothing Then`);
        lines.push(`        MsgBox "No part template found. In SolidWorks go to Tools -> Options -> Default Templates and set Parts.", vbExclamation, "SW MacroForge v${MACROFORGE_VERSION}"`);
        lines.push(`        Exit Sub`);
        lines.push(`    End If`);
        lines.push(`    swModel.Extension.SetUserPreferenceInteger swUserPreferenceIntegerValue_e.swUnitSystem, 0, swUnitSystem_e.swUnitSystem_MMGS`);
        lines.push(``);
        lines.push(`    Set swSketchMgr = swModel.SketchManager`);
        lines.push(`    Set swFeatMgr = swModel.FeatureManager`);
        lines.push(`    Dim prevDimPrompt As Boolean`);
        lines.push(`    prevDimPrompt = swApp.GetUserPreferenceToggle(swUserPreferenceToggle_e.swInputDimValOnCreate)`);
        lines.push(`    swApp.SetUserPreferenceToggle swUserPreferenceToggle_e.swInputDimValOnCreate, False`);
        lines.push(``);
        lines.push(`    ' --- 1B. EQUATIONS MANAGER (REFERENCE VALUES) ---`);
        lines.push(`    currentStep = "Setting Equations Manager"`);
        lines.push(`    Dim swEqMgr As SldWorks.EquationMgr`);
        lines.push(`    Set swEqMgr = swModel.GetEquationMgr`);
        lines.push(`    If Not swEqMgr Is Nothing Then`);
        if (spec.shape === 'CIRCULAR') {
          lines.push(`        swEqMgr.Add2 -1, """Base_OD"" = ${spec.od}", True`);
          if (spec.bore > 0) lines.push(`        swEqMgr.Add2 -1, """Base_Bore"" = ${spec.bore}", True`);
        } else {
          lines.push(`        swEqMgr.Add2 -1, """Base_Width"" = ${spec.width}", True`);
          lines.push(`        swEqMgr.Add2 -1, """Base_Length"" = ${spec.height}", True`);
        }
        lines.push(`        swEqMgr.Add2 -1, """Base_Thk"" = ${spec.thk}", True`);
        lines.push(`    End If`);
        lines.push(``);
        return lines;
      },

      genCustomProps(spec, opts) {
        if (!opts.useProps) return [];
        const lines = [
          `    ' --- 2. CUSTOM PROPERTIES ---`,
          `    currentStep = "Populating Custom Properties"`,
          `    Set swCustProp = swModel.Extension.CustomPropertyManager("")`,
          `    swCustProp.Add3 "PartNumber", swCustomInfoText, "${spec.partNumber}", swCustomPropertyReplaceValue`,
          `    swCustProp.Add3 "Revision", swCustomInfoText, "${spec.rev}", swCustomPropertyReplaceValue`,
          `    swCustProp.Add3 "Title", swCustomInfoText, "${spec.title}", swCustomPropertyReplaceValue`,
          `    swCustProp.Add3 "MaterialSpec", swCustomInfoText, "${spec.material}", swCustomPropertyReplaceValue`,
          `    swCustProp.Add3 "DrawnBy", swCustomInfoText, "${spec.drawn}", swCustomPropertyReplaceValue`,
          `    swCustProp.Add3 "Date", swCustomInfoText, "${spec.date}", swCustomPropertyReplaceValue`
        ];
        if (spec.tolerance) lines.push(`    swCustProp.Add3 "ToleranceStandard", swCustomInfoText, "${spec.tolerance}", swCustomPropertyReplaceValue`);
        const ng = this.categorizeNotes(spec);
        if (ng.finish.length) lines.push(`    swCustProp.Add3 "FinishNotes", swCustomInfoText, "${ng.finish.join(' | ').replace(/"/g, '""')}", swCustomPropertyReplaceValue`);
        if (ng.inspection.length) lines.push(`    swCustProp.Add3 "InspectionNotes", swCustomInfoText, "${ng.inspection.join(' | ').replace(/"/g, '""')}", swCustomPropertyReplaceValue`);
        if (ng.general.length) lines.push(`    swCustProp.Add3 "GeneralNotes", swCustomInfoText, "${ng.general.join(' | ').replace(/"/g, '""')}", swCustomPropertyReplaceValue`);
        if (spec.notes && spec.notes.length) lines.push(`    swCustProp.Add3 "DesignNotes", swCustomInfoText, "${spec.notes.join(' | ').replace(/"/g, '""')}", swCustomPropertyReplaceValue`);
        lines.push(`    swCustProp.Add3 "GeneratorVersion", swCustomInfoText, "${MACROFORGE_VERSION}", swCustomPropertyReplaceValue`);
        lines.push(`    swCustProp.Add3 "SpecFingerprint", swCustomInfoText, "${computeSpecFingerprint(spec)}", swCustomPropertyReplaceValue`);
        lines.push(``);
        lines.push(`    ' --- 2B. MATERIAL ASSIGNMENT (WITH FALLBACK) ---`);
        lines.push(`    currentStep = "Assigning Material (${spec.material})"`);
        lines.push(`    Dim swPartDoc As SldWorks.PartDoc, matDb As String, matAssigned As Boolean`);
        lines.push(`    Set swPartDoc = swModel`);
        lines.push(`    On Error Resume Next`);
        lines.push(`    swPartDoc.SetMaterialPropertyName2 "Default", "SolidWorks Materials", "${mapSwMaterial(spec.material)}"`);
        lines.push(`    If swPartDoc.GetMaterialPropertyName2("Default", matDb) = "" Then`);
        lines.push(`        swPartDoc.SetMaterialPropertyName2 "Default", "SOLIDWORKS Materials.sldmat", "${mapSwMaterial(spec.material)}"`);
        lines.push(`    End If`);
        lines.push(`    If swPartDoc.GetMaterialPropertyName2("Default", matDb) = "" Then`);
        lines.push(`        swPartDoc.SetMaterialPropertyName2 "Default", "", "${mapSwMaterial(spec.material)}"`);
        lines.push(`    End If`);
        lines.push(`    Debug.Print "Material check:", swPartDoc.GetMaterialPropertyName2("Default", matDb), matDb`);
        lines.push(`    matAssigned = (swPartDoc.GetMaterialPropertyName2("Default", matDb) <> "")`);
        lines.push(`    On Error GoTo ${opts.useErr ? 'ErrHandler' : '0'}`);
        lines.push(``);
        return lines;
      },

      genBaseFeature(spec, scale) {
        if (spec.shape === 'PROFILE' && spec.profileGeom) {
          const planeName = spec.plane || 'Front Plane';
          const lines = [
            `    ' --- 3. BASE GEOMETRY (PROFILE on ${planeName}) ---`,
            `    currentStep = "Selecting ${planeName} for Sketch_Profile"`,
            `    bRet = SelectRefPlaneByName(swModel, "${planeName}")`,
            `    If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0 Then Err.Raise vbObjectError + 103, , "Could not select '${planeName}'."`,
            `    swSketchMgr.AddToDB = True`,
            `    swSketchMgr.InsertSketch True`,
            `    currentStep = "Drawing Sketch_Profile (${spec.profileGeom.segments.length} segments)"`
          ];
          for (const seg of spec.profileGeom.segments) {
            if (seg.kind === 'line') {
              lines.push(`    swSketchMgr.CreateLine (${seg.x1.toFixed(6)}#)${scale}, (${seg.y1.toFixed(6)}#)${scale}, 0, (${seg.x2.toFixed(6)}#)${scale}, (${seg.y2.toFixed(6)}#)${scale}, 0`);
            } else {
              lines.push(`    swSketchMgr.CreateArc (${seg.cx.toFixed(6)}#)${scale}, (${seg.cy.toFixed(6)}#)${scale}, 0, (${seg.x1.toFixed(6)}#)${scale}, (${seg.y1.toFixed(6)}#)${scale}, 0, (${seg.x2.toFixed(6)}#)${scale}, (${seg.y2.toFixed(6)}#)${scale}, 0, ${seg.dir}`);
            }
          }
          lines.push(`    swSketchMgr.AddToDB = False`);
          lines.push(`    swModel.Extension.SelectAll`);
          lines.push(`    swModel.SketchAddConstraints "sgFIXED"`);
          lines.push(`    swModel.ClearSelection2 True`);
          lines.push(`    swSketchMgr.InsertSketch True`);
          lines.push(`    Dim skProf As SldWorks.Feature: Set skProf = swModel.FeatureByPositionReverse(0)`);
          lines.push(`    If Not skProf Is Nothing Then skProf.Name = "Sketch_Profile"`);
          lines.push(`    currentStep = "Extruding Base_Boss (${spec.thk} mm along ${planeName} normal)"`);
          lines.push(`    Set swFeat = swFeatMgr.FeatureExtrusion2(True, False, False, 0, 0, ${spec.thk.toFixed(4)}#${scale}, 0, False, False, False, False, 0, 0, False, False, False, False, True, True, True, 0, 0, False)`);
          lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + 104, , "Base_Boss extrusion failed."`);
          lines.push(`    swFeat.Name = "Base_Boss"`);
          lines.push(``);
          return lines;
        }
        const lines = [
          `    ' --- 3. BASE GEOMETRY (${spec.shape}) ---`,
          `    currentStep = "Selecting Top Plane for Base Feature"`,
          `    bRet = SelectRefPlane(swModel, 2)`,
          `    If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0 Then Err.Raise vbObjectError + 103, , "Could not select 'Top Plane'."`,
          `    swSketchMgr.AddToDB = True`,
          `    swSketchMgr.InsertSketch True`,
          ``
        ];
        if (spec.shape === 'CIRCULAR') {
          lines.push(`    currentStep = "Sketching OD (${spec.od} mm) & Bore (${spec.bore} mm)"`);
          lines.push(`    Dim segOD As SldWorks.SketchSegment, segBore As SldWorks.SketchSegment`);
          lines.push(`    Dim arcOD As SldWorks.SketchArc, arcBore As SldWorks.SketchArc, skPt As SldWorks.SketchPoint`);
          lines.push(`    Set segOD = swSketchMgr.CreateCircleByRadius(0, 0, 0, (${spec.od.toFixed(2)} / 2#)${scale})`);
          if (spec.bore > 0) {
            lines.push(`    Set segBore = swSketchMgr.CreateCircleByRadius(0, 0, 0, (${spec.bore.toFixed(2)} / 2#)${scale})`);
          }
          lines.push(`    swSketchMgr.AddToDB = False`);
          lines.push(`    If Not segOD Is Nothing Then`);
          lines.push(`        Set arcOD = segOD: Set skPt = arcOD.GetCenterPoint2`);
          lines.push(`        swModel.ClearSelection2 True`);
          lines.push(`        If Not skPt Is Nothing Then skPt.Select4 False, Nothing: swModel.SketchAddConstraints "sgFIXED"`);
          lines.push(`        swModel.ClearSelection2 True`);
          lines.push(`        segOD.Select4 False, Nothing`);
          lines.push(`        swModel.AddDimension2 (${spec.od.toFixed(2)} * 0.45)${scale}, (${spec.od.toFixed(2)} * 0.45)${scale}, 0`);
          lines.push(`    End If`);
          if (spec.bore > 0) {
            lines.push(`    If Not segBore Is Nothing Then`);
            lines.push(`        Set arcBore = segBore: Set skPt = arcBore.GetCenterPoint2`);
            lines.push(`        swModel.ClearSelection2 True`);
            lines.push(`        If Not skPt Is Nothing Then skPt.Select4 False, Nothing: swModel.SketchAddConstraints "sgFIXED"`);
            lines.push(`        swModel.ClearSelection2 True`);
            lines.push(`        segBore.Select4 False, Nothing`);
            lines.push(`        swModel.AddDimension2 (-${spec.bore.toFixed(2)} * 0.45)${scale}, (${spec.bore.toFixed(2)} * 0.45)${scale}, 0`);
            lines.push(`    End If`);
          }
          lines.push(`    swModel.ClearSelection2 True`);
        } else {
          lines.push(`    currentStep = "Sketching Rectangle (${spec.width} x ${spec.height} mm)"`);
          lines.push(`    Dim vRect As Variant, segW As SldWorks.SketchSegment, segH As SldWorks.SketchSegment`);
          lines.push(`    vRect = swSketchMgr.CreateCenterRectangle(0, 0, 0, (${spec.width.toFixed(2)} / 2#)${scale}, (${spec.height.toFixed(2)} / 2#)${scale}, 0)`);
          lines.push(`    swSketchMgr.AddToDB = False`);
          lines.push(`    If IsArray(vRect) Then`);
          lines.push(`        If UBound(vRect) >= 1 Then`);
          lines.push(`            Set segW = vRect(0): Set segH = vRect(1)`);
          lines.push(`            swModel.ClearSelection2 True: segW.Select4 False, Nothing: swModel.AddDimension2 0, (${spec.height.toFixed(2)} * 0.6)${scale}, 0`);
          lines.push(`            swModel.ClearSelection2 True: segH.Select4 False, Nothing: swModel.AddDimension2 (${spec.width.toFixed(2)} * 0.6)${scale}, 0, 0`);
          lines.push(`        End If`);
          lines.push(`    End If`);
          lines.push(`    swModel.Extension.SelectAll`);
          lines.push(`    swModel.SketchAddConstraints "sgFIXED"`);
          lines.push(`    swModel.ClearSelection2 True`);
        }
        lines.push(`    swSketchMgr.InsertSketch True`);
        lines.push(`    swSketchMgr.AddToDB = False`);
        lines.push(`    Dim skBase As SldWorks.Feature: Set skBase = swModel.FeatureByPositionReverse(0)`);
        lines.push(`    If Not skBase Is Nothing Then skBase.Name = "Sketch_Base"`);
        lines.push(`    currentStep = "Extruding Base (${spec.thk} mm)"`);
        lines.push(`    Set swFeat = swFeatMgr.FeatureExtrusion2(True, False, True, 0, 0, ${spec.thk.toFixed(2)}${scale}, 0, False, False, False, False, 0, 0, False, False, False, False, True, True, True, 0, 0, False)`);
        lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + 104, , "Base extrusion failed."`);
        lines.push(`    swFeat.Name = "Base_Body"`);
        lines.push(``);
        return lines;
      },

      genPockets(spec, scale) {
        if (!spec.pockets || !spec.pockets.n) return [];
        const p = spec.pockets;
        return [
          `    ' --- 4. ANNULAR LIGHTENING POCKETS (${p.n}X, Depth ${p.depth} mm, Rib ${p.rib} mm) ---`,
          `    currentStep = "Creating Pocket Cut (${p.n}x pockets)"`,
          `    bRet = SelectRefPlane(swModel, 2)`,
          `    If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0 Then Err.Raise vbObjectError + 105, , "Could not select Top Plane for pockets."`,
          `    swSketchMgr.AddToDB = True`,
          `    swSketchMgr.InsertSketch True`,
          `    Dim rIn As Double, rOut As Double, halfSector As Double, cAng As Double`,
          `    rIn = ${p.rin.toFixed(2)}${scale}`,
          `    rOut = ${p.rout.toFixed(2)}${scale}`,
          `    halfSector = (PI / ${p.n}) - ((${p.rib.toFixed(2)}${scale}) / (2# * rIn))`,
          `    For i = 0 To ${p.n - 1}`,
          `        cAng = i * (2# * PI / ${p.n})`,
          `        swSketchMgr.CreateLine rIn * Cos(cAng - halfSector), rIn * Sin(cAng - halfSector), 0, rOut * Cos(cAng - halfSector), rOut * Sin(cAng - halfSector), 0`,
          `        swSketchMgr.CreateArc 0, 0, 0, rOut * Cos(cAng - halfSector), rOut * Sin(cAng - halfSector), 0, rOut * Cos(cAng + halfSector), rOut * Sin(cAng + halfSector), 0, 1`,
          `        swSketchMgr.CreateLine rOut * Cos(cAng + halfSector), rOut * Sin(cAng + halfSector), 0, rIn * Cos(cAng + halfSector), rIn * Sin(cAng + halfSector), 0`,
          `        swSketchMgr.CreateArc 0, 0, 0, rIn * Cos(cAng + halfSector), rIn * Sin(cAng + halfSector), 0, rIn * Cos(cAng - halfSector), rIn * Sin(cAng - halfSector), 0, -1`,
          `    Next i`,
          `    swSketchMgr.InsertSketch True`,
          `    swSketchMgr.AddToDB = False`,
          `    Set swFeat = swFeatMgr.FeatureCut4(True, False, False, swEndCondBlind, 0, ${p.depth.toFixed(2)}${scale}, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`,
          `    If swFeat Is Nothing Then Err.Raise vbObjectError + 106, , "Pocket cut failed."`,
          `    swFeat.Name = "Lightening_Pockets"`,
          `    Dim skPkt As SldWorks.Feature: Set skPkt = swFeat.GetFirstSubFeature`,
          `    If Not skPkt Is Nothing Then skPkt.Name = "Sketch_Pockets"`,
          ``
        ];
      },

      genHoles(spec, scale) {
        const lines = [];
        if (spec.shape === 'PROFILE') {
          if (spec.holes && spec.holes.length > 0) {
            const planeName = spec.plane || 'Front Plane';
            lines.push(`    ' --- PROFILE THROUGH HOLES (${spec.holes.length}x) ---`);
            lines.push(`    currentStep = "Creating Holes_Profile"`);
            lines.push(`    bRet = SelectRefPlaneByName(swModel, "${planeName}")`);
            lines.push(`    If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0 Then Err.Raise vbObjectError + 115, , "Plane selection failed for Holes_Profile."`);
            lines.push(`    swSketchMgr.AddToDB = True`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            spec.holes.forEach((h) => {
              lines.push(`    swSketchMgr.CreateCircleByRadius (${Number(h.x).toFixed(6)}#)${scale}, (${Number(h.y).toFixed(6)}#)${scale}, 0, (${Number(h.dia).toFixed(6)}# / 2#)${scale}`);
            });
            lines.push(`    swSketchMgr.AddToDB = False`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    Set swFeat = swFeatMgr.FeatureCut4(False, False, False, swEndCondThroughAll, swEndCondThroughAll, 0, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`);
            lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + 116, , "Holes_Profile cut failed."`);
            lines.push(`    swFeat.Name = "Holes_Profile"`);
            lines.push(``);
          }
          return lines;
        }
        if (spec.holes && spec.holes.length > 0) {
          spec.holes.forEach((h, idx) => {
            const isThru = !h.depth;
            lines.push(`    ' --- HOLE GROUP ${h.tag || (idx + 1)}: ${h.qty}x DIA ${h.dia} ON PCD ${h.pcd} ---`);
            lines.push(`    currentStep = "Creating Hole Group ${h.tag || (idx + 1)}"`);
            lines.push(`    bRet = SelectRefPlane(swModel, 2)`);
            lines.push(`    If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0 Then Err.Raise vbObjectError + ${110 + idx}, , "Plane selection failed for Hole Group ${h.tag || (idx + 1)}."`);
            lines.push(`    swSketchMgr.AddToDB = True`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    Dim pcdR_${idx} As Double, ang_${idx} As Double`);
            lines.push(`    pcdR_${idx} = (${Number(h.pcd).toFixed(2)} / 2#)${scale}`);
            if (Array.isArray(h.angles)) {
              lines.push(`    Dim arr_${idx} As Variant`);
              lines.push(`    arr_${idx} = Array(${h.angles.map(a => Number(a).toFixed(1) + '#').join(', ')})`);
              lines.push(`    For i = LBound(arr_${idx}) To UBound(arr_${idx})`);
              lines.push(`        ang_${idx} = arr_${idx}(i) * (PI / 180#)`);
            } else {
              const st = Number(h.start || 0).toFixed(1);
              const sp = Number(h.step || (360 / h.qty)).toFixed(2);
              lines.push(`    For i = 0 To ${h.qty - 1}`);
              lines.push(`        ang_${idx} = (${st}# + i * ${sp}#) * (PI / 180#)`);
            }
            lines.push(`        swSketchMgr.CreateCircleByRadius pcdR_${idx} * Cos(ang_${idx}), pcdR_${idx} * Sin(ang_${idx}), 0, (${Number(h.dia).toFixed(2)} / 2#)${scale}`);
            lines.push(`    Next i`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    swSketchMgr.AddToDB = False`);
            if (isThru) {
              lines.push(`    Set swFeat = swFeatMgr.FeatureCut4(False, False, False, swEndCondThroughAll, swEndCondThroughAll, 0, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`);
            } else {
              lines.push(`    Set swFeat = swFeatMgr.FeatureCut4(True, False, False, swEndCondBlind, 0, ${Number(h.depth).toFixed(2)}${scale}, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`);
            }
            lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + ${120 + idx}, , "Hole Group ${h.tag || (idx + 1)} cut failed."`);
            lines.push(`    swFeat.Name = "Holes_${h.tag || (idx + 1)}"`);
            lines.push(`    Dim skH_${idx} As SldWorks.Feature: Set skH_${idx} = swFeat.GetFirstSubFeature`);
            lines.push(`    If Not skH_${idx} Is Nothing Then skH_${idx}.Name = "Sketch_Holes_${h.tag || (idx + 1)}"`);
            lines.push(``);
          });
        } else if (spec.shape === 'RECTANGULAR' && spec.rectHoles && spec.rectHoles.length > 0) {
          spec.rectHoles.forEach((rh, idx) => {
            const tag = rh.tag || String.fromCharCode(65 + idx);
            const inset = Number(rh.inset || 20);
            const dia = Number(rh.dia || 10);
            const qty = Number(rh.qty || 2);
            const side = String(rh.side || 'left').toLowerCase();
            lines.push(`    ' --- RECT HOLE GROUP ${tag}: ${qty}x DIA ${dia} mm (EDGE INSET ${inset} mm, ${side.toUpperCase()}) ---`);
            lines.push(`    currentStep = "Creating Rect Hole Group ${tag}"`);
            lines.push(`    bRet = SelectRefPlane(swModel, 2)`);
            lines.push(`    swSketchMgr.AddToDB = True`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    Dim rx_${idx} As Double, ry_${idx} As Double`);
            lines.push(`    rx_${idx} = ((${spec.width} / 2#) - ${inset})${scale}`);
            lines.push(`    ry_${idx} = ((${spec.height} / 2#) - ${inset})${scale}`);
            if (qty === 4) {
              lines.push(`    swSketchMgr.CreateCircleByRadius rx_${idx}, ry_${idx}, 0, (${dia} / 2#)${scale}`);
              lines.push(`    swSketchMgr.CreateCircleByRadius -rx_${idx}, ry_${idx}, 0, (${dia} / 2#)${scale}`);
              lines.push(`    swSketchMgr.CreateCircleByRadius -rx_${idx}, -ry_${idx}, 0, (${dia} / 2#)${scale}`);
              lines.push(`    swSketchMgr.CreateCircleByRadius rx_${idx}, -ry_${idx}, 0, (${dia} / 2#)${scale}`);
            } else if (side === 'right') {
              lines.push(`    swSketchMgr.CreateCircleByRadius rx_${idx}, ry_${idx}, 0, (${dia} / 2#)${scale}`);
              lines.push(`    swSketchMgr.CreateCircleByRadius rx_${idx}, -ry_${idx}, 0, (${dia} / 2#)${scale}`);
            } else {
              lines.push(`    swSketchMgr.CreateCircleByRadius -rx_${idx}, ry_${idx}, 0, (${dia} / 2#)${scale}`);
              lines.push(`    swSketchMgr.CreateCircleByRadius -rx_${idx}, -ry_${idx}, 0, (${dia} / 2#)${scale}`);
            }
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    swSketchMgr.AddToDB = False`);
            lines.push(`    Set swFeat = swFeatMgr.FeatureCut4(False, False, False, swEndCondThroughAll, swEndCondThroughAll, 0, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`);
            lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + ${130 + idx}, , "Rect Hole Group ${tag} cut failed."`);
            lines.push(`    swFeat.Name = "Holes_${tag}"`);
            lines.push(``);
          });
        } else if (spec.shape === 'RECTANGULAR' && spec.holeQty === 4) {
          lines.push(`    ' --- 4X CORNER THRU HOLES (DIA ${spec.holeDia} mm, INSET ${spec.holeInset} mm) ---`);
          lines.push(`    currentStep = "Creating 4x Corner Thru Holes"`);
          lines.push(`    bRet = SelectRefPlane(swModel, 2)`);
          lines.push(`    swSketchMgr.AddToDB = True`);
          lines.push(`    swSketchMgr.InsertSketch True`);
          lines.push(`    Dim hx As Double, hy As Double`);
          lines.push(`    hx = ((${spec.width} / 2#) - ${spec.holeInset})${scale}`);
          lines.push(`    hy = ((${spec.height} / 2#) - ${spec.holeInset})${scale}`);
          lines.push(`    swSketchMgr.CreateCircleByRadius hx, hy, 0, (${spec.holeDia} / 2#)${scale}`);
          lines.push(`    swSketchMgr.CreateCircleByRadius -hx, hy, 0, (${spec.holeDia} / 2#)${scale}`);
          lines.push(`    swSketchMgr.CreateCircleByRadius -hx, -hy, 0, (${spec.holeDia} / 2#)${scale}`);
          lines.push(`    swSketchMgr.CreateCircleByRadius hx, -hy, 0, (${spec.holeDia} / 2#)${scale}`);
          lines.push(`    swSketchMgr.InsertSketch True`);
          lines.push(`    swSketchMgr.AddToDB = False`);
          lines.push(`    Set swFeat = swFeatMgr.FeatureCut4(False, False, False, swEndCondThroughAll, swEndCondThroughAll, 0, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`);
          lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + 125, , "Corner thru holes cut failed."`);
          lines.push(`    swFeat.Name = "Corner_Holes"`);
          lines.push(``);
          if (spec.cbDia > 0 && spec.cbDepth > 0) {
            lines.push(`    ' --- 4X COUNTERBORE CUTS (CB DIA ${spec.cbDia} mm x ${spec.cbDepth} mm DP) ---`);
            lines.push(`    currentStep = "Creating 4x Counterbore Cuts"`);
            lines.push(`    bRet = SelectRefPlane(swModel, 2)`);
            lines.push(`    swSketchMgr.AddToDB = True`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    swSketchMgr.CreateCircleByRadius hx, hy, 0, (${spec.cbDia} / 2#)${scale}`);
            lines.push(`    swSketchMgr.CreateCircleByRadius -hx, hy, 0, (${spec.cbDia} / 2#)${scale}`);
            lines.push(`    swSketchMgr.CreateCircleByRadius -hx, -hy, 0, (${spec.cbDia} / 2#)${scale}`);
            lines.push(`    swSketchMgr.CreateCircleByRadius hx, -hy, 0, (${spec.cbDia} / 2#)${scale}`);
            lines.push(`    swSketchMgr.InsertSketch True`);
            lines.push(`    swSketchMgr.AddToDB = False`);
            lines.push(`    Set swFeat = swFeatMgr.FeatureCut4(True, False, False, swEndCondBlind, 0, ${spec.cbDepth.toFixed(2)}${scale}, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)`);
            lines.push(`    If swFeat Is Nothing Then Err.Raise vbObjectError + 126, , "Counterbore cut failed."`);
            lines.push(`    swFeat.Name = "Counterbore_Cuts"`);
            lines.push(``);
          }
        }
        return lines;
      },

      genFilletsChamfers(spec, scale) {
        const lines = [];
        if (spec.fillet > 0) {
          lines.push(`    ' --- EDGE FILLET SPEC (${spec.fillet} mm) ---`);
          lines.push(`    ' Select target edges interactively or by Ray/Box before calling FeatureFillet3(${spec.fillet}${scale})`);
          lines.push(``);
        }
        if (spec.chamfer > 0) {
          lines.push(`    ' --- EDGE CHAMFER SPEC (${spec.chamfer} mm x 45 deg) ---`);
          lines.push(`    ' Apply chamfer ${spec.chamfer} mm x 45 deg on sharp outer edges`);
          lines.push(``);
        }
        if (spec.shell > 0) {
          lines.push(`    ' --- SHELL SPEC (${spec.shell} mm wall) ---`);
          lines.push(`    ' Select face to remove before calling swModel.InsertFeatureShell ${spec.shell}${scale}, False`);
          lines.push(``);
        }
        return lines;
      },

      genMultiConfig(spec, opts) {
        if (!opts.multiCfgRaw) return [];
        const sizes = opts.multiCfgRaw.split(',').map(s => Number(s.trim())).filter(n => !isNaN(n) && n > 0);
        if (sizes.length === 0) return [];
        const lines = [
          `    ' --- MULTI-CONFIGURATION FAMILY (${sizes.join(', ')} mm) ---`,
          `    currentStep = "Adding Multi-Configurations"`,
          `    Dim swCfgMgr As SldWorks.ConfigurationManager`,
          `    Set swCfgMgr = swModel.ConfigurationManager`
        ];
        sizes.forEach(sz => {
          lines.push(`    swCfgMgr.AddConfiguration2 "Size_${sz}mm", "Auto-generated ${sz} mm variant", "", 0, "", "", False`);
        });
        lines.push(``);
        return lines;
      },

      genFooter(spec, opts) {
        let exportDir = opts.exportDir || 'C:\\Temp\\';
        if (exportDir && !exportDir.endsWith('\\') && !exportDir.endsWith('/')) exportDir += '\\';
        const lines = [];
        if (opts.useStepExport || spec.exportPdf || spec.exportDxf) {
          lines.push(`    ' --- EXPORT DELIVERABLES ---`);
          lines.push(`    currentStep = "Exporting STEP / Drawing"`);
          if (opts.useStepExport) lines.push(`    swModel.SaveAs "${exportDir}${spec.partNumber}.STEP"`);
          if (spec.exportPdf) lines.push(`    swModel.SaveAs "${exportDir}${spec.partNumber}.PDF"`);
          lines.push(``);
        }
        if (spec.edgeBreakChamfer || opts.edgeBreakChamfer) {
          const rawC = spec.edgeBreakChamfer || opts.edgeBreakChamfer;
          const cSize = (rawC === true) ? 0.5 : (typeof rawC === 'object' ? Number(rawC.size || 0.5) : Number(rawC));
          const cAng = (typeof rawC === 'object' && rawC.angle) ? Number(rawC.angle) : 45;
          if (cSize > 0) {
            lines.push(`    ' --- EDGE-BREAK CHAMFER (${cSize} x ${cAng} deg on body edges) ---`);
            lines.push(`    ' NOTE: Verify InsertFeatureChamfer option/type flags against a recorded macro in your SolidWorks version.`);
            lines.push(`    currentStep = "Applying Edge-Break Chamfer (${cSize} x ${cAng} deg)"`);
            lines.push(`    Dim edgeBreakSelCount As Long: edgeBreakSelCount = 0`);
            lines.push(`    Dim ebBodies As Variant, ebBody As SldWorks.Body2, ebEdges As Variant, ebEdge As SldWorks.Edge`);
            lines.push(`    Dim ebIdx As Long, ebEdgeIdx As Long`);
            lines.push(`    swModel.ClearSelection2 True`);
            lines.push(`    ebBodies = swPartDoc.GetBodies2(swBodyType_e.swSolidBody, True)`);
            lines.push(`    If IsArray(ebBodies) Then`);
            lines.push(`        For ebIdx = LBound(ebBodies) To UBound(ebBodies)`);
            lines.push(`            Set ebBody = ebBodies(ebIdx)`);
            lines.push(`            If Not ebBody Is Nothing Then`);
            lines.push(`                ebEdges = ebBody.GetEdges`);
            lines.push(`                If IsArray(ebEdges) Then`);
            lines.push(`                    For ebEdgeIdx = LBound(ebEdges) To UBound(ebEdges)`);
            lines.push(`                        Set ebEdge = ebEdges(ebEdgeIdx)`);
            lines.push(`                        If Not ebEdge Is Nothing Then`);
            lines.push(`                            If ebEdge.Select4(True, Nothing) Then edgeBreakSelCount = edgeBreakSelCount + 1`);
            lines.push(`                        End If`);
            lines.push(`                    Next ebEdgeIdx`);
            lines.push(`                End If`);
            lines.push(`            End If`);
            lines.push(`        Next ebIdx`);
            lines.push(`    End If`);
            lines.push(`    If edgeBreakSelCount > 0 Then`);
            lines.push(`        Dim swChFeat As SldWorks.Feature`);
            lines.push(`        Set swChFeat = swFeatMgr.InsertFeatureChamfer(4, 1, ${cSize.toFixed(4)}# * MM_TO_M, (${cAng.toFixed(2)}# * PI / 180#), 0, 0, 0, 0)`);
            lines.push(`        If Not swChFeat Is Nothing Then swChFeat.Name = "EdgeBreak_Chamfer"`);
            lines.push(`    End If`);
            lines.push(``);
          }
        }
        if (opts.instr) {
          lines.push(`    ' User Note: ${opts.instr}`);
          lines.push(``);
        }
        const env = this.getExpectedEnvelope(spec);
        const notBuilt = this.getNotBuiltItems(spec);
        const docNotes = this.getDocumentedNotModelled(spec);
        const fp = computeSpecFingerprint(spec);
        const isProf = spec.shape === 'PROFILE' && spec.profileGeom;
        const envTol = isProf ? 0.05 : 1.0;
        const envTolVba = isProf ? '0.05' : '1#';
        const expMass = computeExpectedMassKg(spec);
        const massTol = isProf ? Math.max(0.002, expMass * 0.01) : Math.max(0.05, expMass * 0.01);
        const massDec = isProf ? 4 : 2;
        const massFmt = isProf ? '0.0000' : '0.00';
        const expectedHoleFeats = [];
        if (isProf) {
          if (spec.holes && spec.holes.length > 0) expectedHoleFeats.push('Holes_Profile');
        } else if (spec.holes && spec.holes.length > 0) {
          spec.holes.forEach((h, idx) => expectedHoleFeats.push(`Holes_${h.tag || (idx + 1)}`));
        } else if (spec.shape === 'RECTANGULAR' && spec.rectHoles && spec.rectHoles.length > 0) {
          spec.rectHoles.forEach((rh, idx) => expectedHoleFeats.push(`Holes_${rh.tag || String.fromCharCode(65 + idx)}`));
        } else if (spec.shape === 'RECTANGULAR' && spec.holeQty === 4) {
          expectedHoleFeats.push('Corner_Holes');
          if (spec.cbDia > 0 && spec.cbDepth > 0) expectedHoleFeats.push('Counterbore_Cuts');
        }
        const expectedCutFeats = expectedHoleFeats.length + (spec.pockets && spec.pockets.n ? 1 : 0);

        const vbaEsc = (str) => String(str || '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ');
        const jsonNbExpr = notBuilt.length > 0
          ? notBuilt.map(n => `"\\"" & JsonEsc("${vbaEsc(n)}") & "\\""`).join(' & ", " & ')
          : '';
        const jsonDocExpr = docNotes.length > 0
          ? docNotes.map(n => `"\\"" & JsonEsc("${vbaEsc(n)}") & "\\""`).join(' & ", " & ')
          : '';

        lines.push(`    ' --- REBUILD, SELF-CHECK, REPORT.JSON & HTML ---`);
        lines.push(`    currentStep = "Rebuilding Part & Zooming to Fit"`);
        lines.push(`    swApp.SetUserPreferenceToggle swUserPreferenceToggle_e.swInputDimValOnCreate, prevDimPrompt`);
        lines.push(`    swModel.ForceRebuild3 False`);
        lines.push(`    swModel.ViewZoomtofit2`);
        lines.push(`    Dim chkReport As String, jsonChecks As String, htmlRows As String, htmlFailRows As String`);
        lines.push(`    Dim verdict As String, failCnt As Long, warnCnt As Long, ncCnt As Long`);
        lines.push(`    Dim swVer As String, rptBase As String, jsonPath As String, htmlPath As String, tsIso As String`);
        lines.push(`    Dim skStStr As String: skStStr = "NOT CHECKED"`);
        lines.push(`    verdict = "PASS": failCnt = 0: warnCnt = 0: ncCnt = 0`);
        lines.push(`    swVer = swApp.RevisionNumber`);
        lines.push(`    tsIso = Format(Now, "yyyy-mm-dd\\Thh:nn:ss")`);
        lines.push(`    chkReport = "SW MacroForge v${MACROFORGE_VERSION} Build Report (${spec.partNumber})" & vbCrLf`);
        lines.push(`    On Error Resume Next`);

        // Bounding Box with true SolidWorks GetPartBox order: [minX, minY, minZ, maxX, maxY, maxZ]
        lines.push(`    currentStep = "Self-Check: Bounding Box (${env.plane})"`);
        lines.push(`    Dim vBox As Variant, bx As Double, by As Double, bz As Double, stTmp As String`);
        lines.push(`    vBox = swPartDoc.GetPartBox(True)`);
        lines.push(`    If Err.Number = 0 And IsArray(vBox) Then`);
        lines.push(`        bx = Abs(vBox(3) - vBox(0)) * 1000#: by = Abs(vBox(4) - vBox(1)) * 1000#: bz = Abs(vBox(5) - vBox(2)) * 1000#`);
        lines.push(`        stTmp = IIf(Abs(bx - ${env.ex.toFixed(2)}) <= ${envTolVba}, "PASS", "FAIL")`);
        lines.push(`        If stTmp = "FAIL" Then failCnt = failCnt + 1`);
        lines.push(`        chkReport = chkReport & "Envelope X: " & Format(bx, "0.00") & " mm (Expected ${env.ex.toFixed(2)} mm) -> " & stTmp & vbCrLf`);
        lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "envelope.x", ${env.ex.toFixed(2)}, bx, ${envTol}, "mm", stTmp)`);
        lines.push(`        stTmp = IIf(Abs(by - ${env.ey.toFixed(2)}) <= ${envTolVba}, "PASS", "FAIL")`);
        lines.push(`        If stTmp = "FAIL" Then failCnt = failCnt + 1`);
        lines.push(`        chkReport = chkReport & "Envelope Y: " & Format(by, "0.00") & " mm (Expected ${env.ey.toFixed(2)} mm) -> " & stTmp & vbCrLf`);
        lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "envelope.y", ${env.ey.toFixed(2)}, by, ${envTol}, "mm", stTmp)`);
        lines.push(`        stTmp = IIf(Abs(bz - ${env.ez.toFixed(2)}) <= ${envTolVba}, "PASS", "FAIL")`);
        lines.push(`        If stTmp = "FAIL" Then failCnt = failCnt + 1`);
        lines.push(`        chkReport = chkReport & "Envelope Z: " & Format(bz, "0.00") & " mm (Expected ${env.ez.toFixed(2)} mm) -> " & stTmp & vbCrLf`);
        lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "envelope.z", ${env.ez.toFixed(2)}, bz, ${envTol}, "mm", stTmp)`);
        lines.push(`    Else`);
        lines.push(`        warnCnt = warnCnt + 1`);
        lines.push(`        chkReport = chkReport & "Bounding Box: WARN (" & Err.Description & ")" & vbCrLf`);
        lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "envelope", 0, 0, ${envTol}, "mm", "WARN")`);
        lines.push(`        Err.Clear`);
        lines.push(`    End If`);

        // Mass Properties
        lines.push(`    currentStep = "Self-Check: Mass Properties"`);
        lines.push(`    Dim mp As Object, swMass As Double, massStatus As String`);
        lines.push(`    Set mp = swModel.Extension.CreateMassProperty2()`);
        lines.push(`    If Err.Number = 0 And Not mp Is Nothing Then`);
        if (isProf) {
          const expVol = spec.profileGeom.volumeMm3;
          const volTol = Math.max(10, expVol * 0.01);
          lines.push(`        Dim swVolMm3 As Double: swVolMm3 = mp.Volume * 1000000000#`);
          lines.push(`        stTmp = IIf(Abs(swVolMm3 - ${expVol.toFixed(1)}) <= ${volTol.toFixed(1)}, "PASS", "FAIL")`);
          lines.push(`        If stTmp = "FAIL" Then failCnt = failCnt + 1`);
          lines.push(`        chkReport = chkReport & "Volume: " & Format(swVolMm3, "0.0") & " mm3 (Expected ${expVol.toFixed(1)} mm3, +/-1%) -> " & stTmp & vbCrLf`);
          lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "volume", ${expVol.toFixed(1)}, swVolMm3, ${volTol.toFixed(1)}, "mm3", stTmp)`);
        }
        lines.push(`        swMass = mp.Mass`);
        lines.push(`        If Abs(swMass - ${expMass.toFixed(massDec)}) <= ${massTol.toFixed(massDec)} Then`);
        lines.push(`            massStatus = "PASS"`);
        lines.push(`        ElseIf Not matAssigned Then`);
        lines.push(`            massStatus = "WARN": warnCnt = warnCnt + 1`);
        lines.push(`        Else`);
        lines.push(`            massStatus = "FAIL": failCnt = failCnt + 1`);
        lines.push(`        End If`);
        lines.push(`        chkReport = chkReport & "Mass: " & Format(swMass, "${massFmt}") & " kg (Expected ${expMass.toFixed(massDec)} kg, +/-1%) -> " & IIf(massStatus = "WARN", "WARN (check material)", massStatus) & vbCrLf`);
        lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "mass", ${expMass.toFixed(massDec)}, swMass, ${massTol.toFixed(massDec)}, "kg", massStatus)`);
        lines.push(`    Else`);
        lines.push(`        ncCnt = ncCnt + 1`);
        lines.push(`        chkReport = chkReport & "Mass: NOT CHECKED (unavailable)" & vbCrLf`);
        lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "mass", ${expMass.toFixed(massDec)}, 0, ${massTol.toFixed(massDec)}, "kg", "NOT CHECKED")`);
        lines.push(`        Err.Clear`);
        lines.push(`    End If`);

        // Cut Feature Count & Hole Features
        lines.push(`    currentStep = "Self-Check: Hole Features & Cut Count"`);
        lines.push(`    Dim cutFeatCount As Long, fWalk As SldWorks.Feature`);
        lines.push(`    Set fWalk = swModel.FirstFeature`);
        lines.push(`    Do While Not fWalk Is Nothing`);
        lines.push(`        If InStr(1, fWalk.GetTypeName2, "Cut", vbTextCompare) > 0 Or fWalk.GetTypeName2 = "ICE" Then cutFeatCount = cutFeatCount + 1`);
        lines.push(`        Set fWalk = fWalk.GetNextFeature`);
        lines.push(`    Loop`);
        if (expectedHoleFeats.length > 0) {
          lines.push(`    Dim hNames As Variant, hFound As Long, hf As SldWorks.Feature, hIdx As Long`);
          lines.push(`    hNames = Array(${expectedHoleFeats.map(n => `"${n}"`).join(', ')})`);
          lines.push(`    For hIdx = LBound(hNames) To UBound(hNames)`);
          lines.push(`        Set hf = swModel.FeatureByName(CStr(hNames(hIdx)))`);
          lines.push(`        If Not hf Is Nothing Then hFound = hFound + 1`);
          lines.push(`    Next hIdx`);
          lines.push(`    stTmp = IIf(hFound = ${expectedHoleFeats.length}, "PASS", "FAIL")`);
          lines.push(`    If stTmp = "FAIL" Then failCnt = failCnt + 1`);
          lines.push(`    chkReport = chkReport & "Hole Features: " & hFound & "/${expectedHoleFeats.length} -> " & stTmp & vbCrLf`);
          lines.push(`    Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.holes", ${expectedHoleFeats.length}, hFound, 0, "count", stTmp)`);
        }
        lines.push(`    stTmp = IIf(cutFeatCount >= ${expectedCutFeats}, "PASS", "FAIL")`);
        lines.push(`    If stTmp = "FAIL" Then failCnt = failCnt + 1`);
        lines.push(`    chkReport = chkReport & "Cut Feature Count: " & cutFeatCount & " (Expected >= ${expectedCutFeats}) -> " & stTmp & vbCrLf`);
        lines.push(`    Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.cuts", ${expectedCutFeats}, cutFeatCount, 0, "count", stTmp)`);

        if (isProf) {
          lines.push(`    Dim fBaseChk As SldWorks.Feature: Set fBaseChk = swModel.FeatureByName("Base_Boss")`);
          lines.push(`    stTmp = IIf(Not fBaseChk Is Nothing, "PASS", "FAIL")`);
          lines.push(`    If stTmp = "FAIL" Then failCnt = failCnt + 1`);
          lines.push(`    chkReport = chkReport & "Base_Boss: " & stTmp & vbCrLf`);
          lines.push(`    Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.baseBoss", 1, IIf(Not fBaseChk Is Nothing, 1, 0), 0, "bool", stTmp)`);
          lines.push(`    Dim skChkFeat As SldWorks.Feature, skObj As SldWorks.Sketch, skSt As Long`);
          lines.push(`    Set skChkFeat = swModel.FeatureByName("Sketch_Profile")`);
          lines.push(`    If Not skChkFeat Is Nothing Then`);
          lines.push(`        Set skObj = skChkFeat.GetSpecificFeature2`);
          lines.push(`        If Not skObj Is Nothing Then`);
          lines.push(`            skSt = skObj.GetConstrainedStatus()`);
          lines.push(`            Select Case skSt`);
          lines.push(`                Case 0: skStStr = "Fully Defined"`);
          lines.push(`                Case 1: skStStr = "Under Defined"`);
          lines.push(`                Case 2: skStStr = "Over Defined"`);
          lines.push(`                Case Else: skStStr = "Unknown"`);
          lines.push(`            End Select`);
          lines.push(`            chkReport = chkReport & "Sketch_Profile State: " & skStStr & vbCrLf`);
          lines.push(`        End If`);
          lines.push(`    End If`);
        }

        if (spec.edgeBreakChamfer || opts.edgeBreakChamfer) {
          const rawC = spec.edgeBreakChamfer || opts.edgeBreakChamfer;
          const cSize = (rawC === true) ? 0.5 : (typeof rawC === 'object' ? Number(rawC.size || 0.5) : Number(rawC));
          if (cSize > 0) {
            lines.push(`    Dim ebChkFeat As SldWorks.Feature`);
            lines.push(`    If edgeBreakSelCount = 0 Then`);
            lines.push(`        ncCnt = ncCnt + 1`);
            lines.push(`        chkReport = chkReport & "Edge-Break Chamfer: NOT CHECKED (no body edges selected)" & vbCrLf`);
            lines.push(`        Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.edgeBreakChamfer", 1, 0, 0, "bool", "NOT CHECKED")`);
            lines.push(`    Else`);
            lines.push(`        Set ebChkFeat = swModel.FeatureByName("EdgeBreak_Chamfer")`);
            lines.push(`        If Not ebChkFeat Is Nothing Then`);
            lines.push(`            If Not ebChkFeat.IsSuppressed Then`);
            lines.push(`                chkReport = chkReport & "Edge-Break Chamfer: PASS" & vbCrLf`);
            lines.push(`                Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.edgeBreakChamfer", 1, 1, 0, "bool", "PASS")`);
            lines.push(`            Else`);
            lines.push(`                failCnt = failCnt + 1`);
            lines.push(`                chkReport = chkReport & "Edge-Break Chamfer: FAIL (suppressed)" & vbCrLf`);
            lines.push(`                Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.edgeBreakChamfer", 1, 0, 0, "bool", "FAIL")`);
            lines.push(`            End If`);
            lines.push(`        Else`);
            lines.push(`            failCnt = failCnt + 1`);
            lines.push(`            chkReport = chkReport & "Edge-Break Chamfer: FAIL (feature missing)" & vbCrLf`);
            lines.push(`            Call AppendReportRow(jsonChecks, htmlRows, htmlFailRows, "features.edgeBreakChamfer", 1, 0, 0, "bool", "FAIL")`);
            lines.push(`        End If`);
            lines.push(`    End If`);
          }
        }
        // Material
        lines.push(`    If matAssigned Then`);
        lines.push(`        chkReport = chkReport & "Material: PASS" & vbCrLf`);
        lines.push(`    Else`);
        lines.push(`        warnCnt = warnCnt + 1`);
        lines.push(`        chkReport = chkReport & "Material: WARN (not assigned)" & vbCrLf`);
        lines.push(`    End If`);

        // Not-built summary + Verdict
        if (notBuilt.length > 0) {
          lines.push(`    warnCnt = warnCnt + 1`);
          lines.push(`    chkReport = chkReport & "NOT BUILT: ${notBuilt.length} item(s) ignored" & vbCrLf`);
        }
        lines.push(`    If failCnt > 0 Then`);
        lines.push(`        verdict = "FAIL"`);
        lines.push(`    ElseIf warnCnt > 0 Then`);
        lines.push(`        verdict = "WARN"`);
        lines.push(`    ElseIf ncCnt > 0 Then`);
        lines.push(`        verdict = "NOT CHECKED"`);
        lines.push(`    Else`);
        lines.push(`        verdict = "PASS"`);
        lines.push(`    End If`);

        // Write report.json and report.html next to saved part, or %TEMP% if unsaved
        lines.push(`    Dim pPath As String: pPath = swModel.GetPathName`);
        lines.push(`    If pPath <> "" Then`);
        lines.push(`        rptBase = Left$(pPath, InStrRev(pPath, ".") - 1)`);
        lines.push(`    Else`);
        lines.push(`        rptBase = Environ$("TEMP") & "\\SW_MacroForge_${vbaEsc(spec.partNumber)}"`);
        lines.push(`    End If`);
        lines.push(`    jsonPath = rptBase & "_report.json"`);
        lines.push(`    htmlPath = rptBase & "_report.html"`);
        lines.push(`    Dim jsonBody As String`);
        lines.push(`    jsonBody = "{" & vbCrLf & _`);
        lines.push(`        "  ""tool"": ""SW MacroForge""," & vbCrLf & _`);
        lines.push(`        "  ""version"": ""${MACROFORGE_VERSION}""," & vbCrLf & _`);
        lines.push(`        "  ""fingerprint"": ""${fp}""," & vbCrLf & _`);
        lines.push(`        "  ""swVersion"": """ & JsonEsc(swVer) & """," & vbCrLf & _`);
        lines.push(`        "  ""units"": ""mm""," & vbCrLf & _`);
        lines.push(`        "  ""timestamp"": """ & tsIso & """," & vbCrLf & _`);
        lines.push(`        "  ""spec"": { ""type"": ""${spec.shape}"", ""plane"": ""${env.plane}"", ""thk"": ${spec.thk}, ""partNumber"": ""${vbaEsc(spec.partNumber)}"", ""title"": ""${vbaEsc(spec.title)}"" }," & vbCrLf & _`);
        lines.push(`        "  ""checks"": [" & jsonChecks & "]," & vbCrLf & _`);
        lines.push(`        "  ""sketchState"": """ & JsonEsc(skStStr) & """," & vbCrLf & _`);
        lines.push(`        "  ""notBuilt"": [" & ${jsonNbExpr ? jsonNbExpr : '""'} & "]," & vbCrLf & _`);
        lines.push(`        "  ""documentedNotModelled"": [" & ${jsonDocExpr ? jsonDocExpr : '""'} & "]," & vbCrLf & _`);
        lines.push(`        "  ""materialAssigned"": " & IIf(matAssigned, "true", "false") & "," & vbCrLf & _`);
        lines.push(`        "  ""verdict"": """ & verdict & """" & vbCrLf & "}"`);
        lines.push(`    Call WriteTextFile(jsonPath, jsonBody)`);
        lines.push(`    Dim htmlBody As String`);
        lines.push(`    htmlBody = "<!doctype html><html><head><meta charset='utf-8'><title>SW MacroForge Report</title>" & _`);
        lines.push(`        "<style>body{font-family:Segoe UI,Arial,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#0f172a}" & _`);
        lines.push(`        "table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #cbd5e1;padding:6px 10px;text-align:left;font-size:13px}" & _`);
        lines.push(`        ".verdict{padding:12px 16px;border-radius:8px;font-weight:700;margin-bottom:14px}" & _`);
        lines.push(`        ".PASS{background:#dcfce7;color:#166534}.FAIL{background:#fee2e2;color:#991b1b}.WARN{background:#fef3c7;color:#92400e}.NOTCHECKED{background:#e2e8f0;color:#334155}</style></head><body>" & _`);
        lines.push(`        "<div class='verdict " & Replace(verdict, " ", "") & "'>Verdict: " & verdict & " &mdash; ${vbaEsc(spec.partNumber)} (v${MACROFORGE_VERSION}, FP ${fp})</div>" & _`);
        lines.push(`        "<p><b>SolidWorks:</b> " & swVer & " | <b>Plane:</b> ${env.plane} | <b>Date:</b> " & tsIso & " | <b>Sketch:</b> " & skStStr & "</p>" & _`);
        lines.push(`        "<table><thead><tr><th>Check</th><th>Expected</th><th>Measured</th><th>Tol</th><th>Unit</th><th>Status</th></tr></thead><tbody>" & htmlFailRows & htmlRows & "</tbody></table>" & _`);
        lines.push(`        "<p><b>Not Built (features):</b> ${notBuilt.length} | <b>Documented, not modelled:</b> ${docNotes.length}</p></body></html>"`);
        lines.push(`    Call WriteTextFile(htmlPath, htmlBody)`);
        lines.push(`    chkReport = chkReport & vbCrLf & "Verdict: " & verdict & vbCrLf & "Report: " & jsonPath`);
        lines.push(`    On Error GoTo ${opts.useErr ? 'ErrHandler' : '0'}`);
        lines.push(`    MsgBox chkReport, vbInformation, "SW MacroForge v${MACROFORGE_VERSION}"`);
        lines.push(`    Exit Sub`);
        lines.push(``);
        if (opts.useErr) {
          lines.push(`ErrHandler:`);
          lines.push(`    swApp.SetUserPreferenceToggle swUserPreferenceToggle_e.swInputDimValOnCreate, prevDimPrompt`);
          lines.push(`    Dim errMsg As String, logPath As String, ff As Integer`);
          lines.push(`    errMsg = "SW MacroForge v${MACROFORGE_VERSION} | Failed at: " & currentStep & vbCrLf & "Error #" & Err.Number & ": " & Err.Description`);
          lines.push(`    Debug.Print "[ERROR] " & errMsg`);
          lines.push(`    On Error Resume Next`);
          lines.push(`    logPath = Environ$("TEMP") & "\\sw_macroforge_error.log"`);
          lines.push(`    ff = FreeFile: Open logPath For Append As #ff: Print #ff, Now & " | " & Replace(errMsg, vbCrLf, " | "): Close #ff`);
          lines.push(`    On Error GoTo 0`);
          lines.push(`    MsgBox errMsg, vbCritical, "SW MacroForge v${MACROFORGE_VERSION} Troubleshooter"`);
        }
        lines.push(`End Sub`);
        lines.push(``);
        lines.push(`Private Sub AppendReportRow(ByRef jAcc As String, ByRef hPass As String, ByRef hFail As String, idStr As String, expV As Double, measV As Double, tolV As Double, unitStr As String, st As String)`);
        lines.push(`    Dim rowJ As String, rowH As String`);
        lines.push(`    If jAcc <> "" Then jAcc = jAcc & ","`);
        lines.push(`    rowJ = "{ ""id"": """ & JsonEsc(idStr) & """, ""expected"": " & Replace(Format(expV, "0.0000"), ",", ".") & ", ""measured"": " & Replace(Format(measV, "0.0000"), ",", ".") & ", ""tol"": " & Replace(Format(tolV, "0.0000"), ",", ".") & ", ""unit"": """ & JsonEsc(unitStr) & """, ""status"": """ & JsonEsc(st) & """ }"`);
        lines.push(`    jAcc = jAcc & rowJ`);
        lines.push(`    rowH = "<tr><td>" & idStr & "</td><td>" & Format(expV, "0.0000") & "</td><td>" & Format(measV, "0.0000") & "</td><td>" & Format(tolV, "0.0000") & "</td><td>" & unitStr & "</td><td class='" & Replace(st, " ", "") & "'>" & st & "</td></tr>"`);
        lines.push(`    If st = "FAIL" Then hFail = hFail & rowH Else hPass = hPass & rowH`);
        lines.push(`End Sub`);
        lines.push(``);
        lines.push(`Private Function JsonEsc(s As String) As String`);
        lines.push(`    JsonEsc = Replace(Replace(Replace(Replace(s, "\\", "\\\\"), """", "\\"""), vbCr, " "), vbLf, " ")`);
        lines.push(`End Function`);
        lines.push(``);
        lines.push(`Private Sub WriteTextFile(p As String, body As String)`);
        lines.push(`    Dim ff As Integer`);
        lines.push(`    On Error Resume Next`);
        lines.push(`    ff = FreeFile`);
        lines.push(`    Open p For Output As #ff`);
        lines.push(`    Print #ff, body`);
        lines.push(`    Close #ff`);
        lines.push(`End Sub`);

        lines.push(`Private Function SelectRefPlaneByName(swM As SldWorks.ModelDoc2, pName As String) As Boolean`);
        lines.push(`    Dim f As SldWorks.Feature`);
        lines.push(`    swM.ClearSelection2 True`);
        lines.push(`    If swM.Extension.SelectByID2(pName, "PLANE", 0, 0, 0, False, 0, Nothing, 0) Then SelectRefPlaneByName = True: Exit Function`);
        lines.push(`    Set f = swM.FirstFeature`);
        lines.push(`    Do While Not f Is Nothing`);
        lines.push(`        If f.GetTypeName2 = "RefPlane" And StrComp(f.Name, pName, vbTextCompare) = 0 Then`);
        lines.push(`            SelectRefPlaneByName = f.Select2(False, 0): Exit Function`);
        lines.push(`        End If`);
        lines.push(`        Set f = f.GetNextFeature`);
        lines.push(`    Loop`);
        lines.push(`    SelectRefPlaneByName = False`);
        lines.push(`End Function`);
        lines.push(``);
        lines.push(`Private Function SelectRefPlane(swM As SldWorks.ModelDoc2, idx As Long) As Boolean`);
        lines.push(`    Dim f As SldWorks.Feature, cnt As Long`);
        lines.push(`    swM.ClearSelection2 True`);
        lines.push(`    Set f = swM.FirstFeature`);
        lines.push(`    Do While Not f Is Nothing`);
        lines.push(`        If f.GetTypeName2 = "RefPlane" Then`);
        lines.push(`            cnt = cnt + 1`);
        lines.push(`            If InStr(1, f.Name, "Top", vbTextCompare) > 0 Or cnt = idx Then`);
        lines.push(`                If InStr(1, f.Name, "Top", vbTextCompare) = 0 And idx = 2 Then Err.Raise vbObjectError + 109, , "Expected Top Plane at index 2, found '" & f.Name & "'"`);
        lines.push(`                SelectRefPlane = f.Select2(False, 0): Exit Function`);
        lines.push(`            End If`);
        lines.push(`        End If`);
        lines.push(`        Set f = f.GetNextFeature`);
        lines.push(`    Loop`);
        lines.push(`    SelectRefPlane = swM.Extension.SelectByID2("Top Plane", "PLANE", 0, 0, 0, False, 0, Nothing, 0)`);
        lines.push(`End Function`);
        return lines;
      },

      generate(spec, customOpts) {
        const opts = Object.assign(this.getDefaultOpts(), customOpts || {});
        let exportDir = opts.exportDir || 'C:\\Temp\\';
        if (exportDir && !exportDir.endsWith('\\') && !exportDir.endsWith('/')) exportDir += '\\';
        const scale = opts.useConvert ? ' * MM_TO_M' : '';

        let macroType = opts.macroType || 'auto';
        if (macroType === 'auto') {
          if (spec.components && spec.components.length > 0) macroType = 'assembly';
          else if (spec.sheetMetal || spec.exportDxf) macroType = 'sheetmetal';
          else if (spec.exportPdf) macroType = 'drawing';
          else macroType = 'part';
        }

        if (macroType === 'sheetmetal') {
          return [
            `Option Explicit`,
            `Private Const MM_TO_M As Double = 0.001`,
            `Sub main()`,
            `    Dim swApp As SldWorks.SldWorks, swModel As SldWorks.ModelDoc2, swPart As SldWorks.PartDoc`,
            `    Dim swSketchMgr As SldWorks.SketchManager, swFeatMgr As SldWorks.FeatureManager, swFeat As SldWorks.Feature`,
            `    Dim currentStep As String, bRet As Boolean`,
            `    On Error GoTo ErrHandler`,
            `    currentStep = "Creating Sheet Metal Part"`,
            `    Set swApp = Application.SldWorks`,
            `    Set swModel = swApp.NewDocument(swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplatePart), 0, 0, 0)`,
            `    Set swSketchMgr = swModel.SketchManager: Set swFeatMgr = swModel.FeatureManager`,
            `    bRet = SelectRefPlane(swModel, 2)`,
            `    swSketchMgr.AddToDB = True: swSketchMgr.InsertSketch True`,
            `    swSketchMgr.CreateCenterRectangle 0, 0, 0, (${spec.width} / 2#) * MM_TO_M, (${spec.height} / 2#) * MM_TO_M, 0`,
            `    swSketchMgr.InsertSketch True: swSketchMgr.AddToDB = False`,
            `    currentStep = "Creating Sheet Metal Base Flange (${spec.thk} mm)"`,
            `    Set swFeat = swFeatMgr.InsertSheetMetalBaseFlange2(${spec.thk} * MM_TO_M, False, 0.003, 0.1, 0.1, False, 0, 0, 1, Nothing, False, 0, 0.0001, 0.0001, 0.5, True, False, False, False)`,
            `    Set swPart = swModel`,
            `    currentStep = "Exporting Flat Pattern DXF"`,
            `    swPart.ExportFlatPatternView "${exportDir}${spec.partNumber}_Flat.dxf", 1`,
            `    swModel.ViewZoomtofit2`,
            `    MsgBox "Sheet Metal & DXF completed for ${spec.partNumber}!", vbInformation, "SW MacroForge"`,
            `    Exit Sub`,
            `ErrHandler:`,
            `    MsgBox "Failed at: " & currentStep & vbCrLf & Err.Description, vbCritical, "SW MacroForge"`,
            `End Sub`,
            ``,
            `Private Function SelectRefPlane(swM As SldWorks.ModelDoc2, idx As Long) As Boolean`,
            `    Dim f As SldWorks.Feature, cnt As Long: swM.ClearSelection2 True: Set f = swM.FirstFeature`,
            `    Do While Not f Is Nothing`,
            `        If f.GetTypeName2 = "RefPlane" Then cnt = cnt + 1: If cnt = idx Then SelectRefPlane = f.Select2(False, 0): Exit Function`,
            `        Set f = f.GetNextFeature`,
            `    Loop`,
            `    SelectRefPlane = swM.Extension.SelectByID2("Top Plane", "PLANE", 0, 0, 0, False, 0, Nothing, 0)`,
            `End Function`
          ].join('\n');
        }

        if (macroType === 'assembly') {
          const comps = spec.components.length ? spec.components : [{ file: 'Base_Plate.SLDPRT', mate: 'Fixed' }, { file: 'Cover_Flange.SLDPRT', mate: 'Coincident' }];
          return [
            `Option Explicit`,
            `Sub main()`,
            `    Dim swApp As SldWorks.SldWorks, swAssy As SldWorks.AssemblyDoc, swModel As SldWorks.ModelDoc2`,
            `    Dim swComp As SldWorks.Component2, currentStep As String`,
            `    On Error GoTo ErrHandler`,
            `    currentStep = "Creating New Assembly Document"`,
            `    Set swApp = Application.SldWorks`,
            `    Set swModel = swApp.NewDocument(swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplateAssembly), 0, 0, 0)`,
            `    Set swAssy = swModel`,
            ...comps.map((c, idx) => `    currentStep = "Inserting ${c.file}"\n    Set swComp = swAssy.AddComponent5("${exportDir}${c.file}", 0, "", False, "", 0, ${idx * 0.1}, 0)`),
            `    swModel.ForceRebuild3 False`,
            `    swModel.ViewZoomtofit2`,
            `    MsgBox "Assembly macro completed for ${spec.partNumber}!", vbInformation, "SW MacroForge"`,
            `    Exit Sub`,
            `ErrHandler:`,
            `    MsgBox "Failed at: " & currentStep & vbCrLf & Err.Description, vbCritical, "SW MacroForge"`,
            `End Sub`
          ].join('\n');
        }

        if (macroType === 'drawing') {
          return [
            `Option Explicit`,
            `Sub main()`,
            `    Dim swApp As SldWorks.SldWorks, swDraw As SldWorks.DrawingDoc, swModel As SldWorks.ModelDoc2`,
            `    Dim swView As SldWorks.View, currentStep As String`,
            `    On Error GoTo ErrHandler`,
            `    currentStep = "Creating 3-View Drawing & BOM"`,
            `    Set swApp = Application.SldWorks`,
            `    Set swModel = swApp.NewDocument(swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplateDrawing), 0, 0, 0)`,
            `    Set swDraw = swModel`,
            `    Set swView = swDraw.CreateDrawViewFromModelView3("${exportDir}${spec.partNumber}.SLDPRT", "*Isometric", 0.15, 0.15, 0)`,
            `    swModel.SaveAs "${exportDir}${spec.partNumber}_Drawing.PDF"`,
            `    MsgBox "Drawing & PDF export completed for ${spec.partNumber}!", vbInformation, "SW MacroForge"`,
            `    Exit Sub`,
            `ErrHandler:`,
            `    MsgBox "Failed at: " & currentStep & vbCrLf & Err.Description, vbCritical, "SW MacroForge"`,
            `End Sub`
          ].join('\n');
        }

        return [
          ...this.genHeader(spec, opts),
          ...this.genCustomProps(spec, opts),
          ...this.genBaseFeature(spec, scale),
          ...this.genPockets(spec, scale),
          ...this.genHoles(spec, scale),
          ...this.genFilletsChamfers(spec, scale),
          ...this.genMultiConfig(spec, opts),
          ...this.genFooter(spec, opts)
        ].join('\n');
      }
    };

    function generateVBA(spec, opts) {
      return VbaGeneratorModule.generate(spec, opts);
    }

  root.VbaGeneratorModule = VbaGeneratorModule;
  root.generateVBA = generateVBA;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { VbaGeneratorModule, generateVBA };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
