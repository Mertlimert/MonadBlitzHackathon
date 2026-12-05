import * as THREE from 'three';
import { create as createJoystick } from 'nipplejs';
import type { Addr, Chain, GameEvent, PlayerView, UpgradeResult } from '../chain/types';
import { RULES } from '../chain/types';
import { isMock } from '../chain';
import { LiveNet } from '../net/live';
import type { UI } from '../ui/ui';
import { box, hashAddr } from './assets';
import { Character, PLAYER_LOOK, SMITH_LOOK, lookFromHash } from './character';
import { Fx, Juice } from './fx';
import { pickSwing } from './pickaxe';
import { sfx } from './sfx';
import { SwordView, tierColor } from './sword';
import { INTRO_SECONDS, MetinStone, World, introPose } from './world';

const SPEED = 4.6;
const TALK_RANGE = 3.3;
const STONE_RANGE = 2.5;
const MAX_OTHERS = 24;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Other {
  view: PlayerView;
  char: Character;
  sword: SwordView;
  label: THREE.Sprite;
  labelKey: string;
  nextFlourish: number;
  /** home spot derived from the address: where the player stands while not connected live */
  spot: { x: number; z: number; yaw: number };
  collider: { x: number; z: number; r: number };
  /** last swing counter seen on the live feed */
  hits: number;
  isLive: boolean;
  /** seconds since this player dropped off the live feed (shrinks away, then is removed) */
  leaving: number;
}

/** a player who left the live feed shrinks away over this long, then leaves the scene */
const LEAVE_S = 0.6;

function hexToRgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function drawLabel(sprite: THREE.Sprite | null, name: string, suffix: string, suffixColor: string, nameColor = '#fff6e0'): THREE.Sprite {
  const W = 512;
  const H = 96;
  let canvas: HTMLCanvasElement;
  let tex: THREE.CanvasTexture;
  if (sprite) {
    tex = sprite.material.map as THREE.CanvasTexture;
    canvas = tex.image as HTMLCanvasElement;
  } else {
    canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    sprite.scale.set(2.9, 2.9 * (H / W), 1);
    sprite.renderOrder = 4;
  }
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, W, H);
  g.font = '700 46px "Trebuchet MS", system-ui, sans-serif';
  g.textBaseline = 'middle';
  const wn = g.measureText(name).width;
  const ws = suffix ? g.measureText(' ' + suffix).width : 0;
  let x = (W - wn - ws) / 2;
  g.lineJoin = 'round';
  g.lineWidth = 9;
  g.strokeStyle = 'rgba(24,12,6,0.9)';
  g.strokeText(name, x, H / 2);
  g.fillStyle = nameColor;
  g.fillText(name, x, H / 2);
  if (suffix) {
    x += wn;
    g.strokeText(' ' + suffix, x, H / 2);
    g.fillStyle = suffixColor;
    g.fillText(' ' + suffix, x, H / 2);
  }
  tex.needsUpdate = true;
  return sprite;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(46, 1, 0.3, 300);
  private world: World;
  private fx: Fx;
  /** camera shake + hit-stop */
  private juice = new Juice();
  private clock = new THREE.Clock();

  private player: Character;
  private playerSword = new SwordView();
  private smith: Character;
  private anvilSword = new SwordView();
  private others = new Map<string, Other>();
  /** live positions of the other players (null in mock mode) */
  private live: LiveNet | null = null;
  /** our own swing counter, broadcast so others see us hitting the stone */
  private myHits = 0;

  private me: PlayerView;
  private input = new THREE.Vector2();
  private keys = new Set<string>();
  private joy = new THREE.Vector2();
  private yaw = Math.PI;
  private busy = false;
  private forgeOpen = false;
  /** block of our last successful mine(): the chain cooldown is counted from it */
  private lastMineBlock = 0n;
  private burnFx = 0;
  private heatTarget = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private viewShift = 0;
  /** fly-in over the village on entry; skipped with ?gm=1 or by any touch or key */
  private intro = new URLSearchParams(location.search).get('gm') === '1' ? 0 : INTRO_SECONDS;
  private W = 1;
  private H = 1;
  private refreshTimer = 0;
  private emberT = 0;
  private tmp = new THREE.Vector3();

  constructor(
    private canvas: HTMLCanvasElement,
    private chain: Chain,
    private ui: UI,
    me: PlayerView,
    private odds: number[],
    private costs: number[],
  ) {
    this.me = me;
    this.lastMineBlock = me.lastMineBlock;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // static scenery only: rendered once
    this.renderer.shadowMap.needsUpdate = true;

    this.world = new World(this.scene);
    this.fx = new Fx(this.scene);

    // --- player
    this.player = new Character('character', PLAYER_LOOK, 0.3);
    this.player.root.position.set(0.6, 0, 5.2);
    this.player.root.rotation.y = this.yaw;
    this.player.holder.add(this.playerSword.group);
    this.playerSword.setLevel(me.level);
    this.scene.add(this.player.root);

    // --- blacksmith
    this.smith = new Character('blacksmith', SMITH_LOOK, 0.7);
    this.smith.root.position.copy(this.world.smithPos);
    this.smith.root.rotation.y = this.world.smithYaw;
    if (!this.smith.fromGlb) {
      const hammer = new THREE.Group();
      hammer.add(box(0.04, 0.04, 0.44, 0x6b4a2c, 0, 0, -0.14));
      hammer.add(box(0.1, 0.22, 0.11, 0x3b3e46, 0, 0, -0.36));
      this.smith.holder.add(hammer);
    }
    this.smith.hammering = 1;
    this.smith.onHammerHit = () => {
      const hot = this.smith.hammering === 2;
      this.fx.sparks(this.tmp.copy(this.world.anvil).setY(this.world.anvil.y + 0.05), hot ? 16 : 4, [1, 0.72, 0.28], hot ? 1 : 0.6);
      // forging: full clang; idle hammering: quieter the farther away we stand
      const p = this.player.root.position;
      const near = Math.max(0, 1 - Math.hypot(p.x - this.world.anvil.x, p.z - this.world.anvil.z) / 16);
      sfx.play('hammer', hot ? 1 : near * near * 0.3);
    };
    this.scene.add(this.smith.root);
    const smithLabel = drawLabel(null, 'Demirci', '', '', '#ffd36a');
    smithLabel.position.set(0, 2.35, 0);
    this.smith.root.add(smithLabel);

    for (const s of this.world.stones) {
      const l = drawLabel(null, 'Metin Taşı', '', '', '#bfeaff');
      l.scale.multiplyScalar(0.8);
      l.position.set(0, 2.55, 0);
      s.group.add(l);
      s.onRespawn = (st) => this.fx.burst(this.tmp.copy(st.pos).setY(1), st.color, 18);
    }

    // sword lying on the anvil while it is being worked
    this.anvilSword.group.position.copy(this.world.anvil).add(new THREE.Vector3(0, 0.04, 0));
    this.anvilSword.group.rotation.set(0, this.world.smithYaw + Math.PI / 2, Math.PI / 2);
    this.anvilSword.group.visible = false;
    this.scene.add(this.anvilSword.group);

    this.setupInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.resize(), 200));

    this.ui.onAttack = () => void this.attack();
    this.ui.onTalk = () => this.openForge();
    this.ui.setMe(me);

    this.chain.onEvent((e) => this.onChainEvent(e));
    void this.refreshPlayers();

    // live movement of the other players (cosmetic; the game works without it)
    const swing = this.player.attack.bind(this.player);
    this.player.attack = () => {
      this.myHits = (this.myHits + 1) & 255;
      swing();
    };
    if (!isMock) {
      this.live = new LiveNet(this.chain.me());
      this.live.onDuel = (d) => this.duelStarted(d.duelId, d.challenger as Addr, d.opponent as Addr, d.targetBlock);
      this.live.start();
    }
    // duel start: from our own challenge receipt / the poll (chain) or from /ws, whichever comes first
    this.chain.onEvent((e) => {
      if (e.type === 'duel') this.endDuelAnim(e);
      if (e.type !== 'duelStart') return;
      if (e.challenger.toLowerCase() === this.chain.me().toLowerCase()) this.live?.sendDuel(e.duelId, e.opponent, e.targetBlock);
      this.duelStarted(e.duelId, e.challenger, e.opponent, e.targetBlock, e.challengerName);
    });

    this.computeCamera(1);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /**
   * Hook for the fight animation (set by the visual side). Called ONCE per duel, as soon as the
   * duel is opened on chain (or announced over /ws). The result arrives later as the chain's
   * 'duel' GameEvent (DuelResult) with the same duelId: that event is the only source of truth.
   */
  onDuelFx: ((d: { duelId: bigint; challenger: Addr; opponent: Addr; targetBlock: bigint; involvesMe: boolean }) => void) | undefined;
  private duelsShown = new Set<string>();

  private duelStarted(duelId: bigint, challenger: Addr, opponent: Addr, targetBlock: bigint, challengerName?: string): void {
    const k = String(duelId);
    if (this.duelsShown.has(k)) return;
    this.duelsShown.add(k);
    if (this.duelsShown.size > 300) this.duelsShown.delete(this.duelsShown.values().next().value as string);
    const me = this.chain.me().toLowerCase();
    const involvesMe = challenger.toLowerCase() === me || opponent.toLowerCase() === me;
    // both sides get the versus strip ("X sana meydan okudu!" for the challenged one)
    if (involvesMe) {
      const f = (a: Addr, name?: string) => {
        const o = this.others.get(a.toLowerCase())?.view;
        return a.toLowerCase() === me ? { addr: a, name: this.me.name, level: this.me.level, me: true } : { addr: a, name: name || o?.name || 'Biri', level: o?.level ?? 0, me: false };
      };
      this.ui.duelBegin(duelId, f(challenger, challengerName), f(opponent), targetBlock);
    }
    this.onDuelFx?.({ duelId, challenger, opponent, targetBlock, involvesMe });
    this.beginDuelAnim(duelId, challenger, opponent);
  }

  // ---- duel: close-combat feel (cosmetic; the chain's DuelResult decides) ----------------------

  private duelAnims = new Map<
    string,
    { a: string; b: string; t: number; next: number; turn: 0 | 1; loser: string | null; winner: string | null; endT: number }
  >();

  /** the Character of an address (us or another player on the square), if it is in the scene */
  private charOf(addr: string): Character | null {
    const k = addr.toLowerCase();
    if (k === this.chain.me().toLowerCase()) return this.player;
    return this.others.get(k)?.char ?? null;
  }

  private beginDuelAnim(duelId: bigint, a: Addr, b: Addr): void {
    const k = String(duelId);
    if (this.duelAnims.has(k)) return;
    this.duelAnims.set(k, { a: a.toLowerCase(), b: b.toLowerCase(), t: 0, next: 0, turn: 0, loser: null, winner: null, endT: 0 });
  }

  /** chain result: the loser is thrown back and falls, the winner gets the loot text */
  private endDuelAnim(e: Extract<GameEvent, { type: 'duel' }>): void {
    const k = String(e.duelId ?? '');
    let d = this.duelAnims.get(k);
    if (!d) {
      // missed the start (joined late): still show the outcome
      d = { a: e.winner.toLowerCase(), b: e.loser.toLowerCase(), t: 0, next: 0, turn: 0, loser: null, winner: null, endT: 0 };
      this.duelAnims.set(k, d);
    }
    if (d.loser) return;
    d.loser = e.loser.toLowerCase();
    d.winner = e.winner.toLowerCase();
    d.endT = 0;
    const w = this.charOf(d.winner);
    const l = this.charOf(d.loser);
    w?.attack(); // the final blow
    if (l) {
      l.root.rotation.order = 'YXZ'; // tilt about the character's own X axis
      this.fx.sparks(this.tmp.copy(l.root.position).setY(1.1), 18, [1, 0.85, 0.4], 1.3);
    }
    const me = this.chain.me().toLowerCase();
    if (d.winner === me || d.loser === me) this.juice.shake(0.5);
    if (w) {
      const s = this.toScreen(this.tmp.copy(w.root.position).setY(2.2));
      if (s) this.ui.floatText(s.x, s.y, d.winner === me ? 'Kazandın! +1 cevher' : 'Zafer! +1 cevher', 'gem');
    }
    if (l) {
      const s = this.toScreen(this.tmp.copy(l.root.position).setY(1.9));
      if (s) this.ui.floatText(s.x, s.y, d.loser === me ? 'Yenildin…' : 'Yenildi', '');
    }
  }

  /** runs every frame after the other players have moved */
  private stepDuels(dt: number): void {
    for (const [k, d] of this.duelAnims) {
      d.t += dt;
      const ca = this.charOf(d.a);
      const cb = this.charOf(d.b);
      if (!d.loser) {
        // face each other and trade blows until the dice block lands (give up after 20 s)
        if (ca && cb) {
          const pa = ca.root.position;
          const pb = cb.root.position;
          ca.root.rotation.y = Math.atan2(pb.x - pa.x, pb.z - pa.z);
          cb.root.rotation.y = Math.atan2(pa.x - pb.x, pa.z - pb.z);
          if (d.t >= d.next) {
            (d.turn === 0 ? ca : cb).attack();
            d.turn = d.turn === 0 ? 1 : 0;
            d.next = d.t + 0.42;
            const mid = this.tmp.copy(pa).add(pb).multiplyScalar(0.5).setY(1.2);
            if (pa.distanceTo(pb) < 4) this.fx.sparks(mid, 6, [1, 0.8, 0.45], 0.6);
          }
        }
        if (d.t > 20) this.duelAnims.delete(k);
        continue;
      }
      // after the result: the loser falls back (0.35 s), stays down, gets up again
      d.endT += dt;
      const l = this.charOf(d.loser);
      if (l) {
        const down = d.endT < 0.35 ? d.endT / 0.35 : d.endT < 2.2 ? 1 : Math.max(0, 1 - (d.endT - 2.2) / 0.5);
        l.root.rotation.x = -1.25 * down * down;
      }
      if (d.endT > 2.8) {
        if (l) l.root.rotation.x = 0;
        this.duelAnims.delete(k);
      }
    }
  }

  // ---- input ----------------------------------------------------------------

  private setupInput(): void {
    const manager = createJoystick({
      zone: this.ui.joyZone,
      mode: 'dynamic',
      color: 'rgba(255,236,200,0.9)',
      size: 116,
      fadeTime: 120,
    });
    manager.on('move', (evt) => {
      const d = evt.data;
      const f = Math.min(1, d.force ?? 1);
      this.joy.set(d.vector.x * f, d.vector.y * f);
    });
    manager.on('end', () => this.joy.set(0, 0));

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      this.intro = 0;
      if (k === ' ' || k === 'spacebar') {
        e.preventDefault();
        if (e.repeat) return;
        if (this.nearSmith() && !this.nearStone()) this.openForge();
        else void this.attack();
        return;
      }
      if (k === 'e' && !e.repeat) this.openForge();
      if (k === 'escape') this.ui.closeModal();
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    // tap on another player
    let down: { x: number; y: number; t: number } | null = null;
    window.addEventListener('pointerdown', (e) => {
      this.intro = 0;
      const el = e.target as HTMLElement;
      down = el.closest?.('.ui-block') ? null : { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    window.addEventListener('pointerup', (e) => {
      if (!down || this.ui.modalOpen) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 450;
      down = null;
      if (moved < 12 && quick) this.tap(e.clientX, e.clientY);
    });
    // no pinch zoom, no context menu, no rubber band
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener(
      'touchmove',
      (e) => {
        if (!(e.target as HTMLElement).closest?.('.panel')) e.preventDefault(); // panels may scroll
      },
      { passive: false },
    );
  }

  private tap(x: number, y: number): void {
    let best: Other | null = null;
    let bestD = Infinity;
    for (const o of this.others.values()) {
      const s = this.toScreen(this.tmp.copy(o.char.root.position).setY(1.15));
      if (!s) continue;
      const dist = this.camera.position.distanceTo(o.char.root.position);
      const radius = Math.max(36, (this.H * 1.5) / dist);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < radius && d < bestD) {
        best = o;
        bestD = d;
      }
    }
    const o = best;
    if (o) this.ui.openPlayerCard(o.view, () => void this.refreshMe(), () => Math.hypot(o.char.root.position.x - this.player.root.position.x, o.char.root.position.z - this.player.root.position.z));
  }

  private toScreen(v: THREE.Vector3): { x: number; y: number } | null {
    const p = v.clone().project(this.camera);
    if (p.z > 1 || p.z < -1) return null;
    return { x: (p.x * 0.5 + 0.5) * this.W, y: (-p.y * 0.5 + 0.5) * this.H };
  }

  // ---- layout ----------------------------------------------------------------

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.W = w;
    this.H = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 52 : 44;
    this.camera.updateProjectionMatrix();
    this.fx.resize(h * this.renderer.getPixelRatio(), this.camera.fov);
  }

  // ---- proximity ---------------------------------------------------------------

  private nearStone(): MetinStone | null {
    let best: MetinStone | null = null;
    let bd = STONE_RANGE;
    for (const s of this.world.stones) {
      const d = Math.hypot(s.pos.x - this.player.root.position.x, s.pos.z - this.player.root.position.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  private nearSmith(): boolean {
    const p = this.player.root.position;
    return Math.hypot(p.x - this.world.smithPos.x, p.z - this.world.smithPos.z) < TALK_RANGE || Math.hypot(p.x - this.world.anvil.x, p.z - this.world.anvil.z) < TALK_RANGE - 0.4;
  }

  private face(x: number, z: number): void {
    const p = this.player.root.position;
    this.yaw = Math.atan2(x - p.x, z - p.z);
  }

  // ---- mining -----------------------------------------------------------------

  private async attack(): Promise<void> {
    if (this.busy || this.forgeOpen || this.ui.modalOpen) return;
    const stone = this.nearStone();
    if (!stone || !stone.ready || this.chain.mineWaitMs(this.lastMineBlock) > 0) {
      if (!this.player.attacking) this.player.attack();
      if (stone && stone.ready) this.ui.toast('Taş daha hazır değil, bir nefes bekle.');
      else if (!stone) this.ui.noStoneHere();
      return;
    }
    this.busy = true;
    this.face(stone.pos.x, stone.pos.z);
    const hitPoint = new THREE.Vector3().copy(stone.pos).lerp(this.player.root.position, 0.42).setY(1.05);
    try {
      // 5 quick local hits ...
      for (let i = 0; i < 5; i++) {
        pickSwing(this.player.holder, this.playerSword.group);
        this.player.attack();
        await wait(150);
        stone.hit();
        this.fx.sparks(hitPoint, 9, stone.color, 0.9);
        this.fx.debris(hitPoint, 3);
        sfx.play('hit');
        this.juice.shake(0.22);
        this.juice.hitStop(60);
        await wait(105);
      }
      // ... then ONE transaction
      const r = await this.chain.mine();
      this.lastMineBlock = r.block;
      stone.crack(this.chain.mineWaitMs(r.block));
      this.fx.debris(hitPoint, 22);
      this.fx.burst(hitPoint, stone.color, 26);
      sfx.play('hit');
      sfx.play('gem');
      this.juice.shake(0.4);
      this.juice.hitStop(70);
      const s = this.toScreen(this.tmp.copy(stone.pos).setY(1.9));
      if (s) this.ui.floatText(s.x, s.y, `+${r.cevher} cevher`, 'gem');
      void this.refreshMe();
    } catch (e) {
      this.ui.toast((e as Error).message || 'Maden işlemi başarısız', 'bad');
    }
    this.busy = false;
  }

  // ---- forge -------------------------------------------------------------------

  private openForge(): void {
    if (this.forgeOpen || this.busy || this.ui.modalOpen || !this.nearSmith()) return;
    this.forgeOpen = true;
    this.face(this.world.anvil.x, this.world.anvil.z);
    this.smith.hammering = 0;
    this.ui.setTalkVisible(false);
    this.ui.openForge(this.me, this.odds, this.costs, {
      upgrade: () => this.runUpgrade(),
      closed: () => {
        this.forgeOpen = false;
        this.smith.hammering = 1;
        this.heatTarget = 0;
        this.anvilSword.group.visible = false;
        this.playerSword.group.visible = true;
      },
    });
  }

  private async runUpgrade(): Promise<UpgradeResult> {
    const anvil = this.world.anvil;
    this.playerSword.group.visible = false;
    this.anvilSword.setLevel(this.me.level);
    this.anvilSword.group.visible = true;
    this.heatTarget = 1;
    this.smith.hammering = 2;
    const t0 = performance.now();
    let res: UpgradeResult | null = null;
    let err: unknown = null;
    try {
      res = await this.chain.upgrade();
    } catch (e) {
      err = e;
    }
    const left = 1150 - (performance.now() - t0);
    if (left > 0) await wait(left);
    // the forge window slams its dice needle onto the chain's roll; the 3D result lands on impact
    if (res) await this.ui.revealRoll(res);
    this.smith.hammering = 0;
    this.heatTarget = 0;
    if (!res) {
      this.anvilSword.group.visible = false;
      this.playerSword.group.visible = true;
      throw err;
    }

    const at = new THREE.Vector3(anvil.x, anvil.y + 0.15, anvil.z);
    const burned = !res.success && res.to === 0 && res.from >= RULES.burnFromLevel;
    if (res.success) {
      const t = tierColor(res.to);
      const col: [number, number, number] = t.strength ? hexToRgb(t.color) : [1, 0.95, 0.8];
      this.ui.flash('rgba(255,244,210,0.85)');
      this.fx.burst(at, col, 60);
      this.fx.sparks(at, 34, [1, 0.85, 0.5], 1.3);
      sfx.play('success');
      this.juice.shake(0.3);
    } else if (burned) {
      this.ui.flash('rgba(255,70,20,0.6)');
      this.burnFx = 1.3;
      this.fx.ash(at, 46);
      this.fx.sparks(at, 20, [1, 0.4, 0.1], 1.1);
      sfx.play('burn');
      this.juice.shake(0.85);
      this.juice.hitStop(90);
    } else {
      this.fx.ash(at, 14);
      sfx.play('fail');
      this.juice.shake(0.2);
    }
    this.anvilSword.setLevel(res.to);
    this.me = { ...this.me, level: res.to, cevher: Math.max(0, this.me.cevher - (this.costs[res.from] ?? 0)) };
    this.playerSword.setLevel(res.to);
    this.ui.setMe(this.me);
    void this.refreshMe();
    window.setTimeout(
      () => {
        this.anvilSword.group.visible = false;
        this.playerSword.group.visible = true;
      },
      burned ? 1400 : 900,
    );
    return res;
  }

  // ---- chain sync ----------------------------------------------------------------

  private async refreshMe(): Promise<void> {
    try {
      const p = await this.chain.getPlayer(this.chain.me());
      if (!p) return;
      this.me = p;
      if (p.lastMineBlock > this.lastMineBlock) this.lastMineBlock = p.lastMineBlock;
      this.ui.setMe(p);
      this.playerSword.setLevel(p.level);
    } catch (e) {
      console.warn(e);
    }
  }

  private onChainEvent(e: GameEvent): void {
    this.ui.pushEvent(e);
    const mine = this.chain.me().toLowerCase();
    const involved =
      // own upgrade settled by someone else (server keeper, settleLeftovers after a reload): refresh the HUD too
      (e.type === 'upgrade' && e.player.toLowerCase() === mine) ||
      (e.type === 'duel' && (e.winner.toLowerCase() === mine || e.loser.toLowerCase() === mine)) || (e.type === 'trade' && (e.a.toLowerCase() === mine || e.b.toLowerCase() === mine));
    if (involved) {
      void this.refreshMe();
      if (e.type === 'trade') this.ui.toast('Takas zincirde tamamlandı — kılıçlar yer değiştirdi!', 'good');
      if (e.type === 'trade') sfx.play('gem');
      if (e.type === 'duel') {
        this.ui.duelEnd(e);
        const won = e.winner.toLowerCase() === mine;
        sfx.play(won ? 'duelWin' : 'duelLose');
        this.juice.shake(won ? 0.3 : 0.5);
      }
    }
    if (e.type === 'offer' && e.to.toLowerCase() === mine) {
      sfx.play('click');
      this.ui.toast(`${e.fromName} sana takas teklif etti${e.cevher ? ` (+${e.cevher} cevher)` : ''}. Karakterine dokun.`, 'good');
    }
    if (e.type === 'upgrade' && e.player.toLowerCase() !== mine) {
      const o = this.others.get(e.player.toLowerCase());
      if (o) {
        const at = this.tmp.copy(o.char.root.position).setY(1.3);
        if (e.success) {
          const t = tierColor(e.to);
          this.fx.burst(at, t.strength ? hexToRgb(t.color) : [1, 0.95, 0.8], 22);
        } else if (e.to === 0 && e.from >= RULES.burnFromLevel) {
          this.fx.fire(at, 14, 0.3);
          this.fx.ash(at, 16);
        }
        o.char.attack();
      }
    }
    if (e.type !== 'mined') this.refreshTimer = Math.min(this.refreshTimer, 0.35);
  }

  private spotFor(addr: string): { x: number; z: number; yaw: number } {
    for (let k = 0; k < 24; k++) {
      const a = hashAddr(addr, k) * Math.PI * 2;
      const r = 4.2 + hashAddr(addr, k + 100) * 5.8;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      let ok = Math.hypot(x - 0.6, z - 5.2) > 2.2 && Math.hypot(x - this.world.anvil.x, z - this.world.anvil.z) > 3.6;
      if (ok) for (const c of this.world.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + 1.0) ok = false;
      if (ok) for (const o of this.others.values()) if (Math.hypot(o.char.root.position.x - x, o.char.root.position.z - z) < 1.8) ok = false;
      if (ok || k === 23) return { x, z, yaw: Math.atan2(-x, -z) + (hashAddr(addr, 7) - 0.5) * 1.6 };
    }
    return { x: 4, z: 4, yaw: 0 };
  }

  private async refreshPlayers(): Promise<void> {
    let list: PlayerView[];
    try {
      list = await this.chain.getPlayers();
    } catch (e) {
      console.warn(e);
      return;
    }
    const mine = this.chain.me().toLowerCase();
    list = list.filter((p) => p.addr.toLowerCase() !== mine);
    const liveNow = this.live?.fresh();
    const isLive = (p: PlayerView) => (liveNow?.has(p.addr.toLowerCase()) ? 1 : 0);
    // Real chain: only players connected RIGHT NOW (on the /ws feed) stand on the square; the rest
    // stay in the ranking and the event feed only. No /ws at all = nobody else on the map.
    // (Demo mode keeps its bots.)
    if (!isMock) {
      list = list.filter((p) => {
        const k = p.addr.toLowerCase();
        const o = this.others.get(k);
        return liveNow?.has(k) || (o !== undefined && o.leaving < LEAVE_S);
      });
    }
    // players who are here right now come first, then the strongest swords
    list.sort((a, b) => isLive(b) - isLive(a) || b.level - a.level || b.wins - a.wins);
    list = list.slice(0, MAX_OTHERS);
    const seen = new Set<string>();
    for (const p of list) {
      const key = p.addr.toLowerCase();
      seen.add(key);
      let o = this.others.get(key);
      if (!o) {
        const spot = this.spotFor(key);
        const char = new Character('character', lookFromHash(hashAddr(key, 1), hashAddr(key, 2), hashAddr(key, 3)), hashAddr(key, 4));
        const ls = liveNow?.get(key);
        // a live player appears where they are, not at the address-derived spot
        char.root.position.set(ls ? ls.x : spot.x, 0, ls ? ls.z : spot.z);
        char.root.rotation.y = ls ? ls.r : spot.yaw;
        const sword = new SwordView();
        char.holder.add(sword.group);
        const label = drawLabel(null, p.name, `+${p.level}`, tierColor(p.level).css);
        label.position.set(0, 2.3, 0);
        char.root.add(label);
        this.scene.add(char.root);
        const collider = { x: spot.x, z: spot.z, r: 0.4 };
        this.world.colliders.push(collider);
        o = { view: p, char, sword, label, labelKey: '', nextFlourish: 3 + Math.random() * 9, spot, collider, hits: -1, isLive: !!ls, leaving: 0 };
        this.others.set(key, o);
      }
      o.view = p;
      o.sword.setLevel(p.level);
      const lk = `${p.name}+${p.level}`;
      if (lk !== o.labelKey) {
        o.labelKey = lk;
        drawLabel(o.label, p.name, `+${p.level}`, tierColor(p.level).css);
      }
    }
    for (const [key, o] of this.others) {
      if (!seen.has(key)) {
        this.scene.remove(o.char.root);
        const ci = this.world.colliders.indexOf(o.collider);
        if (ci >= 0) this.world.colliders.splice(ci, 1);
        this.others.delete(key);
      }
    }
  }

  // ---- live movement of the others --------------------------------------------------

  /**
   * Players connected live walk to their reported position (smoothed between ~10 Hz updates,
   * walk cycle while moving, a swing whenever their swing counter changes). Everyone else
   * stands at the spot derived from their address and does the occasional idle flourish.
   */
  private moveOther(o: Other, s: { x: number; z: number; r: number; moving: boolean; hits: number } | undefined, dt: number): void {
    const pos = o.char.root.position;
    if (!s && !isMock) {
      // dropped off the live feed (tab closed, phone locked, connection lost): shrink away;
      // refreshPlayers then removes it. Coming back before that just restores it.
      o.isLive = false;
      o.leaving += dt;
      o.char.root.scale.setScalar(Math.max(0.001, 1 - o.leaving / LEAVE_S));
      o.collider.r = 0;
      if (o.leaving >= LEAVE_S) this.refreshTimer = Math.min(this.refreshTimer, 0.05);
      o.char.update(dt);
      return;
    }
    if (o.leaving) {
      o.leaving = 0;
      o.char.root.scale.setScalar(1);
    }
    const wasLive = o.isLive;
    o.isLive = !!s;
    const tx = s ? s.x : o.spot.x;
    const tz = s ? s.z : o.spot.z;
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    const dist = Math.hypot(dx, dz);
    if (s && !wasLive && dist > 6) {
      pos.set(tx, 0, tz); // just joined far away: appear there instead of sprinting across the square
    } else if (dist > 0.001) {
      // exponential follow, but never slower than walking speed so long gaps are closed at a walk
      const step = Math.max(dist * (1 - Math.exp(-dt * 9)), Math.min(dist, SPEED * 0.9 * dt));
      pos.x += (dx / dist) * Math.min(step, dist);
      pos.z += (dz / dist) * Math.min(step, dist);
    }
    let wantYaw = s ? s.r : o.spot.yaw;
    if (!s && dist > 0.3) wantYaw = Math.atan2(dx, dz); // walking home
    let dy = wantYaw - o.char.root.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    o.char.root.rotation.y += dy * Math.min(1, dt * 12);
    o.char.moving = (s?.moving ?? false) || dist > 0.25;
    o.collider.x = pos.x;
    o.collider.z = pos.z;
    o.collider.r = s ? 0 : 0.4; // live players do not shove us around

    if (s) {
      if (o.hits >= 0 && s.hits !== o.hits) {
        o.char.attack();
        if (this.world.stones.some((st) => Math.hypot(st.pos.x - pos.x, st.pos.z - pos.z) < 3.2)) pickSwing(o.char.holder, o.sword.group);
      }
      o.hits = s.hits;
    } else {
      o.hits = -1;
      o.nextFlourish -= dt;
      if (o.nextFlourish < 0) {
        o.nextFlourish = 6 + Math.random() * 12;
        o.char.attack();
      }
    }
    if (s && !wasLive) this.refreshTimer = Math.min(this.refreshTimer, 0.2); // a new face: pull the chain list soon
    o.char.update(dt);
    o.sword.update(dt);
  }

  // ---- camera --------------------------------------------------------------------

  private computeCamera(k: number): void {
    if (this.intro > 0) {
      introPose(1 - this.intro / INTRO_SECONDS, this.camPos, this.camLook);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }
    const portrait = this.W < this.H;
    const p = this.player.root.position;
    const look = this.tmp;
    const want = new THREE.Vector3();
    if (this.forgeOpen) {
      look.copy(this.world.anvil).lerp(p, 0.3).setY(1.0);
      want.set(look.x + 0.6, look.y + (portrait ? 6.0 : 4.6), look.z + (portrait ? 8.4 : 7.0));
    } else {
      look.set(p.x, 1.0, p.z);
      const s = portrait ? 1.18 : 1;
      want.set(p.x, 1 + 8.6 * s, p.z + 10.8 * s);
    }
    this.camPos.lerp(want, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // while the forge dialog is open the scene is shifted into the free part of the screen
    const target = this.forgeOpen ? 1 : 0;
    this.viewShift += (target - this.viewShift) * Math.min(1, k * 1.5);
    if (this.viewShift > 0.003) {
      const sx = portrait ? 0 : 0.22 * this.viewShift;
      const sy = portrait ? 0.2 * this.viewShift : 0;
      this.camera.setViewOffset(this.W, this.H, sx * this.W, sy * this.H, this.W, this.H);
    } else if (this.camera.view) {
      this.camera.clearViewOffset();
    }
  }

  // ---- frame -----------------------------------------------------------------------

  /** `forced` lets a test step the simulation while the tab is in the background. */
  private frame(forced?: number): void {
    const dt = this.juice.step(forced ?? Math.min(0.05, this.clock.getDelta())); // slowed during hit-stop
    const now = performance.now();

    // input
    this.input.copy(this.joy);
    const k = this.keys;
    if (k.has('w') || k.has('arrowup')) this.input.y += 1;
    if (k.has('s') || k.has('arrowdown')) this.input.y -= 1;
    if (k.has('a') || k.has('arrowleft')) this.input.x -= 1;
    if (k.has('d') || k.has('arrowright')) this.input.x += 1;
    if (this.input.lengthSq() > 1) this.input.normalize();
    const locked = this.busy || this.forgeOpen || this.ui.modalOpen;
    const moving = !locked && this.input.lengthSq() > 0.02;
    const p = this.player.root.position;
    if (moving) {
      p.x += this.input.x * SPEED * dt;
      p.z += -this.input.y * SPEED * dt;
      this.world.resolve(p, 0.38);
      this.yaw = Math.atan2(this.input.x, -this.input.y);
    }
    this.player.moving = moving;
    let dy = this.yaw - this.player.root.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.player.root.rotation.y += dy * Math.min(1, dt * 14);

    // characters
    this.player.update(dt);
    this.playerSword.update(dt);
    if (this.player.attacking && this.me.level >= 5 && this.playerSword.group.visible) {
      // faint tier-coloured trail behind the swinging blade (+5 and up)
      const col = hexToRgb(tierColor(this.me.level).color);
      this.fx.trail(this.playerSword.group.localToWorld(this.tmp.set(0, 0, -0.85)), col);
      this.fx.trail(this.playerSword.group.localToWorld(this.tmp.set(0, 0, -0.5)), col);
    }
    this.smith.update(dt);
    if (!this.forgeOpen && this.nearSmith()) {
      // the smith glances at the customer
      const want = Math.atan2(p.x - this.smith.root.position.x, p.z - this.smith.root.position.z);
      let d = want - this.world.smithYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const tgt = this.world.smithYaw + Math.max(-0.5, Math.min(0.5, d));
      this.smith.root.rotation.y += (tgt - this.smith.root.rotation.y) * Math.min(1, dt * 4);
    } else {
      this.smith.root.rotation.y += (this.world.smithYaw - this.smith.root.rotation.y) * Math.min(1, dt * 6);
    }
    const liveStates = this.live?.fresh(now);
    for (const [key, o] of this.others) this.moveOther(o, liveStates?.get(key), dt);
    if (this.duelAnims.size) this.stepDuels(dt);
    // somebody connected who is not on the square yet: pull the list soon (at most once a second)
    if (liveStates) {
      for (const k of liveStates.keys()) {
        if (!this.others.has(k)) {
          this.refreshTimer = Math.min(this.refreshTimer, 1);
          break;
        }
      }
    }
    this.live?.update(p.x, p.z, this.player.root.rotation.y, moving, this.myHits);
    if (this.anvilSword.group.visible) {
      this.anvilSword.heat += (this.heatTarget - this.anvilSword.heat) * Math.min(1, dt * 5);
      this.anvilSword.update(dt);
    }

    // world + fx
    this.world.update(dt);
    this.emberT -= dt;
    if (this.emberT < 0) {
      this.emberT = 0.12;
      this.fx.ember(this.world.furnaceMouth);
    }
    if (this.burnFx > 0) {
      this.burnFx -= dt;
      this.fx.fire(this.tmp.copy(this.world.anvil).setY(this.world.anvil.y + 0.05), 5, 0.28);
    }
    this.fx.update(dt);

    // HUD state
    const stone = this.nearStone();
    const cd = this.chain.mineWaitMs(this.lastMineBlock) / Math.max(1, this.chain.mineCooldownMs());
    this.ui.setAttack(!!stone && stone.ready, cd, this.busy);
    this.ui.setTalkVisible(!this.forgeOpen && !this.busy && !this.ui.modalOpen && this.nearSmith());
    const cost = this.costs[this.me.level];
    this.ui.setGuide({ camera: this.camera, W: this.W, H: this.H, player: this.player.root.position, stones: this.world.stones, smith: this.world.smithPos, cevher: this.me.cevher, cost: cost === undefined ? null : cost, nearStone: !!stone, nearSmith: this.nearSmith(), hidden: this.intro > 0 || this.forgeOpen || this.ui.modalOpen });

    // periodic chain refresh of the other players
    this.refreshTimer -= dt;
    if (this.refreshTimer <= 0) {
      this.refreshTimer = 4;
      void this.refreshPlayers();
    }

    this.intro = Math.max(0, this.intro - dt);
    this.computeCamera(1 - Math.exp(-dt * 6));
    this.juice.apply(this.camera);
    this.renderer.render(this.scene, this.camera);
  }
}
