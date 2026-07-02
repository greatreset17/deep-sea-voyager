import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Anchor,
  Gauge,
  Lightbulb,
  LightbulbOff,
  Radar,
  Waves,
  Activity,
  AlertTriangle,
  Thermometer,
  Volume2,
  VolumeX,
  Terminal,
  ArrowDown,
  ArrowUp,
  Minus,
  Eye,
} from 'lucide-react';

/* ============================================================
   定数・ユーティリティ
   ============================================================ */

const MAX_DEPTH = 5000;
const MAX_SPEED = 30;
const SWEEP_PERIOD = 4.6; // ソナー1回転の秒数

// 深度に応じた海の色（top / bottom のグラデーション色を補間）
const DEPTH_STOPS = [
  { d: 0, top: [72, 195, 240], bottom: [6, 108, 170] },
  { d: 200, top: [12, 100, 155], bottom: [4, 55, 100] },
  { d: 1000, top: [4, 32, 64], bottom: [2, 16, 38] },
  { d: 3000, top: [1, 9, 22], bottom: [0, 4, 12] },
  { d: 5000, top: [0, 2, 7], bottom: [0, 0, 3] },
];

function oceanColor(depth, key) {
  const stops = DEPTH_STOPS;
  let i = 0;
  while (i < stops.length - 2 && depth > stops[i + 1].d) i++;
  const a = stops[i];
  const b = stops[i + 1];
  const t = Math.min(1, Math.max(0, (depth - a.d) / (b.d - a.d)));
  const c = a[key].map((v, k) => Math.round(v + (b[key][k] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const ZONES = [
  { max: 200, id: 'epi', en: 'EPIPELAGIC', jp: '有光層' },
  { max: 1000, id: 'meso', en: 'MESOPELAGIC', jp: '薄明層' },
  { max: 3000, id: 'bathy', en: 'BATHYPELAGIC', jp: '漸深層' },
  { max: 4000, id: 'abyss', en: 'ABYSSOPELAGIC', jp: '深海層' },
  { max: Infinity, id: 'hadal', en: 'HADAL', jp: '超深海層' },
];
const getZone = (d) => ZONES.find((z) => d < z.max) || ZONES[ZONES.length - 1];

const getCreatureId = (d) =>
  d < 200 ? 'turtle' : d < 1000 ? 'jelly' : d < 2200 ? 'angler' : d < 3500 ? 'wreck' : 'vent';

const CREATURE_LABEL = {
  turtle: 'アオウミガメ ／ 小魚の群れ',
  jelly: '深海クラゲの群生',
  angler: 'チョウチンアンコウ',
  wreck: '沈没船 — 20世紀の貨物船',
  vent: '熱水噴出孔（ブラックスモーカー）',
};

const tempAt = (d) => (d < 1000 ? 24 - d * 0.02 : Math.max(1.6, 4 - (d - 1000) * 0.0006));

const fmtTime = (dt) => dt.toTimeString().slice(0, 8);

const SYS_MSGS = [
  'バラストタンク圧力 正常',
  '生命維持システム: ノミナル',
  'ソナーアレイ 感度 98.2%',
  '原子炉出力 安定',
  'ジャイロコンパス 校正完了',
  'CO₂スクラバー 稼働中',
  'トリムタンク 均衡を維持',
  '慣性航法装置 誤差 0.02%',
];

const OBS_MSGS = {
  epi: {
    visual: [
      'アオウミガメが右舷に並走しています',
      'イワシの大群が上方を通過中',
      '陽光が水面から差し込んでいます — 視界良好',
    ],
    sonar: ['小型生体反応 多数 — 距離150m', '海面ノイズを検出 — 波高1.2m'],
  },
  meso: {
    visual: [
      '発光クラゲの群生を目視確認',
      'ハダカイワシの生物発光を確認',
      '大型の影が遠方を横切りました — マッコウクジラの可能性',
    ],
    sonar: ['中型生体反応 — 方位042', '深海散乱層(DSL)を通過中'],
  },
  bathy: {
    visual: ['チョウチンアンコウの誘引光を目視', 'デメニギスと思しき個体を確認'],
    sonar: ['単独の生体反応 — 移動速度が極めて遅い', '未確認の大型反応がソナーから消失'],
  },
  abyss: {
    visual: ['海底に人工構造物を目視 — 沈没船と断定', '船体外殻に深海生物の付着を確認'],
    sonar: ['海底に大型の金属反応', '固定反応を検出: 難破船の可能性が高い'],
  },
  hadal: {
    visual: ['熱水噴出孔を目視 — 噴出温度 推定342°C', 'チューブワームのコロニーを確認'],
    sonar: ['熱水プルームを検出', '海底地形に火成活動の兆候'],
  },
};

const BOOT_LINES = [
  { level: 'event', tag: 'SYS', msg: 'DSV-77 メインシステム 起動シーケンス完了' },
  { level: 'info', tag: 'SYS', msg: '全区画の気密チェック: 異常なし' },
  { level: 'info', tag: 'SON', msg: 'アクティブソナー展開 — 掃引周期 4.6s' },
  { level: 'event', tag: 'NAV', msg: '潜航許可 承認 — 深度・速度の操作が可能です' },
];

const pick = (arr) => arr[(Math.random() * arr.length) | 0];

/* ============================================================
   ビューポートに描画する生物・遺物（SVGシーン）
   ============================================================ */

const Fish = ({ x, y, s = 1, flip = false, c = '#67e8f9' }) => (
  <g transform={`translate(${x},${y}) scale(${flip ? -s : s},${s})`} opacity="0.85">
    <path d="M0 0 Q10 -7 22 0 Q10 7 0 0 Z" fill={c} />
    <path d="M0 0 L-8 -5 L-8 5 Z" fill={c} />
    <circle cx="17" cy="-1" r="1.2" fill="#082f49" />
  </g>
);

const TurtleScene = () => (
  <svg viewBox="0 0 320 200" className="scene-in float-slow w-[380px] max-w-[75%] drop-shadow-[0_0_28px_rgba(94,234,212,0.35)]">
    <g>
      <path d="M96 66 Q52 34 30 46 Q52 72 92 80 Z" fill="#0f766e" stroke="#5eead4" strokeWidth="1.5" />
      <path d="M100 128 Q64 156 44 150 Q62 128 96 116 Z" fill="#0f766e" stroke="#5eead4" strokeWidth="1.5" />
      <ellipse cx="150" cy="98" rx="66" ry="44" fill="#134e4a" stroke="#5eead4" strokeWidth="2" />
      <path d="M104 78 L150 62 L196 78 L200 116 L150 134 L100 116 Z" fill="none" stroke="#2dd4bf" strokeWidth="1.2" opacity="0.55" />
      <path d="M150 62 L150 134 M104 78 L200 116 M196 78 L100 116" stroke="#2dd4bf" strokeWidth="0.8" opacity="0.35" />
      <circle cx="230" cy="82" r="17" fill="#0f766e" stroke="#5eead4" strokeWidth="1.5" />
      <circle cx="237" cy="77" r="2.6" fill="#ecfeff" />
      <path d="M86 96 L66 102 L86 112 Z" fill="#0f766e" stroke="#5eead4" strokeWidth="1" />
    </g>
    <g className="float-slow" style={{ animationDelay: '-2.5s' }}>
      <Fish x={40} y={36} s={0.9} />
      <Fish x={78} y={22} s={0.7} />
      <Fish x={252} y={150} s={0.8} flip />
      <Fish x={288} y={132} s={0.6} flip />
      <Fish x={60} y={168} s={0.75} />
    </g>
  </svg>
);

const JellyBody = ({ x, y, s, hue, delay }) => (
  <g transform={`translate(${x},${y}) scale(${s})`} className="float-slow" style={{ animationDelay: delay, transformBox: 'fill-box', transformOrigin: 'center' }}>
    <path
      d="M-34 6 Q-34 -36 0 -36 Q34 -36 34 6 Q22 12 12 8 Q6 14 0 10 Q-6 14 -12 8 Q-22 12 -34 6 Z"
      fill={hue}
      fillOpacity="0.28"
      stroke={hue}
      strokeWidth="1.5"
    />
    <ellipse cx="0" cy="-12" rx="18" ry="12" fill={hue} fillOpacity="0.35" />
    <g className="sway">
      <path d="M-20 10 q7 18 -3 34 q-8 14 2 30" stroke={hue} strokeWidth="1.6" fill="none" opacity="0.65" strokeLinecap="round" />
      <path d="M-8 12 q5 20 -2 36 q-5 14 3 28" stroke={hue} strokeWidth="1.4" fill="none" opacity="0.55" strokeLinecap="round" />
      <path d="M4 12 q-4 20 3 38 q5 12 -2 26" stroke={hue} strokeWidth="1.4" fill="none" opacity="0.55" strokeLinecap="round" />
      <path d="M18 10 q-7 18 3 34 q7 14 -3 30" stroke={hue} strokeWidth="1.6" fill="none" opacity="0.65" strokeLinecap="round" />
    </g>
  </g>
);

const JellyScene = () => (
  <svg viewBox="0 0 360 240" className="scene-in w-[420px] max-w-[80%] drop-shadow-[0_0_30px_rgba(192,132,252,0.4)]">
    <JellyBody x={180} y={90} s={1.25} hue="#c084fc" delay="0s" />
    <JellyBody x={80} y={140} s={0.75} hue="#f0abfc" delay="-3s" />
    <JellyBody x={290} y={150} s={0.6} hue="#a5b4fc" delay="-5s" />
  </svg>
);

const AnglerScene = () => (
  <svg viewBox="0 0 340 210" className="scene-in float-slow w-[420px] max-w-[80%]">
    <path d="M100 62 Q68 20 112 22" stroke="#a5f3fc" strokeWidth="2" fill="none" opacity="0.7" />
    <circle cx="114" cy="23" r="15" fill="rgba(254,240,138,0.22)" />
    <circle cx="114" cy="23" r="7" fill="#fef9c3" className="pulse-glow" />
    <path
      d="M124 52 Q214 30 274 80 Q296 98 274 118 Q210 172 132 154 Q96 146 78 122 L112 106 L72 98 Q86 62 124 52 Z"
      fill="#0c1526"
      stroke="#164e63"
      strokeWidth="2"
    />
    <path d="M80 99 l4 10 l4 -9 M92 101 l4 10 l4 -9 M104 103 l4 9 l4 -8" stroke="#e2e8f0" strokeWidth="1.6" fill="none" />
    <path d="M86 118 l4 -9 l4 9 M98 115 l4 -9 l4 9 M110 111 l4 -8 l4 8" stroke="#e2e8f0" strokeWidth="1.6" fill="none" />
    <circle cx="136" cy="82" r="7.5" fill="#f0fdfa" />
    <circle cx="134" cy="82" r="3.6" fill="#020617" />
    <path d="M180 44 L188 24 L198 42 M210 40 L220 24 L228 44" stroke="#164e63" strokeWidth="2" fill="none" />
    <path d="M286 96 L326 64 L312 100 L326 132 Z" fill="#0c1526" stroke="#164e63" strokeWidth="2" />
    <path d="M190 156 L200 182 L216 158" fill="#0c1526" stroke="#164e63" strokeWidth="2" />
  </svg>
);

const WreckScene = () => (
  <svg viewBox="0 0 440 260" className="scene-in w-[520px] max-w-[85%] drop-shadow-[0_0_24px_rgba(148,163,184,0.2)]">
    <path d="M0 226 Q120 210 220 222 Q330 236 440 218 L440 260 L0 260 Z" fill="#0b1220" />
    <g transform="rotate(-9 220 170)">
      <path d="M64 158 L356 158 L330 208 L100 208 Z" fill="#111827" stroke="#475569" strokeWidth="2" />
      <rect x="156" y="122" width="76" height="38" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
      <rect x="252" y="108" width="22" height="50" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
      <path d="M126 158 L112 84" stroke="#475569" strokeWidth="3" />
      <path d="M112 84 L142 104" stroke="#475569" strokeWidth="2.5" />
      <ellipse cx="286" cy="184" rx="18" ry="11" fill="#000" stroke="#334155" strokeWidth="1" />
      <path d="M70 150 L352 150" stroke="#334155" strokeWidth="1" opacity="0.7" />
      <path d="M170 130 h12 M196 130 h12" stroke="#facc15" strokeWidth="2" opacity="0.15" />
    </g>
    <g className="float-slow">
      <Fish x={70} y={70} s={0.7} c="#7dd3fc" />
      <Fish x={330} y={60} s={0.6} flip c="#7dd3fc" />
      <Fish x={370} y={110} s={0.5} flip c="#7dd3fc" />
    </g>
  </svg>
);

const VentScene = () => (
  <svg viewBox="0 0 380 250" className="scene-in w-[460px] max-w-[80%]">
    <path d="M0 232 Q100 218 200 228 Q300 238 380 224 L380 250 L0 250 Z" fill="#0c0a09" />
    <path d="M150 236 L166 108 L186 108 L202 236 Z" fill="#1c1917" stroke="#57534e" strokeWidth="2" />
    <path d="M236 238 L246 156 L262 156 L274 238 Z" fill="#1c1917" stroke="#57534e" strokeWidth="1.5" />
    <ellipse cx="176" cy="108" rx="12" ry="4" fill="#fb923c" className="pulse-glow" />
    <ellipse cx="254" cy="156" rx="9" ry="3" fill="#f97316" className="pulse-glow" style={{ animationDelay: '-1.4s' }} />
    {[0, 1, 2, 3].map((i) => (
      <circle
        key={`s1-${i}`}
        cx={176 + (i % 2 === 0 ? -4 : 5)}
        cy={100}
        r={7 + i * 2}
        fill="rgba(120,113,108,0.5)"
        className="vent-smoke"
        style={{ animationDelay: `${-i * 1.3}s` }}
      />
    ))}
    {[0, 1, 2].map((i) => (
      <circle
        key={`s2-${i}`}
        cx={254 + (i % 2 === 0 ? 3 : -3)}
        cy={150}
        r={5 + i * 2}
        fill="rgba(120,113,108,0.45)"
        className="vent-smoke"
        style={{ animationDelay: `${-i * 1.7 - 0.6}s` }}
      />
    ))}
    <g stroke="#fda4af" strokeWidth="2.5" strokeLinecap="round" className="sway" style={{ transformBox: 'fill-box', transformOrigin: 'bottom center' }}>
      <path d="M120 236 q-3 -16 2 -28" fill="none" />
      <path d="M132 238 q3 -14 -1 -26" fill="none" />
      <path d="M300 238 q-2 -14 3 -24" fill="none" />
      <path d="M312 236 q2 -12 -2 -22" fill="none" />
    </g>
    <g fill="#fff1f2">
      <circle cx="122" cy="206" r="2.2" />
      <circle cx="131" cy="210" r="2.2" />
      <circle cx="303" cy="212" r="2" />
      <circle cx="310" cy="212" r="2" />
    </g>
  </svg>
);

const SCENES = {
  turtle: TurtleScene,
  jelly: JellyScene,
  angler: AnglerScene,
  wreck: WreckScene,
  vent: VentScene,
};

/* ============================================================
   メインコンポーネント
   ============================================================ */

export default function DeepSeaVoyager() {
  const [speed, setSpeed] = useState(6);
  const [targetDepth, setTargetDepth] = useState(0);
  const [depth, setDepth] = useState(0);
  const [lightOn, setLightOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [contactCount, setContactCount] = useState(9);
  const [logs, setLogs] = useState(() =>
    BOOT_LINES.map((b, i) => ({ id: i, time: fmtTime(new Date()), ...b }))
  );

  const depthRef = useRef(0);
  const speedRef = useRef(6);
  const lightRef = useRef(false);
  const mutedRef = useRef(false);
  const targetDepthRef = useRef(0);
  const audioCtxRef = useRef(null);
  const logIdRef = useRef(BOOT_LINES.length);
  const prevZoneRef = useRef(null);
  const canvasRef = useRef(null);
  const logBoxRef = useRef(null);

  useEffect(() => { depthRef.current = depth; }, [depth]);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { lightRef.current = lightOn; }, [lightOn]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);

  const addLog = useCallback((entry) => {
    setLogs((prev) => {
      const next = [...prev, { id: logIdRef.current++, time: fmtTime(new Date()), ...entry }];
      return next.length > 60 ? next.slice(next.length - 60) : next;
    });
  }, []);

  /* ---- 時計 ---- */
  useEffect(() => {
    const iv = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(iv);
  }, []);

  /* ---- Web Audio: 初回のユーザー操作でアンロック ---- */
  useEffect(() => {
    const unlock = () => {
      if (!audioCtxRef.current) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          audioCtxRef.current = new Ctx();
          setAudioReady(true);
          addLog({ level: 'event', tag: 'SON', msg: '音響システム オンライン — ソナー聴音を開始' });
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [addLog]);

  /* ---- ソナーのピング音 ---- */
  const playPing = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || mutedRef.current) return;
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(88, t + 1.3);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.6);

    // 残響のようなエコー
    const echo = ctx.createOscillator();
    const eGain = ctx.createGain();
    echo.type = 'sine';
    echo.frequency.setValueAtTime(180, t + 0.45);
    echo.frequency.exponentialRampToValueAtTime(70, t + 1.6);
    eGain.gain.setValueAtTime(0.0001, t + 0.45);
    eGain.gain.exponentialRampToValueAtTime(0.05, t + 0.48);
    eGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    echo.connect(eGain).connect(ctx.destination);
    echo.start(t + 0.45);
    echo.stop(t + 1.8);
  }, []);

  /* ---- 深度のイージング（目標深度へ徐々に潜航/浮上） ---- */
  useEffect(() => {
    let raf;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setDepth((prev) => {
        const diff = targetDepthRef.current - prev;
        if (Math.abs(diff) < 1) return targetDepthRef.current;
        const rate = 320; // m/s（シミュレーション用に加速）
        return prev + Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* ---- 深度層の変化を検知してログ ---- */
  const zone = getZone(depth);
  useEffect(() => {
    if (prevZoneRef.current && prevZoneRef.current !== zone.id) {
      addLog({ level: 'event', tag: 'NAV', msg: `深度層 変更: ${zone.jp}（${zone.en}）に進入` });
    }
    prevZoneRef.current = zone.id;
  }, [zone.id, zone.jp, zone.en, addLog]);

  /* ---- リアルタイム・ログ生成 ---- */
  useEffect(() => {
    const iv = setInterval(() => {
      const d = depthRef.current;
      const s = speedRef.current;
      const light = lightRef.current;
      const z = getZone(d);
      const obs = OBS_MSGS[z.id];
      const pool = [];
      pool.push({ level: 'info', tag: 'SYS', msg: pick(SYS_MSGS) });
      pool.push({
        level: 'info',
        tag: 'ENV',
        msg: `外圧 ${(1 + d / 10).toFixed(1)} atm ／ 水温 ${tempAt(d).toFixed(1)}°C`,
      });
      pool.push({ level: 'obs', tag: 'SON', msg: pick(obs.sonar) });
      if (light) {
        const v = { level: 'obs', tag: 'OBS', msg: pick(obs.visual) };
        pool.push(v, v); // ライトON時は目撃情報の比重を上げる
      } else if (d > 1000 && Math.random() < 0.5) {
        pool.push({ level: 'info', tag: 'OBS', msg: '視界ゼロ — サーチライトの使用を推奨' });
      }
      if (d > 2000) pool.push({ level: 'warn', tag: 'HUL', msg: '外殻応力 上昇中 — 継続監視' });
      if (d > 3500)
        pool.push({
          level: 'warn',
          tag: 'HUL',
          msg: `船体負荷 ${((d / MAX_DEPTH) * 100).toFixed(0)}% — 潜航計画の確認を推奨`,
        });
      if (d > 4500)
        pool.push({ level: 'danger', tag: 'HUL', msg: '警告: 圧壊深度マージン低下 — 最大深度に接近' });
      if (s > 24) pool.push({ level: 'warn', tag: 'NAV', msg: '高速航行中 — キャビテーション騒音 増大' });
      addLog(pick(pool));
    }, 3200);
    return () => clearInterval(iv);
  }, [addLog]);

  /* ---- ログの自動スクロール ---- */
  useEffect(() => {
    const el = logBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs]);

  /* ---- アクティブ・ソナー（canvas） ---- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const SIZE = 280;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    const g = canvas.getContext('2d');
    g.scale(dpr, dpr);
    const TWO_PI = Math.PI * 2;

    const mkContact = () => ({
      a: Math.random() * TWO_PI,
      r: 0.2 + Math.random() * 0.72,
      type: Math.random() < 0.72 ? 'bio' : 'hard',
      da: (Math.random() - 0.5) * 0.25,
      dr: (Math.random() - 0.5) * 0.03,
      ping: -10,
    });
    const contacts = Array.from({ length: 9 }, mkContact);

    let sweep = 0;
    let last = performance.now();
    let raf;

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const tSec = now / 1000;
      const prev = sweep;
      sweep += dt * (TWO_PI / SWEEP_PERIOD);
      let wrapped = false;
      if (sweep >= TWO_PI) {
        sweep -= TWO_PI;
        wrapped = true;
      }

      for (const c of contacts) {
        c.a = (c.a + c.da * dt + TWO_PI) % TWO_PI;
        c.r += c.dr * dt;
        if (c.r < 0.15 || c.r > 0.94) c.dr *= -1;
        const hit = wrapped ? c.a > prev || c.a <= sweep : c.a > prev && c.a <= sweep;
        if (hit) c.ping = tSec;
      }

      if (wrapped) {
        playPing();
        const d = depthRef.current;
        const target = d < 200 ? 11 : d < 1000 ? 9 : d < 3000 ? 7 : 5;
        while (contacts.length < target) contacts.push(mkContact());
        while (contacts.length > target) contacts.pop();
        if (Math.random() < 0.35 && contacts.length) {
          Object.assign(contacts[(Math.random() * contacts.length) | 0], mkContact());
        }
        setContactCount(contacts.length);
      }

      /* 描画 */
      g.clearRect(0, 0, SIZE, SIZE);
      const cx = SIZE / 2;
      const cy = SIZE / 2;
      const R = SIZE / 2 - 10;

      const bg = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      bg.addColorStop(0, '#04141c');
      bg.addColorStop(1, '#010609');
      g.beginPath();
      g.arc(cx, cy, R, 0, TWO_PI);
      g.fillStyle = bg;
      g.fill();
      g.strokeStyle = 'rgba(45,212,191,0.5)';
      g.lineWidth = 1.5;
      g.stroke();

      g.lineWidth = 1;
      for (const f of [0.25, 0.5, 0.75]) {
        g.beginPath();
        g.arc(cx, cy, R * f, 0, TWO_PI);
        g.strokeStyle = 'rgba(45,212,191,0.16)';
        g.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * R * 0.06, cy + Math.sin(a) * R * 0.06);
        g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        g.strokeStyle = i % 3 === 0 ? 'rgba(45,212,191,0.14)' : 'rgba(45,212,191,0.06)';
        g.stroke();
      }

      // 掃引の残光トレイル
      for (let i = 0; i < 46; i++) {
        const a = sweep - i * 0.022;
        const alpha = (1 - i / 46) * 0.4;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        g.strokeStyle = `rgba(45,212,191,${alpha * alpha})`;
        g.stroke();
      }
      // 掃引の先端ライン
      g.save();
      g.shadowColor = '#5eead4';
      g.shadowBlur = 10;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
      g.strokeStyle = 'rgba(153,246,228,0.95)';
      g.lineWidth = 2;
      g.stroke();
      g.restore();
      g.lineWidth = 1;

      // コンタクト（スキャンが通過した後、明滅しながらフェード）
      for (const c of contacts) {
        const age = tSec - c.ping;
        if (age < 0 || age > 3) continue;
        const alpha = Math.max(0, 1 - age / 3);
        const x = cx + Math.cos(c.a) * R * c.r;
        const y = cy + Math.sin(c.a) * R * c.r;
        g.save();
        g.globalAlpha = alpha;
        if (c.type === 'bio') {
          g.shadowColor = '#67e8f9';
          g.shadowBlur = 12;
          g.fillStyle = '#67e8f9';
          g.beginPath();
          g.arc(x, y, 3.2, 0, TWO_PI);
          g.fill();
        } else {
          g.shadowColor = '#fbbf24';
          g.shadowBlur = 12;
          g.fillStyle = '#fbbf24';
          g.beginPath();
          g.moveTo(x, y - 4.5);
          g.lineTo(x + 4.5, y + 3.5);
          g.lineTo(x - 4.5, y + 3.5);
          g.closePath();
          g.fill();
        }
        g.restore();
      }

      g.fillStyle = '#99f6e4';
      g.beginPath();
      g.arc(cx, cy, 3, 0, TWO_PI);
      g.fill();

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playPing]);

  /* ---- ハンドラ ---- */
  const toggleLight = () => {
    const nv = !lightOn;
    setLightOn(nv);
    addLog(
      nv
        ? { level: 'event', tag: 'PWR', msg: 'サーチライト 点灯 — 消費電力 +12kW' }
        : { level: 'event', tag: 'PWR', msg: 'サーチライト 消灯 — 省電力モード' }
    );
  };

  const onDepthSlider = (e) => {
    const v = Number(e.target.value);
    setTargetDepth(v);
    targetDepthRef.current = v;
  };

  /* ---- 派生値 ---- */
  const pressureMPa = 0.101 + depth * 0.01013;
  const waterTemp = tempAt(depth);
  const hullLoad = (depth / MAX_DEPTH) * 100;
  const reactor = Math.min(100, 38 + speed * 1.6 + (lightOn ? 9 : 0));
  const creatureId = getCreatureId(depth);
  const Scene = SCENES[creatureId];
  const depthDiff = targetDepth - depth;
  const trend = Math.abs(depthDiff) < 2 ? 'hold' : depthDiff > 0 ? 'dive' : 'rise';

  const oceanStyle = {
    background: `linear-gradient(to bottom, ${oceanColor(depth, 'top')}, ${oceanColor(
      Math.min(MAX_DEPTH, depth + 400),
      'top'
    )} 55%, ${oceanColor(depth, 'bottom')})`,
  };

  const bubbles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 3 + Math.random() * 8,
        dur: 6 + Math.random() * 9,
        delay: -Math.random() * 14,
      })),
    []
  );

  const snow = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        top: Math.random() * 100,
        size: 1 + Math.random() * 2.4,
        dur: 9 + Math.random() * 14,
        delay: -Math.random() * 20,
      })),
    []
  );

  const streaks = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        id: i,
        top: 8 + Math.random() * 84,
        width: 60 + Math.random() * 140,
        dur: 1.6 + Math.random() * 2.4,
        delay: -Math.random() * 4,
      })),
    []
  );

  const levelColor = {
    info: 'text-cyan-300/70',
    obs: 'text-teal-200',
    warn: 'text-amber-300',
    danger: 'text-red-400',
    event: 'text-emerald-300',
  };

  const hullColor = hullLoad > 85 ? '#f87171' : hullLoad > 60 ? '#fbbf24' : '#22d3ee';

  return (
    <div className="h-screen w-full bg-[#030812] text-cyan-100 font-mono flex flex-col gap-3 p-3 select-none overflow-hidden">
      <style>{`
        @keyframes floaty { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-14px); } }
        .float-slow { animation: floaty 7s ease-in-out infinite; }
        @keyframes swaying { 0%,100% { transform: rotate(3.5deg); } 50% { transform: rotate(-3.5deg); } }
        .sway { animation: swaying 4s ease-in-out infinite; transform-box: fill-box; transform-origin: top center; }
        @keyframes pulseglow { 0%,100% { opacity: 1; filter: drop-shadow(0 0 6px currentColor); } 50% { opacity: 0.45; filter: drop-shadow(0 0 16px currentColor); } }
        .pulse-glow { animation: pulseglow 1.8s ease-in-out infinite; }
        @keyframes bubblerise { 0% { transform: translateY(0); opacity: 0.7; } 100% { transform: translateY(-72vh); opacity: 0; } }
        @keyframes snowfall { 0% { transform: translateY(-40px); opacity: 0; } 15% { opacity: 0.8; } 100% { transform: translateY(480px); opacity: 0; } }
        @keyframes streakmove { 0% { transform: translateX(55vw); } 100% { transform: translateX(-55vw); } }
        @keyframes ledblink { 0%,58% { opacity: 1; } 60%,100% { opacity: 0.12; } }
        @keyframes ventsmoke { 0% { transform: translateY(0) scale(0.6); opacity: 0.7; } 100% { transform: translateY(-120px) scale(1.9); opacity: 0; } }
        .vent-smoke { animation: ventsmoke 5s linear infinite; transform-box: fill-box; transform-origin: center; }
        @keyframes scenein { 0% { opacity: 0; transform: scale(0.92) translateY(14px); } 100% { opacity: 1; transform: scale(1) translateY(0); } }
        .scene-in { animation: scenein 1.4s ease both; }
        input[type="range"].dsv-slider { -webkit-appearance: none; appearance: none; height: 6px; border-radius: 9999px; background: linear-gradient(90deg, #164e63, #0e7490, #22d3ee); outline: none; cursor: pointer; }
        input[type="range"].dsv-slider::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 14px; height: 24px; border-radius: 3px; background: #e0feff; border: 1px solid #22d3ee; box-shadow: 0 0 12px rgba(34,211,238,0.9); }
        input[type="range"].dsv-slider::-moz-range-thumb { width: 14px; height: 24px; border-radius: 3px; background: #e0feff; border: 1px solid #22d3ee; box-shadow: 0 0 12px rgba(34,211,238,0.9); }
        .dsv-scroll::-webkit-scrollbar { width: 6px; }
        .dsv-scroll::-webkit-scrollbar-track { background: rgba(8,47,73,0.3); }
        .dsv-scroll::-webkit-scrollbar-thumb { background: rgba(34,211,238,0.35); border-radius: 3px; }
      `}</style>

      {/* ============ ヘッダー ============ */}
      <header className="flex items-center justify-between h-12 px-4 bg-slate-950/80 border border-cyan-900/50 rounded-lg shrink-0">
        <div className="flex items-center gap-3">
          <Anchor className="w-6 h-6 text-cyan-400" />
          <div>
            <div className="text-sm tracking-[0.3em] text-cyan-300 font-bold">DSV-77 DEEP SEA VOYAGER</div>
            <div className="text-[9px] tracking-[0.2em] text-cyan-700">深海航行統合制御システム v5.0</div>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-2 text-[11px] tracking-[0.25em] text-cyan-500">
          <Waves className="w-4 h-4" />
          <span className="text-cyan-200">{zone.en}</span>
          <span className="text-cyan-600">／ {zone.jp}</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" style={{ animation: 'ledblink 2.2s infinite' }} />
            <span className="w-2 h-2 rounded-full bg-cyan-400" style={{ animation: 'ledblink 1.6s infinite', animationDelay: '-0.5s' }} />
            <span className="w-2 h-2 rounded-full bg-amber-400" style={{ animation: 'ledblink 3.1s infinite', animationDelay: '-1.2s' }} />
          </div>
          <div className="text-right">
            <div className="text-sm text-cyan-200 tabular-nums">{fmtTime(clock)}</div>
            <div className="text-[9px] text-emerald-400 tracking-[0.2em]">SYS NOMINAL</div>
          </div>
        </div>
      </header>

      {/* ============ メイン3カラム ============ */}
      <div className="flex gap-3 flex-1 min-h-0">
        {/* ---- 左: 操縦パネル ---- */}
        <aside className="w-72 shrink-0 flex flex-col gap-3 overflow-y-auto dsv-scroll">
          {/* 速度 */}
          <section className="bg-slate-950/80 border border-cyan-900/50 rounded-lg p-4">
            <div className="flex items-center gap-2 text-[10px] tracking-[0.25em] text-cyan-500 mb-3">
              <Gauge className="w-3.5 h-3.5" /> PROPULSION ／ 推進
            </div>
            <div className="flex items-baseline gap-2 mb-3">
              <span className="text-4xl text-cyan-100 tabular-nums">{speed}</span>
              <span className="text-xs text-cyan-600">KNOTS</span>
            </div>
            <input
              type="range"
              min="0"
              max={MAX_SPEED}
              step="1"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="dsv-slider w-full"
              aria-label="速度"
            />
            <div className="flex justify-between text-[9px] text-cyan-800 mt-1">
              <span>0</span>
              <span>15</span>
              <span>30</span>
            </div>
          </section>

          {/* 深度 */}
          <section className="bg-slate-950/80 border border-cyan-900/50 rounded-lg p-4">
            <div className="flex items-center gap-2 text-[10px] tracking-[0.25em] text-cyan-500 mb-3">
              <Waves className="w-3.5 h-3.5" /> BALLAST ／ 潜航深度
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl text-cyan-100 tabular-nums">{Math.round(depth)}</span>
              <span className="text-xs text-cyan-600">METERS</span>
            </div>
            <div className="flex items-center gap-2 text-[11px] mb-3 mt-1">
              {trend === 'dive' && (
                <span className="flex items-center gap-1 text-amber-300">
                  <ArrowDown className="w-3 h-3" /> 潜行中 → {targetDepth}m
                </span>
              )}
              {trend === 'rise' && (
                <span className="flex items-center gap-1 text-emerald-300">
                  <ArrowUp className="w-3 h-3" /> 浮上中 → {targetDepth}m
                </span>
              )}
              {trend === 'hold' && (
                <span className="flex items-center gap-1 text-cyan-600">
                  <Minus className="w-3 h-3" /> 深度維持
                </span>
              )}
            </div>
            <input
              type="range"
              min="0"
              max={MAX_DEPTH}
              step="10"
              value={targetDepth}
              onChange={onDepthSlider}
              className="dsv-slider w-full"
              aria-label="目標深度"
            />
            <div className="flex justify-between text-[9px] text-cyan-800 mt-1">
              <span>0m</span>
              <span>2500m</span>
              <span>5000m</span>
            </div>
          </section>

          {/* サーチライト & ミュート */}
          <section className="flex gap-2">
            <button
              onClick={toggleLight}
              className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-lg border text-sm tracking-widest transition-all duration-300 ${
                lightOn
                  ? 'bg-amber-400/15 border-amber-300/70 text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.35)]'
                  : 'bg-slate-950/80 border-cyan-900/60 text-cyan-600 hover:border-cyan-700'
              }`}
            >
              {lightOn ? <Lightbulb className="w-4 h-4" /> : <LightbulbOff className="w-4 h-4" />}
              サーチライト {lightOn ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'ソナー音 ミュート解除' : 'ソナー音 ミュート'}
              className={`w-12 flex items-center justify-center rounded-lg border transition-colors ${
                muted
                  ? 'bg-red-950/40 border-red-800/60 text-red-400'
                  : 'bg-slate-950/80 border-cyan-900/60 text-cyan-400 hover:border-cyan-700'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </section>

          {/* 計器 */}
          <section className="bg-slate-950/80 border border-cyan-900/50 rounded-lg p-4 space-y-3">
            <div className="flex items-center gap-2 text-[10px] tracking-[0.25em] text-cyan-500">
              <Activity className="w-3.5 h-3.5" /> TELEMETRY ／ 計測値
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-cyan-700">外圧</span>
              <span className="text-cyan-200 tabular-nums">{pressureMPa.toFixed(2)} MPa</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-cyan-700 flex items-center gap-1">
                <Thermometer className="w-3 h-3" /> 水温
              </span>
              <span className="text-cyan-200 tabular-nums">{waterTemp.toFixed(1)} °C</span>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-cyan-700">船体負荷</span>
                <span className="tabular-nums" style={{ color: hullColor }}>
                  {hullLoad.toFixed(0)}%
                </span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${hullLoad}%`, background: hullColor, boxShadow: `0 0 8px ${hullColor}` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-cyan-700">原子炉出力</span>
                <span className="text-cyan-200 tabular-nums">{reactor.toFixed(0)}%</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-600 to-teal-400 transition-all duration-500"
                  style={{ width: `${reactor}%` }}
                />
              </div>
            </div>
            {hullLoad > 85 && (
              <div className="flex items-center gap-2 text-[11px] text-red-400 animate-pulse pt-1">
                <AlertTriangle className="w-3.5 h-3.5" /> 圧壊深度に接近しています
              </div>
            )}
          </section>
        </aside>

        {/* ---- 中央: ビューポート ---- */}
        <main
          className="relative flex-1 min-w-0 overflow-hidden rounded-lg border border-cyan-900/60 transition-colors duration-700"
          style={oceanStyle}
        >
          {/* 浅瀬の光条 */}
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-1000"
            style={{
              opacity: Math.max(0, 1 - depth / 250) * 0.7,
              background:
                'repeating-linear-gradient(102deg, rgba(255,255,255,0.14) 0px 8px, transparent 8px 52px)',
              filter: 'blur(4px)',
            }}
          />

          {/* 速度ストリーク（水流） */}
          {streaks.map((st) => (
            <div
              key={st.id}
              className="absolute h-px bg-gradient-to-r from-transparent via-cyan-100 to-transparent pointer-events-none"
              style={{
                top: `${st.top}%`,
                width: `${st.width}px`,
                opacity: Math.max(0, (speed - 3) / 27) * 0.35,
                animation: `streakmove ${st.dur}s linear ${st.delay}s infinite`,
              }}
            />
          ))}

          {/* マリンスノー（深海の浮遊粒子） */}
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-1000"
            style={{ opacity: Math.min(0.9, Math.max(0, (depth - 700) / 1300)) }}
          >
            {snow.map((p) => (
              <div
                key={p.id}
                className="absolute rounded-full bg-slate-300/50"
                style={{
                  left: `${p.left}%`,
                  top: `${p.top}%`,
                  width: p.size,
                  height: p.size,
                  animation: `snowfall ${p.dur}s linear ${p.delay}s infinite`,
                }}
              />
            ))}
          </div>

          {/* 気泡 */}
          {bubbles.map((b) => (
            <div
              key={b.id}
              className="absolute bottom-[-24px] rounded-full border border-white/30 bg-white/5 pointer-events-none"
              style={{
                left: `${b.left}%`,
                width: b.size,
                height: b.size,
                animation: `bubblerise ${b.dur}s linear ${b.delay}s infinite`,
              }}
            />
          ))}

          {/* サーチライトの光錐 */}
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-700"
            style={{
              opacity: lightOn ? 1 : 0,
              clipPath: 'polygon(38% 0%, 62% 0%, 97% 100%, 3% 100%)',
              background:
                'linear-gradient(to bottom, rgba(255,252,228,0.5), rgba(190,225,255,0.12) 60%, transparent 92%)',
              mixBlendMode: 'screen',
            }}
          />
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-700"
            style={{
              opacity: lightOn ? 1 : 0,
              background: 'radial-gradient(circle at 50% 48%, rgba(210,236,255,0.30), transparent 56%)',
              mixBlendMode: 'screen',
            }}
          />

          {/* 生物・遺物（ライトON時のみドラマチックに出現） */}
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none transition-all duration-1000"
            style={{
              opacity: lightOn ? 1 : 0,
              transform: lightOn ? 'scale(1)' : 'scale(0.9)',
              filter: lightOn ? 'none' : 'blur(8px)',
            }}
          >
            <Scene key={creatureId} />
          </div>

          {/* HUD オーバーレイ */}
          <div className="absolute top-3 left-4 text-[10px] tracking-[0.25em] text-cyan-200/90 drop-shadow pointer-events-none">
            <div>EXT CAM 01 ● REC</div>
            <div className="text-cyan-400/70 mt-0.5">
              {zone.en} ／ {zone.jp}
            </div>
          </div>
          <div className="absolute top-3 right-4 text-right pointer-events-none">
            <div className="text-2xl text-cyan-100/95 tabular-nums drop-shadow">
              {Math.round(depth)}
              <span className="text-xs text-cyan-300/70 ml-1">m</span>
            </div>
            <div className="text-[10px] tracking-[0.2em] text-cyan-400/70">DEPTH</div>
          </div>

          {lightOn && (
            <div className="absolute bottom-3 left-4 flex items-center gap-2 text-[11px] text-amber-100/90 bg-black/35 border border-amber-200/30 rounded px-2.5 py-1 pointer-events-none">
              <Eye className="w-3.5 h-3.5" /> 目視確認: {CREATURE_LABEL[creatureId]}
            </div>
          )}
          {!lightOn && depth > 250 && (
            <div className="absolute bottom-3 left-4 text-[11px] tracking-[0.2em] text-cyan-500/60 animate-pulse pointer-events-none">
              NO VISUAL — サーチライト OFF
            </div>
          )}
          <div className="absolute bottom-3 right-4 text-[10px] tracking-[0.2em] text-cyan-300/60 tabular-nums pointer-events-none">
            SPD {speed}kt ／ HDG 042°
          </div>

          {/* コーナーフレーム */}
          <div className="absolute top-2 left-2 w-6 h-6 border-t-2 border-l-2 border-cyan-300/50 pointer-events-none" />
          <div className="absolute top-2 right-2 w-6 h-6 border-t-2 border-r-2 border-cyan-300/50 pointer-events-none" />
          <div className="absolute bottom-2 left-2 w-6 h-6 border-b-2 border-l-2 border-cyan-300/50 pointer-events-none" />
          <div className="absolute bottom-2 right-2 w-6 h-6 border-b-2 border-r-2 border-cyan-300/50 pointer-events-none" />

          {/* ビネット & 走査線 */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ boxShadow: 'inset 0 0 130px 55px rgba(0,0,0,0.55)' }}
          />
          <div
            className="absolute inset-0 pointer-events-none opacity-[0.06]"
            style={{
              background: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.7) 0px 1px, transparent 1px 3px)',
            }}
          />
        </main>

        {/* ---- 右: アクティブ・ソナー ---- */}
        <aside className="w-[320px] shrink-0 flex flex-col gap-3">
          <section className="bg-slate-950/80 border border-cyan-900/50 rounded-lg p-4 flex flex-col items-center">
            <div className="w-full flex items-center gap-2 text-[10px] tracking-[0.25em] text-cyan-500 mb-3">
              <Radar className="w-3.5 h-3.5" /> ACTIVE SONAR ／ 音響探信儀
            </div>
            <canvas
              ref={canvasRef}
              style={{ width: 280, height: 280 }}
              className="rounded-full shadow-[0_0_35px_rgba(20,184,166,0.15)]"
            />
            <div className="w-full grid grid-cols-3 gap-2 mt-4 text-center">
              <div className="bg-slate-900/70 border border-cyan-900/40 rounded p-2">
                <div className="text-lg text-teal-300 tabular-nums">{contactCount}</div>
                <div className="text-[9px] tracking-[0.15em] text-cyan-700">CONTACTS</div>
              </div>
              <div className="bg-slate-900/70 border border-cyan-900/40 rounded p-2">
                <div className="text-lg text-teal-300 tabular-nums">800</div>
                <div className="text-[9px] tracking-[0.15em] text-cyan-700">RANGE (m)</div>
              </div>
              <div className="bg-slate-900/70 border border-cyan-900/40 rounded p-2">
                <div className="text-lg text-teal-300 tabular-nums">{SWEEP_PERIOD}s</div>
                <div className="text-[9px] tracking-[0.15em] text-cyan-700">SWEEP</div>
              </div>
            </div>
            <div className="w-full mt-3 text-[10px] leading-4">
              <div className="flex items-center gap-2 text-cyan-600">
                <span className="w-2 h-2 rounded-full bg-cyan-300 inline-block" /> 生体反応
                <span className="w-0 h-0 border-l-[5px] border-r-[5px] border-b-[8px] border-l-transparent border-r-transparent border-b-amber-400 inline-block ml-3" />
                障害物・構造物
              </div>
              {!audioReady ? (
                <div className="mt-2 text-amber-300/90 animate-pulse flex items-center gap-1.5">
                  <AlertTriangle className="w-3 h-3" /> 画面をクリックして音響システムを起動
                </div>
              ) : (
                <div className="mt-2 text-emerald-400/80 flex items-center gap-1.5">
                  <Volume2 className="w-3 h-3" /> ソナー聴音 {muted ? 'ミュート中' : 'アクティブ — 掃引毎にピング発信'}
                </div>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* ============ 下部: リアルタイム・ログ ============ */}
      <footer className="h-44 shrink-0 bg-slate-950/90 border border-cyan-900/50 rounded-lg flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 h-7 border-b border-cyan-900/40 text-[10px] tracking-[0.25em] text-cyan-500 shrink-0">
          <Terminal className="w-3.5 h-3.5" /> SYSTEM LOG ／ 航海記録
          <span className="ml-auto text-cyan-800">{logs.length} ENTRIES</span>
        </div>
        <div ref={logBoxRef} className="dsv-scroll flex-1 overflow-y-auto px-3 py-1.5 text-[11px] leading-5">
          {logs.map((l) => (
            <div key={l.id} className="whitespace-nowrap">
              <span className="text-slate-600 tabular-nums">{l.time}</span>{' '}
              <span className="text-slate-500">[{l.tag}]</span>{' '}
              <span className={levelColor[l.level] || 'text-cyan-300/70'}>{l.msg}</span>
            </div>
          ))}
        </div>
      </footer>
    </div>
  );
}
