import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  DISPLAY,
  Grid,
  Glow,
  Grain,
  HAIR,
  INK,
  MINT,
  MONO,
  MUTED,
  PANEL,
  RED,
  TopBar,
  WHITE,
  clamp,
} from './atoms';

interface Market {
  symbol: string;
  name: string;
  price: string;
  change: number;
  spark: number[];
}

const MARKETS: Market[] = [
  {
    symbol: 'AAPL',
    name: 'Test Apple',
    price: '316.38',
    change: 0.28,
    spark: [313.18, 313.03, 314.45, 313.44, 314.48, 314.37, 314.64, 316.0, 315.31, 317.04, 315.51, 316.38],
  },
  {
    symbol: 'NVDA',
    name: 'Test NVIDIA',
    price: '207.89',
    change: -0.91,
    spark: [209.95, 209.95, 209.69, 208.73, 209.16, 207.95, 208.74, 207.74, 207.64, 208.25, 207.29, 207.89],
  },
  {
    symbol: 'MSFT',
    name: 'Test Microsoft',
    price: '471.08',
    change: -0.74,
    spark: [470.48, 471.66, 470.6, 470.06, 469.94, 468.5, 469.7, 468.95, 469.84, 469.44, 468.95, 471.08],
  },
];

/** Deterministic pseudo-noise for repeating background motion. */
const sparkPath = (values: number[], width: number, height: number, pad = 6) => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values
    .map((value, index) => {
      const x = pad + (index * (width - pad * 2)) / (values.length - 1);
      const y = height - pad - ((value - min) / span) * (height - pad * 2);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
};

const Sparkline: React.FC<{values: number[]; positive: boolean; progress: number}> = ({
  values,
  positive,
  progress,
}) => {
  const width = 232;
  const height = 88;
  const path = sparkPath(values, width, height);
  const color = positive ? MINT : RED;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{overflow: 'visible'}}>
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={9}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.16}
        style={{filter: 'blur(7px)'}}
      />
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1000}
        strokeDasharray={1000}
        strokeDashoffset={1000 * (1 - progress)}
      />
    </svg>
  );
};

