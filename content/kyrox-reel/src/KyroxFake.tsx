import React from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {DISPLAY, Grain, INK, MINT, MONO, MUTED, TopBar, WHITE, clamp} from './atoms';
import {LogoObject} from './KyroxObject';

/** Small decaying shake used on hard type landings. */
const shake = (frame: number, start: number) => {
  const dt = frame - start;
  if (dt < 0 || dt > 7) return 0;
  return Math.sin(dt * 3.4) * (1 - dt / 7) * 4;
};

const GlitchLine: React.FC<{
  text: string;
  delay: number;
  size: number;
  color: string;
  glitchFrames?: number;
}> = ({text, delay, size, color, glitchFrames = 12}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = spring({frame: frame - delay, fps, config: {damping: 15, mass: 0.8, stiffness: 160}});
  const glitch = 1 - interpolate(frame, [delay, delay + glitchFrames], [0, 1], clamp);
  const shift = shake(frame, delay);
  const base: React.CSSProperties = {
    fontFamily: DISPLAY,
    fontSize: size,
    fontWeight: 800,
    letterSpacing: '-0.045em',
    lineHeight: 0.98,
    color,
    whiteSpace: 'nowrap',
  };
  return (
    <div style={{position: 'relative', width: 940, height: size * 1.04, overflow: 'hidden'}}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          whiteSpace: 'nowrap',
          transform: `translateY(${interpolate(t, [0, 1], [size * 1.06, 0])}px) translateX(${shift}px)`,
          opacity: interpolate(t, [0, 1], [0, 1]),
          filter: `blur(${interpolate(t, [0, 1], [14, 0])}px)`,
        }}
      >
        {glitch > 0.01 && (
          <>
            <div
              style={{
                ...base,
                position: 'absolute',
                left: 3 + glitch * 7,
                color: '#22D3EE',
                mixBlendMode: 'screen',
                opacity: glitch * 0.75,
              }}
            >
              {text}
            </div>
            <div
              style={{
                ...base,
                position: 'absolute',
                left: -3 - glitch * 7,
                color: '#E879F9',
                mixBlendMode: 'screen',
                opacity: glitch * 0.75,
              }}
            >
              {text}
            </div>
          </>
        )}
        <div style={{...base, position: 'relative'}}>{text}</div>
      </div>
    </div>
  );
};

const FakeStatement: React.FC = () => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [88, 98], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});
  return (
    <div
      style={{
        position: 'absolute',
        left: 88,
        top: 470,
        opacity: 1 - out,
        transform: `translateY(${out * -30}px)`,
      }}
    >
      <div
        style={{
          fontFamily: MONO,
          fontSize: 21,
          letterSpacing: '0.42em',
          color: MUTED,
          marginBottom: 34,
          opacity: interpolate(frame, [2, 16], [0, 1], clamp),
        }}
      >
        KYROX / TESTNET
      </div>
      <GlitchLine text="Everything" delay={8} size={112} color={WHITE} />
      <GlitchLine text="here is fake." delay={18} size={112} color={WHITE} />
      <div
        style={{
          marginTop: 34,
          fontFamily: MONO,
          fontSize: 22,
          letterSpacing: '0.16em',
          color: MUTED,
          opacity: interpolate(frame, [42, 60], [0, 1], clamp),
        }}
      >
        prices · balances · fills
      </div>
    </div>
  );
};

const EngineStatement: React.FC = () => {
  const frame = useCurrentFrame();
  if (frame < 104) return null;
  return (
    <div style={{position: 'absolute', left: 88, top: 360}}>
      <div
        style={{
          fontFamily: MONO,
          fontSize: 21,
          letterSpacing: '0.42em',
          color: MUTED,
          marginBottom: 30,
          opacity: interpolate(frame, [104, 116], [0, 1], clamp),
        }}
      >
        THE PART THAT ISN&apos;T
      </div>
      <GlitchLine text="The engine" delay={106} size={104} color={WHITE} glitchFrames={10} />
      <GlitchLine text="isn't." delay={114} size={104} color={MINT} glitchFrames={10} />
    </div>
  );
};

const EndCard: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < 168) return null;
  const word = spring({frame: frame - 170, fps, config: {damping: 16, mass: 0.9, stiffness: 90}});
  const rule = spring({frame: frame - 184, fps, config: {damping: 30, mass: 1.1}});
  const legal = interpolate(frame, [188, 202], [0, 1], clamp);
  const fadeOut = interpolate(frame, [232, 240], [0, 1], clamp);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 1410,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div style={{overflow: 'hidden', paddingBottom: 8}}>
          <div
            style={{
              fontFamily: DISPLAY,
              fontSize: 156,
              fontWeight: 800,
              letterSpacing: '0.01em',
              lineHeight: 1,
              color: WHITE,
              transform: `translateY(${interpolate(word, [0, 1], [130, 0])}px)`,
              opacity: interpolate(word, [0, 0.35, 1], [0, 1, 1]),
              filter: `blur(${interpolate(word, [0, 1], [14, 0])}px)`,
            }}
          >
            KYROX
          </div>
        </div>
        <div
          style={{
            marginTop: 20,
            width: 520,
            height: 2,
            background: `linear-gradient(to right, transparent, ${MINT}, transparent)`,
            transform: `scaleX(${rule})`,
          }}
        />
        <div
          style={{
            marginTop: 26,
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

export const KyroxFake: React.FC = () => {
  const frame = useCurrentFrame();
  // Hard ignition flash, then the object stays lit and settles back for the lockup.
  const flash = interpolate(frame, [93, 95, 98], [0, 1, 0], clamp);
  const objectDim = interpolate(frame, [0, 12, 88, 96, 164, 190], [0, 0.14, 0.14, 1, 1, 0.55], clamp);
  const objectLift = interpolate(frame, [164, 190], [0, -40], clamp);

  return (
    <AbsoluteFill style={{background: INK, overflow: 'hidden'}}>
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 70% 50% at 50% 62%, rgba(20,32,54,0.55) 0%, transparent 70%)',
        }}
      />
      <AbsoluteFill style={{transform: `translateY(${objectLift}px)`}}>
        <LogoObject dim={objectDim} />
      </AbsoluteFill>
      <FakeStatement />
      <EngineStatement />
      <EndCard />
      <Grain />
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, transparent 36%, rgba(0,0,0,0.72) 100%)',
        }}
      />
      <AbsoluteFill style={{background: '#FFFFFF', opacity: flash}} />
      <TopBar />
    </AbsoluteFill>
  );
};
