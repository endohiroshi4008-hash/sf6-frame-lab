// Frame calculations. Pure functions; every result carries the formula and the inputs used.
//
// Conventions (stated on the page and in docs/SPEC.md):
// - Frames are counted from 1. "発生 s" means the attack is active from frame s.
// - The official 硬直差 (advantage) is the value when the attack connects on its first active frame.
//   This is a premise of the calculation, not something the data itself states.
// - Advantage is seen from the attacker: +3 means the attacker can act 3 frames earlier.

export function punishCandidates(advantage, moves, { excludeAnnotated = true } = {}) {
  // A move of the punisher is a frame-wise punish candidate when its startup <= -advantage.
  const window = -advantage;
  if (!(window > 0)) return { window, list: [], formula: `${advantage} ≥ 0 のため、フレーム上の反撃はありません` };
  const list = [];
  for (const m of moves) {
    const s = m.f.startup;
    if (s.k !== 'num') continue;
    if (s.a && excludeAnnotated) continue;
    const st = s.v[0];
    if (st <= window) list.push({ move: m, startup: st, spare: window - st });
  }
  list.sort((x, y) => x.startup - y.startup || x.move.row - y.move.row);
  return { window, list, formula: `発生 ≦ ${window}F（= −(${advantage})）の技が候補。余裕F = ${window} − 発生` };
}

// Gap of a string: attacker is at `adv` after move A (on guard or hit) and presses B with startup sB as early as possible.
// Absolute frames from the first frame the attacker can act: B is active on frame sB; the opponent can act from frame adv + 1.
// - sB <= adv: B connects while the opponent is still in hit/block stun (link on hit, true blockstring on guard).
// - otherwise gap = sB - adv - 1 (>= 0). An opponent move with startup sD is active on frame adv + sD:
//   it hits first if sD <= gap, trades if sD == gap + 1.
export function stringGap(adv, sB) {
  const gap = sB - adv - 1;
  return {
    gap,
    tight: sB <= adv,
    beatsIfStartupAtMost: gap,
    tradeAtStartup: gap + 1,
    formula: sB <= adv
      ? `次の技の発生 ${sB} ≦ 硬直差 ${fmtSigned(adv)} なので、相手が動ける前に攻撃判定が出ます`
      : `隙間 = 次の技の発生(${sB}) − 硬直差(${fmtSigned(adv)}) − 1 = ${gap}F`,
  };
}

export function interruptResult(adv, sB, sD) {
  // Attacker's B becomes active at absolute frame sB; defender's move at adv + sD.
  const tA = sB, tD = adv + sD;
  let result;
  if (tD < tA) result = 'defender';
  else if (tD === tA) result = 'trade';
  else result = 'attacker';
  return {
    result, tA, tD,
    formula: `攻め側の攻撃判定 ${sB}F目 / 守り側の攻撃判定 ${fmtSigned(adv)} + ${sD} = ${tD}F目`,
  };
}

// Meaty: the move connects on active frame k (1 = first active frame). Advantage rises by k − 1.
export function meatyAdvantage(baseAdv, activeFirst, activeLast, k) {
  const dur = activeLast - activeFirst + 1;
  if (k < 1 || k > dur) return { ok: false, reason: `持続は${dur}Fなので、1～${dur}F目を指定してください` };
  return {
    ok: true,
    adv: baseAdv + (k - 1),
    formula: `${fmtSigned(baseAdv)} + (${k} − 1) = ${fmtSigned(baseAdv + k - 1)}`,
  };
}

// Okizeme: knockdown advantage `kda` (user input; the official data gives only "D").
// The attacker spends `whiff` frames (sum of totals of whiffed actions), then presses the meaty move.
// Opponent's first frame awake (vulnerable) is kda + 1. The meaty move is active on absolute frames
// whiff + first .. whiff + last.
export function okizeme(kda, whiff, activeFirst, activeLast) {
  const wake = kda + 1;
  const from = whiff + activeFirst, to = whiff + activeLast;
  if (wake < from) {
    return { status: 'late', wake, from, to,
      formula: `起き上がり ${kda}+1 = ${wake}F目 < 攻撃判定の開始 ${whiff}+${activeFirst} = ${from}F目`,
      note: `攻撃判定が出る前に相手が動けます（${from - wake}F 早い）` };
  }
  if (wake > to) {
    return { status: 'early', wake, from, to,
      formula: `起き上がり ${wake}F目 > 攻撃判定の終了 ${whiff}+${activeLast} = ${to}F目`,
      note: `攻撃判定が起き上がり前に終わります（${wake - to}F 早すぎ）` };
  }
  const k = wake - from + 1;
  return { status: 'meaty', wake, from, to, k,
    formula: `持続 ${k}F目が起き上がり ${wake}F目に重なる（${wake} − ${from} + 1）`,
    note: `持続${k}F目で当たります` };
}

export function fmtSigned(n) {
  return n > 0 ? `+${n}` : String(n);
}

// Pick one number from a value object for calculations; returns {value, note} or null.
export function pickValue(val, how = 'only') {
  if (!val) return null;
  if (val.k === 'num') return { value: val.v[0], note: val.a ? '※付きの値（条件は備考を参照）' : '' };
  if ((val.k === 'range' || val.k === 'multi') && how !== 'only') {
    const x = how === 'max' ? Math.max(...val.v) : Math.min(...val.v);
    return { value: x, note: how === 'max' ? '範囲・複数値の最大値を使用' : '範囲・複数値の最小値を使用' };
  }
  return null;
}
