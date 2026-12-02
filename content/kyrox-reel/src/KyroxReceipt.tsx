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
import {DISPLAY, Grain, INK, MINT, MONO, MUTED, TopBar, WHITE, clamp} from './atoms';

const CARD_LAYERS = 10;

const QuoteCard: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const enter = spring({frame: frame - 8, fps, config: {damping: 17, mass: 1, stiffness: 70}});
  const tilt = interpolate(frame, [0, 200], [-17, -9], {...clamp, easing: Easing.inOut(Easing.sin)});
  const float = Math.sin((frame - 8) / 30) * 7;
  const sweep = interpolate(frame, [46, 96], [-130, 170], clamp);
  const glow = 0.55 + 0.15 * Math.sin(frame / 18);

  const price = interpolate(frame, [24, 52], [0, 316.38], {...clamp, easing: Easing.out(Easing.cubic)});
  const shares = interpolate(frame, [34, 62], [0, 0.7902], {...clamp, easing: Easing.out(Easing.cubic)});
  const minimum = interpolate(frame, [44, 72], [0, 0.7862], {...clamp, easing: Easing.out(Easing.cubic)});

  const row = (label: string, value: string, delay: number, accent = false) => {
    const t = spring({frame: frame - delay, fps, config: {damping: 20, mass: 0.6, stiffness: 140}});
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 92,
          borderTop: '1px dashed rgba(248,250,252,0.09)',
          opacity: interpolate(t, [0, 1], [0, 1]),
          transform: `translateY(${interpolate(t, [0, 1], [18, 0])}px)`,
        }}
      >
        <span style={{fontFamily: MONO, fontSize: 22, letterSpacing: '0.08em', color: MUTED}}>{label}</span>
        <span
          style={{
            fontFamily: MONO,
            fontSize: 30,
            color: accent ? MINT : WHITE,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {value}
        </span>
      </div>
    );
  };

  return (
    <AbsoluteFill style={{perspective: 1500, perspectiveOrigin: '50% 42%'}}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: 330,
          width: 800,
          height: 760,
          marginLeft: -400,
          transformStyle: 'preserve-3d',
          transform: `translateY(${(1 - enter) * 150 + float}px) rotateX(6deg) rotateY(${tilt}deg) scale(${0.94 + enter * 0.06})`,
          opacity: enter,
        }}
      >
        {/* card thickness */}
        {Array.from({length: CARD_LAYERS}).map((_, index) => (
          <div
            key={index}
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: 36,
              transform: `translateZ(${-index * 3.2}px)`,
              background: `linear-gradient(165deg, rgba(16,23,34,${0.95 - index * 0.05}), rgba(6,9,14,0.98))`,
              border: '1px solid rgba(248,250,252,0.06)',
            }}
          />
        ))}

        {/* face */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: 36,
            background: 'linear-gradient(168deg, rgba(24,33,48,0.97) 0%, rgba(10,15,23,0.99) 58%, rgba(8,12,19,1) 100%)',
            border: '1px solid rgba(248,250,252,0.14)',
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -30px 60px rgba(0,0,0,0.55), 0 50px 120px rgba(0,0,0,0.6)',
            overflow: 'hidden',
            padding: '42px 46px',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* cyan bloom behind the badge */}
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 30,
              width: 620,
              height: 620,
              marginLeft: -310,
              background: `radial-gradient(circle, rgba(34,211,238,${0.20 * glow}) 0%, rgba(56,140,255,${0.1 * glow}) 38%, transparent 68%)`,
              filter: 'blur(18px)',
              pointerEvents: 'none',
            }}
          />

          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
            <span style={{fontFamily: MONO, fontSize: 19, letterSpacing: '0.3em', color: MUTED}}>QUOTE</span>
            <span
              style={{
                border: '1px solid rgba(82,217,179,0.45)',
                color: MINT,
                borderRadius: 999,
                padding: '7px 16px',
                fontFamily: MONO,
                fontSize: 15,
                letterSpacing: '0.22em',
              }}
            >
              SIMULATED
            </span>
          </div>

          <div style={{display: 'flex', justifyContent: 'center', marginTop: 22}}>
            <div
              style={{
                width: 168,
                height: 168,
                borderRadius: 999,
                border: '1.5px solid rgba(34,211,238,0.55)',
                boxShadow: `0 0 80px rgba(34,211,238,${0.5 * glow}), inset 0 0 44px rgba(34,211,238,${0.22 * glow})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: DISPLAY,
                fontSize: 50,
                fontWeight: 700,
                letterSpacing: '-0.01em',
                color: WHITE,
                background:
                  'radial-gradient(circle at 50% 35%, rgba(34,211,238,0.18) 0%, rgba(10,15,23,0.9) 70%)',
              }}
            >
              AAPL
            </div>
          </div>

          <div style={{display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 10, marginTop: 18}}>
            <span style={{fontFamily: MONO, fontSize: 42, color: WHITE, fontVariantNumeric: 'tabular-nums'}}>
              {price.toFixed(2)}
            </span>
            <span style={{fontFamily: MONO, fontSize: 20, color: MUTED}}>USDC</span>
          </div>

          <div style={{marginTop: 26, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end'}}>
            {row('Shares out', `${shares.toFixed(4)} AAPL`, 34, true)}
            {row('Min received', `${minimum.toFixed(4)} AAPL`, 44, true)}
            {row('Expires', '30s', 54)}
          </div>

          {/* specular sweep */}
          <div
            style={{
              position: 'absolute',
              inset: '-40%',
              background:
                'linear-gradient(104deg, transparent 42%, rgba(255,255,255,0.10) 50%, transparent 58%)',
              transform: `translateX(${sweep}%)`,
              pointerEvents: 'none',
            }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Statement: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = spring({frame: frame - 100, fps, config: {damping: 18, mass: 0.8, stiffness: 100}});
  const line = interpolate(frame, [138, 158], [0, 1], clamp);

  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: 1200, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
      <div style={{overflow: 'hidden', paddingBottom: 8}}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 96,
            fontWeight: 800,
            letterSpacing: '-0.04em',
            lineHeight: 1,
            color: WHITE,
            transform: `translateY(${interpolate(t, [0, 1], [110, 0])}px)`,
            opacity: interpolate(t, [0, 1], [0, 1]),
            filter: `blur(${interpolate(t, [0, 1], [12, 0])}px)`,
          }}
        >
          With receipts.
        </div>
      </div>
      <div
        style={{
          marginTop: 26,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          opacity: line,
        }}
      >
        <Img
          src={staticFile('kyrox-logo.png')}
          style={{width: 54, height: 45, objectFit: 'contain', filter: 'drop-shadow(0 0 14px rgba(58,120,255,0.45))'}}
        />
        <span style={{fontFamily: MONO, fontSize: 19, letterSpacing: '0.26em', color: MUTED}}>
          KYROX · TESTNET · NO REAL VALUE
        </span>
      </div>
    </div>
  );
};

export const KyroxReceipt: React.FC = () => {
  const frame = useCurrentFrame();
  const kicker = interpolate(frame, [4, 20], [0, 1], clamp);
  const fadeOut = interpolate(frame, [232, 240], [0, 1], clamp);
  return (
    <AbsoluteFill style={{background: INK, overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 75% 45% at 50% 46%, rgba(16,52,64,0.55) 0%, rgba(10,18,28,0.3) 45%, transparent 72%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 236,
          textAlign: 'center',
          fontFamily: MONO,
          fontSize: 21,
          letterSpacing: '0.44em',
          color: MUTED,
          opacity: kicker,
          paddingLeft: '0.44em',
        }}
      >
        TOKENIZED EQUITIES
      </div>
      <QuoteCard />
      <Statement />
      <Grain />
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse at 50% 45%, transparent 40%, rgba(0,0,0,0.68) 100%)',
        }}
      />
      <AbsoluteFill style={{background: '#000', opacity: fadeOut}} />
      <TopBar />
    </AbsoluteFill>
  );
};
