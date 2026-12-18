// SW MacroForge - Modular SolidWorks VBA Generator
// Part macros route through PlanModule (macroforge.buildplan/1) -> VbaWriter.
(function (root) {
  'use strict';

  const MACROFORGE_VERSION = '2.7.0';

  const _PlanModule = (typeof root !== 'undefined' && root.PlanModule)
    ? root.PlanModule
    : (typeof require === 'function' ? require('./plan.js').PlanModule : null);
  const _VbaWriter = (typeof root !== 'undefined' && root.VbaWriter)
    ? root.VbaWriter
    : (typeof require === 'function' ? require('./vba_writer.js').VbaWriter : null);

  function computeSpecFingerprint(spec) {
    return _PlanModule.computeSpecFingerprint(spec);
  }

  function computeExpectedMassKg(spec) {
    return _PlanModule.computeExpectedMassKg(spec);
  }

  const VbaGeneratorModule = {
    VERSION: MACROFORGE_VERSION,

    getExpectedEnvelope(spec) {
      const env = _PlanModule.getExpectedEnvelope(spec);
      if (env.plane === 'Top Plane') {
        return { plane: env.plane, ex: env.x, ey: env.y, ez: env.z, boxU: 'bx', boxV: 'bz', boxT: 'by' };
      }
      if (env.plane === 'Right Plane') {
        return { plane: env.plane, ex: env.x, ey: env.y, ez: env.z, boxU: 'bz', boxV: 'by', boxT: 'bx' };
      }
      return { plane: 'Front Plane', ex: env.x, ey: env.y, ez: env.z, boxU: 'bx', boxV: 'by', boxT: 'bz' };
    },

    classifyNote(note, spec) {
      return _PlanModule.classifyNote(note, spec);
    },

    categorizeNotes(spec) {
      return _PlanModule.categorizeNotes(spec);
    },

    getNotBuiltItems(spec) {
      return _PlanModule.categorizeNotes(spec).feature;
    },

    getDocumentedNotModelled(spec) {
      const g = _PlanModule.categorizeNotes(spec);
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

    buildPlan(spec, customOpts) {
      const opts = Object.assign(this.getDefaultOpts(), customOpts || {});
      return _PlanModule.fromSpec(spec, opts);
    },

    generate(spec, customOpts) {
      const opts = Object.assign(this.getDefaultOpts(), customOpts || {});
      let exportDir = opts.exportDir || 'C:\\Temp\\';
      if (exportDir && !exportDir.endsWith('\\') && !exportDir.endsWith('/')) exportDir += '\\';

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

      const plan = _PlanModule.fromSpec(spec, opts);
      return _VbaWriter.write(plan, opts);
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
