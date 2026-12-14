// SW MacroForge - Presets, Unit Helpers, and SolidWorks VBA API Command Library
const PRESETS = {
      flange: JSON.stringify({
        shape: "CIRCULAR",
        title: "TOP PAYLOAD MOUNTING RING",
        subtitle: "PAYLOAD ADAPTER INTERFACE FLANGE",
        partNumber: "HL-MGSE-P01",
        rev: "A1",
        material: "AL 7075-T6",
        density: 2.81,
        od: 720.0,
        thk: 28.0,
        bore: 480.0,
        tolOD: "±0.20",
        tolT: "±0.10",
        tolBore: "±0.04",
        pockets: {
          n: 6,
          depth: 18.0,
          floor: 10.0,
          rib: 20.0,
          corner: 8.0,
          rin: 270.0,
          rout: 325.0
        },
        holes: [
          {
            tag: "A",
            qty: 24,
            dia: 9.0,
            pcd: 680.0,
            start: 0.0,
            step: 15.0,
            desc: "Ø9.0 THRU|24X EQUISPACED ON Ø680 PCD (FOR M8 FASTENERS)"
          },
          {
            tag: "B",
            qty: 6,
            dia: 10.0,
            depth: 18.0,
            pcd: 550.0,
            angles: [30.0, 90.0, 150.0, 210.0, 270.0, 330.0],
            desc: "Ø10.0 H7 REAMED × 18.0 DP|6X ALIGNMENT DOWELS IN 20 mm RIBS"
          }
        ],
        notes: [
          "ALL DIMENSIONS IN MILLIMETRES. DO NOT SCALE DRAWING.",
          "MATERIAL: AL 7075-T6 (AMS 4045 / ASTM B209).",
          "UNTOLERANCED DIMENSIONS PER ISO 2768-m.",
          "BREAK ALL SHARP EDGES 0.5 × 45°. DEBURR AND CLEAN.",
          "FLANGE CONTACT SURFACES FLATNESS AND PARALLELISM: 0.05 mm TIR.",
          "SURFACE TREATMENT: MIL-A-8625 TYPE III HARD ANODIZE (50 µm).",
          "6X RIBS 20.0 WIDE EQUISPACED AT 60° (30°, 90°, 150°, 210°, 270°, 330°).",
          "EVALUATED FINISHED MASS: 12.79 kg."
        ],
        drawn: "v5",
        date: "2026-11-05"
      }, null, 2),

      plate: `partNumber,title,material,shape,width,height,thk,holeQty,holeDia,holeInset
HL-BRK-04,BASE MOUNTING PLATE,SS 304,RECTANGULAR,240,160,12,4,11,20`,

      profile: JSON.stringify({
        type: "PROFILE",
        units: "mm",
        plane: "Front Plane",
        partNumber: "SW-PROF-001",
        rev: "A",
        title: "T1_PROFILE_10PT",
        material: "AL 7075-T6",
        density: 2.81,
        thk: 50,
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 15 },
          { x: 40, y: 0 },
          { x: 60, y: 30 },
          { x: 50, y: 45 },
          { x: 60, y: 75 },
          { x: 30, y: 60 },
          { x: 0, y: 75 },
          { x: 10, y: 45 },
          { x: 0, y: 30 }
        ],
        holes: []
      }, null, 2),

      bushing: `title: ALIGNMENT GUIDE SLEEVE
partNumber: HL-SLV-09
rev: B2
material: BRONZE C93200
shape: CIRCULAR
od: 65.0
bore: 32.0
thk: 45.0
drawn: YDV
date: 2026-11-27`,

      freestyle: `Mounting bracket width 240mm and length 160mm, thickness 14mm
Material AL 6061-T6, partNumber BRK-240-A
4 holes dia 11mm inset 20mm
Fillet 5mm and chamfer 0.5mm`
    };

function stripUnitNum(val) {
      if (typeof val === 'number') return val;
      const m = String(val).trim().match(/^(-?\d+(?:\.\d+)?)\s*(?:mm|cm|m|in|deg|kg)?$/i);
      return m ? Number(m[1]) : val;
    }

