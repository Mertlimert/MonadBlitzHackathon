import './style.css';
import { createChain, isMock } from './chain';
import { loadModels } from './game/assets';
import { Game } from './game/game';
import { UI } from './ui/ui';

async function boot(): Promise<void> {
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  let ui: UI | null = null;
  const chain = createChain((text) => ui?.showLoading(text));
  ui = new UI(chain, isMock);
  // real chain: a short note when the RPC is busy and a transaction is being retried
  if ('onBusy' in chain) (chain as { onBusy?: (t: string) => void }).onBusy = (t) => ui?.toast(t);
  ui.showLoading('Köy hazırlanıyor…');

  const gm = new URLSearchParams(location.search).get('gm') === '1';

  try {
    // models (glb or built-in primitives) and the burner wallet load in parallel
    const models = loadModels();
    ui.showLoading(isMock ? 'Köy hazırlanıyor…' : 'Monad testnet’e bağlanılıyor…');
    await chain.init();
    await models;

    if (gm) {
      ui.hideLoading();
      await new Promise<void>((resolve) => ui!.openGmPanel(resolve));
      ui.showLoading('Köy hazırlanıyor…');
    }

    const [odds, costs] = await Promise.all([chain.odds(), chain.costs()]);
    let me = await chain.getPlayer(chain.me());
    ui.hideLoading();
    if (!me) {
      await ui.askName((name) => chain.register(name));
      ui.showLoading('Köye giriliyor…');
      for (let i = 0; i < 20 && !me; i++) {
        me = await chain.getPlayer(chain.me());
        if (!me) await new Promise((r) => setTimeout(r, 300));
      }
      ui.hideLoading();
    }
    if (!me) throw new Error('Oyuncu kaydı zincirde bulunamadı');

    const game = new Game(canvas, chain, ui, me, odds, costs);
    if (import.meta.env.DEV) (window as unknown as { __demirci: Game }).__demirci = game;
    ui.showGameHud();
    ui.toast(`Hoş geldin ${me.name}! Önce oku izleyip metin taşından cevher kes, sonra demirciye git.`);
  } catch (e) {
    console.error(e);
    ui.showLoading(`Bir şeyler ters gitti: ${(e as Error).message ?? e}`);
  }
}

void boot();
