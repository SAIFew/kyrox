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
  TopBar,
  WHITE,
  clamp,
} from './atoms';

const AMOUNT = '250.00';
const PRICE = '316.38';
const SHARES = 0.7902;
const MIN_OUT = 0.7862;

interface Row {
  label: string;
  at: number;
  value: React.ReactNode;
}

const Headline: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame > 58) return null;
  const exit = interpolate(frame, [44, 58], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const line = (text: string, color: string, delay: number) => {
    const t = spring({frame: frame - delay, fps, config: {damping: 16, mass: 0.7, stiffness: 130}});
    return (
      <div style={{overflow: 'hidden', paddingBottom: 8}}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 128,
            fontWeight: 800,
            letterSpacing: '-0.045em',
            lineHeight: 0.96,
            color,
            transform: `translateY(${interpolate(t, [0, 1], [130, 0]) + exit * -60}px)`,
            opacity: interpolate(t, [0, 1], [0, 1]) * (1 - exit),
            filter: `blur(${interpolate(t, [0, 1], [18, 0])}px)`,
          }}
        >
          {text}
        </div>
      </div>
    );
  };
  return (
    <AbsoluteFill>
      <div style={{position: 'absolute', left: 92, top: 640, width: 900}}>
        <div
          style={{
            fontFamily: MONO,
            fontSize: 22,
            letterSpacing: '0.4em',
            color: MUTED,
            marginBottom: 40,
            opacity: interpolate(frame, [6, 20], [0, 1], clamp),
          }}
        >
          KYROX / QUOTE ENGINE
        </div>
        {line('NO MODEL.', WHITE, 4)}
        {line('JUST MATH.', MINT, 14)}
      </div>
    </AbsoluteFill>
  );
};