// =========================================================================
    // SOLIDWORKS VBA API COMMANDS LIBRARY (OFFLINE)
    // =========================================================================
    const SW_COMMANDS = [
      // Document & Units (7)
      { cat: 'Document', name: 'NewDocument (Part / Assembly / Drawing)', desc: 'Create a new SolidWorks document using default template.', code: `Dim tpl As String\ntpl = swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplatePart)\nSet swModel = swApp.NewDocument(tpl, 0, 0, 0)` },
      { cat: 'Document', name: 'ActiveDoc & GetType Check', desc: 'Attach to currently open document and verify Part/Assembly/Drawing.', code: `Set swModel = swApp.ActiveDoc\nIf swModel Is Nothing Then Err.Raise vbObjectError + 100, , "No active document."\nIf swModel.GetType <> swDocumentTypes_e.swDocPART Then Err.Raise vbObjectError + 101, , "Open a Part."` },
      { cat: 'Document', name: 'SetUserPreferenceInteger (MMGS Units)', desc: 'Switch active document units to Millimeter-Gram-Second (MMGS).', code: `swModel.Extension.SetUserPreferenceInteger swUserPreferenceIntegerValue_e.swUnitSystem, 0, swUnitSystem_e.swUnitSystem_MMGS` },
      { cat: 'Document', name: 'SelectByID2', desc: 'Select plane, face, edge, or feature by name or 3D coordinates.', code: `bRet = swModel.Extension.SelectByID2(GetRefPlaneName(swModel, 2), "PLANE", 0, 0, 0, False, 0, Nothing, 0)\nIf Not bRet Then Err.Raise vbObjectError + 103, , "Selection failed."` },
      { cat: 'Document', name: 'ForceRebuild3 & EditRebuild3', desc: 'Force a full top-level rebuild of all features and equations.', code: `bRet = swModel.ForceRebuild3(False)` },
      { cat: 'Document', name: 'GetEquationMgr & Add2 (Global Variables)', desc: 'Add parametric global variables or equations to the model.', code: `Dim swEqMgr As SldWorks.EquationMgr\nSet swEqMgr = swModel.GetEquationMgr\nswEqMgr.Add2 -1, """OD"" = 720", True` },
      { cat: 'Document', name: 'AddConfiguration3', desc: 'Create a new part or assembly configuration.', code: `swModel.AddConfiguration3 "Rev_A1", "Machined State", "", 0` },

      // Sketching (8)
      { cat: 'Sketch', name: 'InsertSketch & CreateCircleByRadius', desc: 'Open a 2D sketch and draw a circle (radius in meters).', code: `swSketchMgr.InsertSketch True\nswSketchMgr.CreateCircleByRadius 0, 0, 0, (50# / 2#) * 0.001\nswSketchMgr.InsertSketch True` },
      { cat: 'Sketch', name: 'CreateCenterRectangle', desc: 'Draw a rectangle centered at (X, Y) using half-width & half-height.', code: `swSketchMgr.CreateCenterRectangle 0, 0, 0, 0.1, 0.05, 0` },
      { cat: 'Sketch', name: 'CreateCornerRectangle', desc: 'Draw a rectangle from corner 1 to corner 2.', code: `swSketchMgr.CreateCornerRectangle 0, 0, 0, 0.2, 0.1, 0` },
      { cat: 'Sketch', name: 'CreateLine & CreateArc', desc: 'Draw line segments and centerpoint arcs.', code: `swSketchMgr.CreateLine 0, 0, 0, 0.1, 0, 0\nswSketchMgr.CreateArc 0, 0, 0, 0.1, 0, 0, 0, 0.1, 0, 1` },
      { cat: 'Sketch', name: 'CreateCenterline', desc: 'Create a construction centerline for revolve or mirror.', code: `swSketchMgr.CreateCenterline 0, -0.1, 0, 0, 0.1, 0` },
      { cat: 'Sketch', name: 'CreatePolygon', desc: 'Create a regular polygon (e.g., 6-sided hex) in active sketch.', code: `swSketchMgr.CreatePolygon 0, 0, 0, 0.02, 0, 0, 6, True` },
      { cat: 'Sketch', name: 'CreateSlot', desc: 'Create a straight or arc slot in active sketch.', code: `swSketchMgr.CreateSlot 0, 0, 0, 0, 0.05, 0, 0, 0.01, 0, 0.01, 0.05, 0, 1, False` },
      { cat: 'Sketch', name: 'Insert3DSketch', desc: 'Start or close a 3D sketch for weldments, sweeps, or routing.', code: `swSketchMgr.Insert3DSketch True\nswSketchMgr.CreateLine 0, 0, 0, 0.1, 0.1, 0.1\nswSketchMgr.Insert3DSketch True` },

      // Features & Cuts (10)
      { cat: 'Feature', name: 'FeatureExtrusion2 (Boss Extrude)', desc: 'Extrude active closed sketch into a solid boss.', code: `Set swFeat = swFeatMgr.FeatureExtrusion2(True, False, True, 0, 0, 0.025, 0, False, False, False, False, 0, 0, False, False, False, False, True, True, True, 0, 0, False)` },
      { cat: 'Feature', name: 'FeatureCut4 (Cut Extrude)', desc: 'Cut active sketch through all or blind depth.', code: `Set swFeat = swFeatMgr.FeatureCut4(True, False, False, swEndCondBlind, 0, 0.015, 0, False, False, False, False, 0, 0, False, False, False, False, False, True, True, True, True, False, 0, 0, False, False)` },
      { cat: 'Feature', name: 'FeatureRevolve2 (Revolved Boss)', desc: 'Revolve active sketch profile 360 deg around centerline.', code: `Set swFeat = swFeatMgr.FeatureRevolve2(True, True, False, False, False, False, 0, 0, 2 * 3.14159265358979, 0, False, False, 0.01, 0.01, 0, 0, 0, True, True, True)` },
      { cat: 'Feature', name: 'InsertProtrusionBlend (Loft)', desc: 'Create a Loft Boss between pre-selected profiles (Mark = 1).', code: `Set swFeat = swFeatMgr.InsertProtrusionBlend(False, True, False, 1, 0, 0, 1, 1, True, True, False, 0, 0, 0, True, True, True)` },
      { cat: 'Feature', name: 'InsertProtrusionSwept4 (Sweep)', desc: 'Sweep profile (Mark = 1) along path (Mark = 4).', code: `Set swFeat = swFeatMgr.InsertProtrusionSwept4(False, False, 0, False, False, 0, 0, False, 0, 0, 0, 0, True, True, True, 0, True, False, 0, 0)` },
      { cat: 'Feature', name: 'InsertFeatureShell (Shell)', desc: 'Hollow out a solid body with uniform wall thickness.', code: `swModel.InsertFeatureShell 0.003, False` },
      { cat: 'Feature', name: 'InsertRib2 (Structural Rib)', desc: 'Create a rib from an open sketch profile.', code: `swModel.InsertRib2 False, False, 0.01, 1, True, False, False, 0, False, False` },
      { cat: 'Feature', name: 'InsertDraft (Draft Angle)', desc: 'Apply draft angle to pre-selected faces (Mark = 2) from neutral plane (Mark = 1).', code: `swModel.InsertDraft 0.0523599, False, False, 0, False` },
      { cat: 'Feature', name: 'HoleWizard5 (Standard Hole)', desc: 'Create an ISO/ANSI standard tapped, clearance, or dowel hole.', code: `Set swFeat = swFeatMgr.HoleWizard5(swWzdHole, swStandardISOMetric, swStandardISOMetricDrill, "M8", swEndCondThroughAll, 0.009, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, "", False, True, True, True, True, False)` },
      { cat: 'Feature', name: 'InsertRefPlane & InsertAxis2', desc: 'Create an offset reference plane or axis from selected entities.', code: `Set swFeat = swFeatMgr.InsertRefPlane(8, 0.05, 0, 0, 0, 0)` },

      // Patterns & Fillets (5)
      { cat: 'Pattern', name: 'FeatureFillet3 (Constant Radius Fillet)', desc: 'Apply fillet to pre-selected edges (Mark = 1).', code: `Set swFeat = swFeatMgr.FeatureFillet3(195, 0.005, 0.01, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)` },
      { cat: 'Pattern', name: 'FeatureChamfer', desc: 'Apply 45-degree edge break chamfer (e.g., 0.5 mm).', code: `Set swFeat = swFeatMgr.FeatureChamfer(0.0005, 0.785398, False)` },
      { cat: 'Pattern', name: 'FeatureCircularPattern4', desc: 'Pattern selected feature (Mark=4) around selected axis (Mark=1).', code: `Set swFeat = swFeatMgr.FeatureCircularPattern4(6, 1.04719755, False, "NULL", False, True, False)` },
      { cat: 'Pattern', name: 'FeatureLinearPattern4', desc: 'Linearly pattern selected feature along 1 or 2 directions.', code: `Set swFeat = swFeatMgr.FeatureLinearPattern4(4, 0.05, 1, 0.05, False, False, "NULL", "NULL", False, False, False, False, False, False, True, True, False, False, 0, 0)` },
      { cat: 'Pattern', name: 'FeatureMirror', desc: 'Mirror selected feature (Mark=1) or body across selected plane (Mark=2).', code: `Set swFeat = swFeatMgr.FeatureMirror(False, False, False, False)` },

      // Sheet Metal & Weldments (5)
      { cat: 'SheetMetal', name: 'InsertSheetMetalBaseFlange2', desc: 'Create a Sheet Metal Base Flange with thickness and bend radius.', code: `Set swFeat = swFeatMgr.InsertSheetMetalBaseFlange2(0.002, False, 0.003, 0.1, 0.1, False, 0, 0, 1, Nothing, False, 0, 0.0001, 0.0001, 0.5, True, False, False, False)` },
      { cat: 'SheetMetal', name: 'InsertSheetMetalEdgeFlange', desc: 'Add an Edge Flange along pre-selected sheet metal edges.', code: `Set swFeat = swFeatMgr.InsertSheetMetalEdgeFlange(0, 1.570796, 0.025, 0, 0, 0, 0, 0, 0, 0.003, 0, 0, 0)` },
      { cat: 'SheetMetal', name: 'ExportFlatPatternView (DXF)', desc: 'Export unfolded Sheet Metal flat pattern directly to DXF.', code: `Dim swPart As SldWorks.PartDoc\nSet swPart = swModel\nbRet = swPart.ExportFlatPatternView("C:\\Temp\\FlatPattern.dxf", 1)` },
      { cat: 'SheetMetal', name: 'InsertWeldmentFeature', desc: 'Convert part into a Weldment environment.', code: `Set swFeat = swFeatMgr.InsertWeldmentFeature()` },
      { cat: 'SheetMetal', name: 'InsertStructuralWeldment4', desc: 'Create structural weldment member along selected 3D sketch segments.', code: `Set swFeat = swFeatMgr.InsertStructuralWeldment4("C:\\Program Files\\SOLIDWORKS Corp\\SOLIDWORKS\\lang\\english\\weldment profiles\\iso\\pipe\\21.3 x 2.3.sldlfp", 1, False, Nothing)` },

      // Assemblies & Mates (6)
      { cat: 'Assembly', name: 'AddComponent5 (Insert Part)', desc: 'Insert a part or subassembly into an active AssemblyDoc.', code: `Dim swAssy As SldWorks.AssemblyDoc\nSet swAssy = swModel\nSet swComp = swAssy.AddComponent5("C:\\Parts\\Part1.SLDPRT", swAddComponentConfigOptions_CurrentSelectedConfig, "", False, "", 0, 0, 0)` },
      { cat: 'Assembly', name: 'AddMate5 (Coincident / Concentric)', desc: 'Mate two pre-selected faces or axes in an assembly.', code: `Dim mateErr As Long\nswAssy.AddMate5 swMateCONCENTRIC, swMateAlignALIGNED, False, 0, 0, 0, 0, 0, 0, 0, 0, False, False, 0, mateErr` },
      { cat: 'Assembly', name: 'SetSuppression2 (Suppress/Resolve)', desc: 'Suppress or resolve an assembly component.', code: `swComp.SetSuppression2 swComponentSuppressionState_e.swComponentSuppressed` },
      { cat: 'Assembly', name: 'ReplaceComponents2', desc: 'Swap an existing assembly component with a new part file.', code: `bRet = swAssy.ReplaceComponents2("C:\\Parts\\NewPart.SLDPRT", "", False, 0, True)` },
      { cat: 'Assembly', name: 'ToolsCheckInterference2', desc: 'Run interference detection across assembly components.', code: `Dim vInts As Variant\nvInts = swAssy.ToolsCheckInterference2(Nothing, False, False, False, False, False)` },
      { cat: 'Assembly', name: 'GetComponents (Loop All Parts)', desc: 'Iterate through every component in an assembly.', code: `Dim vComps As Variant, c As Variant\nvComps = swAssy.GetComponents(True)\nFor Each c In vComps\n    Debug.Print c.Name2\nNext c` },

      // Drawings & BOM (6)
      { cat: 'Drawing', name: 'CreateDrawViewFromModelView3', desc: 'Place a standard orthographic or isometric view on a drawing sheet.', code: `Dim swDraw As SldWorks.DrawingDoc\nSet swDraw = swModel\nSet swView = swDraw.CreateDrawViewFromModelView3("C:\\Parts\\Part1.SLDPRT", "*Top", 0.15, 0.15, 0)` },
      { cat: 'Drawing', name: 'CreateSectionViewAt5', desc: 'Create a section view from a pre-selected sketch line.', code: `Set swView = swDraw.CreateSectionViewAt5(0.25, 0.15, 0, "A", 0, Nothing, 0)` },
      { cat: 'Drawing', name: 'CreateDetailViewAt4', desc: 'Create a detail view from a pre-selected detail circle.', code: `Set swView = swDraw.CreateDetailViewAt4(0.3, 0.2, 0, 0, 2#, 1#, "B", 0, True)` },
      { cat: 'Drawing', name: 'InsertBomTable4', desc: 'Insert a Bill of Materials table anchored to a drawing view.', code: `Set swBom = swView.InsertBomTable4(False, 0.3, 0.25, swBomType_TopLevelOnly, "", "bom-standard.sldbomtbt", False, 0, False)` },
      { cat: 'Drawing', name: 'AddDimension2 & InsertBalloon2', desc: 'Add smart dimensions or BOM balloons to selected drawing entities.', code: `swModel.AddDimension2 0.15, 0.2, 0` },
      { cat: 'Drawing', name: 'SetupSheet5 (Sheet Size & Format)', desc: 'Change drawing sheet paper size, scale, and template.', code: `bRet = swDraw.SetupSheet5("Sheet1", swDwgPaperA3size, swDwgTemplateA3size, 1, 2, False, "a3.slddrt", 0.42, 0.297, "Default", True)` },

      // Selection & Traversal (4)
      { cat: 'Traversal', name: 'SelectionMgr.GetSelectedObject6', desc: 'Read the currently selected Face, Edge, Sketch, or Component.', code: `Dim swSelMgr As SldWorks.SelectionMgr, selObj As Object\nSet swSelMgr = swModel.SelectionManager\nSet selObj = swSelMgr.GetSelectedObject6(1, -1)` },
      { cat: 'Traversal', name: 'FirstFeature / GetNextFeature', desc: 'Traverse all features in the FeatureManager design tree.', code: `Set swFeat = swModel.FirstFeature\nDo While Not swFeat Is Nothing\n    Debug.Print swFeat.Name & " (" & swFeat.GetTypeName2 & ")"\n    Set swFeat = swFeat.GetNextFeature\nLoop` },
      { cat: 'Traversal', name: 'GetBodies2 (Solid / Surface Bodies)', desc: 'Get all solid bodies in a Part document.', code: `Dim vBodies As Variant\nvBodies = swPart.GetBodies2(swBodyType_e.swSolidBody, True)` },
      { cat: 'Traversal', name: 'GetMassProperties2 (Mass / CG / Inertia)', desc: 'Compute volume, surface area, mass, and center of mass.', code: `Dim vMass As Variant\nvMass = swModel.Extension.GetMassProperties2(1, 0, False)\nIf Not IsEmpty(vMass) Then Debug.Print "Mass (kg): " & vMass(5)` },

      // Properties & Export (4)
      { cat: 'Export', name: 'CustomPropertyManager.Add3', desc: 'Write PartNumber, Revision, Material, and Notes to File Properties.', code: `Set swCustProp = swModel.Extension.CustomPropertyManager("")\nswCustProp.Add3 "PartNumber", swCustomInfoText, "HL-MGSE-P01", swCustomPropertyReplaceValue` },
      { cat: 'Export', name: 'SetMaterialPropertyName2', desc: 'Assign a SolidWorks Material database entry to the part.', code: `Dim swPart As SldWorks.PartDoc\nSet swPart = swModel\nswPart.SetMaterialPropertyName2 "Default", "SOLIDWORKS Materials.sldmat", "7075-T6 (SS)"` },
      { cat: 'Export', name: 'SaveAs (STEP / PDF / DXF / IGES)', desc: 'Export active Part/Assembly/Drawing silently to STEP or PDF.', code: `Dim errC As Long, warnC As Long\nswModel.Extension.SaveAs "C:\\Temp\\Output.STEP", swSaveAsCurrentVersion, swSaveAsOptions_Silent, Nothing, errC, warnC` },
      { cat: 'Export', name: 'ViewZoomtofit2', desc: 'Fit the entire 3D model or drawing cleanly inside the viewport.', code: `swModel.ViewZoomtofit2` },

      // Sketch Extras (2)
      { cat: 'Sketch', name: 'SketchFillet2 (2D Sketch Fillet)', desc: 'Add a tangent fillet between two selected 2D sketch entities.', code: `swSketchMgr.SketchFillet2 0.005, swConstrainedCorner_e.swConstrainedCornerMaintain` },
      { cat: 'Sketch', name: 'InsertHelix (Helix / Spiral Curve)', desc: 'Create a helix or spiral from a selected sketch circle.', code: `swModel.InsertHelix False, True, False, False, swHelixDefinedBy_e.swHelixDefinedByPitchAndRevolution, 0.05, 0.005, 10, 0, 0` },

      // Surfaces & Mold Tools (4)
      { cat: 'Surface', name: 'InsertOffsetSurface', desc: 'Create an offset or zero-offset copy of pre-selected faces.', code: `swModel.InsertOffsetSurface 0.002, False` },
      { cat: 'Surface', name: 'InsertSewRefSurface (Knit Surfaces)', desc: 'Knit multiple surface bodies into a single surface or solid.', code: `Set swFeat = swFeatMgr.InsertSewRefSurface(True, False, False, 0.0001, 0.0001)` },
      { cat: 'Surface', name: 'InsertTrimSurface', desc: 'Trim surface bodies using a pre-selected trim tool.', code: `Set swFeat = swFeatMgr.InsertTrimSurface(True, False, False, 0.0001, False)` },
      { cat: 'Surface', name: 'InsertPartingLine (Mold Tool)', desc: 'Create a mold parting line from selected pull direction and edges.', code: `Set swFeat = swFeatMgr.InsertPartingLine(0.0523599, True, False)` },

      // Assembly Extras (2)
      { cat: 'Assembly', name: 'CreateExplodedView', desc: 'Create a new exploded view configuration in the active assembly.', code: `swAssy.CreateExplodedView` },
      { cat: 'Assembly', name: 'PackAndGo (Save Assembly & References)', desc: 'Package an assembly and all referenced parts/drawings to a folder.', code: `Dim swPackGo As SldWorks.PackAndGo\nSet swPackGo = swModel.Extension.GetPackAndGo\nswPackGo.SetSaveToName True, "C:\\Temp\\PackAndGo\\"\nswModel.Extension.SavePackAndGo swPackGo` },

      // Drawing Annotations & Multi-Sheet PDF (4)
      { cat: 'Drawing', name: 'InsertGtol (GD&T Frame)', desc: 'Insert a Geometric Tolerance frame (Flatness, Parallelism, Position).', code: `Dim swGtol As SldWorks.Gtol\nSet swGtol = swModel.InsertGtol` },
      { cat: 'Drawing', name: 'InsertWeldSymbol3 & SurfaceFinish', desc: 'Insert weld or surface finish roughness symbols onto drawing.', code: `Dim swSf As SldWorks.SFSymbol\nSet swSf = swModel.InsertSurfaceFinishSymbol3(0, 0, 0.15, 0.2, 0, 0, "Ra 1.6", "", "", "", "", "", "")` },
      { cat: 'Drawing', name: 'InsertRevisionTable2', desc: 'Add a drawing Revision Table anchored to the sheet.', code: `Set swRevTbl = swDraw.GetCurrentSheet.InsertRevisionTable2(True, 0.35, 0.28, swBOMConfigurationAnchorType_e.swBOMConfigurationAnchor_TopRight, "standard revision block.sldrevtbt", 0, False)` },
      { cat: 'Export', name: 'ExportPdfData (Multi-Sheet Drawing PDF)', desc: 'Export specific or all drawing sheets cleanly to PDF.', code: `Dim swPdf As SldWorks.ExportPdfData, errC As Long, warnC As Long\nSet swPdf = swApp.GetExportFileData(swExportDataFileType_e.swExportPdfData)\nswPdf.SetSheets swExportDataSheetsToExport_e.swExportData_ExportAllSheets, Nothing\nswModel.Extension.SaveAs "C:\\Temp\\Drawing.pdf", 0, swSaveAsOptions_Silent, swPdf, errC, warnC` },

      // Simulation, PDM, Routing & Batch Automation (13)
      { cat: 'Enterprise', name: 'COSMOSWorks Simulation Study', desc: 'Initialize SolidWorks Simulation add-in and create a Static FEA study.', code: `Dim swSim As Object, swStudyMgr As Object, swStudy As Object\nSet swSim = swApp.GetAddInObject("SldWorks.Simulation")\nSet swStudyMgr = swSim.CosmosWorks.ActiveDoc.StudyManager\nSet swStudy = swStudyMgr.CreateNewStudy3("Static_1", 0, 0, Nothing)` },
      { cat: 'Enterprise', name: 'Simulation Fixed Restraint & Force', desc: 'Apply Fixed Geometry restraint and external Force load to selected faces.', code: `swStudy.LoadsAndRestraintsManager.AddRestraint 0, vFaces, Nothing, errCode\nswStudy.LoadsAndRestraintsManager.AddForce3 1, 0, -1, 0, 0, 0, 0, False, False, 0, 0, 0, 1000#, vFaces, Nothing, False, errCode` },
      { cat: 'Enterprise', name: 'Simulation Mesh & RunAnalysis', desc: 'Generate FEA mesh and run the Simulation study.', code: `swStudy.CreateMesh 0, 0.005, 0.0005\nswStudy.RunAnalysis` },
      { cat: 'Enterprise', name: 'PDM Vault LoginAuto', desc: 'Log into a SolidWorks PDM Professional vault automatically.', code: `Dim vault As Object\nSet vault = CreateObject("ConisioLib.EdmVault")\nvault.LoginAuto "MyPDMVault", 0` },
      { cat: 'Enterprise', name: 'PDM Check-Out (LockFile)', desc: 'Check out a SolidWorks file from PDM vault before editing.', code: `Dim pdmFile As Object, pdmFolder As Object\nSet pdmFile = vault.GetFileFromPath("C:\\Vault\\Part1.SLDPRT", pdmFolder)\npdmFile.LockFile pdmFolder.ID, 0` },
      { cat: 'Enterprise', name: 'PDM Check-In (UnlockFile)', desc: 'Check in modified file to PDM vault with version comment.', code: `pdmFile.UnlockFile 0, "Updated via SW MacroForge"` },
      { cat: 'Enterprise', name: 'Routing Manager (Piping / Tubing)', desc: 'Access SolidWorks Routing add-in for pipe or cable routes.', code: `Dim swRoute As Object\nSet swRoute = swApp.GetAddInObject("SolidWorks.Routing")` },
      { cat: 'Enterprise', name: 'Batch Process Folder (.SLDPRT -> STEP)', desc: 'Loop through every .SLDPRT file in a folder and export STEP silently.', code: `Dim fName As String, fPath As String\nfPath = "C:\\Parts\\"\nfName = Dir(fPath & "*.SLDPRT")\nDo While fName <> ""\n    Set swModel = swApp.OpenDoc6(fPath & fName, swDocPART, swOpenDocOptions_Silent, "", errC, warnC)\n    swModel.Extension.SaveAs fPath & Replace(fName, ".SLDPRT", ".STEP"), 0, swSaveAsOptions_Silent, Nothing, errC, warnC\n    swApp.CloseDoc swModel.GetTitle\n    fName = Dir()\nLoop` },
      { cat: 'Enterprise', name: 'Suppress / Unsuppress Feature by Name', desc: 'Suppress or unsuppress any feature in the FeatureManager tree.', code: `bRet = swModel.Extension.SelectByID2("Pocket_Seed", "BODYFEATURE", 0, 0, 0, False, 0, Nothing, 0)\nswModel.EditSuppress2` },
      { cat: 'Enterprise', name: 'InsertNote (Drawing Annotation)', desc: 'Place a text note or callout on the active drawing sheet.', code: `Dim swNote As SldWorks.Note\nSet swNote = swModel.InsertNote("ALL DIMENSIONS IN MM. DO NOT SCALE.")` },
      { cat: 'Enterprise', name: 'SelectByMark (Multi-Entity Selection)', desc: 'Append selections with specific Mark values for Loft/Sweep/Pattern.', code: `bRet = swModel.Extension.SelectByID2("Axis1", "AXIS", 0, 0, 0, True, 1, Nothing, 0)\nbRet = swModel.Extension.SelectByID2("Pocket_Seed", "BODYFEATURE", 0, 0, 0, True, 4, Nothing, 0)` },
      { cat: 'Enterprise', name: 'CustomPropertyManager.GetAll2', desc: 'Read all existing custom properties from a Part or Assembly.', code: `Dim vNames As Variant, vTypes As Variant, vVals As Variant\nswCustProp.GetAll2 vNames, vTypes, vVals, Nothing` },
      { cat: 'Enterprise', name: 'CloseDoc & Quit SolidWorks', desc: 'Cleanly close active document after batch export.', code: `swApp.CloseDoc swModel.GetTitle` },
      { cat: 'Feature', name: 'InsertCutSwept4 (Sweep Cut)', desc: 'Sweep a sketch profile (Mark=1) as a cut along a path (Mark=4).', code: `Set swFeat = swFeatMgr.InsertCutSwept4(False, True, 0, False, False, 0, 0, False, 0, 0, 0, 0, True, True, 0, True, True, True, False)` },
      { cat: 'Feature', name: 'FeatureRevolve2 (Revolve Cut)', desc: 'Revolve active sketch profile 360 deg as a material-removing cut.', code: `Set swFeat = swFeatMgr.FeatureRevolve2(True, True, False, True, False, False, 0, 0, 2 * 3.14159265358979, 0, False, False, 0.01, 0.01, 0, 0, 0, True, True, True)` },
      { cat: 'Sketch', name: 'SketchMirror (Mirror Sketch Entities)', desc: 'Mirror selected sketch entities across a selected centerline.', code: `swModel.SketchMirror` },
      { cat: 'Sketch', name: 'RotateOrScaleAboutPoint (Rotate Sketch)', desc: 'Rotate selected sketch entities around (X, Y, Z) by angle in radians.', code: `swModel.Extension.RotateOrScaleAboutPoint 0, 0, 0, 0.78539816, 1#, False, True` }
    ];

    let activeCmdCat = 'All';

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PRESETS, stripUnitNum, SW_COMMANDS };
}
