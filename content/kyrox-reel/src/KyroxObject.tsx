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

const LAYERS = 38;
const THICKNESS = 1.7;

/** The original logo, extruded into a physical-looking slab. */
export const LogoObject: React.FC<{dim?: number}> = ({dim = 1}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const enter = spring({frame: frame - 6, fps, config: {damping: 16, mass: 1.1, stiffness: 60}});
  const spin = interpolate(frame, [0, 240], [-38, -14], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const float = Math.sin(frame / 32) * 9;
  const breathe = 1 + Math.sin(frame / 41) * 0.012;

  // Two light passes: one on entry, one mid-film.
  const sweepA = interpolate(frame, [18, 62], [-140, 160], clamp);
  const sweepB = interpolate(frame, [104, 158], [-140, 160], clamp);
  const sweep = frame < 90 ? sweepA : sweepB;

  return (
    <AbsoluteFill style={{perspective: 1500, perspectiveOrigin: '50% 45%', opacity: dim}}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 660,
          height: 550,
          marginLeft: -330,
          marginTop: -275 + float,
          transformStyle: 'preserve-3d',
          transform: `rotateX(${interpolate(enter, [0, 1], [24, 7])}deg) rotateY(${spin + (1 - enter) * -40}deg) scale(${(0.86 + enter * 0.14) * breathe})`,
        }}
      >
        {/* backlight */}
        <div
          style={{
            position: 'absolute',
            left: -260,
            top: -180,
            width: 1180,
            height: 900,
            background:
              'radial-gradient(ellipse at 50% 50%, rgba(56,140,255,0.18) 0%, rgba(168,85,247,0.08) 42%, transparent 70%)',
            filter: 'blur(40px)',
            transform: 'translateZ(-140px)',
          }}
        />

        {Array.from({length: LAYERS}).map((_, index) => {
          const depth = index / (LAYERS - 1);
          return (
            <div
              key={index}
              style={{
                position: 'absolute',
                inset: 0,
                transform: `translateZ(${-index * THICKNESS}px)`,
                filter:
                  index === 0
                    ? 'saturate(1.05) contrast(1.02)'
                    : `brightness(${0.62 - depth * 0.34}) saturate(${0.9 - depth * 0.35})`,
                opacity: index === 0 ? 1 : 0.96,
              }}
            >
              <Img
                src={staticFile('kyrox-logo.png')}
                style={{width: '100%', height: '100%', objectFit: 'contain'}}
              />
            </div>
          );
        })}

        {/* masked specular sweep riding the front face */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: 'translateZ(2px)',
            WebkitMaskImage: `url(${staticFile('kyrox-logo.png')})`,
            maskImage: `url(${staticFile('kyrox-logo.png')})`,
            WebkitMaskSize: 'contain',
            maskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            maskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskPosition: 'center',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: '-60%',
              background:
                'linear-gradient(102deg, transparent 38%, rgba(255,255,255,0.95) 50%, transparent 62%)',
              transform: `translateX(${sweep}%)`,
              mixBlendMode: 'screen',
              opacity: 0.9,
            }}
          />
        </div>

        {/* contact shadow */}
        <div
          style={{
            position: 'absolute',
            left: 40,
            top: 430,
            width: 580,
            height: 130,
            background: 'radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0.85) 0%, transparent 70%)',
            filter: 'blur(26px)',
            transform: 'rotateX(88deg) translateZ(-40px)',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

const Copy: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const line = (text: string, delay: number, color: string, size = 118) => {
    const t = spring({frame: frame - delay, fps, config: {damping: 17, mass: 0.75, stiffness: 110}});
    return (
      <div style={{overflow: 'hidden', paddingBottom: 6}}>
        <div
          style={{
            fontFamily: DISPLAY,
            fontSize: size,
            fontWeight: 800,
            letterSpacing: '-0.045em',
            lineHeight: 0.97,
            color,
            transform: `translateY(${interpolate(t, [0, 1], [125, 0])}px)`,
            opacity: interpolate(t, [0, 1], [0, 1]),
            filter: `blur(${interpolate(t, [0, 1], [12, 0])}px)`,
          }}
        >
          {text}
        </div>
      </div>
    );
  };

  const exit = interpolate(frame, [74, 92], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});

  return (
    <div
      style={{
        position: 'absolute',
        left: 92,
        top: 330,
        width: 900,
        opacity: 1 - exit,
        transform: `translateY(${exit * -40}px)`,
      }}
    >
      <div
        style={{
          fontFamily: MONO,
          fontSize: 21,
          letterSpacing: '0.42em',
          color: MUTED,
          marginBottom: 30,
          opacity: interpolate(frame, [2, 18], [0, 1], clamp),
        }}
      >
        KYROX / BUILD IN PUBLIC
      </div>
      {line('Boring.', 8, WHITE)}
      {line('On purpose.', 18, MINT)}
    </div>
  );
};

