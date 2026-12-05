import type { Verification } from '../chain/types';
import { icon } from './icons';
import { fmtBlock, h } from './ui';
import { sfx } from '../game/sfx';

// "Kendin doğrula": the phone fetches the dice block's hash and recomputes the roll itself.
// Shown as numbered steps that appear one after another, so a silent screen recording
// still tells the story: block -> hash -> your phone computed N -> the contract wrote N -> match.

export interface VerifySpec {
  /** runs the chain's verifyUpgrade / verifyDuel */
  run(): Promise<Verification>;
  /** what the phone hashes, shown under step 2 */
  formula: string;
  /** the rule, e.g. "tutar: zar < 9500"; with the roll it says what the result had to be */
  rule?: { need: number; yes: string; no: string; /** whose threshold it is (duel: the challenger) */ who?: string };
  mock: boolean;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const short = (hex: string) => `${hex.slice(0, 8)}…${hex.slice(-6)}`;

/** a "Kendin doğrula" button that turns into the steps in place */
export function verifyBox(spec: VerifySpec): HTMLElement {
  const box = h('div', { class: 'verify' });
  const b = h('button', { class: 'btn-verify' }, icon('check'), h('span', null, 'Kendin doğrula'));
  b.onclick = (e) => {
    e.stopPropagation();
    void runSteps(box, spec);
  };
  box.append(b, h('small', { class: 'verify-hint' }, 'Telefonun zarı bloktan kendisi hesaplar'));
  return box;
}

/** the steps, started right away (modal from the ticker / the duel strip) */
export function verifySteps(spec: VerifySpec): HTMLElement {
  const box = h('div', { class: 'verify' });
  void runSteps(box, spec);
  return box;
}

function step(n: string, label: string, ...value: Array<Node | string | null>): HTMLElement {
  return h('div', { class: 'vstep' }, h('b', { class: 'vstep-n' }, n), h('span', { class: 'vstep-l' }, label), h('span', { class: 'vstep-v' }, ...value));
}

async function runSteps(box: HTMLElement, spec: VerifySpec): Promise<void> {
  const list = h('div', { class: 'vsteps' });
  const status = h('div', { class: 'vstatus' }, h('i', { class: 'vspin' }), 'Zar bloğu zincirden okunuyor…');
  box.replaceChildren(list, status);
  box.classList.add('open');
  let v: Verification;
  try {
    [v] = await Promise.all([spec.run(), wait(450)]);
  } catch (e) {
    status.replaceWith(
      h('div', { class: 'vverdict bad' }, h('b', null, 'Blok okunamadı'), h('span', null, (e as Error)?.message ?? 'Ağ meşgul, biraz sonra tekrar dene.')),
    );
    const again = h('button', { class: 'btn-verify' }, icon('check'), h('span', null, 'Tekrar dene'));
    again.onclick = () => void runSteps(box, spec);
    box.append(again);
    return;
  }
  status.remove();

  // 1: the block and its hash (the hash nobody knew when the press was sent)
  list.append(step('1', 'Zar bloğu', h('span', { class: 'mono' }, `#${fmtBlock(v.blockNumber)}`), h('small', { class: 'mono vhash', title: v.blockHash }, `özet ${short(v.blockHash)}`)));
  await wait(550);

  // 2: computed here; the number spins before it lands so the "computing" is visible
  const num = h('b', { class: 'vnum' }, '····');
  list.append(step('2', 'Senin telefonun hesapladı', num, h('small', { class: 'mono vformula' }, spec.formula)));
  for (let i = 0; i < 9; i++) {
    num.textContent = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    sfx.play('tick', 0.5);
    await wait(55);
  }
  num.textContent = String(v.roll);
  await wait(450);

  // 3: what the contract reported (event), plus its own view function when we have it
  const expected = v.expected ?? v.contractRoll;
  if (expected !== undefined) {
    list.append(
      step(
        '3',
        'Kontratın yazdığı',
        h('b', { class: 'vnum' }, String(expected)),
        v.contractRoll !== undefined && v.expected !== undefined ? h('small', null, `kontratın kendi hesabı da: ${v.contractRoll}`) : null,
      ),
    );
    await wait(450);
  }

  const ok = v.matches && (v.contractRoll === undefined || v.contractRoll === v.roll);
  const rule = spec.rule;
  box.append(
    h(
      'div',
      { class: `vverdict ${ok ? 'ok' : 'bad'}` },
      h('b', null, ok ? '✓ Eşleşti' : '✗ Eşleşmedi!'),
      h(
        'span',
        null,
        ok
          ? rule
            ? `Zar ${v.roll}, ${rule.need >= 10000 ? 'her zar tutar' : `${rule.who ? `${rule.who} için ` : ''}gereken < ${rule.need}`}: ${v.roll < rule.need ? rule.yes : rule.no}. Sonuca kimse dokunamaz.`
            : 'Sonuca kimse dokunamaz.'
          : `Telefonun ${v.roll} buldu, bildirilen ${expected ?? '?'}. Bu sonuç bu bloktan çıkmamış, güvenme.`,
      ),
      spec.mock ? h('small', { class: 'muted' }, '(DEMO: blok simülasyon)') : null,
    ),
  );
  sfx.play(ok ? 'success' : 'fail', 0.6);
}
