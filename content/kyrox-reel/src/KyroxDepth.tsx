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

const COLUMNS = 12;
const BAR_W = 42;
const BAR_D = 42;
const SPACING = 98;
const BASE_H = 130;

interface Row {
  z: number;
  delay: number;
  top: string;
  side: string;
  front: string;
  glow: string;
  series: number[];
}

const ROWS: Row[] = [
  {
    z: -380,
    delay: 0,
    top: 'linear-gradient(90deg, #E9D5FF, #D946EF)',
    side: 'linear-gradient(180deg, #7E22CE, #4C1D95)',
    front: 'linear-gradient(180deg, #A855F7, #6D28D9)',
    glow: 'rgba(168,85,247,0.55)',
    series: [0.24, 0.3, 0.28, 0.36, 0.42, 0.38, 0.48, 0.52, 0.5, 0.6, 0.64, 0.58],
  },
  {
    z: -60,
    delay: 4,
    top: 'linear-gradient(90deg, #BAE6FD, #38BDF8)',
    side: 'linear-gradient(180deg, #1D4ED8, #1E3A8A)',
    front: 'linear-gradient(180deg, #3B82F6, #1D4ED8)',
    glow: 'rgba(59,130,246,0.55)',
    series: [0.42, 0.38, 0.46, 0.44, 0.52, 0.48, 0.58, 0.54, 0.64, 0.6, 0.7, 0.66],
  },
  {
    z: 260,
    delay: 8,
    top: 'linear-gradient(90deg, #CFFAFE, #67E8F9)',
    side: 'linear-gradient(180deg, #0E7490, #155E75)',
    front: 'linear-gradient(180deg, #22D3EE, #0891B2)',
    glow: 'rgba(34,211,238,0.6)',
    series: [0.3, 0.36, 0.34, 0.42, 0.4, 0.5, 0.47, 0.55, 0.52, 0.62, 0.58, 0.68],
  },
];

const Candle: React.FC<{row: Row; index: number; height: number}> = ({row, index, height}) => {
  const x = (index - (COLUMNS - 1) / 2) * SPACING;
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        transformStyle: 'preserve-3d',
        transform: `translate3d(${x}px, 0px, ${row.z}px)`,
      }}
    >
      {/* light pool on the floor */}
      <div
        style={{
          position: 'absolute',
          width: 210,
          height: 210,
          left: -105,
          top: -105,
          transform: 'rotateX(90deg)',
          background: `radial-gradient(circle, ${row.glow} 0%, transparent 68%)`,
          opacity: 0.35,
          filter: 'blur(10px)',
        }}
      />
      {/* front face */}
      <div
        style={{
          position: 'absolute',
          width: BAR_W,
          height,
          left: -BAR_W / 2,
          top: -height,
          background: row.front,
          boxShadow: `0 0 34px ${row.glow}`,
          borderRadius: 3,
        }}
      />
      {/* right face */}
      <div
        style={{
          position: 'absolute',
          width: BAR_D,
          height,
          left: BAR_W / 2,
          top: -height,
          transformOrigin: 'left center',
          transform: 'rotateY(90deg)',
          background: row.side,
          borderRadius: 2,
        }}
      />
      {/* top face */}
      <div
        style={{
          position: 'absolute',
          width: BAR_W,
          height: BAR_D,
          left: -BAR_W / 2,
          top: -height,
          transformOrigin: 'center center',
          transform: 'rotateX(90deg)',
          background: row.top,
          boxShadow: `0 0 26px ${row.glow}`,
          opacity: 0.95,
          borderRadius: 2,
        }}
      />
    </div>
  );
};

