/* 应用主逻辑：虚拟键盘、麦克风音高检测（Web Audio + 自实现 YIN）、分析渲染 */
(function () {
  'use strict';

  var KEY_START = 48; // C3
  var KEY_END = 72;   // C5
  var WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
  var WHITE_WIDTH = 40;
  var BLACK_WIDTH = 24;
  var RMS_THRESHOLD = 0.01;
  var YIN_THRESHOLD = 0.12;

  var currentNotes = [];   // 按加入顺序保存的 MIDI 音高
  var currentKey = null;  // 级数标记所用调性
  var currentMidi = null;  // 麦克风当前识别音（取整到半音）
  var currentFreq = null;  // 麦克风当前识别频率
  var audioCtx = null;
  var analyser = null;
  var micStream = null;
  var rafId = null;
  var frameCount = 0;

  function $(id) { return document.getElementById(id); }

  function mod12(n) { return ((n % 12) + 12) % 12; }

  function isBlackKey(midi) { return WHITE_PCS.indexOf(mod12(midi)) === -1; }

  function clearChildren(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  // ---------- 虚拟钢琴键盘 ----------
  function buildPiano() {
    var piano = $('piano');
    if (!piano) return;
    clearChildren(piano);
    var whiteCount = 0;
    var whites = [];
    var blacks = [];
    var midi;
    for (midi = KEY_START; midi <= KEY_END; midi++) {
      var note = Analysis.midiToNote(midi);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = String(midi);
      btn.className = 'key ' + (isBlackKey(midi) ? 'black' : 'white');
      btn.addEventListener('click', function (e) {
        addNote(parseInt(e.currentTarget.dataset.midi, 10));
      });
      if (isBlackKey(midi)) {
        btn.textContent = note.name;
        btn.style.left = (whiteCount * WHITE_WIDTH - BLACK_WIDTH / 2) + 'px';
        blacks.push(btn);
      } else {
        var label = document.createElement('span');
        label.className = 'key-label';
        label.textContent = note.name;
        btn.appendChild(label);
        whites.push(btn);
        whiteCount++;
      }
    }
    whites.forEach(function (k) { piano.appendChild(k); });
    blacks.forEach(function (k) { piano.appendChild(k); });
    piano.style.width = (whiteCount * WHITE_WIDTH) + 'px';
  }

  function refreshKeys() {
    var keys = document.querySelectorAll('#piano .key');
    Array.prototype.forEach.call(keys, function (k) {
      var midi = parseInt(k.dataset.midi, 10);
      k.classList.toggle('selected', currentNotes.indexOf(midi) !== -1);
    });
  }

  // ---------- 音符集合 ----------
  function addNote(midi) {
    var idx = currentNotes.indexOf(midi);
    if (idx !== -1) { currentNotes.splice(idx, 1); } else { currentNotes.push(midi); }
    refreshKeys();
    renderAnalysis();
  }

  function removeLastNote() {
    if (currentNotes.length === 0) return;
    currentNotes.pop();
    refreshKeys();
    renderAnalysis();
  }

  function clearNotes() {
    currentNotes = [];
    refreshKeys();
    renderAnalysis();
  }

  // ---------- 分析结果渲染（两种模式共用） ----------
  function renderAnalysis() {
    var setBox = $('note-set');
    var intBox = $('intervals');
    var chordBox = $('chord');
    var symBox = $('chord-symbol');
    var romanBox = $('chord-roman');
    var resBox = $('chord-resolution');
    clearChildren(setBox);
    clearChildren(intBox);
    clearChildren(chordBox);
    clearChildren(symBox);
    clearChildren(romanBox);
    clearChildren(resBox);
    if (currentNotes.length === 0) {
      setBox.textContent = '尚未加入音符：点击琴键或使用麦克风记录。';
      return;
    }
    var names = currentNotes.map(function (m) { return Analysis.midiToNote(m).name; });
    setBox.textContent = '当前音集合（按加入顺序）：' + names.join('  ');

    if (currentNotes.length >= 2) {
      var intTitle = document.createElement('div');
      intTitle.className = 'label';
      intTitle.textContent = '相邻音程：';
      intBox.appendChild(intTitle);
      for (var i = 0; i + 1 < currentNotes.length; i++) {
        var info = Analysis.intervalBetween(currentNotes[i], currentNotes[i + 1]);
        var line = document.createElement('div');
        line.textContent = names[i] + ' → ' + names[i + 1] + '：' + info.name + '（' + info.semitones + ' 个半音）';
        intBox.appendChild(line);
      }
    } else {
      intBox.textContent = '（加入 2 个以上音符后显示相邻音程）';
    }

    if (currentNotes.length >= 3) {
      var chordInfo = Analysis.chordInfo(currentNotes);
      chordBox.textContent = '和弦：' + Analysis.chordDisplayName(currentNotes);
      if (chordInfo.recognized) {
        var symbol = Analysis.chordSymbol(chordInfo.rootName, chordInfo.name);
        symBox.textContent = '和弦标记：' + symbol;
        romanBox.textContent = '级数（' + (currentKey ? currentKey.name : 'C大调') + '）：' + Analysis.romanNumeralForChord(chordInfo.rootPc, chordInfo.name, currentKey);
        var res = Analysis.seventhResolution(chordInfo.rootPc, chordInfo.name);
        if (res) {
          var targetName = Analysis.PITCH_CLASS_NAMES[res.targetRootPc];
          var targetSymbol = Analysis.chordSymbol(targetName, res.targetTypeName);
          var parts = res.moves.map(function (mv) {
            var from = Analysis.PITCH_CLASS_NAMES[mv.from];
            var to = Analysis.PITCH_CLASS_NAMES[mv.to];
            var d = (mv.to - mv.from + 12) % 12;
            var signed = d > 6 ? d - 12 : d;
            var semis = Math.abs(signed);
            if (semis === 0) return from + '→' + to + '(保持)';
            var dir = signed > 0 ? '上行' : '下行';
            return from + '→' + to + '(' + dir + Analysis.intervalNameFromSemitones(semis) + ')';
          });
          resBox.textContent = '解决：' + symbol + ' → ' + targetSymbol + '（' + res.targetTypeName + '）各音进行：' + parts.join('、') + '（按原位音列）';
        } else if (chordInfo.name.indexOf('七和弦') !== -1) {
          resBox.textContent = '解决：无传统解决（非属功能七和弦）';
        }
      } else {
        symBox.textContent = '和弦标记：—';
        romanBox.textContent = '级数：—';
      }
    } else {
      chordBox.textContent = '（加入 3 个以上音符后显示和弦性质与转位）';
    }
  }

  function renderLookupResult(el, result) {
    clearChildren(el);
    if (!result) return;
    if (result.error) {
      el.textContent = result.error;
      el.classList.add('error');
      return;
    }
    el.classList.remove('error');
    var type = Analysis.chordTypeByName(result.typeName);
    var pcs = type.pcs.map(function (pc) { return Analysis.mod12(pc + result.rootPc); });
    var noteNames = pcs.map(function (pc) { return Analysis.PITCH_CLASS_NAMES[pc]; });
    var ints = type.pcs.slice(1).map(function (pc) { return Analysis.intervalNameFromSemitones(pc); }).join('、');
    el.textContent = result.symbol + '（' + result.typeName + '）构成音：' + noteNames.join(' ') + '；根音上方音程：' + ints;
  }

  // ---------- 麦克风：自实现 YIN 音高检测 ----------
  function detectPitchYin(buffer, sampleRate) {
    var n = buffer.length;
    var minFreq = 55;
    var maxFreq = 1500;
    var minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
    var maxTau = Math.min(Math.floor(sampleRate / minFreq), Math.floor(n / 2));
    if (maxTau <= minTau) return -1;
    var diff = new Float32Array(maxTau + 1);
    var i;
    var tau;
    var limit = n - maxTau;
    for (tau = 0; tau <= maxTau; tau++) {
      var sum = 0;
      for (i = 0; i < limit; i++) {
        var d = buffer[i] - buffer[i + tau];
        sum += d * d;
      }
      diff[tau] = sum;
    }
    var cmnd = new Float32Array(maxTau + 1);
    cmnd[0] = 1;
    var running = 0;
    for (tau = 1; tau <= maxTau; tau++) {
      running += diff[tau];
      cmnd[tau] = running === 0 ? 1 : diff[tau] * tau / running;
    }
    var tauEst = -1;
    for (tau = minTau; tau <= maxTau; tau++) {
      if (cmnd[tau] < YIN_THRESHOLD) {
        while (tau + 1 <= maxTau && cmnd[tau + 1] < cmnd[tau]) tau++;
        tauEst = tau;
        break;
      }
    }
    if (tauEst === -1) return -1;
    if (tauEst > 1 && tauEst < maxTau) {
      var s0 = cmnd[tauEst - 1];
      var s1 = cmnd[tauEst];
      var s2 = cmnd[tauEst + 1];
      var denom = 2 * (2 * s1 - s2 - s0);
      if (denom !== 0) {
        var betterTau = tauEst + (s2 - s0) / denom;
        if (betterTau > 0 && betterTau < maxTau) tauEst = betterTau;
      }
    }
    return sampleRate / tauEst;
  }

  function micAvailable() {
    var secure = (typeof window.isSecureContext === 'boolean') && window.isSecureContext;
    if (!secure) {
      showMicStatus('当前页面不是安全上下文（非 localhost / 非 HTTPS），浏览器禁止访问麦克风。请通过 localhost（本机）或 HTTPS 访问后使用。', true);
      return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showMicStatus('当前浏览器不支持 getUserMedia，无法使用麦克风。', true);
      return false;
    }
    return true;
  }

  function micErrorText(err) {
    if (!err) return '未知错误';
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return '麦克风授权被拒绝，请在浏览器地址栏允许麦克风权限后重试。';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return '未找到麦克风设备，请检查麦克风是否已连接。';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return '麦克风被其他程序占用或无法读取，请关闭其他占用麦克风的程序后重试。';
    }
    return '无法访问麦克风：' + (err.message || err.name);
  }

  function showMicStatus(text, isError) {
    var el = $('mic-status');
    if (!el) return;
    el.textContent = text;
    if (isError) el.classList.add('error'); else el.classList.remove('error');
  }

  function renderPitch() {
    var el = $('mic-pitch');
    if (!el) return;
    if (currentFreq === null) {
      el.textContent = '当前音高：未检测到稳定音高（请发声或弹奏）';
      return;
    }
    var note = Analysis.midiToNote(currentMidi);
    var cents = Math.round(1200 * Math.log2(currentFreq / Analysis.midiToFrequency(currentMidi)));
    var sign = cents >= 0 ? '+' : '';
    el.textContent = '当前音高：' + note.name + '（' + currentFreq.toFixed(1) + ' Hz，偏差 ' + sign + cents + ' 音分）';
  }

  async function startMic() {
    if (!micAvailable()) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') { await audioCtx.resume(); }
      var source = audioCtx.createMediaStreamSource(micStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      showMicStatus('麦克风已启动，正在实时检测音高（对准声源，如哼唱或弹奏）。', false);
      $('mic-start-btn').disabled = true;
      $('mic-record-btn').disabled = false;
      $('mic-stop-btn').disabled = false;
      frameCount = 0;
      rafId = requestAnimationFrame(pollPitch);
    } catch (err) {
      showMicStatus(micErrorText(err), true);
    }
  }

  function pollPitch() {
    rafId = requestAnimationFrame(pollPitch);
    frameCount++;
    if (!analyser || !audioCtx) return;
    var buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);
    var sum = 0;
    for (var i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; }
    var rms = Math.sqrt(sum / buf.length);
    if (rms < RMS_THRESHOLD) {
      currentFreq = null;
      currentMidi = null;
      renderPitch();
      return;
    }
    if (frameCount % 2 === 0) {
      var freq = detectPitchYin(buf, audioCtx.sampleRate);
      if (freq > 0) {
        currentFreq = freq;
        currentMidi = Analysis.frequencyToMidi(freq);
      }
    }
    renderPitch();
  }

  function recordCurrentNote() {
    if (currentMidi === null) {
      showMicStatus('当前未识别到音高，请先发声或弹奏再点击记录。', true);
      return;
    }
    addNote(currentMidi);
    showMicStatus('已记录 ' + Analysis.midiToNote(currentMidi).name + '，当前集合共 ' + currentNotes.length + ' 个音。', false);
  }

  function stopMic() {
    if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
    if (micStream) {
      micStream.getTracks().forEach(function (t) { t.stop(); });
      micStream = null;
    }
    if (audioCtx) {
      audioCtx.close();
      audioCtx = null;
      analyser = null;
    }
    currentFreq = null;
    currentMidi = null;
    showMicStatus('麦克风已停止。', false);
    $('mic-start-btn').disabled = false;
    $('mic-record-btn').disabled = true;
    $('mic-stop-btn').disabled = true;
    renderPitch();
  }

  // ---------- 初始化 ----------
  document.addEventListener('DOMContentLoaded', function () {
    buildPiano();
    var sel = $('key-select');
    Analysis.KEYS.forEach(function (k) {
      var opt = document.createElement('option');
      opt.value = k.name;
      opt.textContent = k.name;
      sel.appendChild(opt);
    });
    currentKey = Analysis.findKey(sel.value);
    sel.addEventListener('change', function () {
      currentKey = Analysis.findKey(sel.value);
      renderAnalysis();
    });
    $('symbol-btn').addEventListener('click', function () {
      renderLookupResult($('symbol-result'), Analysis.parseSymbol($('symbol-input').value));
    });
    $('roman-btn').addEventListener('click', function () {
      renderLookupResult($('roman-result'), Analysis.parseRomanNumeral($('roman-input').value, currentKey));
    });
    $('symbol-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('symbol-btn').click(); });
    $('roman-input').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('roman-btn').click(); });
    $('clear-btn').addEventListener('click', clearNotes);
    $('mic-start-btn').addEventListener('click', startMic);
    $('mic-record-btn').addEventListener('click', recordCurrentNote);
    $('mic-stop-btn').addEventListener('click', stopMic);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        removeLastNote();
      }
    });
    var secure = (typeof window.isSecureContext === 'boolean') && window.isSecureContext;
    if (!secure) {
      showMicStatus('当前页面不是安全上下文（非 localhost / 非 HTTPS），浏览器禁止访问麦克风。请通过 localhost（本机）或 HTTPS 访问后使用。', true);
      $('mic-start-btn').disabled = true;
    }
    window.addEventListener('beforeunload', stopMic);
    renderAnalysis();
    renderPitch();
  });
})();