const Headline: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame > 82) return null;
  const lines = [
    {text: 'STOCKS.', color: WHITE, at: 6},
    {text: 'ONCHAIN.', color: MINT, at: 16},
    {text: 'ON BASE.', color: WHITE, at: 26},
  ];
  const exit = interpolate(frame, [62, 78], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 92,
          top: 560,
          width: 900,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: -24,
            top: 6,
            width: 3,
            height: 420,
            background: `linear-gradient(to bottom, ${MINT}, rgba(82,217,179,0))`,
            transformOrigin: 'top',
            transform: `scaleY(${spring({frame: frame - 10, fps, config: {damping: 26, mass: 0.9}})})`,
            opacity: 0.9 * (1 - exit),
          }}
        />
        <div
          style={{
            fontFamily: MONO,
            fontSize: 23,
            letterSpacing: '0.4em',
            color: MUTED,
            marginBottom: 42,
            opacity: interpolate(frame, [10, 24], [0, 1], clamp),
            transform: `translateY(${interpolate(frame, [10, 24], [12, 0], clamp)}px)`,
          }}
        >
          TESTNET PREVIEW
        </div>
        {lines.map((line, index) => {
          const t = spring({
            frame: frame - line.at,
            fps,
            config: {damping: 17, mass: 0.7, stiffness: 130},
          });
          return (
            <div key={line.text} style={{overflow: 'hidden', paddingBottom: 6}}>
              <div
                style={{
                  fontFamily: DISPLAY,
                  fontSize: 136,
                  fontWeight: 800,
                  letterSpacing: '-0.045em',
                  lineHeight: 0.95,
                  color: line.color,
                  transform: `translateY(${interpolate(t, [0, 1], [128, 0]) + exit * -70}px)`,
                  opacity: interpolate(t, [0, 1], [0, 1]) * (1 - exit),
                  filter: `blur(${interpolate(t, [0, 1], [18, 0])}px)`,
                }}
              >
                {line.text}
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const MarketCards: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 72 || frame > 154) return null;
  const sceneIn = interpolate(frame, [72, 84], [0, 1], clamp);
  const sceneOut = interpolate(frame, [140, 154], [1, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  return (
    <AbsoluteFill style={{opacity: sceneIn * sceneOut}}>
      <div
        style={{
          position: 'absolute',
          top: 168,
          left: 90,
          fontFamily: MONO,
          fontSize: 21,
          letterSpacing: '0.32em',
          color: MUTED,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          opacity: interpolate(frame, [80, 92], [0, 1], clamp),
        }}
      >
        <span
          style={{
            border: `1px solid rgba(82,217,179,0.45)`,
            color: MINT,
            borderRadius: 999,
            padding: '7px 16px',
            letterSpacing: '0.24em',
            fontSize: 18,
          }}
        >
          SIMULATED
        </span>
        MARKET DATA
      </div>
      <div style={{position: 'absolute', top: 560, left: 90, width: 900}}>
        {MARKETS.map((market, index) => {
          const delay = 80 + index * 6;
          const t = spring({
            frame: frame - delay,
            fps,
            config: {damping: 16, mass: 0.8, stiffness: 120},
          });
          const draw = interpolate(frame, [delay + 4, delay + 30], [0, 1], clamp);
          const positive = market.change >= 0;
          return (
            <div
              key={market.symbol}
              style={{
                marginBottom: 26,
                height: 236,
                borderRadius: 30,
                background: PANEL,
                border: `1px solid ${HAIR}`,
                boxShadow: '0 30px 80px rgba(0,0,0,0.45)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 40px',
                transform: `perspective(1400px) translateX(${interpolate(t, [0, 1], [140, 0])}px) rotateY(${interpolate(t, [0, 1], [-14, 0])}deg)`,
                opacity: interpolate(t, [0, 1], [0, 1]),
              }}
            >
              <div>
                <div style={{fontFamily: DISPLAY, fontSize: 46, fontWeight: 700, color: WHITE, letterSpacing: '-0.02em'}}>
                  {market.symbol}
                </div>
                <div style={{fontFamily: DISPLAY, fontSize: 22, color: MUTED, marginTop: 6}}>{market.name}</div>
              </div>
              <div style={{display: 'flex', alignItems: 'center', gap: 34}}>
                <div style={{textAlign: 'right'}}>
                  <div
                    style={{
                      fontFamily: MONO,
                      fontSize: 40,
                      color: WHITE,
                      fontVariantNumeric: 'tabular-nums',
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {market.price}
                  </div>
                  <div
                    style={{
                      marginTop: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontFamily: MONO,
                      fontSize: 22,
                      color: positive ? MINT : RED,
                    }}
                  >
                    {positive ? '▲' : '▼'} {Math.abs(market.change).toFixed(2)}%
                    <span style={{color: MUTED, fontSize: 17, letterSpacing: '0.16em'}}>24H</span>
                  </div>
                </div>
                <Sparkline values={market.spark} positive={positive} progress={draw} />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

const QuoteEngine: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 148 || frame > 224) return null;
  const sceneIn = interpolate(frame, [148, 162], [0, 1], clamp);
  const sceneOut = interpolate(frame, [210, 224], [1, 0], {...clamp, easing: Easing.in(Easing.cubic)});
  const draw = interpolate(frame, [154, 204], [0, 1], {...clamp, easing: Easing.inOut(Easing.sin)});

  const raw = [38, 41, 40, 47, 44, 49, 53, 50, 58, 55, 62, 60, 67, 71, 68, 74, 79, 76, 83, 88];
  const width = 1080;
  const height = 560;
  const inset = 26;
  const plotWidth = width - inset * 2;
  const min = Math.min(...raw);
  const max = Math.max(...raw);
  const path = raw
    .map((value, index) => {
      const x = inset + (index * plotWidth) / (raw.length - 1);
      const y = height - 60 - ((value - min) / (max - min)) * (height - 140);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const tipIndex = Math.min(raw.length - 1, Math.floor(draw * (raw.length - 1)));
  const tipX = inset + (tipIndex * plotWidth) / (raw.length - 1);
  const tipY = height - 60 - ((raw[tipIndex] - min) / (max - min)) * (height - 140);

  const title = (text: string, color: string, delay: number) => {
    const t = spring({frame: frame - delay, fps, config: {damping: 18, mass: 0.7, stiffness: 120}});
    return (
      <div style={{overflow: 'hidden', paddingBottom: 8}}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 104,
            fontWeight: 800,
            letterSpacing: '-0.045em',
            lineHeight: 0.95,
            color,
            transform: `translateY(${interpolate(t, [0, 1], [120, 0])}px)`,
            opacity: interpolate(t, [0, 1], [0, 1]),
            filter: `blur(${interpolate(t, [0, 1], [14, 0])}px)`,
          }}
        >
          {text}
        </div>
      </div>
    );
  };

  return (
    <AbsoluteFill style={{opacity: sceneIn * sceneOut}}>
      <div style={{position: 'absolute', top: 500, left: 90}}>
        {title('SEVEN MARKETS.', WHITE, 154)}
        {title('ONE ENGINE.', MINT, 164)}
      </div>
      <div
        style={{
          position: 'absolute',
          top: 790,
          left: 92,
          fontFamily: MONO,
          fontSize: 22,
          letterSpacing: '0.26em',
          color: MUTED,
          opacity: interpolate(frame, [176, 190], [0, 1], clamp),
        }}
      >
        SAME PRICE · SAME RULES · EVERY QUOTE
      </div>
      <div style={{position: 'absolute', top: 1010, left: 0, width: 1080, height: 560}}>
        <svg width={1080} height={560} viewBox="0 0 1080 560">
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={MINT} stopOpacity={0.35} />
              <stop offset="100%" stopColor={MINT} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#2BB08A" />
              <stop offset="55%" stopColor={MINT} />
              <stop offset="100%" stopColor="#C8FFEE" />
            </linearGradient>
            <clipPath id="reveal">
              <rect x={0} y={0} width={Math.max(0, draw * (inset + plotWidth))} height={560} />
            </clipPath>
          </defs>
          <path
            d={`${path} L${inset + plotWidth},560 L${inset},560 Z`}
            fill="url(#area)"
            clipPath="url(#reveal)"
            opacity={interpolate(frame, [168, 204], [0, 1], clamp)}
            style={{
              maskImage: `linear-gradient(to right, black ${Math.max(0, draw * 100 - 10)}%, transparent ${draw * 100}%)`,
              WebkitMaskImage: `linear-gradient(to right, black ${Math.max(0, draw * 100 - 10)}%, transparent ${draw * 100}%)`,
            }}
          />
          <path
            d={path}
            fill="none"
            stroke="url(#line)"
            strokeWidth={5}
            strokeLinecap="round"
            pathLength={1000}
            strokeDasharray={1000}
            strokeDashoffset={1000 * (1 - draw)}
            style={{filter: `drop-shadow(0 0 16px rgba(82,217,179,0.55))`}}
          />
          {draw > 0.02 && (
            <g opacity={interpolate(draw, [0, 0.05, 1], [0, 1, 1], clamp)}>
              <circle cx={tipX} cy={tipY} r={22} fill={MINT} opacity={0.16} />
              <circle cx={tipX} cy={tipY} r={9} fill="#EAFFF8" />
            </g>
          )}
          {[0, 1, 2, 3].map((line) => (
            <line
              key={line}
              x1={0}
              x2={1080}
              y1={height - 60 - line * 110}
              y2={height - 60 - line * 110}
              stroke="rgba(248,250,252,0.06)"
              strokeWidth={1}
            />
          ))}
        </svg>
      </div>
    </AbsoluteFill>
  );
};

const Lockup: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 216) return null;
  const sceneIn = interpolate(frame, [216, 232], [0, 1], clamp);
  const mark = spring({frame: frame - 222, fps, config: {damping: 15, mass: 0.8, stiffness: 110}});
  const rule = spring({frame: frame - 238, fps, config: {damping: 30, mass: 1.1}});
  const tag = interpolate(frame, [244, 258], [0, 1], clamp);
  const legal = interpolate(frame, [254, 268], [0, 1], clamp);
  const sweep = interpolate(frame, [250, 276], [-0.35, 1.35], clamp);
  const breathe = interpolate(frame, [236, 300], [1, 1.035], clamp);
  const fadeOut = interpolate(frame, [292, 300], [0, 1], clamp);
  const logoIn = spring({frame: frame - 218, fps, config: {damping: 14, mass: 0.9, stiffness: 90}});
  const float = Math.sin((frame - 218) / 26) * 5;

  return (
    <AbsoluteFill style={{opacity: sceneIn}}>
      <div
        style={{
          position: 'absolute',
          top: 610,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          transform: `scale(${breathe})`,
        }}
      >
        <Img
          src={staticFile('kyrox-logo.png')}
          style={{
            width: 320,
            height: 267,
            objectFit: 'contain',
            opacity: logoIn,
            transform: `translateY(${(1 - logoIn) * 26 + float}px) scale(${0.86 + logoIn * 0.14})`,
            filter: 'drop-shadow(0 18px 54px rgba(58,120,255,0.35))',
          }}
        />
        <div
          style={{
            fontFamily: MONO,
            fontSize: 24,
            letterSpacing: '0.44em',
            color: MUTED,
            marginTop: 18,
            marginBottom: 34,
            paddingLeft: '0.44em',
            opacity: tag,
          }}
        >
          TOKENIZED EQUITIES
        </div>
        <div style={{position: 'relative', overflow: 'hidden'}}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 224,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              lineHeight: 1,
              color: WHITE,
              transform: `translateY(${interpolate(mark, [0, 1], [150, 0])}px)`,
              opacity: interpolate(mark, [0, 0.4, 1], [0, 1, 1]),
              filter: `blur(${interpolate(mark, [0, 1], [20, 0])}px)`,
              textShadow: '0 20px 80px rgba(0,0,0,0.6)',
            }}
          >
            KYROX
          </div>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.55) 50%, transparent 70%)',
              transform: `translateX(${sweep * 100}%)`,
              mixBlendMode: 'overlay',
              opacity: 0.7,
            }}
          />
        </div>
        <div
          style={{
            marginTop: 34,
            width: 780,
            height: 3,
            background: `linear-gradient(to right, transparent, ${MINT}, transparent)`,
            transform: `scaleX(${rule})`,
            opacity: 0.95,
          }}
        />
        <div
          style={{
            marginTop: 40,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
            opacity: legal,
          }}
        >
          <div
            style={{
              fontFamily: MONO,
              fontSize: 29,
              letterSpacing: '0.24em',
              color: WHITE,
            }}
          >
            BASE SEPOLIA TESTNET
          </div>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 23,
              letterSpacing: '0.2em',
              color: MUTED,
            }}
          >
            SIMULATED · NO REAL VALUE
          </div>
        </div>
      </div>
      <AbsoluteFill style={{background: '#000', opacity: fadeOut}} />
    </AbsoluteFill>
  );
};

export const KyroxReel: React.FC = () => {
  const frame = useCurrentFrame();
  const camera = `scale(${interpolate(frame, [0, 300], [1.015, 1], clamp)}) translateY(${interpolate(
    frame,
    [0, 300],
    [0, -10],
    clamp,
  )}px)`;

  return (
    <AbsoluteFill style={{background: INK, overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: camera}}>
        <Glow />
        <Grid />
        <Headline />
        <MarketCards />
        <QuoteEngine />
        <Lockup />
      </AbsoluteFill>
      <Grain />
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(0,0,0,0.55) 100%)',
        }}
      />
      <TopBar />
    </AbsoluteFill>
  );
};
