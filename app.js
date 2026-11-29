/* 应用主逻辑：虚拟键盘、麦克风音高检测（Web Audio + 自实现 YIN）、分析渲染 */
(function () {
  'use strict';

  var APP_VERSION = '1.10.0';

  var KEY_START = 48; // C3
  var KEY_END = 72;   // C5
  var WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
  var WHITE_WIDTH = 40;
  var BLACK_WIDTH = 24;
  var RMS_THRESHOLD = 0.01;
  var YIN_THRESHOLD = 0.12;

  var currentNotes = [];   // 按加入顺序保存的 MIDI 音高
  var currentKey = null;  // 级数标记所用调性
  var spellPref = null;   // 黑键拼写偏好: null=自动, 'sharp'=升号, 'flat'=降号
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
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = String(midi);
      btn.className = 'key ' + (isBlackKey(midi) ? 'black' : 'white');
      btn.addEventListener('click', function (e) {
        addNote(parseInt(e.currentTarget.dataset.midi, 10));
      });
      if (isBlackKey(midi)) {
        btn.style.left = (whiteCount * WHITE_WIDTH - BLACK_WIDTH / 2) + 'px';
        blacks.push(btn);
      } else {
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
    clearChildren(setBox);
    clearChildren(intBox);
    clearChildren(chordBox);
    clearChildren(symBox);
    if (currentNotes.length === 0) {
      setBox.textContent = '尚未加入音符：点击琴键或使用麦克风记录。';
      return;
    }
    var chordInfo = currentNotes.length >= 3 ? Analysis.chordInfo(currentNotes, spellPref) : null;
    var names = currentNotes.map(function (m, i) {
      if (chordInfo && chordInfo.recognized && chordInfo.notes[i]) return chordInfo.notes[i].name;
      return Analysis.noteName(m, spellPref).name;
    });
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
      chordBox.textContent = '和弦：' + Analysis.chordDisplayName(currentNotes, spellPref);
      if (chordInfo.recognized) {
        var symbol = Analysis.chordSymbol(chordInfo.rootName, chordInfo.name);
        symBox.textContent = '和弦标记：' + symbol + '（' + chordInfo.name + '，' + Analysis.chordSymbolExplanation(chordInfo.name) + '）';
      } else {
        symBox.textContent = '和弦标记：—';
      }
    } else {
      chordBox.textContent = '（加入 3 个以上音符后显示和弦性质与转位）';
    }
  }

  function renderLookupResult(el, result) {
    clearChildren(el);
    var staffBox = $('lookup-staff');
    var pianoWrap = $('lookup-piano-wrap');
    var pianoBox = $('lookup-piano');
    clearChildren(staffBox);
    clearChildren(pianoBox);
    staffBox.classList.add('hidden');
    pianoWrap.classList.add('hidden');
    if (!result) return;
    if (result.error) {
      el.textContent = result.error;
      el.classList.add('error');
      return;
    }
    el.classList.remove('error');
    var type = Analysis.chordTypeByName(result.typeName);
    var noteNames = Analysis.spellChordToneNames(result.rootPc, result.typeName, result.rootHint);
    if (!noteNames.length) {
      noteNames = type.pcs.map(function (pc) { return Analysis.PITCH_CLASS_NAMES[Analysis.mod12(pc + result.rootPc)]; });
    }
    var ints = type.pcs.slice(1).map(function (pc) { return Analysis.intervalNameFromSemitones(pc); }).join('、');
    el.textContent = result.symbol + '（' + result.typeName + '）构成音：' + noteNames.join(' ') + '；根音上方音程：' + ints + '；记号含义：' + Analysis.chordSymbolExplanation(result.typeName);
    renderLookupStaff(staffBox, result);
    renderLookupPiano(pianoBox, result);
    staffBox.classList.remove('hidden');
    pianoWrap.classList.remove('hidden');
  }

  var STAFF_WHITE_IDX = { 0: 0, 1: 0, 2: 1, 3: 1, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5, 11: 6 };
  var STAFF_LETTER_IDX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

  function staffPosByLetter(letter, oct) {
    return oct * 7 + STAFF_LETTER_IDX[letter] - (4 * 7 + 2);
  }

  function staffOctave(midi, letter, accSemis) {
    return (midi - Analysis.LETTER_NATURAL[letter] - accSemis) / 12 - 1;
  }

  function renderLookupStaff(box, result) {
    var type = Analysis.chordTypeByName(result.typeName);
    if (!type) return;
    var spelling = Analysis.spellChordSpelling(result.rootPc, result.typeName, result.rootHint);
    var rootMidi = 60 + Analysis.LETTER_NATURAL[spelling.rootLetter] + spelling.rootAcc;
    var midis = type.pcs.map(function (pc) { return rootMidi + pc; });
    var NS = 'http://www.w3.org/2000/svg';
    var W = 230, STEP = 7, TOP = 2, BOTTOM = 58, X = 120;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 -18 ' + W + ' 96');
    svg.setAttribute('class', 'staff-svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', result.symbol + ' 五线谱');
    for (var i = 0; i < 5; i++) {
      var line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', '24');
      line.setAttribute('x2', String(W - 12));
      line.setAttribute('y1', String(TOP + i * 2 * STEP));
      line.setAttribute('y2', String(TOP + i * 2 * STEP));
      line.setAttribute('stroke', '#1f2430');
      line.setAttribute('stroke-width', '1');
      svg.appendChild(line);
    }
    var clef = document.createElementNS(NS, 'text');
    clef.setAttribute('x', '28');
    clef.setAttribute('y', '46');
    clef.setAttribute('font-size', '30');
    clef.setAttribute('font-family', 'serif');
    clef.textContent = '𝄞';
    svg.appendChild(clef);
    midis.forEach(function (m, idx) {
      var tone = spelling && spelling.tones[idx] ? spelling.tones[idx] : null;
      var letter = tone ? tone.letter : Analysis.PITCH_CLASS_NAMES[Analysis.mod12(m)].charAt(0);
      var oct = tone ? staffOctave(m, letter, tone.acc) : Math.floor(m / 12) - 1;
      var pos = staffPosByLetter(letter, oct);
      var y = BOTTOM - pos * STEP;
      var p;
      if (pos > 8) { for (p = 10; p <= pos; p += 2) drawLedger(p); }
      else if (pos < 0) { for (p = -2; p >= pos; p -= 2) drawLedger(p); }
      function drawLedger(lp) {
        var ly = BOTTOM - lp * STEP;
        var l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', String(X - 12));
        l.setAttribute('x2', String(X + 12));
        l.setAttribute('y1', String(ly));
        l.setAttribute('y2', String(ly));
        l.setAttribute('stroke', '#1f2430');
        l.setAttribute('stroke-width', '1');
        svg.appendChild(l);
      }
      var accText = tone ? Analysis.accidentalString(tone.acc) : '';
      if (accText) {
        var at = document.createElementNS(NS, 'text');
        at.setAttribute('x', String(X - 20));
        at.setAttribute('y', String(y + 4));
        at.setAttribute('font-size', '13');
        at.textContent = accText;
        svg.appendChild(at);
      }
      var head = document.createElementNS(NS, 'ellipse');
      head.setAttribute('cx', String(X));
      head.setAttribute('cy', String(y));
      head.setAttribute('rx', '8');
      head.setAttribute('ry', '5.5');
      head.setAttribute('fill', '#1f2430');
      svg.appendChild(head);
    });
    box.appendChild(svg);
  }

  function renderPianoHighlights(box, chordMidis, rootMidi) {
    var whiteCount = 0;
    for (var midi = 60; midi <= 83; midi++) {
      var inChord = chordMidis.indexOf(midi) !== -1;
      var isRoot = midi === rootMidi;
      var key = document.createElement('div');
      key.className = 'key ' + (isBlackKey(midi) ? 'black' : 'white') + (isRoot ? ' root' : (inChord ? ' selected' : ''));
      if (isBlackKey(midi)) {
        key.style.left = (whiteCount * WHITE_WIDTH - BLACK_WIDTH / 2) + 'px';
      } else {
        whiteCount++;
      }
      box.appendChild(key);
    }
    box.style.width = (whiteCount * WHITE_WIDTH) + 'px';
  }

  function renderLookupPiano(box, result) {
    var type = Analysis.chordTypeByName(result.typeName);
    if (!type) return;
    var rootMidi = 60 + result.rootPc;
    var chordMidis = type.pcs.map(function (pc) { return rootMidi + pc; });
    renderPianoHighlights(box, chordMidis, rootMidi);
  }

  // ---------- 音阶查询 ----------
  var scaleRootPc = 0;
  var scaleRootPref = 'natural';
  var scaleTypeName = '自然大调';
  var SCALE_ROOT_LABELS = [
    { label: 'C', pc: 0, pref: 'natural' },
    { label: 'C♯', pc: 1, pref: 'sharp' },
    { label: 'D♭', pc: 1, pref: 'flat' },
    { label: 'D', pc: 2, pref: 'natural' },
    { label: 'D♯', pc: 3, pref: 'sharp' },
    { label: 'E♭', pc: 3, pref: 'flat' },
    { label: 'E', pc: 4, pref: 'natural' },
    { label: 'F', pc: 5, pref: 'natural' },
    { label: 'F♯', pc: 6, pref: 'sharp' },
    { label: 'G♭', pc: 6, pref: 'flat' },
    { label: 'G', pc: 7, pref: 'natural' },
    { label: 'G♯', pc: 8, pref: 'sharp' },
    { label: 'A♭', pc: 8, pref: 'flat' },
    { label: 'A', pc: 9, pref: 'natural' },
    { label: 'A♯', pc: 10, pref: 'sharp' },
    { label: 'B♭', pc: 10, pref: 'flat' },
    { label: 'B', pc: 11, pref: 'natural' },
    { label: 'C♭', pc: 11, pref: 'flat' }
  ];

  function validScaleRoots(typeName) {
    var out = [];
    SCALE_ROOT_LABELS.forEach(function (item) {
      if (Analysis.scaleKeySignature(item.pc, typeName, item.pref) !== null) out.push(item);
    });
    return out;
  }

  function rebuildScaleRoots() {
    var rootSel = $('scale-root-select');
    var valid = validScaleRoots(scaleTypeName);
    if (!valid.length) { clearChildren(rootSel); return; }
    var keep = null;
    var cur = valid.filter(function (v) { return v.pc === scaleRootPc && v.pref === scaleRootPref; });
    if (cur.length) keep = cur[0].label;
    else {
      var samePc = valid.filter(function (v) { return v.pc === scaleRootPc; });
      keep = samePc.length ? samePc[0].label : valid[0].label;
    }
    clearChildren(rootSel);
    var selectedIdx = 0;
    valid.forEach(function (item, idx) {
      var opt = document.createElement('option');
      opt.value = String(item.pc);
      opt.setAttribute('data-pref', item.pref);
      opt.textContent = item.label;
      if (item.label === keep) selectedIdx = idx;
      rootSel.appendChild(opt);
    });
    rootSel.selectedIndex = selectedIdx;
    var o = rootSel.options[selectedIdx];
    scaleRootPc = parseInt(o.value, 10);
    scaleRootPref = o.getAttribute('data-pref') || 'natural';
  }

  function buildScaleSelects() {
    rebuildScaleRoots();
    var typeSel = $('scale-type-select');
    var groups = {};
    Analysis.SCALES.forEach(function (scale) {
      var g = groups[scale.group];
      if (!g) {
        g = document.createElement('optgroup');
        g.label = scale.group;
        typeSel.appendChild(g);
        groups[scale.group] = g;
      }
      var opt = document.createElement('option');
      opt.value = scale.name;
      opt.textContent = scale.name;
      g.appendChild(opt);
    });
  }

  function renderScaleStaff(box, rootPc, scale, pref) {
    var spelled = Analysis.spellScaleNames(rootPc, scale.name, pref);
    if (!spelled) return;
    var desc = Analysis.scaleDescending(rootPc, scale.name, pref);
    var keySig = Analysis.scaleKeySignature(rootPc, scale.name, pref);
    var rootLetter = spelled.rootName.charAt(0);
    var rootAccStr = spelled.rootName.length > 1 ? spelled.rootName.slice(1) : '';
    var rootAccSemis = rootAccStr.charAt(0) === '♯' ? rootAccStr.length : (rootAccStr.charAt(0) === '♭' ? -rootAccStr.length : 0);
    var rootMidi = 60 + Analysis.LETTER_NATURAL[rootLetter] + rootAccSemis;
    var allMidis = scale.intervals.map(function (iv) { return rootMidi + iv; }).concat(desc.midis);
    var allNames = spelled.names.concat(desc.names);
    var NS = 'http://www.w3.org/2000/svg';
    var W = 380, STEP = 8, TOP = 2, BOTTOM = 66;
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 -36 ' + W + ' 132');
    svg.setAttribute('class', 'staff-svg staff-svg-lg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', spelled.rootName + ' ' + scale.name + ' 上行下行五线谱');
    for (var i = 0; i < 5; i++) {
      var line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', '36');
      line.setAttribute('x2', String(W - 16));
      line.setAttribute('y1', String(TOP + i * 2 * STEP));
      line.setAttribute('y2', String(TOP + i * 2 * STEP));
      line.setAttribute('stroke', '#1f2430');
      line.setAttribute('stroke-width', '1.2');
      svg.appendChild(line);
    }
    // 高音谱号：螺旋中心约在基线以上 0.2025×字号处，令其落在 G 线(y=50)
    var clefSize = 118;
    var clef = document.createElementNS(NS, 'text');
    clef.setAttribute('x', '34');
    clef.setAttribute('y', String(Math.round(50 + 0.2025 * clefSize)));
    clef.setAttribute('font-size', String(clefSize));
    clef.setAttribute('font-family', 'serif');
    clef.textContent = '𝄞';
    svg.appendChild(clef);
    var KEY_SIG_SHARP_POS = { 5: 8, 0: 5, 7: 9, 2: 6, 9: 3, 4: 7, 11: 4 };
    var KEY_SIG_FLAT_POS = { 11: 4, 4: 7, 9: 3, 2: 6, 7: 2, 0: 5, 5: 1 };
    var sigX = 76;
    var sigCount = keySig ? keySig.pcs.length : 0;
    if (keySig && sigCount) {
      var posMap = keySig.kind === 'sharp' ? KEY_SIG_SHARP_POS : KEY_SIG_FLAT_POS;
      keySig.pcs.forEach(function (pc, k) {
        var st = document.createElementNS(NS, 'text');
        st.setAttribute('x', String(sigX + k * 9));
        st.setAttribute('y', String(BOTTOM - posMap[pc] * STEP + 5));
        st.setAttribute('font-size', '16');
        st.setAttribute('font-family', 'serif');
        st.textContent = keySig.kind === 'sharp' ? '♯' : '♭';
        svg.appendChild(st);
      });
    }
    var startX = sigX + sigCount * 9 + 14;
    var spacing = Math.min(29, Math.floor((352 - startX) / (allMidis.length - 1)));
    var ascAccByLetter = {};
    spelled.names.forEach(function (n) {
      var l = n.charAt(0);
      var a = n.length > 1 ? n.slice(1) : '';
      if (a) ascAccByLetter[l] = a;
    });
    allMidis.forEach(function (m, idx) {
      var name = allNames[idx];
      var letter = name.charAt(0);
      var acc = name.length > 1 ? name.slice(1) : '';
      var naturalPc = Analysis.LETTER_NATURAL[letter];
      var accSemis = 0;
      if (acc.charAt(0) === '♯') accSemis = acc.length;
      else if (acc.charAt(0) === '♭') accSemis = -acc.length;
      var oct = staffOctave(m, letter, accSemis);
      var pos = staffPosByLetter(letter, oct);
      var y = BOTTOM - pos * STEP;
      var X = startX + idx * spacing;
      var p;
      if (pos > 8) { for (p = 10; p <= pos; p += 2) drawLedger(p); }
      else if (pos < 0) { for (p = -2; p >= pos; p -= 2) drawLedger(p); }
      function drawLedger(lp) {
        var ly = BOTTOM - lp * STEP;
        var l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', String(X - 12));
        l.setAttribute('x2', String(X + 12));
        l.setAttribute('y1', String(ly));
        l.setAttribute('y2', String(ly));
        l.setAttribute('stroke', '#1f2430');
        l.setAttribute('stroke-width', '1.2');
        svg.appendChild(l);
      }
      var inSig = keySig && keySig.pcs.indexOf(naturalPc) !== -1;
      var showAcc = '';
      if (acc === '♯' || acc === '♭') showAcc = inSig ? '' : acc;
      else if (acc === '♯♯' || acc === '♭♭') showAcc = acc;
      else showAcc = inSig ? '♮' : '';
      var isDesc = idx >= spelled.names.length;
      if (isDesc && acc === '' && !showAcc) {
        var ascAcc = ascAccByLetter[letter] || '';
        if (ascAcc.indexOf('♯') !== -1 || ascAcc.indexOf('♭') !== -1) showAcc = '♮';
      }
      if (showAcc) {
        var at = document.createElementNS(NS, 'text');
        at.setAttribute('x', String(X - 18));
        at.setAttribute('y', String(y + 5));
        at.setAttribute('font-size', '15');
        at.setAttribute('font-family', 'serif');
        at.textContent = showAcc;
        svg.appendChild(at);
      }
      var head = document.createElementNS(NS, 'ellipse');
      head.setAttribute('cx', String(X));
      head.setAttribute('cy', String(y));
      head.setAttribute('rx', '6');
      head.setAttribute('ry', '4.5');
      head.setAttribute('fill', idx === 0 ? '#ff9e40' : '#1f2430');
      svg.appendChild(head);
    });
    box.appendChild(svg);
  }

  function renderScale() {
    var resBox = $('scale-result');
    var staffBox = $('scale-staff');
    clearChildren(resBox);
    clearChildren(staffBox);
    var scale = null;
    Analysis.SCALES.forEach(function (s) { if (s.name === scaleTypeName) scale = s; });
    if (!scale) return;
    var spelled = Analysis.spellScaleNames(scaleRootPc, scale.name, scaleRootPref);
    if (!spelled) {
      resBox.textContent = '该根音写法不符合调号规范（如 G♯ 大调），请更换根音写法。';
      return;
    }
    var desc = Analysis.scaleDescending(scaleRootPc, scale.name, scaleRootPref);
    var steps = Analysis.scaleStructure(scale.name);
    var descScaleName = desc.scaleName || scale.name;
    var descSteps = descScaleName === scale.name ? steps : Analysis.scaleStructure(descScaleName);
    var structureText;
    if (descScaleName === scale.name) {
      structureText = '；音程结构：' + steps.join('、');
    } else {
      structureText = '；上行音程结构：' + steps.join('、') + '；下行音程结构：' + descSteps.join('、');
    }
    var degreeText = '';
    if (scale.degreeNames) {
      degreeText = '；音级：' + scale.degreeNames.map(function (dn, i) { return dn + '=' + spelled.names[i]; }).join('、');
    }
    resBox.textContent = spelled.rootName + ' ' + scale.name + '：上行 ' + spelled.names.join(' ') + '；下行 ' + desc.names.join(' ') + structureText + degreeText;
    renderScaleStaff(staffBox, scaleRootPc, scale, scaleRootPref);
  }

  // ---------- 和弦标记反查：固定键盘（不调用设备输入法） ----------
  var lookupMode = 'symbol';
  var symbolState = { root: null, accidental: '', suffix: '' };
  var romanState = { accidental: '', degree: null, lower: false, suffix: '' };
  var NOTE_LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var SYMBOL_SUFFIX_KEYS = [
    { label: '—', value: '' }, { label: '-', value: '-' }, { label: '+', value: '+' }, { label: '°', value: '°' },
    { label: 'sus2', value: 'sus2' }, { label: 'sus4', value: 'sus4' }, { label: '△7', value: '△7' },
    { label: '-7', value: '-7' }, { label: '7', value: '7' }, { label: '°7', value: '°7' },
    { label: 'ø7', value: 'ø7' }, { label: '-△7', value: '-△7' }, { label: '+△7', value: '+△7' },
    { label: '6', value: '6' }, { label: '-6', value: '-6' }, { label: '△9', value: '△9' },
    { label: '9', value: '9' }, { label: '-9', value: '-9' }, { label: '11', value: '11' },
    { label: '-11', value: '-11' }, { label: '13', value: '13' }, { label: '-13', value: '-13' },
    { label: '7sus', value: '7sus' },
    { label: '7sus2', value: '7sus2' },
    { label: '9sus2', value: '9sus2' },
    { label: '9sus4', value: '9sus4' },
    { label: '11sus2', value: '11sus2' },
    { label: '11sus4', value: '11sus4' },
    { label: '13sus2', value: '13sus2' },
    { label: '13sus4', value: '13sus4' }
  ];
  var ROMAN_DEGREES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  var ROMAN_SUFFIX_KEYS = [
    { label: '三和弦', value: '' }, { label: '7', value: '7' }, { label: 'maj7', value: 'maj7' },
    { label: '°', value: '°' }, { label: '°7', value: '°7' }, { label: 'ø7', value: 'ø7' },
    { label: 'sus2', value: 'sus2' }, { label: 'sus4', value: 'sus4' }, { label: '+', value: '+' },
    { label: '6', value: '6' }, { label: '9', value: '9' }, { label: 'maj9', value: 'maj9' },
    { label: '11', value: '11' }, { label: '13', value: '13' }, { label: '7sus', value: '7sus' },
    { label: '7sus2', value: '7sus2' },
    { label: '9sus2', value: '9sus2' }, { label: '9sus4', value: '9sus4' },
    { label: '11sus2', value: '11sus2' }, { label: '11sus4', value: '11sus4' },
    { label: '13sus2', value: '13sus2' }, { label: '13sus4', value: '13sus4' }
  ];

  function addKeyRow(box, keys, onPick) {
    var row = document.createElement('div');
    row.className = 'key-row';
    keys.forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'key-btn' + (k.active ? ' active' : '');
      b.textContent = k.label;
      b.addEventListener('click', function () { onPick(k); });
      row.appendChild(b);
    });
    box.appendChild(row);
  }

  function lookupExpression() {
    if (lookupMode === 'symbol') {
      if (!symbolState.root) return '';
      return symbolState.root + symbolState.accidental + symbolState.suffix;
    }
    if (!romanState.degree) return '';
    var d = romanState.lower ? romanState.degree.toLowerCase() : romanState.degree;
    return romanState.accidental + d + romanState.suffix;
  }

  function renderLookupKeyboard() {
    var box = $('lookup-keys');
    clearChildren(box);
    if (lookupMode === 'symbol') {
      addKeyRow(box, NOTE_LETTERS.map(function (n) { return { label: n, value: n, active: symbolState.root === n }; }), function (k) {
        symbolState.root = k.value;
        symbolState.accidental = '';
        symbolState.suffix = '';
        refreshLookup();
      });
      addKeyRow(box, [{ label: '♯', value: '♯', active: symbolState.accidental === '♯' }, { label: '♭', value: '♭', active: symbolState.accidental === '♭' }], function (k) {
        if (!symbolState.root) return;
        symbolState.accidental = symbolState.accidental === k.value ? '' : k.value;
        refreshLookup();
      });
      addKeyRow(box, SYMBOL_SUFFIX_KEYS.map(function (s) { return { label: s.label, value: s.value, active: symbolState.suffix === s.value }; }), function (k) {
        if (!symbolState.root) return;
        symbolState.suffix = k.value;
        refreshLookup();
      });
      $('lookup-hint').textContent = 'The Real Book / iReal Pro 标记法：— = 大三（无后缀），- = 小三，° = 减，ø = 半减，△ = 大七；属和弦挂留：7sus/7sus2、9sus4/9sus2、11sus4/11sus2、13sus4/13sus2。点选根音 → 变音记号 → 后缀，结果即时显示。也支持 m、maj7、dim 等传统写法。';
    } else {
      addKeyRow(box, ROMAN_DEGREES.map(function (d) { return { label: d, value: d, active: romanState.degree === d && !romanState.lower }; }), function (k) {
        romanState.degree = k.value;
        romanState.lower = false;
        refreshLookup();
      });
      addKeyRow(box, ROMAN_DEGREES.map(function (d) { return { label: d.toLowerCase(), value: d, active: romanState.degree === d && romanState.lower }; }), function (k) {
        romanState.degree = k.value;
        romanState.lower = true;
        refreshLookup();
      });
      addKeyRow(box, [{ label: '♯', value: '♯', active: romanState.accidental === '♯' }, { label: '♭', value: '♭', active: romanState.accidental === '♭' }], function (k) {
        if (!romanState.degree) return;
        romanState.accidental = romanState.accidental === k.value ? '' : k.value;
        refreshLookup();
      });
      addKeyRow(box, ROMAN_SUFFIX_KEYS.map(function (s) { return { label: s.label, value: s.value, active: romanState.suffix === s.value }; }), function (k) {
        if (!romanState.degree) return;
        romanState.suffix = k.value;
        refreshLookup();
      });
      $('lookup-hint').textContent = '级数支持：I、ii、V7、V9、V13、V7sus2、V9sus4、V13sus2、♭VII、vii°7、iiø7 等。点选级数 → 大小写 → 变音记号 → 后缀，结果即时显示，按上方调性计算。';
    }
  }

  function refreshLookup() {
    var expr = lookupExpression();
    $('lookup-expr').textContent = expr === '' ? '—' : expr;
    renderLookupKeyboard();
    var result = expr === '' ? null : (lookupMode === 'symbol'
      ? Analysis.parseSymbol(expr)
      : Analysis.parseRomanNumeral(expr, currentKey));
    renderLookupResult($('lookup-result'), result);
  }

  function lookupBackspace() {
    if (lookupMode === 'symbol') {
      if (symbolState.suffix !== '') symbolState.suffix = '';
      else if (symbolState.accidental !== '') symbolState.accidental = '';
      else symbolState.root = null;
    } else {
      if (romanState.suffix !== '') romanState.suffix = '';
      else if (romanState.accidental !== '') romanState.accidental = '';
      else { romanState.degree = null; romanState.lower = false; }
    }
    refreshLookup();
  }

  function lookupClear() {
    symbolState = { root: null, accidental: '', suffix: '' };
    romanState = { accidental: '', degree: null, lower: false, suffix: '' };
    refreshLookup();
  }

  function setLookupMode(mode) {
    lookupMode = mode;
    $('mode-symbol').classList.toggle('active', mode === 'symbol');
    $('mode-roman').classList.toggle('active', mode === 'roman');
    $('lookup-key-row').classList.toggle('hidden', mode !== 'roman');
    lookupClear();
  }

  function showView(name) {
    $('view-analyzer').classList.toggle('hidden', name !== 'analyzer');
    $('view-lookup').classList.toggle('hidden', name !== 'lookup');
    $('view-scale').classList.toggle('hidden', name !== 'scale');
    $('tab-analyzer').classList.toggle('active', name === 'analyzer');
    $('tab-lookup').classList.toggle('active', name === 'lookup');
    $('tab-scale').classList.toggle('active', name === 'scale');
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
    var versionEl = $('app-version');
    if (versionEl) versionEl.textContent = APP_VERSION;
    buildPiano();
    var selL = $('lookup-key-select');
    Analysis.KEYS.forEach(function (k) {
      var opt = document.createElement('option');
      opt.value = k.name;
      opt.textContent = k.name;
      selL.appendChild(opt);
    });
    currentKey = Analysis.findKey(selL.value);
    selL.addEventListener('change', function () {
      currentKey = Analysis.findKey(selL.value);
      refreshLookup();
    });

    function setSpellPref(pref) {
      spellPref = pref;
      var pairs = [['spell-auto', null], ['spell-sharp', 'sharp'], ['spell-flat', 'flat']];
      pairs.forEach(function (pair) {
        var b = $(pair[0]);
        if (b) b.classList.toggle('active', pair[1] === pref);
      });
      renderAnalysis();
    }
    $('spell-auto').addEventListener('click', function () { setSpellPref(null); });
    $('spell-sharp').addEventListener('click', function () { setSpellPref('sharp'); });
    $('spell-flat').addEventListener('click', function () { setSpellPref('flat'); });

    $('tab-analyzer').addEventListener('click', function () { showView('analyzer'); });
    $('tab-lookup').addEventListener('click', function () { showView('lookup'); });
    $('tab-scale').addEventListener('click', function () { showView('scale'); });
    $('mode-symbol').addEventListener('click', function () { setLookupMode('symbol'); });
    $('mode-roman').addEventListener('click', function () { setLookupMode('roman'); });
    $('lookup-back').addEventListener('click', lookupBackspace);
    $('lookup-clear').addEventListener('click', lookupClear);

    buildScaleSelects();
    $('scale-root-select').addEventListener('change', function () {
      scaleRootPc = parseInt(this.value, 10);
      var opt = this.options[this.selectedIndex];
      scaleRootPref = opt ? (opt.getAttribute('data-pref') || 'natural') : 'natural';
      renderScale();
    });
    $('scale-type-select').addEventListener('change', function () {
      scaleTypeName = this.value;
      rebuildScaleRoots();
      renderScale();
    });

    $('clear-btn').addEventListener('click', clearNotes);
    $('mic-start-btn').addEventListener('click', startMic);
    $('mic-record-btn').addEventListener('click', recordCurrentNote);
    $('mic-stop-btn').addEventListener('click', stopMic);
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Backspace') return;
      e.preventDefault();
      var inAnalyzer = !$('view-analyzer').classList.contains('hidden');
      var inLookup = !$('view-lookup').classList.contains('hidden');
      if (inAnalyzer) removeLastNote(); else if (inLookup) lookupBackspace();
    });
    var secure = (typeof window.isSecureContext === 'boolean') && window.isSecureContext;
    if (!secure) {
      showMicStatus('当前页面不是安全上下文（非 localhost / 非 HTTPS），浏览器禁止访问麦克风。请通过 localhost（本机）或 HTTPS 访问后使用。', true);
      $('mic-start-btn').disabled = true;
    }
    window.addEventListener('beforeunload', stopMic);
    renderAnalysis();
    renderPitch();
    refreshLookup();
    renderScale();
  });
})();
