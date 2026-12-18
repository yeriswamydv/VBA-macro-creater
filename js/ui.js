// SW MacroForge - UI Controller & Event Bindings
// =========================================================================
    // STATE
    // =========================================================================
    const state = {
      mode: 'offline',
      apiKey: '',
      provider: 'gemini',
      geminiModel: 'gemini-3.8-flash',
      rawInput: PRESETS.flange,
      parsed: null,
      format: 'JSON',
      vbaCode: ''
    };

    try {
      const savedKey = sessionStorage.getItem('sw_macroforge_key');
      const savedModel = localStorage.getItem('sw_macroforge_model');
      if (savedModel) state.geminiModel = savedModel;
      if (savedKey) state.apiKey = savedKey;
    } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }

    // =========================================================================
    // DOM ELEMENTS
    // =========================================================================
    const designInput = document.getElementById('designInput');
    const validationBar = document.getElementById('validationBar');
    const validationText = document.getElementById('validationText');
    const detectedFormatBadge = document.getElementById('detectedFormatBadge');
    const vbaOutputPre = document.getElementById('vbaOutputPre');
    const scriptMetaLabel = document.getElementById('scriptMetaLabel');
    const copyCodeBtn = document.getElementById('copyCodeBtn');
    const copyBtnText = document.getElementById('copyBtnText');
    const schematicSvg = document.getElementById('schematicSvg');
    const schematicDimLabel = document.getElementById('schematicDimLabel');
    const parsedMetaGrid = document.getElementById('parsedMetaGrid');
    const parsedFeaturesList = document.getElementById('parsedFeaturesList');

    // =========================================================================
    // UNIVERSAL DESIGN DATA PARSER (JSON, CSV, YAML/Key-Value)
    // =========================================================================