const Scene: React.FC<{dim: number}> = ({dim}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const rx = interpolate(frame, [0, 175], [66, 33], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const rz = interpolate(frame, [0, 175], [-25, -7], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const zoom = interpolate(frame, [0, 175], [40, 250], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const panY = interpolate(frame, [0, 175], [330, 150], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const drift = Math.sin(frame / 34) * 12;

  return (
    <AbsoluteFill style={{perspective: 1700, perspectiveOrigin: '50% 48%', opacity: dim}}>
      <AbsoluteFill
        style={{
          transformStyle: 'preserve-3d',
          transform: `translateY(${panY}px) translateZ(${zoom}px) rotateX(${rx}deg) rotateZ(${rz + drift * 0.08}deg)`,
        }}
      >
        {/* floor */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 3200,
            height: 3200,
            marginLeft: -1600,
            marginTop: -1600,
            backgroundImage:
              'linear-gradient(rgba(248,250,252,0.055) 1px, transparent 1px), linear-gradient(90deg, rgba(248,250,252,0.055) 1px, transparent 1px)',
            backgroundSize: '140px 140px',
            maskImage: 'radial-gradient(ellipse 42% 42% at 50% 50%, black 10%, transparent 78%)',
            WebkitMaskImage: 'radial-gradient(ellipse 42% 42% at 50% 50%, black 10%, transparent 78%)',
          }}
        />

        {ROWS.map((row, rowIndex) =>
          row.series.map((value, index) => {
            const target = BASE_H + value * 760;
            const grow = spring({
              frame: frame - (6 + row.delay + index * 2.2),
              fps,
              config: {damping: 18, mass: 0.8, stiffness: 80},
            });
            return (
              <Candle
                key={`${rowIndex}-${index}`}
                row={row}
                index={index}
                height={Math.max(6, target * (0.08 + 0.92 * grow))}
              />
            );
          }),
        )}

        {/* floating dust */}
        {Array.from({length: 16}).map((_, index) => {
          const seed = index * 1.7;
          const x = Math.sin(seed * 3.1) * 760;
          const z = Math.cos(seed * 2.3) * 620;
          const y = -220 - ((index * 97) % 560) + Math.sin(frame / 22 + seed) * 26;
          return (
            <div
              key={`dust-${index}`}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: 6,
                height: 6,
                borderRadius: 999,
                background: index % 3 === 0 ? MINT : '#93C5FD',
                opacity: 0.5,
                transform: `translate3d(${x}px, ${y}px, ${z}px)`,
                boxShadow: '0 0 14px currentColor',
              }}
            />
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Statement: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const line = (text: string, color: string, delay: number) => {
    const t = spring({frame: frame - delay, fps, config: {damping: 17, mass: 0.7, stiffness: 120}});
    return (
      <div style={{overflow: 'hidden', paddingBottom: 6}}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: 112,
            fontWeight: 800,
            letterSpacing: '-0.045em',
            lineHeight: 0.98,
            color,
            transform: `translateY(${interpolate(t, [0, 1], [118, 0])}px)`,
            opacity: interpolate(t, [0, 1], [0, 1]),
            filter: `blur(${interpolate(t, [0, 1], [10, 0])}px)`,
          }}
        >
          {text}
        </div>
      </div>
    );
  };
  return (
    <div style={{position: 'absolute', left: 92, top: 332, width: 920}}>
      <div
        style={{
          position: 'absolute',
          left: -140,
          top: -120,
          width: 1080,
          height: 560,
          background: 'radial-gradient(ellipse at 30% 40%, rgba(6,9,14,0.88) 0%, rgba(6,9,14,0.55) 45%, transparent 75%)',
          filter: 'blur(20px)',
          pointerEvents: 'none',
        }}
      />
      <div
        style={{
          fontFamily: MONO,
          fontSize: 21,
          letterSpacing: '0.4em',
          color: MUTED,
          marginBottom: 34,
          opacity: interpolate(frame, [2, 16], [0, 1], clamp),
        }}
      >
        KYROX / MARKET ENGINE
      </div>
      <div style={{opacity: interpolate(frame, [70, 78], [0, 1], clamp)}}>
        {line('ONE PRICE.', WHITE, 74)}
        {line('FOR EVERYONE.', WHITE, 84)}
      </div>
    </div>
  );
};

const EndLockup: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 168) return null;
  const logoIn = spring({frame: frame - 170, fps, config: {damping: 15, mass: 0.9, stiffness: 100}});
  const barIn = interpolate(frame, [172, 190], [0, 1], clamp);
  const fadeOut = interpolate(frame, [232, 240], [0, 1], clamp);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 92,
          right: 92,
          bottom: 190,
          display: 'flex',
          alignItems: 'center',
          gap: 30,
          opacity: barIn,
        }}
      >
        <div
          style={{
            width: 2,
            alignSelf: 'stretch',
            background: `linear-gradient(to bottom, transparent, ${MINT}, transparent)`,
            opacity: 0.6,
          }}
        />
        <Img
          src={staticFile('kyrox-logo.png')}
          style={{
            width: 132,
            height: 110,
            objectFit: 'contain',
            opacity: logoIn,
            transform: `scale(${0.85 + logoIn * 0.15})`,
            filter: 'drop-shadow(0 12px 34px rgba(58,120,255,0.4))',
          }}
        />
        <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
          <span
            style={{
              fontFamily: DISPLAY,
              fontSize: 78,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              lineHeight: 1,
              color: WHITE,
              transform: `translateX(${interpolate(barIn, [0, 1], [-24, 0])}px)`,
              display: 'inline-block',
            }}
          >
            KYROX
          </span>
          <span
            style={{
              fontFamily: MONO,
              fontSize: 19,
              letterSpacing: '0.22em',
              color: MUTED,
              whiteSpace: 'nowrap',
              opacity: interpolate(frame, [186, 200], [0, 1], clamp),
            }}
          >
            TESTNET · SIMULATED · NO REAL VALUE
          </span>
        </div>
      </div>
      <AbsoluteFill style={{background: '#000', opacity: fadeOut}} />
    </>
  );
};

export const KyroxDepth: React.FC = () => {
  const frame = useCurrentFrame();
  const dim = interpolate(frame, [150, 178], [1, 0.3], clamp);
  return (
    <AbsoluteFill style={{background: INK, overflow: 'hidden'}}>
      <Scene dim={dim} />
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(6,9,14,0.94) 0%, rgba(6,9,14,0.72) 30%, rgba(6,9,14,0.15) 52%, rgba(6,9,14,0.6) 100%)',
        }}
      />
      <Statement />
      <EndLockup />
      <Grain />
      <AbsoluteFill
        style={{background: 'radial-gradient(ellipse at 50% 45%, transparent 42%, rgba(0,0,0,0.6) 100%)'}}
      />
      <TopBar />
    </AbsoluteFill>
  );
};