const Receipt: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 56 || frame > 154) return null;

  const enter = spring({frame: frame - 56, fps, config: {damping: 18, mass: 0.8, stiffness: 120}});
  const exit = interpolate(frame, [142, 154], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  const shares = interpolate(frame, [68, 94], [0, SHARES], {...clamp, easing: Easing.out(Easing.cubic)});
  const minOut = interpolate(frame, [76, 102], [0, MIN_OUT], {...clamp, easing: Easing.out(Easing.cubic)});
  const stamp = spring({frame: frame - 116, fps, config: {damping: 11, mass: 0.6, stiffness: 160}});

  const rows: Row[] = [
    {label: 'Amount in', at: 64, value: `${AMOUNT} USDC`},
    {label: 'Reference price', at: 69, value: `${PRICE} USDC`},
    {label: 'Shares out', at: 74, value: `${shares.toFixed(4)} AAPL`},
    {label: 'Min received', at: 79, value: `${minOut.toFixed(4)} AAPL`},
    {label: 'Expires', at: 84, value: '30s'},
  ];

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: 90,
          top: 430,
          width: 900,
          opacity: interpolate(enter, [0, 1], [0, 1]) * (1 - exit),
          transform: `translateY(${interpolate(enter, [0, 1], [48, 0]) + exit * -30}px) scale(${interpolate(enter, [0, 1], [0.97, 1])})`,
        }}
      >
        <div
          style={{
            borderRadius: 34,
            background: PANEL,
            border: `1px solid ${HAIR}`,
            boxShadow: '0 40px 110px rgba(0,0,0,0.55)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '34px 40px 28px',
              borderBottom: `1px solid ${HAIR}`,
            }}
          >
            <div style={{display: 'flex', alignItems: 'baseline', gap: 18}}>
              <span style={{fontFamily: MONO, fontSize: 20, letterSpacing: '0.3em', color: MUTED}}>
                QUOTE
              </span>
              <span style={{fontFamily: DISPLAY, fontSize: 42, fontWeight: 700, color: WHITE}}>
                AAPL
              </span>
            </div>
            <span
              style={{
                border: '1px solid rgba(82,217,179,0.45)',
                color: MINT,
                borderRadius: 999,
                padding: '8px 18px',
                fontFamily: MONO,
                fontSize: 17,
                letterSpacing: '0.24em',
              }}
            >
              SIMULATED
            </span>
          </div>

          <div style={{padding: '18px 40px 26px'}}>
            {rows.map((row, index) => {
              const t = spring({
                frame: frame - row.at,
                fps,
                config: {damping: 20, mass: 0.6, stiffness: 150},
              });
              const isAnimated = index === 2 || index === 3;
              return (
                <div
                  key={row.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 92,
                    borderBottom: index === rows.length - 1 ? 'none' : `1px dashed rgba(248,250,252,0.07)`,
                    opacity: interpolate(t, [0, 1], [0, 1]),
                    transform: `translateY(${interpolate(t, [0, 1], [22, 0])}px)`,
                  }}
                >
                  <span style={{fontFamily: MONO, fontSize: 23, letterSpacing: '0.08em', color: MUTED}}>
                    {row.label}
                  </span>
                  <span
                    style={{
                      fontFamily: MONO,
                      fontSize: 31,
                      color: isAnimated ? MINT : WHITE,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {row.value}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div
          style={{
            marginTop: 34,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            opacity: interpolate(frame, [96, 110], [0, 1], clamp),
          }}
        >
          <span style={{fontFamily: MONO, fontSize: 20, letterSpacing: '0.18em', color: MUTED}}>
            INTEGER MATH · ONE QUOTE TOKEN · ONE EXPIRY
          </span>
          <span
            style={{
              fontFamily: MONO,
              fontSize: 22,
              color: MINT,
              opacity: 0.9,
            }}
          >
            {Math.round(interpolate(frame, [84, 116], [30, 0], clamp))}s
          </span>
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          right: 96,
          top: 1180,
          padding: '16px 30px',
          border: `2px solid ${MINT}`,
          borderRadius: 14,
          color: MINT,
          fontFamily: MONO,
          fontSize: 24,
          letterSpacing: '0.26em',
          background: 'rgba(82,217,179,0.07)',
          transform: `rotate(-7deg) scale(${interpolate(stamp, [0, 1], [1.6, 1])})`,
          opacity: interpolate(stamp, [0, 0.5, 1], [0, 1, 1], clamp),
          boxShadow: '0 0 40px rgba(82,217,179,0.25)',
        }}
      >
        DETERMINISTIC
      </div>
    </AbsoluteFill>
  );
};

const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 148) return null;
  const sceneIn = interpolate(frame, [148, 162], [0, 1], clamp);
  const logoIn = spring({frame: frame - 154, fps, config: {damping: 14, mass: 0.9, stiffness: 90}});
  const wordIn = spring({frame: frame - 162, fps, config: {damping: 15, mass: 0.8, stiffness: 110}});
  const rule = spring({frame: frame - 172, fps, config: {damping: 30, mass: 1.1}});
  const tag = interpolate(frame, [176, 190], [0, 1], clamp);
  const legal = interpolate(frame, [186, 200], [0, 1], clamp);
  const breathe = interpolate(frame, [180, 240], [1, 1.03], clamp);
  const fadeOut = interpolate(frame, [234, 240], [0, 1], clamp);
  const float = Math.sin((frame - 154) / 24) * 4;

  return (
    <AbsoluteFill style={{opacity: sceneIn}}>
      <div
        style={{
          position: 'absolute',
          top: 540,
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
            width: 236,
            height: 197,
            objectFit: 'contain',
            opacity: logoIn,
            transform: `translateY(${(1 - logoIn) * 20 + float}px) scale(${0.88 + logoIn * 0.12})`,
            filter: 'drop-shadow(0 18px 54px rgba(58,120,255,0.35))',
          }}
        />
        <div style={{position: 'relative', overflow: 'hidden', marginTop: 10}}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 186,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              lineHeight: 1,
              color: WHITE,
              transform: `translateY(${interpolate(wordIn, [0, 1], [120, 0])}px)`,
              opacity: interpolate(wordIn, [0, 0.4, 1], [0, 1, 1]),
              filter: `blur(${interpolate(wordIn, [0, 1], [16, 0])}px)`,
            }}
          >
            KYROX
          </div>
        </div>
        <div
          style={{
            marginTop: 26,
            width: 660,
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
            gap: 16,
          }}
        >
          <div
            style={{
              fontFamily: MONO,
              fontSize: 27,
              letterSpacing: '0.28em',
              color: WHITE,
              opacity: tag,
            }}
          >
            SAME INPUT. SAME OUTPUT.
          </div>
          <div
            style={{
              fontFamily: MONO,
              fontSize: 21,
              letterSpacing: '0.2em',
              color: MUTED,
              opacity: legal,
            }}
          >
            BASE SEPOLIA TESTNET · SIMULATED · NO REAL VALUE
          </div>
        </div>
      </div>
      <AbsoluteFill style={{background: '#000', opacity: fadeOut}} />
    </AbsoluteFill>
  );
};

export const KyroxMath: React.FC = () => {
  const frame = useCurrentFrame();
  const camera = `scale(${interpolate(frame, [0, 240], [1.015, 1], clamp)})`;
  return (
    <AbsoluteFill style={{background: INK, overflow: 'hidden'}}>
      <AbsoluteFill style={{transform: camera}}>
        <Glow />
        <Grid />
        <Headline />
        <Receipt />
        <EndCard />
      </AbsoluteFill>
      <Grain />
      <AbsoluteFill
        style={{background: 'radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(0,0,0,0.55) 100%)'}}
      />
      <TopBar />
    </AbsoluteFill>
  );
};
