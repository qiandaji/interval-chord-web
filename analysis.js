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
    { name: '增大七和弦', pcs: [0, 4, 8, 11] },
    { name: '大六和弦', pcs: [0, 4, 7, 9] },
    { name: '小六和弦', pcs: [0, 3, 7, 9] },
    { name: '大九和弦', pcs: [0, 2, 4, 7, 11] },
    { name: '属九和弦', pcs: [0, 2, 4, 7, 10] },
    { name: '小九和弦', pcs: [0, 2, 3, 7, 10] },
    { name: '属十一和弦', pcs: [0, 2, 4, 5, 7, 10] },
    { name: '小十一和弦', pcs: [0, 2, 3, 5, 7, 10] },
    { name: '属十三和弦', pcs: [0, 2, 4, 5, 7, 9, 10] },
    { name: '小十三和弦', pcs: [0, 2, 3, 5, 7, 9, 10] },
    { name: '属七挂四和弦', pcs: [0, 5, 7, 10] },
    { name: '属七挂二和弦', pcs: [0, 2, 7, 10] },
    { name: '属九挂二和弦', pcs: [0, 2, 7, 10] },
    { name: '属九挂四和弦', pcs: [0, 2, 5, 7, 10] },
    { name: '属十一挂二和弦', pcs: [0, 2, 5, 7, 10] },
    { name: '属十一挂四和弦', pcs: [0, 2, 5, 7, 10] },
    { name: '属十三挂四和弦', pcs: [0, 2, 5, 7, 9, 10] },
    { name: '属十三挂二和弦', pcs: [0, 2, 5, 7, 9, 10] }
  ];

  var INVERSION_NAMES = ['原位', '第一转位', '第二转位', '第三转位', '第四转位', '第五转位', '第六转位'];

  // 和弦记号后缀（C、Cm、C7、Cmaj7 这类标记）
  var CHORD_SYMBOL_SUFFIX = {
    '大三和弦': '',
    '小三和弦': '-',
    '增三和弦': '+',
    '减三和弦': '°',
    '挂二和弦': 'sus2',
    '挂四和弦': 'sus4',
    '大七和弦': '△7',
    '小七和弦': '-7',
    '属七和弦': '7',
    '减七和弦': '°7',
    '半减七和弦': 'ø7',
    '小大七和弦': '-△7',
    '增大七和弦': '+△7',
    '大六和弦': '6',
    '小六和弦': '-6',
    '大九和弦': '△9',
    '属九和弦': '9',
    '小九和弦': '-9',
    '属十一和弦': '11',
    '小十一和弦': '-11',
    '属十三和弦': '13',
    '小十三和弦': '-13',
    '属七挂四和弦': '7sus',
    '属七挂二和弦': '7sus2',
    '属九挂二和弦': '9sus2',
    '属九挂四和弦': '9sus4',
    '属十一挂二和弦': '11sus2',
    '属十一挂四和弦': '11sus4',
    '属十三挂二和弦': '13sus2',
    '属十三挂四和弦': '13sus4'
  };

  // 级数标记：音级基础 + 质量后缀（小调采用和声小调）
  var ROMAN_DEGREE_BASE = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  var ROMAN_QUALITY_SUFFIX = {
    '大三和弦': '',
    '小三和弦': '',
    '增三和弦': '+',
    '减三和弦': '°',
    '挂二和弦': 'sus2',
    '挂四和弦': 'sus4',
    '大七和弦': 'maj7',
    '小七和弦': '7',
    '属七和弦': '7',
    '减七和弦': '°7',
    '半减七和弦': 'ø7',
    '小大七和弦': 'maj7',
    '增大七和弦': '+maj7',
    '大六和弦': '6',
    '小六和弦': '6',
    '大九和弦': 'maj9',
    '属九和弦': '9',
    '小九和弦': '9',
    '属十一和弦': '11',
    '小十一和弦': '11',
    '属十三和弦': '13',
    '小十三和弦': '13',
    '属七挂四和弦': '7sus',
    '属七挂二和弦': '7sus2',
    '属九挂二和弦': '9sus2',
    '属九挂四和弦': '9sus4',
    '属十一挂二和弦': '11sus2',
    '属十一挂四和弦': '11sus4',
    '属十三挂二和弦': '13sus2',
    '属十三挂四和弦': '13sus4'
  };
  var ROMAN_LOWERCASE = { '小三和弦': 1, '减三和弦': 1, '小七和弦': 1, '减七和弦': 1, '半减七和弦': 1, '小大七和弦': 1, '小六和弦': 1, '小九和弦': 1, '小十一和弦': 1, '小十三和弦': 1 };

  var MAJOR_KEYS = [
    { name: 'C大调', tonic: 0, mode: 'major' },
    { name: 'D♭大调', tonic: 1, mode: 'major' },
    { name: 'D大调', tonic: 2, mode: 'major' },
    { name: 'E♭大调', tonic: 3, mode: 'major' },
    { name: 'E大调', tonic: 4, mode: 'major' },
    { name: 'F大调', tonic: 5, mode: 'major' },
    { name: 'F♯大调', tonic: 6, mode: 'major' },
    { name: 'G大调', tonic: 7, mode: 'major' },
    { name: 'A♭大调', tonic: 8, mode: 'major' },
    { name: 'A大调', tonic: 9, mode: 'major' },
    { name: 'B♭大调', tonic: 10, mode: 'major' },
    { name: 'B大调', tonic: 11, mode: 'major' }
  ];
  var MINOR_KEYS = [
    { name: 'C小调', tonic: 0, mode: 'minor' },
    { name: 'C♯小调', tonic: 1, mode: 'minor' },
    { name: 'D小调', tonic: 2, mode: 'minor' },
    { name: 'E♭小调', tonic: 3, mode: 'minor' },
    { name: 'E小调', tonic: 4, mode: 'minor' },
    { name: 'F小调', tonic: 5, mode: 'minor' },
    { name: 'F♯小调', tonic: 6, mode: 'minor' },
    { name: 'G小调', tonic: 7, mode: 'minor' },
    { name: 'G♯小调', tonic: 8, mode: 'minor' },
    { name: 'A小调', tonic: 9, mode: 'minor' },
    { name: 'B♭小调', tonic: 10, mode: 'minor' },
    { name: 'B小调', tonic: 11, mode: 'minor' }
  ];
  var KEYS = MAJOR_KEYS.concat(MINOR_KEYS);
  var MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  var HARMONIC_MINOR_SCALE = [0, 2, 3, 5, 7, 8, 11];

  function keyScale(key) {
    return key && key.mode === 'minor' ? HARMONIC_MINOR_SCALE : MAJOR_SCALE;
  }

  function findKey(name) {
    for (var i = 0; i < KEYS.length; i++) if (KEYS[i].name === name) return KEYS[i];
    return KEYS[0];
  }

  function chordTypeByName(name) {
    for (var i = 0; i < CHORD_TYPES.length; i++) if (CHORD_TYPES[i].name === name) return CHORD_TYPES[i];
    return null;
  }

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

  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var LETTER_INDEX = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
  var LETTER_NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SPELL_DEGREE = [0, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 6];
  var SPELL_ROOT_CANDIDATES = {
    0: [['C', 0], ['B', 1]], 1: [['C', 1], ['D', -1]], 2: [['D', 0]], 3: [['D', 1], ['E', -1]],
    4: [['E', 0], ['F', -1]], 5: [['F', 0], ['E', 1]], 6: [['F', 1], ['G', -1]], 7: [['G', 0]],
    8: [['G', 1], ['A', -1]], 9: [['A', 0]], 10: [['A', 1], ['B', -1]], 11: [['B', 0], ['C', -1]]
  };

  function accidentalString(acc) {
    if (!acc) return '';
    var s = '';
    if (acc > 0) { for (var i = 0; i < acc; i++) s += '♯'; }
    else { for (var j = 0; j < -acc; j++) s += '♭'; }
    return s;
  }

  function parseRootHint(rootHint) {
    if (typeof rootHint === 'string' && rootHint) {
      if (rootHint === 'sharp' || rootHint === 'flat') return { pref: rootHint };
      var hm = rootHint.match(/^([A-Ga-g])([#♯b♭]*)$/);
      if (hm) {
        var hacc = hm[2] === '#' || hm[2] === '♯' ? 1 : (hm[2] === 'b' || hm[2] === '♭' ? -1 : 0);
        return { letter: hm[1].toUpperCase(), acc: hm[2] ? hacc : null };
      }
    } else if (rootHint && typeof rootHint === 'object') {
      return { letter: rootHint.letter, acc: rootHint.acc };
    }
    return {};
  }

  function spellChordSpelling(rootPc, typeName, rootHint) {
    var type = chordTypeByName(typeName);
    if (!type) return null;
    var pc = mod12(rootPc);
    var candidates = SPELL_ROOT_CANDIDATES[pc] || [[PITCH_CLASS_NAMES[pc].charAt(0), 0]];
    var hint = parseRootHint(rootHint);
    var hintActive = false;
    var filtered = candidates;
    if (hint.letter) {
      filtered = candidates.filter(function (c) { return c[0] === hint.letter && (hint.acc === null || hint.acc === undefined || c[1] === hint.acc); });
      if (filtered.length) { hintActive = true; } else { filtered = candidates; }
    } else if (hint.pref === 'sharp') {
      filtered = candidates.filter(function (c) { return c[1] > 0; });
      if (filtered.length) { hintActive = true; } else { filtered = candidates; }
    } else if (hint.pref === 'flat') {
      filtered = candidates.filter(function (c) { return c[1] < 0; });
      if (filtered.length) { hintActive = true; } else { filtered = candidates; }
    }
    var best = null;
    var bestCost = Infinity;
    for (var c = 0; c < filtered.length; c++) {
      var rootLetter = filtered[c][0];
      var rootAcc = filtered[c][1];
      var cost = Math.abs(rootAcc);
      var tones = [];
      for (var t = 0; t < type.pcs.length; t++) {
        var interval = type.pcs[t];
        var letterIdx = ((LETTER_INDEX[rootLetter] + SPELL_DEGREE[interval]) % 7 + 7) % 7;
        var letter = LETTERS[letterIdx];
        var natural = LETTER_NATURAL[letter];
        var target = mod12(pc + interval);
        var delta = target - natural;
        var d = ((delta % 12) + 12) % 12;
        if (d > 6) d -= 12;
        cost += Math.abs(d);
        if (Math.abs(d) >= 2 && !hintActive) cost += 100;
        tones.push({ interval: interval, letter: letter, acc: d });
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = { rootPc: pc, rootLetter: rootLetter, rootAcc: rootAcc, rootName: rootLetter + accidentalString(rootAcc), tones: tones };
      }
    }
    return best;
  }

  function spellMidiNote(midi, spelling) {
    if (!spelling) return midiToNote(midi);
    var pc = mod12(midi);
    var octave = Math.floor(midi / 12) - 1;
    var letter = null;
    var acc = 0;
    for (var i = 0; i < spelling.tones.length; i++) {
      if (mod12(spelling.rootPc + spelling.tones[i].interval) === pc) {
        letter = spelling.tones[i].letter;
        acc = spelling.tones[i].acc;
        break;
      }
    }
    if (!letter) {
      var plain = midiToNote(midi);
      return plain;
    }
    var name = letter + accidentalString(acc) + octave;
    return { midi: midi, pc: pc, octave: octave, pcName: letter + accidentalString(acc), name: name };
  }

  function spellChordToneNames(rootPc, typeName, rootHint) {
    var sp = spellChordSpelling(rootPc, typeName, rootHint);
    if (!sp) return [];
    return sp.tones.map(function (t) { return t.letter + accidentalString(t.acc); });
  }

  var SCALES = [
    { name: '自然大调', group: '大小调', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '自然小调', group: '大小调', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '和声大调', group: '大小调', intervals: [0, 2, 4, 5, 7, 8, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '和声小调', group: '大小调', intervals: [0, 2, 3, 5, 7, 8, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '旋律大调', group: '大小调', intervals: [0, 2, 4, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], descendingScale: '自然大调' },
    { name: '旋律小调', group: '大小调', intervals: [0, 2, 3, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], descendingScale: '自然小调' },
    { name: '伊奥尼亚 Ionian', group: '中古调式', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '多利亚 Dorian', group: '中古调式', intervals: [0, 2, 3, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '弗里几亚 Phrygian', group: '中古调式', intervals: [0, 1, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '利底亚 Lydian', group: '中古调式', intervals: [0, 2, 4, 6, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '混合利底亚 Mixolydian', group: '中古调式', intervals: [0, 2, 4, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '爱奥尼亚 Aeolian', group: '中古调式', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '洛克里亚 Locrian', group: '中古调式', intervals: [0, 1, 3, 5, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
    { name: '宫调式（五声）', group: '五声调式', intervals: [0, 2, 4, 7, 9], degrees: [0, 1, 2, 4, 5], degreeNames: ['宫', '商', '角', '徵', '羽'] },
    { name: '商调式（五声）', group: '五声调式', intervals: [0, 2, 5, 7, 10], degrees: [0, 1, 3, 4, 6], degreeNames: ['商', '角', '徵', '羽', '宫'] },
    { name: '角调式（五声）', group: '五声调式', intervals: [0, 3, 5, 8, 10], degrees: [0, 2, 3, 5, 6], degreeNames: ['角', '徵', '羽', '宫', '商'] },
    { name: '徵调式（五声）', group: '五声调式', intervals: [0, 2, 5, 7, 9], degrees: [0, 1, 3, 4, 5], degreeNames: ['徵', '羽', '宫', '商', '角'] },
    { name: '羽调式（五声）', group: '五声调式', intervals: [0, 3, 5, 7, 10], degrees: [0, 2, 3, 4, 6], degreeNames: ['羽', '宫', '商', '角', '徵'] },
    { name: '宫调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['宫', '商', '角', '清角', '徵', '羽', '变宫'] },
    { name: '商调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 2, 3, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['商', '角', '清角', '徵', '羽', '变宫', '宫'] },
    { name: '角调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 1, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['角', '清角', '徵', '羽', '变宫', '宫', '商'] },
    { name: '清角调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 2, 4, 6, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['清角', '徵', '羽', '变宫', '宫', '商', '角'] },
    { name: '徵调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 2, 4, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['徵', '羽', '变宫', '宫', '商', '角', '清角'] },
    { name: '羽调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['羽', '变宫', '宫', '商', '角', '清角', '徵'] },
    { name: '变宫调式（七声清乐）', group: '七声调式·清乐', intervals: [0, 1, 3, 5, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['变宫', '宫', '商', '角', '清角', '徵', '羽'] },
    { name: '宫调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 2, 4, 6, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['宫', '商', '角', '变徵', '徵', '羽', '变宫'] },
    { name: '商调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 2, 4, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['商', '角', '变徵', '徵', '羽', '变宫', '宫'] },
    { name: '角调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['角', '变徵', '徵', '羽', '变宫', '宫', '商'] },
    { name: '变徵调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 1, 3, 5, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['变徵', '徵', '羽', '变宫', '宫', '商', '角'] },
    { name: '徵调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['徵', '羽', '变宫', '宫', '商', '角', '变徵'] },
    { name: '羽调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 2, 3, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['羽', '变宫', '宫', '商', '角', '变徵', '徵'] },
    { name: '变宫调式（雅乐）', group: '七声调式·雅乐', intervals: [0, 1, 3, 5, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['变宫', '宫', '商', '角', '变徵', '徵', '羽'] },
    { name: '宫调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 2, 4, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['宫', '商', '角', '清角', '徵', '羽', '闰'] },
    { name: '商调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 2, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['商', '角', '清角', '徵', '羽', '闰', '宫'] },
    { name: '角调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 1, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['角', '清角', '徵', '羽', '闰', '宫', '商'] },
    { name: '清角调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['清角', '徵', '羽', '闰', '宫', '商', '角'] },
    { name: '徵调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 2, 3, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['徵', '羽', '闰', '宫', '商', '角', '清角'] },
    { name: '羽调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 1, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['羽', '闰', '宫', '商', '角', '清角', '徵'] },
    { name: '闰调式（燕乐）', group: '七声调式·燕乐', intervals: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6], degreeNames: ['闰', '宫', '商', '角', '清角', '徵', '羽'] }
  ];

  function scaleByName(name) {
    for (var i = 0; i < SCALES.length; i++) if (SCALES[i].name === name) return SCALES[i];
    return null;
  }

  function spellScaleNames(rootPc, scaleName, pref) {
    var scale = scaleByName(scaleName);
    if (!scale) return { rootName: '', names: [] };
    var pc = mod12(rootPc);
    if (scale.group === '大小调') {
      var fallback = SPELL_ROOT_CANDIDATES[pc] || [[PITCH_CLASS_NAMES[pc].charAt(0), 0]];
      var candidates = fallback;
      if (pref === 'sharp') candidates = fallback.filter(function (c) { return c[1] > 0; });
      else if (pref === 'flat') candidates = fallback.filter(function (c) { return c[1] < 0; });
      else if (pref === 'natural') candidates = fallback.filter(function (c) { return c[1] === 0; });
      if (candidates.length === 0) candidates = fallback;
      var best = null;
      var bestCost = Infinity;
      for (var c = 0; c < candidates.length; c++) {
        var rootLetter = candidates[c][0];
        var rootAcc = candidates[c][1];
        var cost = Math.abs(rootAcc);
        var names = [];
        var rootIdx = LETTER_INDEX[rootLetter];
        for (var i = 0; i < scale.intervals.length; i++) {
          var letterIdx = ((rootIdx + scale.degrees[i]) % 7 + 7) % 7;
          var letter = LETTERS[letterIdx];
          var natural = LETTER_NATURAL[letter];
          var target = mod12(pc + scale.intervals[i]);
          var delta = target - natural;
          var d = ((delta % 12) + 12) % 12;
          if (d > 6) d -= 12;
          cost += Math.abs(d);
          if (Math.abs(d) >= 2) cost += 100;
          names.push(letter + accidentalString(d));
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = { rootName: rootLetter + accidentalString(rootAcc), names: names };
        }
      }
      return best;
    }
    var parentPc = scaleParentMajorPc(pc, scale);
    if (parentPc === null) return null;
    var major = majorKeySpelling(parentPc, pref);
    if (!major) return null;
    var byPc = {};
    for (var m = 0; m < major.names.length; m++) {
      var mn = major.names[m];
      var mp = mod12(LETTER_NATURAL[mn.charAt(0)] + (mn.charAt(1) === '♯' ? 1 : (mn.charAt(1) === '♭' ? -1 : 0)));
      byPc[mp] = mn;
    }
    var modeNames = [];
    for (var j = 0; j < scale.intervals.length; j++) {
      modeNames.push(byPc[mod12(pc + scale.intervals[j])]);
    }
    return { rootName: byPc[pc], names: modeNames };
  }

  function scaleParentMajorPc(rootPc, scale) {
    var pc = mod12(rootPc);
    if (scale.group === '大小调') {
      return scale.name.indexOf('小调') !== -1 ? mod12(pc + 3) : pc;
    }
    if (scale.group === '中古调式') {
      var offs = { Ionian: 0, Dorian: -2, Phrygian: -4, Lydian: -5, Mixolydian: -7, Aeolian: -9, Locrian: -11 };
      var off = null;
      for (var k in offs) {
        if (scale.name.indexOf(k) !== -1) { off = offs[k]; break; }
      }
      return off === null ? null : mod12(pc + off);
    }
    var gi = scale.degreeNames ? scale.degreeNames.indexOf('宫') : -1;
    if (gi === -1) return null;
    var gong = mod12(pc + scale.intervals[gi]);
    if (scale.group === '七声调式·雅乐') return mod12(gong + 7);
    if (scale.group === '七声调式·燕乐') return mod12(gong - 7);
    return gong;
  }

  function majorKeySpelling(pc, pref) {
    var s = spellScaleNames(pc, '自然大调', pref);
    if (!s || !s.names || s.names.length !== 7) return null;
    for (var i = 0; i < s.names.length; i++) {
      var a = s.names[i].slice(1);
      if (a === '♯♯' || a === '♭♭') return null;
    }
    return s;
  }

  function scaleStructure(scaleName) {
    var scale = scaleByName(scaleName);
    if (!scale) return [];
    var steps = [];
    for (var i = 1; i < scale.intervals.length; i++) {
      steps.push(scale.intervals[i] - scale.intervals[i - 1]);
    }
    steps.push(12 - scale.intervals[scale.intervals.length - 1]);
    return steps.map(intervalNameFromSemitones);
  }

  function scaleDescending(rootPc, scaleName, pref) {
    var scale = scaleByName(scaleName);
    if (!scale) return { names: [], midis: [] };
    var descScaleName = scale.descendingScale || scale.name;
    var descScale = scaleByName(descScaleName);
    var descAsc = spellScaleNames(rootPc, descScaleName, pref);
    if (!descAsc) return { names: [], midis: [] };
    var pc = mod12(rootPc);
    var rootLetter = descAsc.rootName.charAt(0);
    var rootAccStr = descAsc.rootName.length > 1 ? descAsc.rootName.slice(1) : '';
    var rootAcc = rootAccStr.charAt(0) === '♯' ? rootAccStr.length : (rootAccStr.charAt(0) === '♭' ? -rootAccStr.length : 0);
    var rootMidi = 60 + LETTER_NATURAL[rootLetter] + rootAcc;
    var names = [descAsc.rootName];
    var midis = [rootMidi + 12];
    for (var i = descAsc.names.length - 1; i >= 1; i--) {
      names.push(descAsc.names[i]);
      midis.push(rootMidi + descScale.intervals[i]);
    }
    names.push(descAsc.rootName);
    midis.push(rootMidi);
    return { names: names, midis: midis, scaleName: descScaleName };
  }

  var KEY_SIG_SHARP_PCS = [5, 0, 7, 2, 9, 4, 11];
  var KEY_SIG_FLAT_PCS = [11, 4, 9, 2, 7, 0, 5];

  function scaleKeySignature(rootPc, scaleName, pref) {
    var scale = scaleByName(scaleName);
    if (!scale) return null;
    var parentPc = scaleParentMajorPc(mod12(rootPc), scale);
    if (parentPc === null) return null;
    var major = majorKeySpelling(parentPc, pref);
    if (!major) return null;
    var accByLetter = {};
    for (var i = 0; i < major.names.length; i++) {
      var name = major.names[i];
      var letter = name.charAt(0);
      var accStr = name.slice(1);
      var acc = 0;
      if (accStr === '♯') acc = 1;
      else if (accStr === '♭') acc = -1;
      else if (accStr === '♯♯' || accStr === '♭♭') return null;
      var prev = accByLetter[letter];
      if (prev === undefined) accByLetter[letter] = acc;
      else if (prev !== acc) return null;
    }
    var sharps = [];
    var flats = [];
    Object.keys(accByLetter).forEach(function (letter) {
      var pc = LETTER_NATURAL[letter];
      var acc = accByLetter[letter];
      if (acc === 1) sharps.push(pc);
      else if (acc === -1) flats.push(pc);
    });
    if (sharps.length && flats.length) return null;
    if (sharps.length) {
      sharps.sort(function (a, b) { return KEY_SIG_SHARP_PCS.indexOf(a) - KEY_SIG_SHARP_PCS.indexOf(b); });
      return { kind: 'sharp', pcs: sharps };
    }
    if (flats.length) {
      flats.sort(function (a, b) { return KEY_SIG_FLAT_PCS.indexOf(a) - KEY_SIG_FLAT_PCS.indexOf(b); });
      return { kind: 'flat', pcs: flats };
    }
    return { kind: 'none', pcs: [] };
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

  function noteName(midi, pref) {
    var pc = mod12(midi);
    var oct = Math.floor(midi / 12) - 1;
    var cands = SPELL_ROOT_CANDIDATES[pc];
    var letter = PITCH_CLASS_NAMES[pc].charAt(0);
    var acc = PITCH_CLASS_NAMES[pc].indexOf('♯') !== -1 ? 1 : 0;
    if (cands && cands.length > 1) {
      if (pref === 'flat') {
        for (var i = 0; i < cands.length; i++) if (cands[i][1] < 0) { letter = cands[i][0]; acc = cands[i][1]; break; }
      } else if (pref === 'sharp') {
        for (var j = 0; j < cands.length; j++) if (cands[j][1] > 0) { letter = cands[j][0]; acc = cands[j][1]; break; }
      }
    }
    var pcName = letter + accidentalString(acc);
    return { midi: midi, pc: pc, octave: oct, pcName: pcName, name: pcName + oct };
  }

  function chordInfo(midis, spellPref) {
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
          var spelling = spellChordSpelling(rootPc, type.name, spellPref);
          return {
            recognized: true,
            name: type.name,
            rootName: spelling ? spelling.rootName : PITCH_CLASS_NAMES[rootPc],
            rootPc: rootPc,
            inversion: bassIndex >= 0 ? INVERSION_NAMES[bassIndex] : '',
            bassPc: bassPc,
            pcs: pcs,
            notes: midis.map(function (m) { return spellMidiNote(m, spelling); })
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
      notes: midis.map(function (m) { return noteName(m, spellPref); })
    };
  }

  function chordDisplayName(midis, spellPref) {
    var info = chordInfo(midis, spellPref);
    if (!info) return '';
    if (!info.recognized) {
      return '无法识别：' + info.notes.map(function (n) { return n.name; }).join(' ');
    }
    return info.name + '(' + info.inversion + ')';
  }

  function chordSymbol(rootName, typeName) {
    var suffix = CHORD_SYMBOL_SUFFIX[typeName];
    if (typeof suffix === 'undefined') return rootName;
    return rootName + suffix;
  }

  function chordSymbolExplanation(typeName) {
    var map = {
      '大三和弦': '大三度 + 纯五度',
      '小三和弦': '- 表示小三度',
      '增三和弦': '+ 表示增五度',
      '减三和弦': '° 表示减三度与减五度',
      '挂二和弦': 'sus2 表示用大二度替代三度',
      '挂四和弦': 'sus4 表示用纯四度替代三度',
      '大七和弦': '△ 表示大七度',
      '小七和弦': '- 表示小三度，7 表示小七度',
      '属七和弦': '大三度 + 小七度',
      '减七和弦': '° 表示减三度，7 表示减七度',
      '半减七和弦': 'ø 表示减五度，7 表示小七度',
      '小大七和弦': '- 表示小三度，△ 表示大七度',
      '增大七和弦': '+ 表示增五度，△ 表示大七度',
      '大六和弦': '6 表示大六度',
      '小六和弦': '- 表示小三度，6 表示大六度',
      '大九和弦': '△ 表示大七度，9 表示大九度',
      '属九和弦': '大三度 + 小七度，9 表示大九度',
      '小九和弦': '- 表示小三度，9 表示大九度',
      '属十一和弦': '大三度 + 小七度，11 表示纯十一度',
      '小十一和弦': '- 表示小三度，11 表示纯十一度',
      '属十三和弦': '大三度 + 小七度，13 表示大十三度',
      '小十三和弦': '- 表示小三度，13 表示大十三度',
      '属七挂四和弦': '7 表示小七度，sus 表示用纯四度替代三度',
      '属七挂二和弦': '7 表示小七度，sus2 表示用大二度替代三度',
      '属九挂二和弦': '9 表示大九度，sus2 表示用大二度替代三度',
      '属九挂四和弦': '9 表示大九度，sus 表示用纯四度替代三度',
      '属十一挂二和弦': '11 表示纯十一度，sus2 表示用大二度替代三度',
      '属十一挂四和弦': '11 表示纯十一度，sus 表示用纯四度替代三度',
      '属十三挂二和弦': '13 表示大十三度，sus2 表示用大二度替代三度',
      '属十三挂四和弦': '13 表示大十三度，sus 表示用纯四度替代三度'
    };
    return map[typeName] || '';
  }

  function romanNumeralForChord(rootPc, typeName, key) {
    if (rootPc === null || rootPc === undefined || typeof CHORD_SYMBOL_SUFFIX[typeName] === 'undefined') return '';
    var scale = keyScale(key);
    var tonic = key ? mod12(key.tonic) : 0;
    var degree = 0;
    var accidental = '';
    var bestDist = 99;
    for (var i = 0; i < 7; i++) {
      var delta = mod12(rootPc - (tonic + scale[i]));
      var dist = delta > 6 ? delta - 12 : delta;
      var absd = Math.abs(dist);
      if (absd < bestDist || (absd === bestDist && dist === -1)) {
        bestDist = absd;
        degree = i;
        accidental = dist === 1 ? '♯' : (dist === -1 ? '♭' : '');
      }
    }
    var base = ROMAN_DEGREE_BASE[degree];
    var suffix = ROMAN_QUALITY_SUFFIX[typeName] || '';
    if (ROMAN_LOWERCASE[typeName]) base = base.toLowerCase();
    return accidental + base + suffix;
  }

  function nearestTargetPc(pc, targetPcs) {
    var best = targetPcs[0];
    var bestAbs = 99;
    var bestSigned = 0;
    for (var i = 0; i < targetPcs.length; i++) {
      var delta = mod12(targetPcs[i] - pc);
      var signed = delta > 6 ? delta - 12 : delta;
      var absd = Math.abs(signed);
      if (absd < bestAbs || (absd === bestAbs && signed < bestSigned)) {
        bestAbs = absd;
        bestSigned = signed;
        best = targetPcs[i];
      }
    }
    return mod12(best);
  }

  function seventhResolution(rootPc, typeName) {
    if (rootPc === null || rootPc === undefined) return null;
    var defs = {
      '属七和弦': { targetRoot: 5, targetType: '大三和弦', canonical: [{ from: 0, to: 5 }, { from: 4, to: 5 }, { from: 7, to: 5 }, { from: 10, to: 9 }] },
      '减七和弦': { targetRoot: 1, targetType: '大三和弦', nearest: true },
      '半减七和弦': { targetRoot: 5, targetType: '大三和弦', nearest: true }
    };
    var def = defs[typeName];
    if (!def) return null;
    var type = chordTypeByName(typeName);
    var targetRootPc = mod12(rootPc + def.targetRoot);
    var targetPcs = [mod12(targetRootPc), mod12(targetRootPc + 4), mod12(targetRootPc + 7)];
    var moves;
    if (def.canonical) {
      moves = def.canonical.map(function (mv) {
        return { from: mod12(rootPc + mv.from), to: mod12(rootPc + mv.to) };
      });
    } else {
      moves = type.pcs.map(function (pc) {
        return { from: mod12(rootPc + pc), to: nearestTargetPc(mod12(rootPc + pc), targetPcs) };
      });
    }
    return { targetRootPc: targetRootPc, targetTypeName: def.targetType, moves: moves };
  }

  var SYMBOL_SUFFIX_ALIASES = [
    { re: /^(m|min|-)$/, type: '小三和弦' },
    { re: /^(\+|aug|Aug)$/, type: '增三和弦' },
    { re: /^(dim|°|o)$/, type: '减三和弦' },
    { re: /^(sus2|Sus2)$/, type: '挂二和弦' },
    { re: /^(sus4|Sus4)$/, type: '挂四和弦' },
    { re: /^(maj7|Maj7|M7|Δ7|Δ|△7|△|ma7)$/, type: '大七和弦' },
    { re: /^(m7|min7|-7)$/, type: '小七和弦' },
    { re: /^7$/, type: '属七和弦' },
    { re: /^(dim7|°7|o7)$/, type: '减七和弦' },
    { re: /^(m7b5|m7♭5|m7-5|ø7|ø)$/, type: '半减七和弦' },
    { re: /^(mM7|mMaj7|mΔ7|m△7|-△7|-Δ7|-M7|-maj7|minmaj7|minMaj7)$/, type: '小大七和弦' },
    { re: /^(\+M7|\+△7|\+Δ7|augM7|maj7\+5|maj7#5|maj7♯5|Δ7\+5|△7\+5)$/, type: '增大七和弦' },
    { re: /^6$/, type: '大六和弦' },
    { re: /^(-6|m6|min6)$/, type: '小六和弦' },
    { re: /^(△9|Δ9|maj9|Maj9|M9)$/, type: '大九和弦' },
    { re: /^9$/, type: '属九和弦' },
    { re: /^(-9|m9|min9)$/, type: '小九和弦' },
    { re: /^11$/, type: '属十一和弦' },
    { re: /^(-11|m11|min11)$/, type: '小十一和弦' },
    { re: /^13$/, type: '属十三和弦' },
    { re: /^(-13|m13|min13)$/, type: '小十三和弦' },
    { re: /^(7sus|7sus4|sus7)$/, type: '属七挂四和弦' },
    { re: /^7sus2$/, type: '属七挂二和弦' },
    { re: /^9sus2$/, type: '属九挂二和弦' },
    { re: /^(9sus4|9sus)$/, type: '属九挂四和弦' },
    { re: /^11sus2$/, type: '属十一挂二和弦' },
    { re: /^11sus4$/, type: '属十一挂四和弦' },
    { re: /^13sus2$/, type: '属十三挂二和弦' },
    { re: /^(13sus4|13sus)$/, type: '属十三挂四和弦' }
  ];

  function parseSymbol(text) {
    if (typeof text !== 'string') return null;
    var m = text.trim().match(/^([A-Ga-g])([#♯b♭]?)\s*(.*)$/);
    if (!m) return { error: '无法解析：请使用如 C、C-7、C△7、B♭7 的记号' };
    var base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
    var acc = (m[2] === '#' || m[2] === '♯') ? 1 : ((m[2] === 'b' || m[2] === '♭') ? -1 : 0);
    var rootPc = mod12(base + acc);
    var symbolRoot = m[1].toUpperCase() + (acc === 1 ? '♯' : (acc === -1 ? '♭' : ''));
    var rootName = symbolRoot;
    var suffix = m[3].replace(/\s+/g, '');
    var typeName = null;
    if (suffix === '') {
      typeName = '大三和弦';
    } else if (Object.prototype.hasOwnProperty.call(CHORD_SYMBOL_SUFFIX, suffix)) {
      typeName = suffix;
    } else {
      for (var i = 0; i < SYMBOL_SUFFIX_ALIASES.length; i++) {
        if (SYMBOL_SUFFIX_ALIASES[i].re.test(suffix)) { typeName = SYMBOL_SUFFIX_ALIASES[i].type; break; }
      }
    }
    if (!typeName) return { error: '无法识别的和弦后缀：' + m[3] };
    return { rootPc: rootPc, rootName: rootName, rootHint: symbolRoot, typeName: typeName, symbol: chordSymbol(symbolRoot, typeName) };
  }

  function spellRootHintForDegree(key, degreeValue, rootPc) {
    var tName = (key && key.name) ? key.name : 'C大调';
    var tm = tName.match(/^([A-G])/);
    var tLetter = tm ? tm[1] : 'C';
    var letterIdx = ((LETTER_INDEX[tLetter] + degreeValue) % 7 + 7) % 7;
    var letter = LETTERS[letterIdx];
    var natural = LETTER_NATURAL[letter];
    var delta = rootPc - natural;
    var d = ((delta % 12) + 12) % 12;
    if (d > 6) d -= 12;
    return letter + accidentalString(d);
  }

  function parseRomanNumeral(text, key) {
    if (typeof text !== 'string') return null;
    var t = text.trim().replace(/\s+/g, '');
    var m = t.match(/^([#♯b♭]?)(III|VII|II|IV|VI|I|V|iii|vii|ii|iv|vi|i|v)(.*)$/);
    if (!m) return { error: '无法解析：请使用如 V7、ii、♭VII 的级数' };
    var acc = (m[1] === '#' || m[1] === '♯') ? 1 : ((m[1] === 'b' || m[1] === '♭') ? -1 : 0);
    var roman = m[2];
    var isLower = roman === roman.toLowerCase() && roman !== roman.toUpperCase();
    var degreeValue = { I: 0, II: 1, III: 2, IV: 3, V: 4, VI: 5, VII: 6 }[roman.toUpperCase()];
    var suffix = m[3];
    var typeName = null;
    if (suffix === '') typeName = isLower ? '小三和弦' : '大三和弦';
    else if (suffix === '+') typeName = '增三和弦';
    else if (suffix === '°') typeName = '减三和弦';
    else if (suffix === 'sus2') typeName = '挂二和弦';
    else if (suffix === 'sus4') typeName = '挂四和弦';
    else if (suffix === '7') typeName = isLower ? '小七和弦' : '属七和弦';
    else if (suffix === 'maj7' || suffix === 'M7' || suffix === 'Δ7') typeName = isLower ? '小大七和弦' : '大七和弦';
    else if (suffix === '°7' || suffix === 'o7') typeName = '减七和弦';
    else if (suffix === 'ø7' || suffix === 'ø') typeName = '半减七和弦';
    else if (suffix === '+maj7' || suffix === '+M7' || suffix === 'maj7♯5' || suffix === 'maj7#5') typeName = '增大七和弦';
    else if (suffix === 'm7' || suffix === '-7') typeName = '小七和弦';
    else if (suffix === '6') typeName = isLower ? '小六和弦' : '大六和弦';
    else if (suffix === '9') typeName = isLower ? '小九和弦' : '属九和弦';
    else if (suffix === 'maj9' || suffix === 'M9' || suffix === '△9' || suffix === 'Δ9') typeName = '大九和弦';
    else if (suffix === '11') typeName = isLower ? '小十一和弦' : '属十一和弦';
    else if (suffix === '13') typeName = isLower ? '小十三和弦' : '属十三和弦';
    else if (suffix === '7sus' || suffix === '7sus4') typeName = '属七挂四和弦';
    else if (suffix === '7sus2') typeName = '属七挂二和弦';
    else if (suffix === '9sus2') typeName = '属九挂二和弦';
    else if (suffix === '9sus' || suffix === '9sus4') typeName = '属九挂四和弦';
    else if (suffix === '11sus2') typeName = '属十一挂二和弦';
    else if (suffix === '11sus4') typeName = '属十一挂四和弦';
    else if (suffix === '13sus2') typeName = '属十三挂二和弦';
    else if (suffix === '13sus' || suffix === '13sus4') typeName = '属十三挂四和弦';
    if (!typeName) return { error: '无法识别的级数后缀：' + m[3] };
    var scale = keyScale(key);
    var tonic = key ? mod12(key.tonic) : 0;
    var rootPc = mod12(tonic + scale[degreeValue] + acc);
    var rootHint = spellRootHintForDegree(key, degreeValue, rootPc);
    var rootName = rootHint;
    return { rootPc: rootPc, rootName: rootName, rootHint: rootHint, typeName: typeName, symbol: chordSymbol(rootName, typeName) };
  }

  var Analysis = {
    PITCH_CLASS_NAMES: PITCH_CLASS_NAMES,
    INTERVAL_TABLE: INTERVAL_TABLE,
    CHORD_TYPES: CHORD_TYPES,
    INVERSION_NAMES: INVERSION_NAMES,
    mod12: mod12,
    midiToNote: midiToNote,
    noteName: noteName,
    spellChordSpelling: spellChordSpelling,
    spellChordToneNames: spellChordToneNames,
    accidentalString: accidentalString,
    SCALES: SCALES,
    spellScaleNames: spellScaleNames,
    scaleStructure: scaleStructure,
    scaleDescending: scaleDescending,
    scaleKeySignature: scaleKeySignature,
    LETTER_NATURAL: LETTER_NATURAL,
    parseNote: parseNote,
    intervalNameFromSemitones: intervalNameFromSemitones,
    intervalBetween: intervalBetween,
    frequencyToMidi: frequencyToMidi,
    midiToFrequency: midiToFrequency,
    chordInfo: chordInfo,
    chordDisplayName: chordDisplayName,
    CHORD_SYMBOL_SUFFIX: CHORD_SYMBOL_SUFFIX,
    KEYS: KEYS,
    MAJOR_SCALE: MAJOR_SCALE,
    HARMONIC_MINOR_SCALE: HARMONIC_MINOR_SCALE,
    findKey: findKey,
    chordTypeByName: chordTypeByName,
    chordSymbol: chordSymbol,
    chordSymbolExplanation: chordSymbolExplanation,
    romanNumeralForChord: romanNumeralForChord,
    seventhResolution: seventhResolution,
    parseSymbol: parseSymbol,
    parseRomanNumeral: parseRomanNumeral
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

    // ---- 扩展和弦断言（六/九/十一/十三/挂留） ----
    assertChord([60, 64, 67, 69], '大六和弦', '原位');
    assertChord([60, 63, 67, 69], '小六和弦', '原位');
    assertChord([60, 62, 64, 67, 71], '大九和弦', '原位');
    assertChord([60, 62, 64, 67, 70], '属九和弦', '原位');
    assertChord([60, 62, 63, 67, 70], '小九和弦', '原位');
    assertChord([60, 62, 64, 65, 67, 70], '属十一和弦', '原位');
    assertChord([60, 62, 63, 65, 67, 70], '小十一和弦', '原位');
    assertChord([60, 62, 64, 65, 67, 69, 70], '属十三和弦', '原位');
    assertChord([60, 62, 63, 65, 67, 69, 70], '小十三和弦', '原位');
    assertChord([60, 65, 67, 70], '属七挂四和弦', '原位');
    assertChord([60, 62, 67, 70], '属七挂二和弦', '原位');
    assertChord([60, 62, 67, 70, 74], '属七挂二和弦', '原位');
    assertChord([60, 62, 65, 67, 70], '属九挂四和弦', '原位');
    assertChord([60, 62, 65, 67, 69, 70], '属十三挂四和弦', '原位');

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
    check('拼写 C减三 音名', spellChordToneNames(0, '减三和弦').join(' '), 'C E♭ G♭');
    check('拼写 C减三 rootName', chordInfo([60, 63, 66]).rootName, 'C');
    check('拼写 C减三 notes', chordInfo([60, 63, 66]).notes.map(function (n) { return n.name; }).join(' '), 'C4 E♭4 G♭4');
    check('拼写 Bb属七 音名', spellChordToneNames(10, '属七和弦').join(' '), 'B♭ D F A♭');
    check('拼写 Bb属七 rootName', chordInfo([58, 62, 65, 68]).rootName, 'B♭');
    check('拼写 Eb大三 音名', spellChordToneNames(3, '大三和弦').join(' '), 'E♭ G B♭');
    check('拼写 Db大三 音名', spellChordToneNames(1, '大三和弦').join(' '), 'D♭ F A♭');
    check('拼写 F#小三 音名', spellChordToneNames(6, '小三和弦').join(' '), 'F♯ A C♯');
    check('拼写 B大三 音名', spellChordToneNames(11, '大三和弦').join(' '), 'B D♯ F♯');
    check('拼写 C属七 音名', spellChordToneNames(0, '属七和弦').join(' '), 'C E G B♭');
    check('拼写 Ab半减七(自动)', spellChordToneNames(8, '半减七和弦').join(' '), 'G♯ B D F♯');
    check('拼写 Ab半减七(显式Ab)', spellChordToneNames(8, '半减七和弦', 'A♭').join(' '), 'A♭ C♭ E♭♭ G♭');
    check('拼写 Ab半减七(显式G#)', spellChordToneNames(8, '半减七和弦', 'G♯').join(' '), 'G♯ B D F♯');
    check('拼写 Ab半减七(flat偏好)', spellChordToneNames(8, '半减七和弦', 'flat').join(' '), 'A♭ C♭ E♭♭ G♭');
    check('拼写 Ab半减七(sharp偏好)', spellChordToneNames(8, '半减七和弦', 'sharp').join(' '), 'G♯ B D F♯');
    check('识别 Ab半减七 flat偏好 rootName', chordInfo([56, 59, 62, 66], 'flat').rootName, 'A♭');
    check('识别 Ab半减七 flat偏好 notes', chordInfo([56, 59, 62, 66], 'flat').notes.map(function (n) { return n.name; }).join(' '), 'A♭3 C♭3 E♭♭4 G♭4');
    check('识别 Ab半减七 sharp偏好 rootName', chordInfo([56, 59, 62, 66], 'sharp').rootName, 'G♯');
    check('noteName 66 flat偏好', noteName(66, 'flat').name, 'G♭4');
    check('noteName 66 sharp偏好', noteName(66, 'sharp').name, 'F♯4');
    check('音阶 C自然大调', spellScaleNames(0, '自然大调').names.join(' '), 'C D E F G A B');
    check('音阶 E♭自然大调', spellScaleNames(3, '自然大调').names.join(' '), 'E♭ F G A♭ B♭ C D');
    check('音阶 D♭自然大调', spellScaleNames(1, '自然大调').names.join(' '), 'D♭ E♭ F G♭ A♭ B♭ C');
    check('音阶 A旋律小调', spellScaleNames(9, '旋律小调').names.join(' '), 'A B C D E F♯ G♯');
    check('音阶 C和声小调', spellScaleNames(0, '和声小调').names.join(' '), 'C D E♭ F G A♭ B');
    check('音阶 D多利亚', spellScaleNames(2, '多利亚 Dorian').names.join(' '), 'D E F G A B C');
    check('音阶 C宫调式五声', spellScaleNames(0, '宫调式（五声）').names.join(' '), 'C D E G A');
    check('音阶 C商调式五声', spellScaleNames(0, '商调式（五声）').names.join(' '), 'C D F G B♭');
    check('音阶 C角调式五声', spellScaleNames(0, '角调式（五声）').names.join(' '), 'C E♭ F A♭ B♭');
    check('音阶 C徵调式五声', spellScaleNames(0, '徵调式（五声）').names.join(' '), 'C D F G A');
    check('音阶 C羽调式五声', spellScaleNames(0, '羽调式（五声）').names.join(' '), 'C E♭ F G B♭');
    check('音阶 C宫调式七声', spellScaleNames(0, '宫调式（七声清乐）').names.join(' '), 'C D E F G A B');
    check('音阶 C商调式七声', spellScaleNames(0, '商调式（七声清乐）').names.join(' '), 'C D E♭ F G A B♭');
    check('音阶 C角调式七声', spellScaleNames(0, '角调式（七声清乐）').names.join(' '), 'C D♭ E♭ F G A♭ B♭');
    check('音阶 C清角调式七声', spellScaleNames(0, '清角调式（七声清乐）').names.join(' '), 'C D E F♯ G A B');
    check('音阶 C徵调式七声', spellScaleNames(0, '徵调式（七声清乐）').names.join(' '), 'C D E F G A B♭');
    check('音阶 C羽调式七声', spellScaleNames(0, '羽调式（七声清乐）').names.join(' '), 'C D E♭ F G A♭ B♭');
    check('音阶 C变宫调式七声', spellScaleNames(0, '变宫调式（七声清乐）').names.join(' '), 'C D♭ E♭ F G♭ A♭ B♭');
    check('音阶 C宫调式雅乐', spellScaleNames(0, '宫调式（雅乐）').names.join(' '), 'C D E F♯ G A B');
    check('音阶 C商调式雅乐', spellScaleNames(0, '商调式（雅乐）').names.join(' '), 'C D E F G A B♭');
    check('音阶 C宫调式燕乐', spellScaleNames(0, '宫调式（燕乐）').names.join(' '), 'C D E F G A B♭');
    check('音阶 C羽调式燕乐', spellScaleNames(0, '羽调式（燕乐）').names.join(' '), 'C D♭ E♭ F G A♭ B♭');
    check('音阶 D♭自然大调(强制降)', spellScaleNames(1, '自然大调', 'flat').names.join(' '), 'D♭ E♭ F G♭ A♭ B♭ C');
    check('音阶 C♯自然大调(强制升)', spellScaleNames(1, '自然大调', 'sharp').names.join(' '), 'C♯ D♯ E♯ F♯ G♯ A♯ B♯');
    check('音阶 C♭自然大调(强制降)', spellScaleNames(11, '自然大调', 'flat').names.join(' '), 'C♭ D♭ E♭ F♭ G♭ A♭ B♭');
    check('和弦拼写 C♭大三', spellChordToneNames(11, '大三和弦', 'C♭').join(' '), 'C♭ E♭ G♭');
    check('和弦拼写 B♯大三', spellChordToneNames(0, '大三和弦', 'B♯').join(' '), 'B♯ D♯♯ F♯♯');
    check('音阶结构 雅乐宫', scaleStructure('宫调式（雅乐）').join('、'), '大二度、大二度、大二度、小二度、大二度、大二度、小二度');
    check('音阶结构 燕乐宫', scaleStructure('宫调式（燕乐）').join('、'), '大二度、大二度、小二度、大二度、大二度、小二度、大二度');
    check('音阶结构 自然大调', scaleStructure('自然大调').join('、'), '大二度、大二度、小二度、大二度、大二度、大二度、小二度');
    check('音阶下行 C旋律小调', scaleDescending(0, '旋律小调').names.join(' '), 'C B♭ A♭ G F E♭ D C');
    check('音阶下行 C旋律大调', scaleDescending(0, '旋律大调').names.join(' '), 'C B A G F E D C');
    check('音阶下行 C多利亚', scaleDescending(0, '多利亚 Dorian').names.join(' '), 'C B♭ A G F E♭ D C');
    check('音阶下行midi G自然大调', scaleDescending(7, '自然大调').midis.join(','), '79,78,76,74,72,71,69,67');
    check('音阶下行midi C♭自然大调', scaleDescending(11, '自然大调', 'flat').midis.join(','), '71,70,68,66,64,63,61,59');
    check('音阶下行midi G旋律小调', scaleDescending(7, '旋律小调').midis.join(','), '79,77,75,74,72,70,69,67');
    check('frequencyToMidi A4(440Hz)', frequencyToMidi(440), 69);
    check('midiToFrequency 69', Math.round(midiToFrequency(69) * 10) / 10, 440);

    // ---- 显示名 ----
    check('显示名 C+E+G', chordDisplayName([60, 64, 67]), '大三和弦(原位)');
    check('显示名 无法识别', chordDisplayName([60, 61, 62]), '无法识别：C4 C♯4 D4');

    // ---- 和弦记号（The Real Book / iReal Pro 标记法） ----
    check('记号 C大三', chordSymbol('C', '大三和弦'), 'C');
    check('记号 A小七(RealBook)', chordSymbol('A', '小七和弦'), 'A-7');
    check('记号 B半减七(RealBook)', chordSymbol('B', '半减七和弦'), 'Bø7');
    check('记号 C增大七(RealBook)', chordSymbol('C', '增大七和弦'), 'C+△7');
    check('记号 G大七(RealBook)', chordSymbol('G', '大七和弦'), 'G△7');
    check('记号 C减三(RealBook)', chordSymbol('C', '减三和弦'), 'C°');
    check('记号 C小大七(RealBook)', chordSymbol('C', '小大七和弦'), 'C-△7');
    check('记号解释 小三和弦', chordSymbolExplanation('小三和弦'), '- 表示小三度');
    check('记号解释 半减七和弦', chordSymbolExplanation('半减七和弦'), 'ø 表示减五度，7 表示小七度');
    check('记号 C大六', chordSymbol('C', '大六和弦'), 'C6');
    check('记号 A小六', chordSymbol('A', '小六和弦'), 'A-6');
    check('记号 C属九', chordSymbol('C', '属九和弦'), 'C9');
    check('记号 C大九', chordSymbol('C', '大九和弦'), 'C△9');
    check('记号 C属十三', chordSymbol('C', '属十三和弦'), 'C13');
    check('记号 C属七挂四', chordSymbol('C', '属七挂四和弦'), 'C7sus');
    check('记号 C属七挂二', chordSymbol('C', '属七挂二和弦'), 'C7sus2');
    check('记号解释 属七挂二和弦', chordSymbolExplanation('属七挂二和弦'), '7 表示小七度，sus2 表示用大二度替代三度');
    check('记号 C属九挂二', chordSymbol('C', '属九挂二和弦'), 'C9sus2');
    check('记号 C属九挂四', chordSymbol('C', '属九挂四和弦'), 'C9sus4');
    check('记号 C属十一挂二', chordSymbol('C', '属十一挂二和弦'), 'C11sus2');
    check('记号 C属十一挂四', chordSymbol('C', '属十一挂四和弦'), 'C11sus4');
    check('记号 C属十三挂二', chordSymbol('C', '属十三挂二和弦'), 'C13sus2');
    check('记号 C属十三挂四', chordSymbol('C', '属十三挂四和弦'), 'C13sus4');
    check('记号解释 属九挂四和弦', chordSymbolExplanation('属九挂四和弦'), '9 表示大九度，sus 表示用纯四度替代三度');
    check('记号解释 属十三挂二和弦', chordSymbolExplanation('属十三挂二和弦'), '13 表示大十三度，sus2 表示用大二度替代三度');
    check('记号解释 大六和弦', chordSymbolExplanation('大六和弦'), '6 表示大六度');

    // ---- 级数标记 ----
    var cMajor = { tonic: 0, mode: 'major' };
    var aMinor = { tonic: 9, mode: 'minor' };
    check('级数 C大三/C大调', romanNumeralForChord(0, '大三和弦', cMajor), 'I');
    check('级数 Dm7/C大调', romanNumeralForChord(2, '小七和弦', cMajor), 'ii7');
    check('级数 G7/C大调', romanNumeralForChord(7, '属七和弦', cMajor), 'V7');
    check('级数 D♭大三/C大调', romanNumeralForChord(1, '大三和弦', cMajor), '♭II');
    check('级数 B减三/C大调', romanNumeralForChord(11, '减三和弦', cMajor), 'vii°');
    check('级数 E大三/A小调', romanNumeralForChord(4, '大三和弦', aMinor), 'V');
    check('级数 G♯减三/A小调', romanNumeralForChord(8, '减三和弦', aMinor), 'vii°');
    check('级数 C大六/C大调', romanNumeralForChord(0, '大六和弦', cMajor), 'I6');
    check('级数 D小九/C大调', romanNumeralForChord(2, '小九和弦', cMajor), 'ii9');
    check('级数 G属九/C大调', romanNumeralForChord(7, '属九和弦', cMajor), 'V9');
    check('级数 G属十三/C大调', romanNumeralForChord(7, '属十三和弦', cMajor), 'V13');
    check('级数 G属七挂四/C大调', romanNumeralForChord(7, '属七挂四和弦', cMajor), 'V7sus');
    check('级数 G属七挂二/C大调', romanNumeralForChord(7, '属七挂二和弦', cMajor), 'V7sus2');
    check('级数 G属九挂四/C大调', romanNumeralForChord(7, '属九挂四和弦', cMajor), 'V9sus4');
    check('级数 G属十三挂二/C大调', romanNumeralForChord(7, '属十三挂二和弦', cMajor), 'V13sus2');

    // ---- 记号反查 ----
    var ps1 = parseSymbol('Cmaj7');
    check('反查 Cmaj7 根音', ps1.rootPc, 0);
    check('反查 Cmaj7 类型', ps1.typeName, '大七和弦');
    check('反查 Cmaj7 记号(RealBook)', ps1.symbol, 'C△7');
    var ps2 = parseSymbol('Bb7');
    check('反查 Bb7 根音', ps2.rootPc, 10);
    check('反查 Bb7 类型', ps2.typeName, '属七和弦');
    check('反查 Bb7 记号', ps2.symbol, 'B♭7');
    check('反查 Bb7 rootHint', ps2.rootHint, 'B♭');
    check('反查 Bb7 音名', spellChordToneNames(ps2.rootPc, ps2.typeName, ps2.rootHint).join(' '), 'B♭ D F A♭');
    var ps3 = parseSymbol('C大三和弦');
    check('反查 中文记号 类型', ps3.typeName, '大三和弦');
    var ps4 = parseSymbol('Am7');
    check('反查 Am7 类型', ps4.typeName, '小七和弦');
    check('反查 Am7 记号(RealBook)', ps4.symbol, 'A-7');
    var ps5 = parseSymbol('C-');
    check('反查 C- 类型', ps5.typeName, '小三和弦');
    check('反查 C- 记号', ps5.symbol, 'C-');
    var ps6 = parseSymbol('C△7');
    check('反查 C△7 类型', ps6.typeName, '大七和弦');
    check('反查 C△7 记号', ps6.symbol, 'C△7');
    var ps7 = parseSymbol('Cø7');
    check('反查 Cø7 类型', ps7.typeName, '半减七和弦');
    check('反查 Cø7 记号', ps7.symbol, 'Cø7');
    var ps8 = parseSymbol('C-△7');
    check('反查 C-△7 类型', ps8.typeName, '小大七和弦');
    check('反查 C-△7 记号', ps8.symbol, 'C-△7');
    var ps9 = parseSymbol('C6');
    check('反查 C6 类型', ps9.typeName, '大六和弦');
    check('反查 C6 记号', ps9.symbol, 'C6');
    var ps10 = parseSymbol('C-6');
    check('反查 C-6 类型', ps10.typeName, '小六和弦');
    var ps11 = parseSymbol('C△9');
    check('反查 C△9 类型', ps11.typeName, '大九和弦');
    var ps12 = parseSymbol('C9');
    check('反查 C9 类型', ps12.typeName, '属九和弦');
    var ps13 = parseSymbol('C13');
    check('反查 C13 类型', ps13.typeName, '属十三和弦');
    check('反查 C13 记号', ps13.symbol, 'C13');
    var ps14 = parseSymbol('Bb13');
    check('反查 Bb13 根音', ps14.rootPc, 10);
    var ps15 = parseSymbol('C7sus');
    check('反查 C7sus 类型', ps15.typeName, '属七挂四和弦');
    var ps16 = parseSymbol('C7sus2');
    check('反查 C7sus2 类型', ps16.typeName, '属七挂二和弦');
    check('反查 C7sus2 记号', ps16.symbol, 'C7sus2');
    var ps17 = parseSymbol('C9sus2');
    check('反查 C9sus2 类型', ps17.typeName, '属九挂二和弦');
    check('反查 C9sus2 记号', ps17.symbol, 'C9sus2');
    var ps18 = parseSymbol('C9sus4');
    check('反查 C9sus4 类型', ps18.typeName, '属九挂四和弦');
    check('反查 C9sus4 记号', ps18.symbol, 'C9sus4');
    var ps19 = parseSymbol('C11sus2');
    check('反查 C11sus2 类型', ps19.typeName, '属十一挂二和弦');
    var ps20 = parseSymbol('C11sus4');
    check('反查 C11sus4 类型', ps20.typeName, '属十一挂四和弦');
    var ps21 = parseSymbol('C13sus2');
    check('反查 C13sus2 类型', ps21.typeName, '属十三挂二和弦');
    var ps22 = parseSymbol('C13sus4');
    check('反查 C13sus4 类型', ps22.typeName, '属十三挂四和弦');
    var ps23 = parseSymbol('C9sus');
    check('反查 C9sus 类型', ps23.typeName, '属九挂四和弦');
    var psBad = parseSymbol('H7');
    check('反查 非法记号返回error', !!psBad.error, true);

    // ---- 级数反查 ----
    var pr1 = parseRomanNumeral('V7', cMajor);
    check('级数反查 V7 根音', pr1.rootPc, 7);
    check('级数反查 V7 类型', pr1.typeName, '属七和弦');
    var pr2 = parseRomanNumeral('ii', cMajor);
    check('级数反查 ii 根音', pr2.rootPc, 2);
    check('级数反查 ii 类型', pr2.typeName, '小三和弦');
    var pr3 = parseRomanNumeral('♭VII', cMajor);
    check('级数反查 ♭VII 根音', pr3.rootPc, 10);
    check('级数反查 ♭VII 类型', pr3.typeName, '大三和弦');
    check('级数反查 ♭VII rootHint', pr3.rootHint, 'B♭');
    check('级数反查 ♭VII 音名', spellChordToneNames(pr3.rootPc, pr3.typeName, pr3.rootHint).join(' '), 'B♭ D F');
    var prEb = parseRomanNumeral('iii', findKey('E♭大调'));
    check('级数反查 Eb大调 iii rootHint', prEb.rootHint, 'G');
    check('级数反查 Eb大调 iii 音名', spellChordToneNames(prEb.rootPc, prEb.typeName, prEb.rootHint).join(' '), 'G B♭ D');
    var pr4 = parseRomanNumeral('V9', cMajor);
    check('级数反查 V9 根音', pr4.rootPc, 7);
    check('级数反查 V9 类型', pr4.typeName, '属九和弦');
    var pr5 = parseRomanNumeral('ii9', cMajor);
    check('级数反查 ii9 根音', pr5.rootPc, 2);
    check('级数反查 ii9 类型', pr5.typeName, '小九和弦');
    var pr6 = parseRomanNumeral('V13', cMajor);
    check('级数反查 V13 类型', pr6.typeName, '属十三和弦');
    var pr7 = parseRomanNumeral('V7sus2', cMajor);
    check('级数反查 V7sus2 根音', pr7.rootPc, 7);
    check('级数反查 V7sus2 类型', pr7.typeName, '属七挂二和弦');
    var pr8 = parseRomanNumeral('V9sus4', cMajor);
    check('级数反查 V9sus4 根音', pr8.rootPc, 7);
    check('级数反查 V9sus4 类型', pr8.typeName, '属九挂四和弦');
    var pr9 = parseRomanNumeral('V13sus2', cMajor);
    check('级数反查 V13sus2 根音', pr9.rootPc, 7);
    check('级数反查 V13sus2 类型', pr9.typeName, '属十三挂二和弦');

    // ---- 七和弦解决 ----
    var res = seventhResolution(7, '属七和弦');
    check('解决 属七目标根音', res.targetRootPc, 0);
    check('解决 属七移动数', res.moves.length, 4);
    check('解决 大七无传统解决', seventhResolution(0, '大七和弦'), null);

    // ---- 调号 ----
    check('调号 C自然大调', JSON.stringify(scaleKeySignature(0, '自然大调', 'natural')), JSON.stringify({ kind: 'none', pcs: [] }));
    check('调号 G自然大调', JSON.stringify(scaleKeySignature(7, '自然大调', 'natural')), JSON.stringify({ kind: 'sharp', pcs: [5] }));
    check('调号 D自然大调', JSON.stringify(scaleKeySignature(2, '自然大调', 'natural')), JSON.stringify({ kind: 'sharp', pcs: [5, 0] }));
    check('调号 F自然大调', JSON.stringify(scaleKeySignature(5, '自然大调', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11] }));
    check('调号 B♭自然大调', JSON.stringify(scaleKeySignature(10, '自然大调', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4] }));
    check('调号 C♯自然大调(强制升)', JSON.stringify(scaleKeySignature(1, '自然大调', 'sharp')), JSON.stringify({ kind: 'sharp', pcs: [5, 0, 7, 2, 9, 4, 11] }));
    check('调号 D♭自然大调(强制降)', JSON.stringify(scaleKeySignature(1, '自然大调', 'flat')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9, 2, 7] }));
    check('调号 C和声小调', JSON.stringify(scaleKeySignature(0, '和声小调', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9] }));
    check('调号 A和声小调', JSON.stringify(scaleKeySignature(9, '和声小调', 'natural')), JSON.stringify({ kind: 'none', pcs: [] }));
    check('调号 C多利亚', JSON.stringify(scaleKeySignature(0, '多利亚 Dorian', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4] }));
    check('调号 C利底亚', JSON.stringify(scaleKeySignature(0, '利底亚 Lydian', 'natural')), JSON.stringify({ kind: 'sharp', pcs: [5] }));
    check('调号 C宫调式清乐(无升降)', JSON.stringify(scaleKeySignature(0, '宫调式（七声清乐）', 'natural')), JSON.stringify({ kind: 'none', pcs: [] }));
    check('调号 C宫调式雅乐(1升)', JSON.stringify(scaleKeySignature(0, '宫调式（雅乐）', 'natural')), JSON.stringify({ kind: 'sharp', pcs: [5] }));
    check('调号 C宫调式燕乐(1降)', JSON.stringify(scaleKeySignature(0, '宫调式（燕乐）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11] }));
    check('调号 C商调式清乐(2降)', JSON.stringify(scaleKeySignature(0, '商调式（七声清乐）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4] }));
    check('调号 C角调式清乐(4降)', JSON.stringify(scaleKeySignature(0, '角调式（七声清乐）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9, 2] }));
    check('调号 C清角调式清乐(1升)', JSON.stringify(scaleKeySignature(0, '清角调式（七声清乐）', 'natural')), JSON.stringify({ kind: 'sharp', pcs: [5] }));
    check('调号 C变宫调式清乐(5降)', JSON.stringify(scaleKeySignature(0, '变宫调式（七声清乐）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9, 2, 7] }));
    check('调号 C宫调式五声(无升降)', JSON.stringify(scaleKeySignature(0, '宫调式（五声）', 'natural')), JSON.stringify({ kind: 'none', pcs: [] }));
    check('调号 C商调式五声(宫调号2降)', JSON.stringify(scaleKeySignature(0, '商调式（五声）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4] }));
    check('调号 C角调式五声(宫调号4降)', JSON.stringify(scaleKeySignature(0, '角调式（五声）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9, 2] }));
    check('调号 C羽调式五声(宫调号3降)', JSON.stringify(scaleKeySignature(0, '羽调式（五声）', 'natural')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9] }));
    check('调号 G♯自然大调(理论无效)', scaleKeySignature(8, '自然大调', 'sharp'), null);
    check('调号 A♭自然大调(4降)', JSON.stringify(scaleKeySignature(8, '自然大调', 'flat')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9, 2] }));
    check('调号 C♯宫五声(7升)', JSON.stringify(scaleKeySignature(1, '宫调式（五声）', 'sharp')), JSON.stringify({ kind: 'sharp', pcs: [5, 0, 7, 2, 9, 4, 11] }));
    check('调号 D♭宫五声(5降)', JSON.stringify(scaleKeySignature(1, '宫调式（五声）', 'flat')), JSON.stringify({ kind: 'flat', pcs: [11, 4, 9, 2, 7] }));
    check('音阶 C♯宫五声(父大调拼写)', spellScaleNames(1, '宫调式（五声）', 'sharp').names.join(' '), 'C♯ D♯ E♯ G♯ A♯');
    check('音阶 D♭宫五声(父大调拼写)', spellScaleNames(1, '宫调式（五声）', 'flat').names.join(' '), 'D♭ E♭ F A♭ B♭');
    check('音阶 G♯宫五声(无效)', spellScaleNames(8, '宫调式（五声）', 'sharp'), null);

    var passCount = results.filter(function (ok) { return ok; }).length;
    console.log('---');
    console.log('自检完成：共 ' + results.length + ' 项断言，通过 ' + passCount + ' 项，失败 ' + (results.length - passCount) + ' 项');
    if (passCount !== results.length) process.exit(1);
  }

  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    runSelfTest();
  }
})();