const Proof: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 96) return null;
  const items = ['SAME PRICE', 'STALE REFUSED', '30s EXPIRY'];
  const inScene = interpolate(frame, [96, 108], [0, 1], clamp);
  const outScene = interpolate(frame, [156, 172], [1, 0], clamp);
  return (
    <div
      style={{
        position: 'absolute',
        left: 92,
        right: 92,
        top: 420,
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        opacity: inScene * outScene,
      }}
    >
      {items.map((item, index) => {
        const t = spring({frame: frame - (100 + index * 5), fps, config: {damping: 20, mass: 0.6, stiffness: 140}});
        return (
          <div
            key={item}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 22,
              transform: `translateX(${interpolate(t, [0, 1], [-40, 0])}px)`,
              opacity: interpolate(t, [0, 1], [0, 1]),
            }}
          >
            <span style={{width: 10, height: 10, borderRadius: 999, background: MINT, boxShadow: `0 0 16px ${MINT}`}} />
            <span
              style={{
                fontFamily: MONO,
                fontSize: 30,
                letterSpacing: '0.22em',
                color: WHITE,
              }}
            >
              {item}
            </span>
          </div>
        );
      })}
    </div>
  );
};

const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 166) return null;
  const word = spring({frame: frame - 168, fps, config: {damping: 16, mass: 0.9, stiffness: 90}});
  const rule = spring({frame: frame - 182, fps, config: {damping: 30, mass: 1.1}});
  const legal = interpolate(frame, [186, 200], [0, 1], clamp);
  const fadeOut = interpolate(frame, [232, 240], [0, 1], clamp);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 1380,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div style={{overflow: 'hidden', paddingBottom: 8}}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 168,
              fontWeight: 800,
              letterSpacing: '0.01em',
              lineHeight: 1,
              color: WHITE,
              transform: `translateY(${interpolate(word, [0, 1], [140, 0])}px)`,
              opacity: interpolate(word, [0, 0.35, 1], [0, 1, 1]),
              filter: `blur(${interpolate(word, [0, 1], [14, 0])}px)`,
            }}
          >
            KYROX
          </div>
        </div>
        <div
          style={{
            marginTop: 22,
            width: 560,
            height: 2,
            background: `linear-gradient(to right, transparent, ${MINT}, transparent)`,
            transform: `scaleX(${rule})`,
          }}
        />
        <div
          style={{
            marginTop: 30,
            fontFamily: MONO,
            fontSize: 20,
            letterSpacing: '0.24em',
            color: MUTED,
            opacity: legal,
          }}
        >
          TESTNET · SIMULATED · NO REAL VALUE
        </div>
      </div>
      <AbsoluteFill style={{background: '#000', opacity: fadeOut}} />
    </>
  );
};

const Dust: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{opacity: 0.7}}>
      {Array.from({length: 22}).map((_, index) => {
        const seed = index * 2.3;
        const x = ((Math.sin(seed) * 0.5 + 0.5) * 1080 + Math.sin(frame / 60 + seed) * 22) % 1080;
        const y = ((Math.cos(seed * 1.7) * 0.5 + 0.5) * 1920 + Math.cos(frame / 70 + seed) * 30) % 1920;
        const size = 2 + (index % 3);
        return (
          <div
            key={index}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: size,
              height: size,
              borderRadius: 999,
              background: index % 4 === 0 ? MINT : 'rgba(200,220,255,0.7)',
              opacity: 0.25 + (index % 5) * 0.08,
              filter: 'blur(0.4px)',
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

export const KyroxObject: React.FC = () => {
  const frame = useCurrentFrame();
  const dim = interpolate(frame, [150, 176], [1, 0.55], clamp);
  return (
    <AbsoluteFill style={{background: INK, overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 62%, rgba(20,32,54,0.55) 0%, transparent 70%)',
        }}
      />
      <LogoObject dim={dim} />
      <Dust />
      <Copy />
      <Proof />
      <EndCard />
      <Grain />
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, transparent 38%, rgba(0,0,0,0.7) 100%)',
        }}
      />
      <TopBar />
    </AbsoluteFill>
  );
};