// =========================================================================
    // REFRESH & ACTIONS
    // =========================================================================
    function setBlockedOutputState(reason) {
      state.parsed = null;
      state.vbaCode = '';
      designInput.classList.add('input-invalid');
      scriptMetaLabel.textContent = 'Generation Blocked — Fix Input Errors';
      document.getElementById('auditSummaryLabel').textContent = 'Checks: FAILED';
      vbaOutputPre.innerHTML = `<div class="p-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-mono whitespace-pre-wrap">-- Macro generation blocked --\n${reason}</div>`;
      document.getElementById('vbaEditTextarea').value = '';
      document.getElementById('vbaLinterBar').classList.add('hidden');
      document.getElementById('copyCodeBtn').disabled = true;
      document.getElementById('copyCodeBtn').classList.add('opacity-50', 'cursor-not-allowed');
      document.getElementById('downloadBasBtn').disabled = true;
      document.getElementById('downloadBasBtn').classList.add('opacity-50', 'cursor-not-allowed');
      state.buildPlanJson = '';
      const planPre = document.getElementById('buildPlanPreview');
      if (planPre) planPre.textContent = '';
      const planBtn = document.getElementById('downloadPlanBtn');
      if (planBtn) { planBtn.disabled = true; planBtn.classList.add('opacity-50', 'cursor-not-allowed'); }
    }

    function refreshAll() {
      const warnBar = document.getElementById('sanityWarnBar');
      warnBar.innerHTML = '';
      warnBar.classList.add('hidden');
      const res = ParserModule.parseDesignData(designInput.value);
      detectedFormatBadge.textContent = res.format;
      if (!res.ok) {
        validationBar.className = 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs';
        validationText.className = 'text-rose-300 font-medium';
        validationText.textContent = res.error;
        detectedFormatBadge.className = 'text-[10px] uppercase tracking-wider font-semibold text-rose-400';
        document.getElementById('sanityWarnBar').classList.add('hidden');
        setBlockedOutputState(res.error);
        return false;
      }

      const valRes = ValidatorModule.normalizeAndValidate(res.data, res.format);
      if (!valRes.ok) {
        const errMsg = valRes.errors.join(' ');
        validationBar.className = 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs';
        validationText.className = 'text-rose-300 font-medium';
        validationText.textContent = errMsg;
        detectedFormatBadge.className = 'text-[10px] uppercase tracking-wider font-semibold text-rose-400';
        document.getElementById('sanityWarnBar').classList.add('hidden');
        setBlockedOutputState(valRes.errors.map(e => '• ' + e).join('\n'));
        return false;
      }

      designInput.classList.remove('input-invalid');
      document.getElementById('copyCodeBtn').disabled = false;
      document.getElementById('copyCodeBtn').classList.remove('opacity-50', 'cursor-not-allowed');
      document.getElementById('downloadBasBtn').disabled = false;
      document.getElementById('downloadBasBtn').classList.remove('opacity-50', 'cursor-not-allowed');

      validationBar.className = 'flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs';
      validationText.className = 'text-emerald-300 font-medium';
      validationText.textContent = `Valid ${res.format} · ${res.fieldCount} fields`;
      detectedFormatBadge.className = 'text-[10px] uppercase tracking-wider font-semibold text-emerald-400';

      const spec = valRes.spec;
      if (valRes.warnings.length > 0) {
        warnBar.innerHTML = valRes.warnings.map(w => `<div>&#9888; ${w}</div>`).join('');
        warnBar.classList.remove('hidden');
      } else {
        warnBar.classList.add('hidden');
      }
      state.parsed = spec;
      highlightedVbaLines = new Set();
      state.vbaCode = VbaGeneratorModule.generate(spec, { checksPassed: valRes.checksPassed });
      if (typeof VbaGeneratorModule.buildPlan === 'function') {
        const bp = VbaGeneratorModule.buildPlan(spec, { checksPassed: valRes.checksPassed });
        state.buildPlanJson = JSON.stringify(bp, null, 2);
        const planPre = document.getElementById('buildPlanPreview');
        if (planPre) planPre.textContent = state.buildPlanJson;
        const planBtn = document.getElementById('downloadPlanBtn');
        if (planBtn) { planBtn.disabled = false; planBtn.classList.remove('opacity-50', 'cursor-not-allowed'); }
      }
      scriptMetaLabel.textContent = `${spec.partNumber} · ${spec.shape} · ${document.getElementById('optTroubleshoot').checked ? 'Troubleshooter Enabled' : 'Standard'}`;
      const nbItems = (typeof VbaGeneratorModule.getNotBuiltItems === 'function') ? VbaGeneratorModule.getNotBuiltItems(spec) : [];
      document.getElementById('auditSummaryLabel').textContent = nbItems.length > 0
        ? `Checks: ${valRes.checksPassed.join(' · ')} · NOT BUILT: ${nbItems.length}`
        : `Checks: ${valRes.checksPassed.join(' · ')}`;
      vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
      document.getElementById('vbaEditTextarea').value = state.vbaCode;
      renderParamsAndSchematic(spec);
      return true;
    }

    let toastTimer = null;
    function showToast(msg) {
      const toast = document.getElementById('toast');
      const icon = document.getElementById('toastIcon');
      const isErr = /error|failed|invalid|requires|not found/i.test(msg);
      icon.className = isErr ? 'w-2 h-2 rounded-full bg-rose-400 shrink-0' : 'w-2 h-2 rounded-full bg-emerald-400 shrink-0';
      document.getElementById('toastMsg').textContent = msg;
      toast.classList.remove('hidden');
      toast.classList.add('flex');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toast.classList.add('hidden');
        toast.classList.remove('flex');
      }, isErr ? 7500 : 2400);
    }
    document.getElementById('toastCloseBtn').addEventListener('click', () => {
      const toast = document.getElementById('toast');
      toast.classList.add('hidden');
      toast.classList.remove('flex');
    });

    async function callGeminiWithFallback(parts, onStatus, fastFirst = false) {
      const models = fastFirst
        ? ['gemini-3.5-flash-lite', state.geminiModel || 'gemini-3.8-flash']
        : [state.geminiModel || 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
      let lastErr = 'Gemini API request failed';
      const tryModel = async (m) => {
        const cleanM = m.replace(/^models\//, '');
        if (onStatus) onStatus(`Analyzing with ${cleanM} (30s timeout)...`);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        try {
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanM)}:generateContent?key=${encodeURIComponent(state.apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({ contents: [{ parts }] })
          });
          const json = await resp.json();
          if (resp.ok) {
            const txt = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (!txt) throw new Error('Model returned an empty response.');
            return { ok: true, text: txt, model: cleanM };
          }
          return { ok: false, error: json.error?.message || 'Gemini API request failed' };
        } catch (err) {
          if (err.name === 'AbortError') {
            return { ok: false, error: `Request timed out after 30s on ${cleanM}. Try testing on your live GitHub Pages URL or check your network.` };
          }
          return { ok: false, error: err.message || 'Network request failed' };
        } finally {
          clearTimeout(timer);
        }
      };

      for (const m of [...new Set(models)]) {
        const res = await tryModel(m);
        if (res.ok) return res.text;
        lastErr = res.error;
        if (!/not found|no longer available|not supported|deprecated|high demand|overloaded|try again|unavailable|503|timed out/i.test(lastErr)) break;
      }

      // Dynamic fallback: query user's live available models from Gemini API
      if (/not found|no longer available|not supported|deprecated|high demand|overloaded|try again|unavailable|503|timed out/i.test(lastErr)) {
        const listResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(state.apiKey)}`);
        if (listResp.ok) {
          const listJson = await listResp.json();
          const avail = (listJson.models || []).filter(x =>
            (x.supportedGenerationMethods || []).includes('generateContent') &&
            /flash|pro/i.test(x.name) && !/image|tts|audio|embedding/i.test(x.name)
          );
          for (const candidate of avail.slice(0, 3)) {
            const res = await tryModel(candidate.name);
            if (res.ok) {
              state.geminiModel = res.model;
              try { localStorage.setItem('sw_macroforge_model', res.model); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
              return res.text;
            }
            lastErr = res.error;
          }
        }
      }
      throw new Error(lastErr);
    }

    // Copy to Clipboard (with execCommand fallback)
    copyCodeBtn.addEventListener('click', () => {
      const text = state.vbaCode;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => onCopied()).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    });

    function fallbackCopy(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      document.body.removeChild(ta);
      onCopied();
    }

    function onCopied() {
      copyBtnText.textContent = 'Copied!';
      copyCodeBtn.classList.add('border-emerald-500', 'text-emerald-300');
      showToast('VBA macro copied to clipboard');
      setTimeout(() => {
        copyBtnText.textContent = 'Copy';
        copyCodeBtn.classList.remove('border-emerald-500', 'text-emerald-300');
      }, 1800);
    }

    // Download .bas
    // 3D Display Mode & Section Cutaway listeners
    function setThreeDisplay(mode) {
      threeDisplayMode = mode;
      ['modeShadedBtn', 'modeWireBtn', 'modeXrayBtn'].forEach(id => {
        document.getElementById(id).className = 'px-2 py-0.5 text-[10px] font-medium rounded text-slate-300 hover:text-white';
      });
      const activeId = mode === 'wire' ? 'modeWireBtn' : (mode === 'xray' ? 'modeXrayBtn' : 'modeShadedBtn');
      document.getElementById(activeId).className = 'px-2 py-0.5 text-[10px] font-medium rounded bg-blue-600 text-white';
      if (state.parsed) render3DSolidModel(state.parsed);
    }
    // VBA Pre-Run Linter
    function lintVBA(code) {
      const issues = [];
      if (/\.CreateLine\s+[^,\n]+,[^,\n]+,[^,\n]+,[^,\n]+\s*(?:'|\n|$)/im.test(code)) {
        issues.push('CreateLine with 4 args (SolidWorks requires 6 args: x1,y1,0,x2,y2,0)');
      }
      if (/C:\\ProgramData\\SolidWorks\s+20\d\d/i.test(code)) {
        issues.push('Hardcoded SolidWorks version template path');
      }
      if (/FeatureManager\.FeatureChamfer\s+[^\n]+,[^\n]+,[^\n]+,[^\n]+,[^\n]+/i.test(code)) {
        issues.push('Invalid FeatureManager.FeatureChamfer 8-arg call');
      }
      if (/\bcurrentSet\s*=/i.test(code)) issues.push('Typo: currentSet should be currentStep');
      if (/\.CreateCenterLine\b/.test(code)) issues.push('Invalid CreateCenterLine (use CreateCenterline or remove)');
      if (/\.ViewZoomtofit1\b/i.test(code)) issues.push('Invalid ViewZoomtofit1 (should be ViewZoomtofit2)');
            const mExtLint = code.match(/\.FeatureExtrusion2\s*\(?([^\n]+)\)?/i);
      if (mExtLint && mExtLint[1].split(',').length < 23 && !mExtLint[1].trim().endsWith('_')) {
        issues.push('FeatureExtrusion2 may have fewer than 23 arguments');
      }
            const openCloses = (code.match(/\.InsertSketch\s+True/gi) || []).length;
      if (openCloses % 2 !== 0 && /FeatureExtrusion2|FeatureCut4/i.test(code)) {
        issues.push('Unclosed sketch (odd number of InsertSketch True calls before Extrude/Cut)');
      }
      return issues;
    }

    function runVbaLinter() {
      const issues = lintVBA(state.vbaCode || '');
      const bar = document.getElementById('vbaLinterBar');
      const txt = document.getElementById('vbaLinterText');
      if (issues.length > 0) {
        txt.textContent = `Linter: ${issues.join(' · ')}`;
        bar.classList.remove('hidden');
      } else {
        bar.classList.add('hidden');
      }
    }

    document.getElementById('autoFixLinterBtn').addEventListener('click', () => {
      let c = state.vbaCode;
      c = c.replace(/\bcurrentSet\s*=/gi, 'currentStep =');
      c = c.replace(/^.*\.CreateCenterLine\b.*\r?\n?/gm, '');
      c = c.replace(/\.ViewZoomtofit1\b/gi, '.ViewZoomtofit2');
            c = c.replace(/(\.CreateLine\s+)([^,\n]+),\s*([^,\n]+),\s*([^,\n]+),\s*([^,\n]+?)(\s*(?:'|\r?\n|$))/gim, '$1$2, $3, 0, $4, $5, 0$6');
      c = c.replace(/"C:\\ProgramData\\SolidWorks[^"]*\\Part\.prtdot"/gi, 'swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplatePart)');
      if (((c.match(/\.InsertSketch\s+True/gi) || []).length % 2 !== 0) && /FeatureExtrusion2/i.test(c)) {
        c = c.replace(/(Set\s+swFeat\s*=\s*swFeatMgr\.FeatureExtrusion2)/i, 'swSketchMgr.InsertSketch True\n    $1');
      }
      state.vbaCode = c;
      vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
      vbaEditTextarea.value = state.vbaCode;
      runVbaLinter();
      showToast('Auto-fixed VBA Linter issues!');
    });

    // 3D View Presets & Grid Toggle
    document.getElementById('viewIsoBtn').addEventListener('click', () => { orbitTheta = 0.75; orbitPhi = 0.95; renderThreeScene(); });
    document.getElementById('viewFrontBtn').addEventListener('click', () => { orbitTheta = 0; orbitPhi = Math.PI / 2; renderThreeScene(); });
    document.getElementById('viewTopBtn').addEventListener('click', () => { orbitTheta = 0; orbitPhi = 0.08; renderThreeScene(); });
    document.getElementById('viewRightBtn').addEventListener('click', () => { orbitTheta = Math.PI / 2; orbitPhi = Math.PI / 2; renderThreeScene(); });
    document.getElementById('toggleGridBtn').addEventListener('click', () => {
      if (window.swThreeGrid) {
        window.swThreeGrid.visible = !window.swThreeGrid.visible;
        renderThreeScene();
      }
    });

    document.getElementById('modeShadedBtn').addEventListener('click', () => setThreeDisplay('shaded'));
    document.getElementById('modeWireBtn').addEventListener('click', () => setThreeDisplay('wire'));
    document.getElementById('modeXrayBtn').addEventListener('click', () => setThreeDisplay('xray'));
    document.getElementById('sectionCutSlider').addEventListener('input', (e) => {
      sectionCutPct = Number(e.target.value);
      document.getElementById('sectionCutVal').textContent = sectionCutPct >= 100 ? 'Off' : `${sectionCutPct}%`;
      sectionClipPlane.constant = ((sectionCutPct - 50) / 50) * 0.85;
      if (state.parsed) render3DSolidModel(state.parsed);
    });

    document.getElementById('downloadBasBtn').addEventListener('click', () => {
      const pn = state.parsed ? state.parsed.partNumber : 'SolidWorks_Macro';
      const blob = new Blob([`Attribute VB_Name = "SW_${pn.replace(/[^A-Za-z0-9_]/g, '_')}"\n` + state.vbaCode], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pn}.bas`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${pn}.bas`);
    });

    const downloadPlanBtn = document.getElementById('downloadPlanBtn');
    if (downloadPlanBtn) {
      downloadPlanBtn.addEventListener('click', () => {
        if (!state.buildPlanJson) return;
        const pn = state.parsed ? state.parsed.partNumber : 'SolidWorks_Part';
        const blob = new Blob([state.buildPlanJson], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${pn}_plan.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`Downloaded ${pn}_plan.json`);
      });
    }

    // File Upload
    document.getElementById('fileUploadInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        designInput.value = ev.target.result;
        refreshAll();
        showToast(`Loaded ${file.name}`);
      };
      reader.readAsText(file);
    });

    // Preset Buttons
    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-preset');
        designInput.value = PRESETS[key];
        document.querySelectorAll('.preset-btn').forEach(b => {
          b.className = 'preset-btn px-2 py-1 text-[11px] font-medium rounded-md bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 transition';
        });
        btn.className = 'preset-btn px-2 py-1 text-[11px] font-medium rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/30 hover:bg-blue-500/30 transition';
        refreshAll();
      });
    });

    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach(b => {
          b.classList.remove('border-blue-500', 'text-white', 'font-semibold');
          b.classList.add('border-transparent', 'text-slate-400', 'font-medium');
        });
        btn.classList.add('border-blue-500', 'text-white', 'font-semibold');
        btn.classList.remove('border-transparent', 'text-slate-400', 'font-medium');
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
        document.getElementById('tab-' + target).classList.remove('hidden');
        if (target === 'params' && state.parsed) { setTimeout(() => { if (threeRenderer && document.getElementById('threePreviewWrap').clientWidth) { const w = document.getElementById('threePreviewWrap').clientWidth; threeCamera.aspect = w / 360; threeCamera.updateProjectionMatrix(); threeRenderer.setSize(w, 360); } renderParamsAndSchematic(state.parsed); }, 30); }
      });
    });

    // Mode Toggle & API Settings Modal
    const modeOfflineBtn = document.getElementById('modeOfflineBtn');
    const modeAiBtn = document.getElementById('modeAiBtn');
    const settingsModal = document.getElementById('settingsModal');

    modeOfflineBtn.addEventListener('click', () => {
      state.mode = 'offline';
      modeOfflineBtn.className = 'px-3 py-1.5 text-xs font-medium rounded-md transition bg-blue-600 text-white shadow-sm';
      modeAiBtn.className = 'px-3 py-1.5 text-xs font-medium rounded-md transition text-slate-300 hover:text-white';
      updateStatusPill();
      refreshAll();
    });

    modeAiBtn.addEventListener('click', () => {
      state.mode = 'ai';
      modeAiBtn.className = 'px-3 py-1.5 text-xs font-medium rounded-md transition bg-cyan-600 text-white shadow-sm';
      modeOfflineBtn.className = 'px-3 py-1.5 text-xs font-medium rounded-md transition text-slate-300 hover:text-white';
      if (!state.apiKey) {
        settingsModal.classList.remove('hidden');
        settingsModal.classList.add('flex');
      }
      updateStatusPill();
      refreshAll();
    });

    document.getElementById('openSettingsBtn').addEventListener('click', () => {
      document.getElementById('aiApiKeyInput').value = state.apiKey;
      document.getElementById('geminiModelInput').value = state.geminiModel;
      settingsModal.classList.remove('hidden');
      settingsModal.classList.add('flex');
    });
    document.getElementById('closeSettingsBtn').addEventListener('click', () => {
      settingsModal.classList.add('hidden');
      settingsModal.classList.remove('flex');
    });
    document.getElementById('saveApiKeyBtn').addEventListener('click', () => {
      state.apiKey = document.getElementById('aiApiKeyInput').value.trim();
      state.provider = document.getElementById('aiProviderSelect').value;
      state.geminiModel = document.getElementById('geminiModelInput').value.trim() || 'gemini-3.8-flash';
      try { localStorage.setItem('sw_macroforge_model', state.geminiModel); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      try { sessionStorage.setItem('sw_macroforge_key', state.apiKey); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      document.getElementById('apiKeyStatusText').textContent = state.apiKey ? 'Key Set' : 'API Key';
      settingsModal.classList.add('hidden');
      settingsModal.classList.remove('flex');
      updateStatusPill();
      showToast(state.apiKey ? 'API key saved' : 'API key cleared');
    });
    document.getElementById('clearApiKeyBtn').addEventListener('click', () => {
      state.apiKey = '';
      document.getElementById('aiApiKeyInput').value = '';
      try { sessionStorage.removeItem('sw_macroforge_key'); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      document.getElementById('apiKeyStatusText').textContent = 'API Key';
    });

    // Troubleshooter
    document.querySelectorAll('.err-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.getElementById('errorInput').value = chip.getAttribute('data-err');
      });
    });

    let uploadedErrImgBase64 = '';
    let uploadedErrImgMime = '';
    let pendingJsonPatch = null;

    function handleErrImageFile(file) {
      if (!file || !file.type.startsWith('image/')) {
        showToast('Please select a valid error screenshot image');
        return;
      }
      uploadedErrImgMime = file.type || 'image/png';
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target.result;
        uploadedErrImgBase64 = dataUrl.split(',')[1];
        document.getElementById('errImgPreview').src = dataUrl;
        document.getElementById('errImgNameLabel').textContent = file.name || 'error-screenshot.png';
        document.getElementById('errImgPreviewWrap').classList.remove('hidden');
        document.getElementById('clearErrImgBtn').classList.remove('hidden');
        showToast('Loaded error screenshot');
      };
      reader.readAsDataURL(file);
    }

    const errImgInput = document.getElementById('errImgUploadInput');
    const errImgDropZone = document.getElementById('errImgDropZone');
    errImgInput.addEventListener('change', (e) => { if (e.target.files[0]) handleErrImageFile(e.target.files[0]); });
    errImgDropZone.addEventListener('click', () => errImgInput.click());
    errImgDropZone.addEventListener('dragover', (e) => { e.preventDefault(); errImgDropZone.classList.add('border-amber-500'); });
    errImgDropZone.addEventListener('dragleave', () => { errImgDropZone.classList.remove('border-amber-500'); });
    errImgDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      errImgDropZone.classList.remove('border-amber-500');
      if (e.dataTransfer.files[0]) handleErrImageFile(e.dataTransfer.files[0]);
    });
    document.getElementById('errorInput').addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) { handleErrImageFile(item.getAsFile()); break; }
      }
    });
    document.getElementById('clearErrImgBtn').addEventListener('click', () => {
      uploadedErrImgBase64 = '';
      uploadedErrImgMime = '';
      errImgInput.value = '';
      document.getElementById('errImgPreviewWrap').classList.add('hidden');
      document.getElementById('clearErrImgBtn').classList.add('hidden');
    });

    document.getElementById('diagnoseBtn').addEventListener('click', async () => {
      const err = document.getElementById('errorInput').value.trim().toLowerCase();
      const box = document.getElementById('diagnosisResult');
      const title = document.getElementById('diagTitle');
      const cause = document.getElementById('diagCause');
      const fix = document.getElementById('diagFix');

      pendingJsonPatch = null;
      if (uploadedErrImgBase64) {
        if (!state.apiKey || state.provider !== 'gemini') {
          showToast('Error screenshot analysis requires a Gemini API Key');
          settingsModal.classList.remove('hidden');
          settingsModal.classList.add('flex');
          return;
        }
        const btn = document.getElementById('diagnoseBtn');
        btn.disabled = true;
        btn.textContent = 'Analyzing Error Screenshot...';
        try {
          const diagPrompt = `You are a SolidWorks VBA troubleshooter. Analyze this error screenshot and the current Design Data JSON & VBA Macro.
Return ONLY valid JSON with these keys:
- "title": short error title
- "cause": clear explanation of where the mistake happened in SolidWorks
- "freeStyleChange": plain-English summary of what needs to change in the design or macro
- "updatedJson": updated Design Data JSON object (or null if no design parameter change is needed)
Current Design Data: ${designInput.value}
Extra user error notes: ${err || 'None'}`;
          const raw = await callGeminiWithFallback([
            { text: diagPrompt },
            { inlineData: { mimeType: uploadedErrImgMime, data: uploadedErrImgBase64 } }
          ], (m) => { btn.textContent = m; });
          const clean = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
          const res = JSON.parse(clean);
          box.classList.remove('hidden');
          title.textContent = res.title || 'SolidWorks Error Diagnosis';
          cause.textContent = res.cause || 'Analyzed screenshot.';
          fix.textContent = res.freeStyleChange || 'Click Apply Fix to upgrade the macro.';
          if (res.updatedJson && typeof res.updatedJson === 'object') pendingJsonPatch = res.updatedJson;
          showToast('Diagnosed error screenshot!');
        } catch (e) {
          showToast('Troubleshoot Error: ' + e.message);
        } finally {
          btn.disabled = false;
          btn.textContent = 'Diagnose Error & Find Fix';
        }
        return;
      }

      if (!err) {
        showToast('Paste an error message or upload an error screenshot first');
        return;
      }
      box.classList.remove('hidden');
      if (err.includes('91') || err.includes('object variable')) {
        title.textContent = 'VBA Error #91 — Object Variable Not Set';
        cause.textContent = 'A SolidWorks API call returned Nothing (commonly FeatureExtrusion2, FeatureCut4, or ActiveDoc) because the active sketch was not closed, had self-intersecting contours, or no document was open.';
        fix.textContent = 'Ensure swSketchMgr.InsertSketch True is called to close the sketch before FeatureExtrusion2, and verify that inner/outer circles do not overlap.';
      } else if (err.includes('plane') || err.includes('top plane')) {
        title.textContent = 'Plane Selection Failed (SelectByID2 = False)';
        cause.textContent = 'Your SolidWorks Part template uses localized or custom plane names (e.g., "Plane1" or a non-English name instead of "Top Plane").';
        fix.textContent = 'Check the FeatureManager tree in SolidWorks for the exact plane name, or select the first plane by index using swModel.FirstFeature and GetTypeName2 = "RefPlane".';
      } else if (err.includes('template')) {
        title.textContent = 'Missing Default Part Template';
        cause.textContent = 'SolidWorks has no default .prtdot path set in System Options > Default Templates.';
        fix.textContent = 'In SolidWorks, go to Tools > Options > System Options > Default Templates and assign a valid Part template (.prtdot), or attach to an already-open Part using swApp.ActiveDoc.';
      } else if (err.includes('face')) {
        title.textContent = '3D Face Selection Missed (SelectByID2 = False)';
        cause.textContent = 'Coordinate-based face selection missed the target face because the part thickness or origin orientation differs (Y-up vs Z-up).';
        fix.textContent = 'Sketch directly on "Top Plane" with Through-All / Offset From Surface end conditions instead of picking a 3D face by coordinates.';
      } else {
        title.textContent = 'General SolidWorks API Troubleshooting';
        cause.textContent = 'The SolidWorks API rejected a parameter, selection, or unit scale.';
        fix.textContent = 'Check the VBA Immediate Window (Ctrl+G) for the [ERROR] trace showing the exact currentStep, and verify all dimensions are in meters (mm * 0.001) and angles in radians.';
      }
    });

    function renderCommands() {
      const q = (document.getElementById('cmdSearchInput').value || '').toLowerCase().trim();
      const filtered = SW_COMMANDS.filter(c => {
        const matchCat = activeCmdCat === 'All' || c.cat === activeCmdCat;
        const matchQ = !q || c.name.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
        return matchCat && matchQ;
      });
      const container = document.getElementById('cmdListContainer');
      if (filtered.length === 0) {
        container.innerHTML = `<div class="text-xs text-slate-400 p-4 text-center border border-slate-800 rounded-lg">No matching SolidWorks API commands found.</div>`;
        return;
      }
      container.innerHTML = filtered.map((c, idx) => `
        <div class="bg-slate-950 border border-slate-800 rounded-lg p-3 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span class="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold mr-1.5">${c.cat}</span>
              <span class="text-xs font-semibold text-white">${c.name}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" data-cmd-idx="${SW_COMMANDS.indexOf(c)}" class="cmd-copy-btn px-2 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700">Copy</button>
              <button type="button" data-cmd-idx="${SW_COMMANDS.indexOf(c)}" class="cmd-insert-btn px-2 py-1 text-[11px] rounded bg-blue-600/20 hover:bg-blue-600/35 text-blue-300 border border-blue-500/30">Insert into Script</button>
            </div>
          </div>
          <p class="text-[11px] text-slate-400">${c.desc}</p>
          <pre class="text-[11px] bg-slate-900 border border-slate-800/80 rounded p-2 text-slate-200 overflow-x-auto">${c.code.replace(/</g, '&lt;')}</pre>
        </div>
      `).join('');

      container.querySelectorAll('.cmd-copy-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = SW_COMMANDS[Number(btn.getAttribute('data-cmd-idx'))];
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(item.code).catch(err => console.warn('Clipboard action failed:', err));
          }
          showToast(`Copied ${item.name}`);
        });
      });

      container.querySelectorAll('.cmd-insert-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = SW_COMMANDS[Number(btn.getAttribute('data-cmd-idx'))];
          const snippet = `\n    ' --- INSERTED: ${item.name} ---\n    currentStep = "${item.name}"\n` + item.code.split('\n').map(l => '    ' + l).join('\n') + '\n';
          const editTa = document.getElementById('vbaEditTextarea');
          if (!editTa.classList.contains('hidden')) {
            const pos = editTa.selectionStart || state.vbaCode.length;
            state.vbaCode = state.vbaCode.slice(0, pos) + snippet + state.vbaCode.slice(pos);
          } else if (state.vbaCode.includes('swModel.ViewZoomtofit2')) {
            state.vbaCode = state.vbaCode.replace('    swModel.ViewZoomtofit2', snippet + '\n    swModel.ViewZoomtofit2');
          } else {
            state.vbaCode += '\n' + snippet;
          }
          vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
          editTa.value = state.vbaCode;
      document.getElementById('vbaEditTextarea').value = state.vbaCode;
          document.querySelector('[data-tab="script"]').click();
          document.getElementById('vbaScriptSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
          showToast(`Inserted ${item.name} into VBA Script`);
        });
      });
    }

    document.getElementById('cmdSearchInput').addEventListener('input', renderCommands);
    document.querySelectorAll('.cmd-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCmdCat = btn.getAttribute('data-cat');
        document.querySelectorAll('.cmd-cat-btn').forEach(b => {
          b.className = 'cmd-cat-btn px-2.5 py-1 text-[11px] font-medium rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700';
        });
        btn.className = 'cmd-cat-btn px-2.5 py-1 text-[11px] font-medium rounded-md bg-blue-600 text-white';
        if (document.getElementById('cmdCountBadge')) document.getElementById('cmdCountBadge').textContent = String(SW_COMMANDS.length);
    if (document.getElementById('cmdSearchInput')) document.getElementById('cmdSearchInput').placeholder = `Search ${SW_COMMANDS.length} SW API commands (e.g., Extrude, Mate, BOM, Fillet)...`;
    renderCommands();

    // Mobile Input / Code View Switcher
    document.querySelectorAll('.mobile-view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.getAttribute('data-mobile-view');
        const left = document.getElementById('leftColumn');
        const right = document.getElementById('rightColumn');
        document.querySelectorAll('.mobile-view-btn').forEach(b => {
          b.className = 'mobile-view-btn flex-1 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700';
        });
        btn.className = 'mobile-view-btn flex-1 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white';
        if (view === 'code') {
          left.classList.add('hidden', 'lg:flex');
          right.classList.remove('hidden');
        } else {
          left.classList.remove('hidden');
          right.classList.add('hidden', 'lg:flex');
        }
      });
    });

    // Built-in Self-Test Suite
    const SelfTestModule = {
      runAll() {
        const cases = [
          {
            name: 'Reject "hello" (missing dimensions)',
            run: () => {
              const p = ParserModule.parseDesignData('hello');
              return !p.ok;
            }
          },
          {
            name: 'Reject negative/zero {"width":-50,"length":0,"thickness":25}',
            run: () => {
              const p = ParserModule.parseDesignData('{"width":-50,"length":0,"thickness":25}');
              const v = ValidatorModule.normalizeAndValidate(p.data);
              return p.ok && !v.ok && v.badFields.includes('width') && v.badFields.includes('length');
            }
          },
          {
            name: 'Reject broken JSON',
            run: () => {
              const p = ParserModule.parseDesignData('{"width":150,"length":200');
              return !p.ok && p.format === 'JSON';
            }
          },
          {
            name: 'Parse {"width":150,"length":200,"thickness":25} -> 150x200x25 RECTANGULAR',
            run: () => {
              const p = ParserModule.parseDesignData('{"width":150,"length":200,"thickness":25}');
              const v = ValidatorModule.normalizeAndValidate(p.data);
              if (!v.ok) return false;
              const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true });
              return v.spec.shape === 'RECTANGULAR' && v.spec.width === 150 && v.spec.height === 200 && v.spec.thk === 25 && code.includes('(150.00 / 2#) * MM_TO_M') && code.includes('(200.00 / 2#) * MM_TO_M');
            }
          },
          {
            name: 'Parse "Text Style (Notes)" -> 240x160x14 RECTANGULAR',
            run: () => {
              const p = ParserModule.parseDesignData(PRESETS.freestyle);
              const v = ValidatorModule.normalizeAndValidate(p.data);
              if (!v.ok) return false;
              const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true });
              return v.spec.shape === 'RECTANGULAR' && v.spec.width === 240 && v.spec.height === 160 && v.spec.thk === 14 && code.includes('(240.00 / 2#) * MM_TO_M') && code.includes('(160.00 / 2#) * MM_TO_M');
            }
          },
          {
            name: 'Ignore ambiguous "id" for bore/partNumber',
            run: () => {
              const p = ParserModule.parseDesignData('{"od":200,"id":"PART-99","thickness":20}');
              const v = ValidatorModule.normalizeAndValidate(p.data);
              return v.ok && v.spec.bore === 0 && v.spec.partNumber === 'SW-PART-001';
            }
          },
          {
            name: 'Flange JSON uses SelectRefPlane + Lightening_Pockets',
            run: () => {
              const p = ParserModule.parseDesignData(PRESETS.flange);
              const v = ValidatorModule.normalizeAndValidate(p.data);
              if (!v.ok) return false;
              const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true });
              return code.includes('SelectRefPlane(swModel, 2)') && code.includes('Lightening_Pockets');
            }
          },
          {
            name: 'Through-all FeatureCut4 uses bidirectional cut on all 3 presets',
            run: () => {
              return ['flange', 'plate', 'freestyle'].every(key => {
                const p = ParserModule.parseDesignData(PRESETS[key]);
                const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
                if (!v.ok) return false;
                const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true });
                return !code.includes('FeatureCut4(True, False, True');
              });
            }
          },
          {
            name: 'Header has version, self-check has mass & deterministic fingerprint, and rib holes have 0 warnings',
            run: () => {
              const p = ParserModule.parseDesignData(PRESETS.flange);
              const v = ValidatorModule.normalizeAndValidate(p.data, p.format);
              if (!v.ok || v.warnings.some(w => w.includes('pocket'))) return false;
              const fp1 = VbaGeneratorModule.getFingerprint(v.spec);
              const fp2 = VbaGeneratorModule.getFingerprint(v.spec);
              const code = VbaGeneratorModule.generate(v.spec, { macroType: 'part', useErr: true, useProps: true, useConvert: true });
              return fp1 === fp2 && code.includes('v2.2.0') && code.includes('GetPartBox(True)') && code.includes('Expected ');
            }
          }
        ];
        return cases.map(c => {
          let passed = false;
          try { passed = Boolean(c.run()); } catch (err) { console.warn('SelfTest error:', err); passed = false; }
          return { name: c.name, passed };
        });
      }
    };

    const runSelfTestsBtn = document.getElementById('runSelfTestsBtn');
    if (runSelfTestsBtn) {
      runSelfTestsBtn.addEventListener('click', () => {
        const results = SelfTestModule.runAll();
        const box = document.getElementById('selfTestResults');
        box.innerHTML = results.map(r => `<div class="${r.passed ? 'text-emerald-300' : 'text-rose-300'}">${r.passed ? 'PASS' : 'FAIL'}: ${r.name}</div>`).join('');
        box.classList.remove('hidden');
      });
    }
      });
    });

    // AI Mode Live Generator
    async function generateWithAI() {
      const btn = document.getElementById('generateBtn');
      const raw = designInput.value.trim();
      const instr = document.getElementById('userInstruction').value.trim();
      if (!state.apiKey) {
        showToast('Add an API Key first or switch to Rule Engine');
        settingsModal.classList.remove('hidden');
        settingsModal.classList.add('flex');
        return;
      }
      btn.disabled = true;
      btn.querySelector('span').textContent = 'Generating via AI...';
      const systemPrompt = `You are a senior SolidWorks VBA API engineer. Convert the user design data into a complete, compile-ready SolidWorks VBA macro.
STRICT SOLIDWORKS VBA API RULES (NEVER VIOLATE):
1. Use Option Explicit, Const MM_TO_M As Double = 0.001, and multiply ALL mm dimensions by MM_TO_M.
2. NEVER hardcode template paths like C:\\ProgramData\\SolidWorks 2023. Always use swApp.GetUserPreferenceStringValue(swUserPreferenceStringValue_e.swDefaultTemplatePart).
3. Always set swSketchMgr.AddToDB = True before sketching and False after, AND ALWAYS call swSketchMgr.InsertSketch True to OPEN the sketch and swSketchMgr.InsertSketch True to CLOSE the sketch before FeatureExtrusion2 or FeatureCut4.
4. CreateLine ALWAYS takes 6 arguments: swSketchMgr.CreateLine x1, y1, 0, x2, y2, 0. NEVER pass 4 arguments.
5. NEVER simplify stepped, L/Z-shaped, or notched profiles from notes into a plain rectangle! Either trace ONE continuous closed perimeter around EVERY step/notch/chamfer/fillet, OR extrude the base block and cut every step/slot/V-groove in separate FeatureCut4 sketches (and never draw overlapping lines). Prefer CreateCircleByRadius cx, cy, 0, r for holes.
6. Use CreateArc for EVERY corner fillet/radius listed in notes (never leave sharp corners if a fillet R is specified). Do NOT use invalid FeatureManager.FeatureChamfer 8-arg calls; integrate chamfers/bevels into the 2D sketch perimeter.
7. FeatureExtrusion2 ALWAYS takes all 23 arguments ending with True, True, True, 0, 0, False.
8. For multi-view parts, build in proper CAD order: Base Extrude on Front Plane -> Raised Bosses -> Thru Bores & Slots (CreateSlot) -> Side-Plane Pinch Holes/Slots on Top/Right Plane.
9. For reference planes, clear selection (swModel.ClearSelection2 True) and select via f.Select2(False, 0) (by RefPlane feature traversal), checking If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0, plus Feature Nothing checks, currentStep tracking, and On Error GoTo ErrHandler.
Return ONLY raw VBA code with no markdown fences.`;
      const userPrompt = `Design Data:\n${raw}\n\nInstructions: ${instr || 'Create SolidWorks Part with full troubleshooting.'}`;

      try {
        let aiText = '';
        if (state.provider === 'gemini') {
          aiText = await callGeminiWithFallback([{ text: systemPrompt + '\n\n' + userPrompt }], (m) => { btn.querySelector('span').textContent = m; }, true);
        } else {
          const resp = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.apiKey}` },
            body: JSON.stringify({
              model: 'gpt-4o',
              messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }]
            })
          });
          const json = await resp.json();
          if (!resp.ok) throw new Error(json.error?.message || 'OpenAI API request failed');
          aiText = json.choices?.[0]?.message?.content || '';
        }
        const cleaned = aiText.replace(/^```(?:vb|vba)?\s*/i, '').replace(/```\s*$/i, '').trim();
        if (cleaned) {
          state.vbaCode = cleaned;
          scriptMetaLabel.textContent = `AI Generated (${state.provider.toUpperCase()}) · Troubleshooter Enabled`;
          vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
      document.getElementById('vbaEditTextarea').value = state.vbaCode;
          if (state.parsed) renderParamsAndSchematic(state.parsed);
          document.querySelector('[data-tab="script"]').click();
          showToast('AI VBA Macro generated');
        }
      } catch (err) {
        showToast('AI Error: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.querySelector('span').textContent = 'Generate SolidWorks VBA Macro';
      }
    }

    // Live Bindings
    document.getElementById('generateBtn').addEventListener('click', () => {
      if (state.mode === 'ai') {
        generateWithAI();
      } else {
        const ok = refreshAll();
        if (!ok) {
          showToast('Error: Fix highlighted input before generating macro');
          return;
        }
        pushHistory(state.parsed ? state.parsed.partNumber : 'Macro');
        showToast('VBA Macro generated');
        if (window.innerWidth < 1024) {
          const codeMobileBtn = document.querySelector('[data-mobile-view="code"]');
          if (codeMobileBtn) codeMobileBtn.click();
        }
      }
    });
    renderCommands();
    ['optTroubleshoot', 'optCustProps', 'optUnitConvert', 'optExportStep'].forEach(id => {
      document.getElementById(id).addEventListener('change', refreshAll);
    });
    designInput.addEventListener('input', refreshAll);

    // =========================================================================
    // MANUAL VBA EDITING & NEW BLANK MACRO
    // =========================================================================
    const vbaEditTextarea = document.getElementById('vbaEditTextarea');
    const toggleEditVbaBtn = document.getElementById('toggleEditVbaBtn');

    toggleEditVbaBtn.addEventListener('click', () => {
      const isEditing = !vbaEditTextarea.classList.contains('hidden');
      if (isEditing) {
        state.vbaCode = vbaEditTextarea.value;
        vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
        vbaEditTextarea.classList.add('hidden');
        vbaOutputPre.classList.remove('hidden');
        toggleEditVbaBtn.textContent = 'Edit Script';
        showToast('Saved manual VBA edits');
      } else {
        vbaEditTextarea.value = state.vbaCode;
        vbaOutputPre.classList.add('hidden');
        vbaEditTextarea.classList.remove('hidden');
        toggleEditVbaBtn.textContent = 'Done Editing';
        vbaEditTextarea.focus();
      }
    });

    vbaEditTextarea.addEventListener('input', () => {
      state.vbaCode = vbaEditTextarea.value;
    });

    document.getElementById('newBlankMacroBtn').addEventListener('click', () => {
      state.vbaCode = `Option Explicit

Sub main()
    Dim swApp As SldWorks.SldWorks
    Dim swModel As SldWorks.ModelDoc2
    Dim currentStep As String

    On Error GoTo ErrHandler
    currentStep = "Connecting to SolidWorks"
    Set swApp = Application.SldWorks
    Set swModel = swApp.ActiveDoc
    If swModel Is Nothing Then Err.Raise vbObjectError + 100, , "Open a SolidWorks document first."

    ' Write or insert your SolidWorks VBA commands here...

    swModel.ViewZoomtofit2
    Exit Sub

ErrHandler:
    MsgBox "Failed at: " & currentStep & vbCrLf & Err.Description, vbCritical, "SW MacroForge"
End Sub`;
      vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
      vbaEditTextarea.value = state.vbaCode;
      if (vbaEditTextarea.classList.contains('hidden')) toggleEditVbaBtn.click();
      scriptMetaLabel.textContent = 'Manual Blank Macro · Edit Mode';
    });

    // =========================================================================
    // FEEDBACK-DRIVEN MACRO UPGRADE (APPLY FIX & REGENERATE)
    // =========================================================================
    function computeAndShowVbaDiff(beforeCode, afterCode) {
      const oldLines = beforeCode.split('\n');
      const newLines = afterCode.split('\n');
      const oldSet = new Set(oldLines.map(l => l.trim()));
      const newSet = new Set(newLines.map(l => l.trim()));
      highlightedVbaLines = new Set();
      const diffHtml = [];

      oldLines.forEach((l, i) => {
        if (l.trim() && !newSet.has(l.trim())) {
          diffHtml.push(`<div class="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300">- L${i + 1}: ${l.replace(/</g, '&lt;')}</div>`);
        }
      });
      newLines.forEach((l, i) => {
        if (l.trim() && !oldSet.has(l.trim())) {
          highlightedVbaLines.add(i + 1);
          diffHtml.push(`<div class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">+ L${i + 1}: ${l.replace(/</g, '&lt;')}</div>`);
        }
      });

      const diffBox = document.getElementById('troubleshootDiffBox');
      const diffContent = document.getElementById('troubleshootDiffContent');
      if (diffHtml.length > 0) {
        diffContent.innerHTML = diffHtml.join('');
        diffBox.classList.remove('hidden');
      } else {
        diffContent.innerHTML = '<div class="text-slate-400">No line differences detected.</div>';
        diffBox.classList.remove('hidden');
      }
    }

    document.getElementById('clearDiffBtn').addEventListener('click', () => {
      document.getElementById('troubleshootDiffBox').classList.add('hidden');
      highlightedVbaLines = new Set();
      vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
    });

    document.getElementById('applyFixBtn').addEventListener('click', async () => {
      const beforeVbaSnapshot = state.vbaCode;
      const errText = document.getElementById('errorInput').value.trim();
      const errLower = errText.toLowerCase();
      if (pendingJsonPatch) {
        designInput.value = JSON.stringify(pendingJsonPatch, null, 2);
        refreshAll();
        computeAndShowVbaDiff(beforeVbaSnapshot, state.vbaCode);
        vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
        pushHistory('Fixed from Error');
        document.getElementById('vbaScriptSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast('Updated JSON & regenerated VBA Macro!');
        return;
      }
      if (!errText) {
        showToast('Paste SolidWorks feedback or upload an error screenshot first');
        return;
      }

      if (state.mode === 'ai' && state.apiKey) {
        const btn = document.getElementById('applyFixBtn');
        btn.disabled = true;
        btn.textContent = 'Upgrading Macro via AI...';
        try {
          const prompt = `Fix and upgrade this SolidWorks VBA macro based on the SolidWorks error feedback.\n\nError Feedback:\n${errText}\n\nCurrent VBA Macro:\n${state.vbaCode}\n\nReturn ONLY the upgraded raw VBA code.`;
          let aiText = '';
          if (state.provider === 'gemini') {
            aiText = await callGeminiWithFallback([{ text: prompt }]);
          } else {
            const resp = await fetch('https://api.openai.com/v1/chat/completions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.apiKey}` },
              body: JSON.stringify({ model: 'gpt-4o', messages: [{ role: 'user', content: prompt }] })
            });
            const json = await resp.json();
            if (!resp.ok) throw new Error(json.error?.message || 'AI upgrade failed');
            aiText = json.choices?.[0]?.message?.content || '';
          }
          const cleaned = aiText.replace(/^```(?:vb|vba)?\s*/i, '').replace(/```\s*$/i, '').trim();
          if (cleaned) state.vbaCode = cleaned;
        } catch (e) {
          showToast('AI Upgrade Error: ' + e.message);
          btn.disabled = false;
          btn.textContent = 'Apply Fix & Upgrade Macro';
          return;
        }
        btn.disabled = false;
        btn.textContent = 'Apply Fix & Upgrade Macro';
      } else {
        // Offline deterministic upgrades
        let upgraded = state.vbaCode;
        const selectRefPlaneVba = `\n\nPrivate Function SelectRefPlane(swM As SldWorks.ModelDoc2, idx As Long) As Boolean\n    Dim f As SldWorks.Feature, cnt As Long\n    swM.ClearSelection2 True\n    Set f = swM.FirstFeature\n    Do While Not f Is Nothing\n        If f.GetTypeName2 = "RefPlane" Then\n            cnt = cnt + 1\n            If cnt = idx Then SelectRefPlane = f.Select2(False, 0): Exit Function\n        End If\n        Set f = f.GetNextFeature\n    Loop\n    SelectRefPlane = swM.Extension.SelectByID2("Top Plane", "PLANE", 0, 0, 0, False, 0, Nothing, 0)\nEnd Function`;
        if (errLower.includes('plane') || errLower.includes('top plane')) {
          upgraded = upgraded.replace(/swModel\.Extension\.SelectByID2\((?:"Top Plane"|GetRefPlaneName\(swModel,\s*2\)),\s*"PLANE"[^\n]+/g, 'SelectRefPlane(swModel, 2)');
          upgraded = upgraded.replace(/If Not bRet Then Err\.Raise/g, 'If Not bRet And swModel.SelectionManager.GetSelectedObjectCount2(-1) = 0 Then Err.Raise');
          if (!upgraded.includes('Function SelectRefPlane')) upgraded += selectRefPlaneVba;
        } else if (errLower.includes('template')) {
          upgraded = upgraded.replace(/Set swModel = swApp\.NewDocument\([^)]+\)/, 'Set swModel = swApp.ActiveDoc\n    If swModel Is Nothing Then Set swModel = swApp.NewPart');
        } else if (errLower.includes('face')) {
          upgraded = upgraded.replace(/swModel\.Extension\.SelectByID2\("",\s*"FACE"[^\n]+/g, 'SelectRefPlane(swModel, 2)');
          if (!upgraded.includes('Function SelectRefPlane')) upgraded += selectRefPlaneVba;
        } else if (errLower.includes('91') || errLower.includes('object variable')) {
          upgraded = upgraded.replace('Set swFeat = swFeatMgr.FeatureExtrusion2', 'swModel.ClearSelection2 True\n    Set swFeat = swFeatMgr.FeatureExtrusion2');
        } else if (state.parsed && (errLower.includes('geometry') || errLower.includes('depth') || errLower.includes('bore') || errLower.includes('thin') || errLower.includes('rib'))) {
          let obj = {};
          try { obj = JSON.parse(designInput.value); } catch (e) { obj = { ...state.parsed }; }
          if (obj.shape === 'CIRCULAR' && obj.bore >= obj.od) obj.bore = Math.round(obj.od * 0.65);
          if (obj.pockets && obj.pockets.depth >= obj.thk) obj.pockets.depth = Math.max(2, obj.thk - 8);
          if (obj.pockets && obj.pockets.rib < 2) obj.pockets.rib = 5;
          if (obj.cbDepth && obj.cbDepth >= obj.thk) obj.cbDepth = Math.max(2, obj.thk - 5);
          designInput.value = JSON.stringify(obj, null, 2);
          refreshAll();
          upgraded = state.vbaCode;
        } else {
          upgraded = "' [UPGRADED] Force rebuild added before final zoom\n" + upgraded.replace('swModel.ViewZoomtofit2', 'swModel.ForceRebuild3 False\n    swModel.ViewZoomtofit2');
        }
        state.vbaCode = upgraded;
      }

      computeAndShowVbaDiff(beforeVbaSnapshot, state.vbaCode);
      vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
      vbaEditTextarea.value = state.vbaCode;
      scriptMetaLabel.textContent = `${state.parsed ? state.parsed.partNumber : 'Macro'} · Upgraded from Feedback`;
      document.querySelector('[data-tab="script"]').click();
      pushHistory('Upgraded');
      showToast('Upgraded VBA macro ready to re-run!');
    });

    // =========================================================================
    // IMAGE / FREE-STYLE -> JSON CONVERTER (BOTTOM SECTION)
    // =========================================================================
    let uploadedImages = [];

    function renderImgThumbs() {
      const wrap = document.getElementById('imgPreviewWrap');
      const clr = document.getElementById('clearImgBtn');
      if (uploadedImages.length === 0) {
        wrap.classList.add('hidden');
        clr.classList.add('hidden');
        wrap.innerHTML = '';
        return;
      }
      wrap.classList.remove('hidden');
      clr.classList.remove('hidden');
      wrap.innerHTML = uploadedImages.map((img, i) => `
        <div class="relative bg-slate-900 border border-slate-700 rounded p-1 flex items-center gap-2">
          <img src="${img.dataUrl}" alt="${img.name}" class="h-14 w-14 object-contain rounded" />
          <span class="text-[11px] text-slate-300 max-w-[100px] truncate">${img.name}</span>
          <button type="button" data-rm-img="${i}" class="rm-img-btn text-rose-400 hover:text-rose-200 text-xs font-bold px-1">&times;</button>
        </div>
      `).join('');
      wrap.querySelectorAll('.rm-img-btn').forEach(b => {
        b.addEventListener('click', () => {
          uploadedImages.splice(Number(b.getAttribute('data-rm-img')), 1);
          renderImgThumbs();
        });
      });
    }

    function handleImageFiles(files) {
      Array.from(files).slice(0, 4).forEach(file => {
        if (!file || !file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target.result;
          uploadedImages.push({
            name: file.name || `view-${uploadedImages.length + 1}.png`,
            mime: file.type || 'image/png',
            base64: dataUrl.split(',')[1],
            dataUrl
          });
          renderImgThumbs();
          showToast(`Loaded ${uploadedImages.length} drawing image(s)`);
        };
        reader.readAsDataURL(file);
      });
    }

    function handleImageFile(file) { handleImageFiles([file]); }

    const imgUploadInput = document.getElementById('imgUploadInput');
    const imgDropZone = document.getElementById('imgDropZone');
    imgUploadInput.addEventListener('change', (e) => {
      if (e.target.files.length) handleImageFiles(e.target.files);
    });
    imgDropZone.addEventListener('click', () => imgUploadInput.click());
    imgDropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      imgDropZone.classList.add('border-blue-500');
    });
    imgDropZone.addEventListener('dragleave', () => {
      imgDropZone.classList.remove('border-blue-500');
    });
    imgDropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      imgDropZone.classList.remove('border-blue-500');
      if (e.dataTransfer.files.length) handleImageFiles(e.dataTransfer.files);
    });
    document.getElementById('jsonConvInput').addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          handleImageFile(item.getAsFile());
          break;
        }
      }
    });

    document.getElementById('clearImgBtn').addEventListener('click', () => {
      uploadedImages = [];
      document.getElementById('imgUploadInput').value = '';
      renderImgThumbs();
    });

    let convOutputFormat = 'json';
    let lastExtractedObj = null;

    function toFreeStyleText(obj) {
      if (!obj || typeof obj !== 'object') return '{}';
      if (obj.raw) return obj.raw;
      const lines = [];
      ['title', 'partNumber', 'material', 'shape', 'od', 'bore', 'thk', 'width', 'height', 'weightKg'].forEach(k => {
        if (obj[k] !== undefined && obj[k] !== '' && obj[k] !== null) lines.push(`${k}: ${obj[k]}`);
      });
      if (Array.isArray(obj.holes) && obj.holes.length > 0) {
        obj.holes.forEach(h => {
          lines.push(`hole_${h.tag || 'A'}: ${h.qty || '?'}x dia ${h.dia || '?'}mm on pcd ${h.pcd || '?'}mm${h.depth ? ' depth ' + h.depth + 'mm' : ' THRU'}`);
        });
      }
      if (Array.isArray(obj.notes) && obj.notes.length > 0) {
        lines.push('notes:');
        obj.notes.forEach(n => lines.push(`- ${n}`));
      }
      if (Array.isArray(obj.unreadableOrMissing) && obj.unreadableOrMissing.length > 0) {
        lines.push('unreadableOrMissing:');
        obj.unreadableOrMissing.forEach(u => lines.push(`- ${u}`));
      }
      return lines.length > 0 ? lines.join('\n') : JSON.stringify(obj, null, 2);
    }

    function renderExtractedOutput() {
      const outEl = document.getElementById('jsonConvOutput');
      if (!lastExtractedObj) return;
      outEl.textContent = convOutputFormat === 'free'
        ? toFreeStyleText(lastExtractedObj)
        : JSON.stringify(lastExtractedObj, null, 2);
    }

    document.getElementById('convFormatJsonBtn').addEventListener('click', () => {
      convOutputFormat = 'json';
      document.getElementById('convFormatJsonBtn').className = 'px-2 py-0.5 text-[11px] font-medium rounded bg-blue-600 text-white';
      document.getElementById('convFormatFreeBtn').className = 'px-2 py-0.5 text-[11px] font-medium rounded text-slate-300 hover:text-white';
      renderExtractedOutput();
    });
    document.getElementById('convFormatFreeBtn').addEventListener('click', () => {
      convOutputFormat = 'free';
      document.getElementById('convFormatFreeBtn').className = 'px-2 py-0.5 text-[11px] font-medium rounded bg-blue-600 text-white';
      document.getElementById('convFormatJsonBtn').className = 'px-2 py-0.5 text-[11px] font-medium rounded text-slate-300 hover:text-white';
      renderExtractedOutput();
    });

    document.getElementById('readImgToTextBtn').addEventListener('click', async () => {
      if (uploadedImages.length === 0) {
        showToast('Upload or paste at least 1 drawing image first');
        return;
      }
      if (!state.apiKey || state.provider !== 'gemini') {
        showToast('Reading an image requires a Gemini API Key in API Key settings');
        settingsModal.classList.remove('hidden');
        settingsModal.classList.add('flex');
        return;
      }
      const btn = document.getElementById('readImgToTextBtn');
      const textBox = document.getElementById('jsonConvInput');
      btn.disabled = true;
      btn.textContent = 'Reading Image...';
      try {
        const visionPrompt = `You are a senior mechanical engineer reading an engineering drawing.
Output clean Key: Value lines (no JSON, no markdown code blocks) using these exact top labels:
Part Name: <name>
Shape: <CIRCULAR or RECTANGULAR>
Material: <material or Not specified>
Drawn By: <name/initials or Not specified>
General Tolerance: <tolerance or Not specified>
Overall Width: <number or Missing>
Overall Height: <number or Missing — if summing sub-dimensions, double-check arithmetic carefully>
Overall Thickness: <number or Missing>
Hole counts: <count or None>

Then list EVERY legible feature prefixed with "Feature:" (organized by view if multi-view: Main View, Side/Top View, Section A-A/B-B):
- Use Origin (0,0) at bottom-left. Distinguish hole-centerline dimensions (e.g., 30 to hole center) from outer tab edges.
- List every step cutout/notch (X and Y ranges), corner fillet/arc (R), V-groove, slot (width x length), boss height, and EVERY circular hole (Dia/R and (X, Y) center).`;
        const vParts = [{ text: visionPrompt }, ...uploadedImages.map(im => ({ inlineData: { mimeType: im.mime, data: im.base64 } }))];
        const freeText = await callGeminiWithFallback(vParts, (msg) => { btn.textContent = msg; }, true);
        textBox.value = freeText.replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/i, '').trim();
        showToast('Extracted drawing into Free-Style Text! Review & click Convert Text -> JSON.');
      } catch (err) {
        textBox.value = `Error reading image: ${err.message}`;
        showToast('Image Error: ' + err.message);
      } finally {
        btn.disabled = false;
        btn.innerHTML = '1. Read Image &rarr; Free-Style Text';
      }
    });

    document.getElementById('draftProfileBtn')?.addEventListener('click', () => {
      const raw = document.getElementById('jsonConvInput')?.value || '';
      const res = ParserModule.draftProfileFromText(raw);
      const statusEl = document.getElementById('draftStatusMsg');
      const wrapEl = document.getElementById('draftPreviewWrap');
      const tbodyEl = document.getElementById('draftPreviewTableBody');
      if (!res.ok) {
        if (statusEl) {
          statusEl.textContent = res.error;
          statusEl.className = 'text-[11px] font-medium px-2 py-1 rounded bg-rose-950/70 text-rose-300 border border-rose-700/60';
        }
        if (tbodyEl) tbodyEl.innerHTML = '';
        if (wrapEl) {
          wrapEl.classList.add('hidden');
          wrapEl.hidden = true;
        }
        showToast(res.error);
        return;
      }
      if (statusEl) {
        statusEl.textContent = res.closureMessage;
        statusEl.className = res.closed
          ? 'text-[11px] font-medium px-2 py-1 rounded bg-emerald-950/70 text-emerald-300 border border-emerald-700/60'
          : 'text-[11px] font-medium px-2 py-1 rounded bg-amber-950/70 text-amber-300 border border-amber-700/60';
      }
      if (tbodyEl && wrapEl) {
        tbodyEl.innerHTML = res.segments.map(s => `
          <tr>
            <td class="px-2 py-1 text-slate-400">${s.segment}</td>
            <td class="px-2 py-1">${s.x.toFixed(2)}</td>
            <td class="px-2 py-1">${s.y.toFixed(2)}</td>
            <td class="px-2 py-1">${s.length.toFixed(2)}</td>
            <td class="px-2 py-1 text-cyan-300">${s.angle.toFixed(2)}&deg;</td>
          </tr>`).join('');
        wrapEl.hidden = false;
        wrapEl.classList.remove('hidden');
      }
      designInput.value = JSON.stringify(res.profile, null, 2);
      showToast('Drafted absolute PROFILE points into Design Data Input. Review and click Generate.');
    });

    document.getElementById('convertToJsonBtn').addEventListener('click', () => {
      const textVal = document.getElementById('jsonConvInput').value.trim();
      if (!textVal) {
        showToast('Enter free-style text or read an image first');
        return;
      }
      const parsed = parseDesignData(textVal);
      if (parsed.ok) {
        lastExtractedObj = parsed.data;
        renderExtractedOutput();
        showToast('Converted Free-Style Text to JSON!');
      } else {
        lastExtractedObj = { error: parsed.error };
        renderExtractedOutput();
      }
    });

    document.getElementById('copyJsonBtn').addEventListener('click', () => {
      const txt = document.getElementById('jsonConvOutput').textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(err => console.warn('Clipboard action failed:', err));
      }
      showToast('JSON copied to clipboard');
    });

    document.getElementById('useJsonBtn').addEventListener('click', () => {
      const txt = document.getElementById('jsonConvOutput').textContent;
      if (!txt || txt.trim() === '{}') {
        showToast('Convert an image or text to JSON first');
        return;
      }
      designInput.value = txt;
      refreshAll();
      pushHistory(state.parsed ? state.parsed.partNumber : 'JSON Spec');
      document.querySelector('[data-tab="script"]').click();
      document.getElementById('vbaScriptSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('Loaded JSON & generated VBA Macro');
    });

    // =========================================================================
    // SCRIPT VERSION HISTORY
    // =========================================================================
    const scriptHistory = [];
    const historySelect = document.getElementById('historySelect');
    function pushHistory(label) {
      if (!state.vbaCode) return;
      const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      scriptHistory.unshift({ label: `${label} (${t})`, code: state.vbaCode });
      if (scriptHistory.length > 8) scriptHistory.pop();
      historySelect.innerHTML = `<option value="">History (${scriptHistory.length})</option>` +
        scriptHistory.map((h, i) => `<option value="${i}">${h.label}</option>`).join('');
    }
    historySelect.addEventListener('change', () => {
      const idx = historySelect.value;
      if (idx === '') return;
      state.vbaCode = scriptHistory[Number(idx)].code;
      vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
      vbaEditTextarea.value = state.vbaCode;
      showToast(`Restored ${scriptHistory[Number(idx)].label}`);
    });

    // =========================================================================
    // PERSONAL SAVED LIBRARY
    // =========================================================================
    const savedLibSelect = document.getElementById('savedLibSelect');
    function getLib() {
      try { return JSON.parse(localStorage.getItem('sw_macroforge_lib') || '{}'); } catch (e) { return {}; }
    }
    function renderLibDropdown() {
      const lib = getLib();
      const keys = Object.keys(lib);
      savedLibSelect.innerHTML = '<option value="">-- Load Saved (' + keys.length + ') --</option>' +
        keys.map(k => `<option value="${k.replace(/"/g, '&quot;')}">${k}</option>`).join('');
    }
    document.getElementById('saveToLibBtn').addEventListener('click', () => {
      const name = (state.parsed && state.parsed.partNumber) ? state.parsed.partNumber : 'Spec_' + Date.now();
      const lib = getLib();
      lib[name] = { specText: designInput.value, vbaCode: state.vbaCode };
      try { localStorage.setItem('sw_macroforge_lib', JSON.stringify(lib)); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      renderLibDropdown();
      showToast(`Saved "${name}" (Spec + VBA) to library`);
    });
    savedLibSelect.addEventListener('change', () => {
      const k = savedLibSelect.value;
      if (!k) return;
      const lib = getLib();
      const entry = lib[k];
      if (entry) {
        if (typeof entry === 'string') {
          designInput.value = entry;
          refreshAll();
        } else {
          designInput.value = entry.specText || '';
          refreshAll();
          if (entry.vbaCode) {
            state.vbaCode = entry.vbaCode;
            vbaOutputPre.innerHTML = highlightVBA(state.vbaCode);
      if (typeof runVbaLinter === 'function') runVbaLinter();
            vbaEditTextarea.value = state.vbaCode;
            runVbaLinter();
          }
        }
        showToast(`Loaded "${k}"`);
      }
    });
    document.getElementById('deleteLibBtn').addEventListener('click', () => {
      const k = savedLibSelect.value;
      if (!k) return;
      const lib = getLib();
      delete lib[k];
      try { localStorage.setItem('sw_macroforge_lib', JSON.stringify(lib)); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      renderLibDropdown();
      showToast(`Deleted "${k}"`);
    });

    // =========================================================================
    // POINT-AND-CLICK QUICK FEATURE BUILDER
    // =========================================================================
    document.getElementById('toggleFeatureBuilderBtn').addEventListener('click', () => {
      document.getElementById('featureBuilderDrawer').classList.toggle('hidden');
    });
    document.getElementById('applyFeatureBuilderBtn').addEventListener('click', () => {
      const type = document.getElementById('fbType').value;
      const v1 = Number(document.getElementById('fbVal1').value) || 0;
      const v2 = Number(document.getElementById('fbVal2').value) || 0;
      const v3 = Number(document.getElementById('fbVal3').value) || 0;
      const v4 = Number(document.getElementById('fbVal4').value) || 0;

      let obj = {};
      try { obj = JSON.parse(designInput.value); } catch (e) {
        const p = parseDesignData(designInput.value);
        obj = p.ok ? p.data : { shape: 'RECTANGULAR', width: 150, height: 200, thk: 25 };
      }

      if (type === 'counterbore') {
        obj.holeQty = 4; obj.cbDia = v1; obj.holeDia = v2; obj.cbDepth = v3; obj.holeInset = v4;
      } else if (type === 'boltcircle') {
        if (!Array.isArray(obj.holes)) obj.holes = [];
        obj.holes.push({ tag: String.fromCharCode(65 + obj.holes.length), qty: v1 || 8, pcd: v2 || 100, dia: v3 || 10, start: 0, step: 360 / (v1 || 8) });
      } else if (type === 'fillet') {
        obj.fillet = v1;
      } else if (type === 'chamfer') {
        obj.chamfer = v1;
      } else if (type === 'shell') {
        obj.shell = v1;
      }

      designInput.value = JSON.stringify(obj, null, 2);
      refreshAll();
      pushHistory('Added ' + type);
      showToast(`Added ${type} to spec & updated VBA`);
    });

    document.getElementById('macroTypeSelect').addEventListener('change', () => {
      refreshAll();
      pushHistory(document.getElementById('macroTypeSelect').value);
    });
    renderLibDropdown();

    // =========================================================================
    // THEME SWITCHER
    // =========================================================================
    const themeSelect = document.getElementById('themeSelect');
    function applyTheme(t) {
      document.body.setAttribute('data-theme', t);
      themeSelect.value = t;
      try { localStorage.setItem('sw_macroforge_theme', t); } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }
      if (typeof applyThreeTheme === 'function') applyThreeTheme(t);
    }
    themeSelect.addEventListener('change', () => applyTheme(themeSelect.value));
    try {
      const savedTheme = localStorage.getItem('sw_macroforge_theme');
      if (savedTheme) applyTheme(savedTheme);
    } catch (e) { console.warn('Handled non-fatal error:', e.message || e); }

    // =========================================================================
    // ENGINEERING SANITY & COMPANY STANDARD CHECKS
    // =========================================================================
    function runEngineeringSanityChecks(spec) {
      const warnings = [];
      if (spec._rawMissing && spec._rawMissing.length > 0) {
        warnings.push(`Missing Dimension(s): ${spec._rawMissing.join(', ')} not in drawing — using preview defaults. Update before running in SolidWorks.`);
      }
      if (state.mode === 'offline' && spec.notes && spec.notes.some(n => /groove|notch|slot|chamfer|taper|angle/i.test(n))) {
        warnings.push('Custom Profile Notes Detected: Switch to AI Mode (top-right) to auto-sketch V-grooves, notches, or angled cuts in VBA.');
      }
      if (!spec.partNumber || spec.partNumber === 'SW-PART-001') warnings.push('Company Standard: PartNumber is missing or default.');
      if (!spec.material) warnings.push('Company Standard: Material is not specified.');
      if (spec.shape === 'CIRCULAR') {
        if (spec.bore >= spec.od) warnings.push(`Geometry Error: Bore (${spec.bore} mm) must be smaller than OD (${spec.od} mm).`);
        if (spec.pockets) {
          if (spec.pockets.depth >= spec.thk) warnings.push(`Machining Risk: Pocket depth (${spec.pockets.depth} mm) >= thickness (${spec.thk} mm).`);
          if (spec.pockets.rib < 2) warnings.push(`Machining Risk: Pocket rib width (${spec.pockets.rib} mm) is below 2 mm.`);
        }
        (spec.holes || []).forEach(h => {
          if (h.pcd + h.dia >= spec.od) warnings.push(`Geometry Risk: Hole Group ${h.tag} (PCD ${h.pcd} + Ø${h.dia}) approaches/exceeds OD (${spec.od} mm).`);
        });
      } else {
        if (spec.cbDepth >= spec.thk && spec.cbDepth > 0) warnings.push(`Geometry Error: Counterbore depth (${spec.cbDepth} mm) >= thickness (${spec.thk} mm).`);
        if (spec.holeQty > 0 && (spec.holeInset * 2 >= spec.width || spec.holeInset * 2 >= spec.height)) {
          warnings.push(`Geometry Error: Edge inset (${spec.holeInset} mm) is too large for plate (${spec.width} × ${spec.height} mm).`);
        }
      }
      return { warnings };
    }

    function updateStatusPill() {
      const pill = document.getElementById('liveStatusPill');
      const dot = document.getElementById('liveStatusDot');
      const txt = document.getElementById('liveStatusText');
      if (!pill || !dot || !txt) return;
      if (state.mode === 'ai' && state.apiKey) {
        pill.className = 'inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-cyan-400';
        txt.textContent = 'AI Connected';
      } else if (state.mode === 'ai') {
        pill.className = 'inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-amber-400';
        txt.textContent = 'AI Needs Key';
      } else {
        pill.className = 'inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
        dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400';
        txt.textContent = 'Offline Ready';
      }
    }

    document.querySelectorAll('.collapse-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.getAttribute('data-collapse'));
        const isHidden = target.classList.toggle('hidden');
        btn.textContent = isHidden ? 'Expand' : 'Collapse';
      });
    });

    document.getElementById('exportJsonSpecBtn').addEventListener('click', () => {
      const pn = state.parsed ? state.parsed.partNumber : 'SW_Design_Spec';
      const content = state.parsed ? JSON.stringify(state.parsed, null, 2) : designInput.value;
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${pn}_Spec.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported ${pn}_Spec.json`);
    });

    document.getElementById('printSpecBtn').addEventListener('click', () => {
      if (typeof threeRenderer !== 'undefined' && threeRenderer && typeof threeCamera !== 'undefined' && threeCamera) {
        const wrap = document.getElementById('threePreviewWrap');
        const pw = Math.min((wrap && wrap.clientWidth) || 640, 640);
        const ph = 320;
        threeCamera.aspect = pw / ph;
        threeCamera.updateProjectionMatrix();
        threeRenderer.setSize(pw, ph);
        if (typeof threeDist !== 'undefined') threeDist = 1.25;
        if (typeof updateThreeCam === 'function') updateThreeCam();
        if (typeof renderThreeScene === 'function') renderThreeScene();
      }
      setTimeout(() => {
        window.print();
        if (typeof threeRenderer !== 'undefined' && threeRenderer && typeof threeCamera !== 'undefined' && threeCamera) {
          const wrap = document.getElementById('threePreviewWrap');
          if (wrap && wrap.clientWidth) {
            threeCamera.aspect = wrap.clientWidth / (wrap.clientHeight || 360);
            threeCamera.updateProjectionMatrix();
            threeRenderer.setSize(wrap.clientWidth, wrap.clientHeight || 360);
            if (typeof renderThreeScene === 'function') renderThreeScene();
          }
        }
      }, 60);
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        document.getElementById('generateBtn').click();
      } else if (e.key === 'Escape') {
        settingsModal.classList.add('hidden'); settingsModal.classList.remove('flex');
        howToRunModal.classList.add('hidden'); howToRunModal.classList.remove('flex');
      }
    });

    // 3D Isometric / 2D Top View Toggle
    document.getElementById('previewIsoBtn').addEventListener('click', () => {
      previewMode = 'iso';
      document.getElementById('previewIsoBtn').className = 'px-2 py-0.5 text-[10px] font-medium rounded bg-blue-600 text-white';
      document.getElementById('preview2dBtn').className = 'px-2 py-0.5 text-[10px] font-medium rounded text-slate-300 hover:text-white';
      if (state.parsed) renderParamsAndSchematic(state.parsed);
    });
    document.getElementById('preview2dBtn').addEventListener('click', () => {
      previewMode = '2d';
      document.getElementById('preview2dBtn').className = 'px-2 py-0.5 text-[10px] font-medium rounded bg-blue-600 text-white';
      document.getElementById('previewIsoBtn').className = 'px-2 py-0.5 text-[10px] font-medium rounded text-slate-300 hover:text-white';
      if (state.parsed) renderParamsAndSchematic(state.parsed);
    });
    document.getElementById('toggleAnglesBtn')?.addEventListener('click', () => {
      showEdgeAngles = !showEdgeAngles;
      const btn = document.getElementById('toggleAnglesBtn');
      if (btn) {
        btn.className = showEdgeAngles
          ? 'px-2 py-0.5 text-[10px] font-medium rounded bg-blue-600/25 text-blue-300 border border-blue-500/30'
          : 'px-2 py-0.5 text-[10px] font-medium rounded bg-slate-800 text-slate-300 border border-slate-700 hover:text-white';
      }
      if (state.parsed) renderParamsAndSchematic(state.parsed);
    });

    let previewZoom = 1.0;
    function applyPreviewZoom() {
      const half = 400 / previewZoom;
      document.getElementById('schematicSvg').setAttribute('viewBox', `${-half} ${-half} ${half * 2} ${half * 2}`);
      if (previewMode === 'iso') renderThreeScene();
    }
    document.getElementById('zoomInBtn').addEventListener('click', () => {
      previewZoom = Math.min(3.0, previewZoom * 1.25);
      applyPreviewZoom();
    });
    document.getElementById('zoomOutBtn').addEventListener('click', () => {
      previewZoom = Math.max(0.4, previewZoom / 1.25);
      applyPreviewZoom();
    });
    document.getElementById('zoomResetBtn').addEventListener('click', () => {
      previewZoom = 1.0;
      orbitTheta = 0.75;
      orbitPhi = 0.95;
      isoYaw = 45;
      isoPitch = 35;
      applyPreviewZoom();
      if (state.parsed) renderParamsAndSchematic(state.parsed);
    });
    document.getElementById('schematicSvg').addEventListener('wheel', (e) => {
      e.preventDefault();
      previewZoom = e.deltaY < 0 ? Math.min(3.0, previewZoom * 1.12) : Math.max(0.4, previewZoom / 1.12);
      applyPreviewZoom();
    }, { passive: false });

    let isDragging3D = false, lastDragX = 0, lastDragY = 0;
    const svgEl = document.getElementById('schematicSvg');
    svgEl.addEventListener('mousedown', (e) => {
      if (previewMode !== 'iso') return;
      isDragging3D = true; lastDragX = e.clientX; lastDragY = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (!isDragging3D || previewMode !== 'iso') return;
      isoYaw += (e.clientX - lastDragX) * 0.6;
      isoPitch = Math.max(10, Math.min(85, isoPitch + (e.clientY - lastDragY) * 0.4));
      lastDragX = e.clientX; lastDragY = e.clientY;
      if (state.parsed) renderParamsAndSchematic(state.parsed);
    });
    window.addEventListener('mouseup', () => { isDragging3D = false; });
    svgEl.addEventListener('touchstart', (e) => {
      if (previewMode !== 'iso' || !e.touches[0]) return;
      isDragging3D = true; lastDragX = e.touches[0].clientX; lastDragY = e.touches[0].clientY;
    }, { passive: true });
    svgEl.addEventListener('touchmove', (e) => {
      if (!isDragging3D || previewMode !== 'iso' || !e.touches[0]) return;
      isoYaw += (e.touches[0].clientX - lastDragX) * 0.6;
      isoPitch = Math.max(10, Math.min(85, isoPitch + (e.touches[0].clientY - lastDragY) * 0.4));
      lastDragX = e.touches[0].clientX; lastDragY = e.touches[0].clientY;
      if (state.parsed) renderParamsAndSchematic(state.parsed);
    }, { passive: true });
    window.addEventListener('touchend', () => { isDragging3D = false; });

    const threeWrapEl = document.getElementById('threePreviewWrap');
    let isOrbiting = false, orbX = 0, orbY = 0;
    threeWrapEl.addEventListener('mousedown', (e) => { isOrbiting = true; orbX = e.clientX; orbY = e.clientY; });
    window.addEventListener('mousemove', (e) => {
      if (!isOrbiting) return;
      orbitTheta -= (e.clientX - orbX) * 0.01;
      orbitPhi = Math.max(0.15, Math.min(Math.PI - 0.15, orbitPhi - (e.clientY - orbY) * 0.01));
      orbX = e.clientX; orbY = e.clientY;
      renderThreeScene();
    });
    window.addEventListener('mouseup', () => { isOrbiting = false; });
    threeWrapEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      previewZoom = e.deltaY < 0 ? Math.min(3.5, previewZoom * 1.12) : Math.max(0.4, previewZoom / 1.12);
      renderThreeScene();
    }, { passive: false });
    threeWrapEl.addEventListener('touchstart', (e) => {
      if (!e.touches[0]) return;
      isOrbiting = true; orbX = e.touches[0].clientX; orbY = e.touches[0].clientY;
    }, { passive: true });
    threeWrapEl.addEventListener('touchmove', (e) => {
      if (!isOrbiting || !e.touches[0]) return;
      orbitTheta -= (e.touches[0].clientX - orbX) * 0.01;
      orbitPhi = Math.max(0.15, Math.min(Math.PI - 0.15, orbitPhi - (e.touches[0].clientY - orbY) * 0.01));
      orbX = e.touches[0].clientX; orbY = e.touches[0].clientY;
      renderThreeScene();
    }, { passive: true });
    window.addEventListener('touchend', () => { isOrbiting = false; });

    // How to Run in SolidWorks Modal
    const howToRunModal = document.getElementById('howToRunModal');
    document.getElementById('howToRunBtn').addEventListener('click', () => {
      howToRunModal.classList.remove('hidden');
      howToRunModal.classList.add('flex');
    });
    const closeHowTo = () => { howToRunModal.classList.add('hidden'); howToRunModal.classList.remove('flex'); };
    document.getElementById('closeHowToBtn').addEventListener('click', closeHowTo);
    document.getElementById('okHowToBtn').addEventListener('click', closeHowTo);

    // Initialize
    try {
      designInput.value = state.rawInput;
      if (state.apiKey) document.getElementById('apiKeyStatusText').textContent = 'Key Set';
      updateStatusPill();
      refreshAll();
    } catch (err) {
      console.error('Startup error:', err);
      const pre = document.getElementById('vbaOutputPre');
      const lbl = document.getElementById('auditSummaryLabel');
      if (pre) pre.textContent = 'Startup error: ' + (err && err.message ? err.message : String(err));
      if (lbl) lbl.textContent = 'Startup error';
    }

// Header Tests Modal
    const testsModal = document.getElementById('testsModal');
    function renderModalTests() {
      const results = SelfTestModule.runAll();
      const box = document.getElementById('modalTestResults');
      const passedCount = results.filter(r => r.passed).length;
      box.innerHTML = `<div class="font-semibold text-white pb-1 border-b border-slate-800">${passedCount}/${results.length} Tests Passed</div>` +
        results.map(r => `<div class="${r.passed ? 'text-emerald-300' : 'text-rose-300'}">${r.passed ? 'PASS' : 'FAIL'}: ${r.name}</div>`).join('');
    }
    const openTestsBtn = document.getElementById('openTestsBtn');
    if (openTestsBtn && testsModal) {
      openTestsBtn.addEventListener('click', () => {
        renderModalTests();
        testsModal.classList.remove('hidden');
        testsModal.classList.add('flex');
      });
      document.getElementById('closeTestsModalBtn').addEventListener('click', () => {
        testsModal.classList.add('hidden');
        testsModal.classList.remove('flex');
      });
      document.getElementById('rerunModalTestsBtn').addEventListener('click', renderModalTests);
    }


    // --- VERIFY LOOP: REPORT.JSON IMPORTER ---
    function escapeHtmlReport(s) {
      return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function renderImportedReport(obj) {
      const errEl = document.getElementById('reportErrorMsg');
      const wrapEl = document.getElementById('reportResultWrap');
      const bannerEl = document.getElementById('reportVerdictBanner');
      const metaEl = document.getElementById('reportMetaGrid');
      const tbodyEl = document.getElementById('reportChecksTableBody');
      const nbWrap = document.getElementById('reportNotBuiltWrap');
      const nbList = document.getElementById('reportNotBuiltList');
      if (!wrapEl || !bannerEl || !tbodyEl) return;

      if (!obj || typeof obj !== 'object' || !Array.isArray(obj.checks)) {
        if (errEl) {
          errEl.textContent = 'Invalid report.json: expected an object with a "checks" array.';
          errEl.classList.remove('hidden');
        }
        wrapEl.classList.add('hidden');
        return;
      }
      if (errEl) errEl.classList.add('hidden');

      const order = { 'FAIL': 0, 'WARN': 1, 'NOT CHECKED': 2, 'PASS': 3 };
      const sortedChecks = [...obj.checks].sort((a, b) => (order[String(a.status || '').toUpperCase()] ?? 4) - (order[String(b.status || '').toUpperCase()] ?? 4));
      const notBuilt = Array.isArray(obj.notBuilt) ? obj.notBuilt : [];

      let verdict = String(obj.verdict || '').toUpperCase();
      if (!['PASS', 'FAIL', 'WARN', 'NOT CHECKED'].includes(verdict)) {
        if (sortedChecks.some(c => String(c.status).toUpperCase() === 'FAIL')) verdict = 'FAIL';
        else if (sortedChecks.some(c => String(c.status).toUpperCase() === 'WARN') || notBuilt.length > 0 || obj.materialAssigned === false) verdict = 'WARN';
        else if (sortedChecks.some(c => String(c.status).toUpperCase() === 'NOT CHECKED')) verdict = 'NOT CHECKED';
        else verdict = 'PASS';
      }

      const vStyles = {
        'PASS': 'px-3 py-1.5 rounded-lg text-xs font-bold border bg-emerald-950/70 text-emerald-300 border-emerald-700/60',
        'FAIL': 'px-3 py-1.5 rounded-lg text-xs font-bold border bg-rose-950/70 text-rose-300 border-rose-700/60',
        'WARN': 'px-3 py-1.5 rounded-lg text-xs font-bold border bg-amber-950/70 text-amber-300 border-amber-700/60',
        'NOT CHECKED': 'px-3 py-1.5 rounded-lg text-xs font-bold border bg-slate-800 text-slate-300 border-slate-600'
      };
      bannerEl.className = vStyles[verdict] || vStyles['NOT CHECKED'];
      bannerEl.textContent = `Verdict: ${verdict}`;

      const spec = obj.spec || {};
      if (metaEl) {
        const metaPairs = [
          ['Generator', `${obj.tool || 'SW MacroForge'} v${obj.version || '?'}`],
          ['Fingerprint', obj.fingerprint || 'N/A'],
          ['SolidWorks', obj.swVersion || 'N/A'],
          ['Part / Plane', `${spec.partNumber || spec.title || 'Part'} · ${spec.plane || 'N/A'}`],
          ['Sketch State', obj.sketchState || 'NOT CHECKED'],
          ['Material Assigned', obj.materialAssigned === true ? 'Yes' : (obj.materialAssigned === false ? 'No (WARN)' : 'N/A')]
        ];
        metaEl.innerHTML = metaPairs.map(([k, v]) => `<div><span class="text-slate-500 block text-[10px] uppercase">${escapeHtmlReport(k)}</span><span class="text-slate-200 font-mono">${escapeHtmlReport(v)}</span></div>`).join('');
      }

      const stBadge = (st) => {
        const u = String(st || 'NOT CHECKED').toUpperCase();
        if (u === 'PASS') return 'text-emerald-300 font-bold';
        if (u === 'FAIL') return 'text-rose-300 font-bold';
        if (u === 'WARN') return 'text-amber-300 font-bold';
        return 'text-slate-400 font-semibold';
      };

      tbodyEl.innerHTML = sortedChecks.map(c => `
        <tr class="report-check-row" data-status="${escapeHtmlReport(String(c.status || 'NOT CHECKED').toUpperCase())}">
          <td class="px-3 py-2 text-slate-200">${escapeHtmlReport(c.id || '')}</td>
          <td class="px-3 py-2">${escapeHtmlReport(c.expected)}</td>
          <td class="px-3 py-2">${escapeHtmlReport(c.measured)}</td>
          <td class="px-3 py-2 text-slate-400">&plusmn;${escapeHtmlReport(c.tol ?? 0)}${c.unit ? ' ' + escapeHtmlReport(c.unit) : ''}</td>
          <td class="px-3 py-2 ${stBadge(c.status)}">${escapeHtmlReport(String(c.status || 'NOT CHECKED').toUpperCase())}</td>
        </tr>`).join('');

      if (nbWrap && nbList) {
        if (notBuilt.length > 0) {
          nbList.innerHTML = notBuilt.map(item => `<li>${escapeHtmlReport(item)}</li>`).join('');
          nbWrap.classList.remove('hidden');
        } else {
          nbList.innerHTML = '';
          nbWrap.classList.add('hidden');
        }
      }
      const docWrap = document.getElementById('reportDocWrap');
      const docList = document.getElementById('reportDocList');
      const docItems = Array.isArray(obj.documentedNotModelled) ? obj.documentedNotModelled : [];
      if (docWrap && docList) {
        if (docItems.length > 0) {
          docList.innerHTML = docItems.map(item => `<li>${escapeHtmlReport(item)}</li>`).join('');
          docWrap.classList.remove('hidden');
        } else {
          docList.innerHTML = '';
          docWrap.classList.add('hidden');
        }
      }
      wrapEl.classList.remove('hidden');
    }

    function loadReportFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          renderImportedReport(parsed);
          showToast('Loaded report.json into Verify view.');
        } catch (err) {
          const errEl = document.getElementById('reportErrorMsg');
          const wrapEl = document.getElementById('reportResultWrap');
          if (errEl) {
            errEl.textContent = `Could not parse report.json: ${err.message}`;
            errEl.classList.remove('hidden');
          }
          if (wrapEl) wrapEl.classList.add('hidden');
        }
      };
      reader.readAsText(file);
    }

    window.__swLoadReportJson = renderImportedReport;

    const rptDrop = document.getElementById('reportDropZone');
    const rptInput = document.getElementById('reportFileInput');
    rptDrop?.addEventListener('click', () => rptInput?.click());
    rptInput?.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) loadReportFile(e.target.files[0]);
      e.target.value = '';
    });
    rptDrop?.addEventListener('dragover', (e) => { e.preventDefault(); rptDrop.classList.add('border-cyan-400'); });
    rptDrop?.addEventListener('dragleave', () => rptDrop.classList.remove('border-cyan-400'));
    rptDrop?.addEventListener('drop', (e) => {
      e.preventDefault();
      rptDrop.classList.remove('border-cyan-400');
      if (e.dataTransfer?.files?.[0]) loadReportFile(e.dataTransfer.files[0]);
    });
    document.getElementById('clearReportBtn')?.addEventListener('click', () => {
      document.getElementById('reportResultWrap')?.classList.add('hidden');
      document.getElementById('reportErrorMsg')?.classList.add('hidden');
      const tb = document.getElementById('reportChecksTableBody');
      if (tb) tb.innerHTML = '';
    });
    document.getElementById('printReportBtn')?.addEventListener('click', () => window.print());
