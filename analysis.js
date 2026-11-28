/* 音程/和弦分析纯函数库 —— 无 DOM 依赖，可在 Node 下直接运行自检
 * 用法：node analysis.js（运行内置断言自检）
 * 浏览器中通过 <script src="analysis.js"> 引入后使用全局对象 Analysis
 */
(function () {
  'use strict';

  var PITCH_CLASS_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

  // 半音数 mod 12 -> 音程性质与基本度数
  var INTERVAL_TABLE = [
    { simple: '纯一度', degree: 1 },
    { simple: '小二度', degree: 2 },
    { simple: '大二度', degree: 2 },
    { simple: '小三度', degree: 3 },
    { simple: '大三度', degree: 3 },
    { simple: '纯四度', degree: 4 },
    { simple: '增四度(三全音)', degree: 4 },
    { simple: '纯五度', degree: 5 },
    { simple: '小六度', degree: 6 },
    { simple: '大六度', degree: 6 },
    { simple: '小七度', degree: 7 },
    { simple: '大七度', degree: 7 }
  ];

  // 和弦类型：音级集合（根音为 0，升序），忽略八度、重复音与转位
  var CHORD_TYPES = [
    { name: '大三和弦', pcs: [0, 4, 7] },
    { name: '小三和弦', pcs: [0, 3, 7] },
    { name: '增三和弦', pcs: [0, 4, 8] },
    { name: '减三和弦', pcs: [0, 3, 6] },
    { name: '挂二和弦', pcs: [0, 2, 7] },
    { name: '挂四和弦', pcs: [0, 5, 7] },
    { name: '大七和弦', pcs: [0, 4, 7, 11] },
    { name: '小七和弦', pcs: [0, 3, 7, 10] },
    { name: '属七和弦', pcs: [0, 4, 7, 10] },
    { name: '减七和弦', pcs: [0, 3, 6, 9] },
    { name: '半减七和弦', pcs: [0, 3, 6, 10] },
    { name: '小大七和弦', pcs: [0, 3, 7, 11] },
    { name: '增大七和弦', pcs: [0, 4, 8, 11] }
  ];

  var INVERSION_NAMES = ['原位', '第一转位', '第二转位', '第三转位'];

  function mod12(n) { return ((n % 12) + 12) % 12; }

  function midiToNote(midi) {
    var pc = mod12(midi);
    var octave = Math.floor(midi / 12) - 1;
    return {
      midi: midi,
      pc: pc,
      octave: octave,
      pcName: PITCH_CLASS_NAMES[pc],
      name: PITCH_CLASS_NAMES[pc] + octave
    };
  }

  function parseNote(text) {
    if (typeof text !== 'string') return null;
    var m = text.trim().match(/^([A-Ga-g])([#♯b♭]?)(-?[0-9]+)$/);
    if (!m) return null;
    var letter = m[1].toUpperCase();
    var base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter];
    var acc = 0;
    if (m[2] === '#' || m[2] === '♯') acc = 1;
    else if (m[2] === 'b' || m[2] === '♭') acc = -1;
    return (parseInt(m[3], 10) + 1) * 12 + base + acc;
  }

  function intervalNameFromSemitones(semitones) {
    if (typeof semitones !== 'number' || !isFinite(semitones) || semitones < 0) return '';
    if (semitones % 12 === 0) {
      if (semitones === 0) return '纯一度';
      if (semitones === 12) return '纯八度';
      return '复纯八度(' + (8 + 7 * (semitones / 12 - 1)) + '度)';
    }
    var octaves = Math.floor(semitones / 12);
    var rem = semitones % 12;
    var entry = INTERVAL_TABLE[rem];
    if (octaves >= 1) {
      return '复' + entry.simple + '(' + (entry.degree + 7 * octaves) + '度)';
    }
    return entry.simple;
  }

  function intervalBetween(midiA, midiB) {
    var semitones = Math.abs(midiB - midiA);
    return { semitones: semitones, name: intervalNameFromSemitones(semitones) };
  }

  function frequencyToMidi(freq) {
    if (typeof freq !== 'number' || !isFinite(freq) || freq <= 0) return null;
    return Math.round(69 + 12 * Math.log2(freq / 440));
  }

  function midiToFrequency(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  function chordInfo(midis) {
    if (!Array.isArray(midis) || midis.length < 3) return null;
    var pcs = [];
    midis.forEach(function (m) {
      var pc = mod12(m);
      if (pcs.indexOf(pc) === -1) pcs.push(pc);
    });
    pcs.sort(function (a, b) { return a - b; });
    var bassPc = mod12(Math.min.apply(null, midis));
    var orderedRoots = [bassPc];
    for (var i = 0; i < pcs.length; i++) {
      if (pcs[i] !== bassPc) orderedRoots.push(pcs[i]);
    }
    for (var r = 0; r < orderedRoots.length; r++) {
      var rootPc = orderedRoots[r];
      var normalized = pcs.map(function (pc) { return mod12(pc - rootPc); }).sort(function (a, b) { return a - b; });
      for (var t = 0; t < CHORD_TYPES.length; t++) {
        var type = CHORD_TYPES[t];
        if (type.pcs.length !== pcs.length) continue;
        var match = normalized.every(function (v, i) { return v === type.pcs[i]; });
        if (match) {
          var tones = type.pcs.map(function (pc) { return mod12(pc + rootPc); });
          var bassIndex = tones.indexOf(bassPc);
          return {
            recognized: true,
            name: type.name,
            rootName: PITCH_CLASS_NAMES[rootPc],
            rootPc: rootPc,
            inversion: bassIndex >= 0 ? INVERSION_NAMES[bassIndex] : '',
            bassPc: bassPc,
            pcs: pcs,
            notes: midis.map(midiToNote)
          };
        }
      }
    }
    return {
      recognized: false,
      name: '无法识别',
      rootName: '',
      rootPc: null,
      inversion: '',
      bassPc: bassPc,
      pcs: pcs,
      notes: midis.map(midiToNote)
    };
  }

  function chordDisplayName(midis) {
    var info = chordInfo(midis);
    if (!info) return '';
    if (!info.recognized) {
      return '无法识别：' + info.notes.map(function (n) { return n.name; }).join(' ');
    }
    return info.name + '(' + info.inversion + ')';
  }

  var Analysis = {
    PITCH_CLASS_NAMES: PITCH_CLASS_NAMES,
    INTERVAL_TABLE: INTERVAL_TABLE,
    CHORD_TYPES: CHORD_TYPES,
    INVERSION_NAMES: INVERSION_NAMES,
    mod12: mod12,
    midiToNote: midiToNote,
    parseNote: parseNote,
    intervalNameFromSemitones: intervalNameFromSemitones,
    intervalBetween: intervalBetween,
    frequencyToMidi: frequencyToMidi,
    midiToFrequency: midiToFrequency,
    chordInfo: chordInfo,
    chordDisplayName: chordDisplayName
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Analysis;
  if (typeof globalThis !== 'undefined') globalThis.Analysis = Analysis;

  function runSelfTest() {
    var results = [];
    function check(label, actual, expected) {
      var ok = actual === expected;
      results.push(ok);
      console.log((ok ? 'PASS' : 'FAIL') + ' | ' + label + ' | 得到: ' + actual + (ok ? '' : ' | 期望: ' + expected));
      return ok;
    }
    function assertChord(midis, chordName, inversion) {
      var label = midis.map(function (m) { return midiToNote(m).name; }).join('+');
      var info = chordInfo(midis);
      if (!info) { check(label + ' 识别失败(null)', 'null', chordName); return; }
      check(label + ' 和弦', info.name, chordName);
      if (typeof inversion === 'string') check(label + ' 转位', info.inversion, inversion);
    }

    // ---- 音程断言（按加入顺序相邻两音） ----
    check('音程 C4+E4', intervalBetween(60, 64).name, '大三度');
    check('音程 C4+G4', intervalBetween(60, 67).name, '纯五度');
    check('音程 C4+C5(高八度)', intervalBetween(60, 72).name, '纯八度');
    check('音程 C4+C♯4', intervalBetween(60, 61).name, '小二度');
    check('音程 C4+F♯4', intervalBetween(60, 66).name, '增四度(三全音)');
    check('音程 C3+E4(复音程)', intervalBetween(48, 64).name, '复大三度(10度)');
    check('音程 C3+C5(两个八度)', intervalBetween(48, 72).name, '复纯八度(15度)');
    check('音程 C3+C6(三个八度)', intervalBetween(48, 84).name, '复纯八度(22度)');

    // ---- 三和弦断言（含转位） ----
    assertChord([60, 64, 67], '大三和弦', '原位');
    assertChord([64, 67, 72], '大三和弦', '第一转位');
    assertChord([67, 72, 76], '大三和弦', '第二转位');
    assertChord([60, 63, 67], '小三和弦', '原位');
    assertChord([60, 63, 66], '减三和弦', '原位');
    assertChord([60, 64, 68], '增三和弦', '原位');
    assertChord([60, 65, 67], '挂四和弦', '原位');
    assertChord([60, 62, 67], '挂二和弦', '原位');

    // ---- 七和弦断言 ----
    assertChord([60, 64, 67, 71], '大七和弦', '原位');
    assertChord([60, 64, 67, 70], '属七和弦', '原位');
    assertChord([60, 63, 67, 70], '小七和弦', '原位');
    assertChord([60, 63, 66, 70], '半减七和弦', '原位');
    assertChord([60, 63, 66, 69], '减七和弦', '原位');
    assertChord([60, 63, 67, 71], '小大七和弦', '原位');
    assertChord([60, 64, 68, 71], '增大七和弦', '原位');
    assertChord([58, 60, 64, 67], '属七和弦', '第三转位');

    // ---- 重复音忽略 ----
    assertChord([60, 64, 67, 72], '大三和弦', '原位');

    // ---- 无法识别 ----
    var unknown = chordInfo([60, 61, 62]);
    check('无法识别示例 和弦', unknown.name, '无法识别');
    check('无法识别示例 音名', unknown.notes.map(function (n) { return n.name; }).join(' '), 'C4 C♯4 D4');

    // ---- 音名与解析 ----
    check('parseNote C4', parseNote('C4'), 60);
    check('parseNote E♭4', parseNote('E♭4'), 63);
    check('parseNote Bb4', parseNote('Bb4'), 70);
    check('midiToNote 60 名称', midiToNote(60).name, 'C4');
    check('frequencyToMidi A4(440Hz)', frequencyToMidi(440), 69);
    check('midiToFrequency 69', Math.round(midiToFrequency(69) * 10) / 10, 440);

    // ---- 显示名 ----
    check('显示名 C+E+G', chordDisplayName([60, 64, 67]), '大三和弦(原位)');
    check('显示名 无法识别', chordDisplayName([60, 61, 62]), '无法识别：C4 C♯4 D4');

    var passCount = results.filter(function (ok) { return ok; }).length;
    console.log('---');
    console.log('自检完成：共 ' + results.length + ' 项断言，通过 ' + passCount + ' 项，失败 ' + (results.length - passCount) + ' 项');
    if (passCount !== results.length) process.exit(1);
  }

  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    runSelfTest();
  }
})();
