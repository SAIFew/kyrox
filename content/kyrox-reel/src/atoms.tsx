import React from 'react';
import {AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

export const INK = '#06090E';
export const PANEL = 'rgba(15, 21, 31, 0.86)';
export const HAIR = 'rgba(248, 250, 252, 0.10)';
export const WHITE = '#F8FAFC';
export const MUTED = '#8A94A6';
export const MINT = '#52D9B3';
export const RED = '#FF7A85';
export const DISPLAY =
  '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
export const MONO = '"SF Mono", ui-monospace, Menlo, monospace';

export const clamp = {
  extrapolateLeft: 'clamp',
  extrapolateRight: 'clamp',
} as const;

/** Deterministic pseudo-noise for repeating background motion. */
export const noise = (frame: number, seed: number) => {
  const x = Math.sin(frame * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

export const Grid: React.FC = () => {
  const frame = useCurrentFrame();
  const drift = (frame * 0.18) % 96;
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `linear-gradient(rgba(248,250,252,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(248,250,252,0.045) 1px, transparent 1px)`,
        backgroundSize: '96px 96px',
        backgroundPosition: `${drift}px ${drift * 0.55}px`,
        maskImage: 'radial-gradient(ellipse 78% 68% at 50% 44%, black 20%, transparent 100%)',
        WebkitMaskImage: 'radial-gradient(ellipse 78% 68% at 50% 44%, black 20%, transparent 100%)',
        opacity: 0.85,
      }}
    />
  );
};

export const Glow: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const t = frame / durationInFrames;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          width: 1100,
          height: 1100,
          left: 380 + Math.sin(t * Math.PI * 2) * 90,
          top: -420 + Math.cos(t * Math.PI * 2) * 70,
          background:
            'radial-gradient(circle, rgba(82,217,179,0.20) 0%, rgba(82,217,179,0.05) 45%, transparent 70%)',
          filter: 'blur(24px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 1000,
          height: 1000,
          left: -380 + Math.cos(t * Math.PI * 2) * 70,
          top: 1400 + Math.sin(t * Math.PI * 2) * 60,
          background:
            'radial-gradient(circle, rgba(0,82,255,0.24) 0%, rgba(0,82,255,0.06) 45%, transparent 70%)',
          filter: 'blur(28px)',
        }}
      />
    </AbsoluteFill>
  );
};

export const Grain: React.FC = () => {
  const frame = useCurrentFrame();
  const x = Math.round(noise(frame, 1) * 240);
  const y = Math.round(noise(frame, 2) * 240);
  return (
    <AbsoluteFill
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='300' height='300' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")",
        backgroundPosition: `${x}px ${y}px`,
        opacity: 0.085,
        mixBlendMode: 'overlay',
      }}
    />
  );
};

export const TopBar: React.FC = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  const opacity =
    interpolate(frame, [0, 12], [0, 1], clamp) *
    interpolate(frame, [durationInFrames - 14, durationInFrames], [1, 0], clamp);
  return (
    <div
      style={{
        position: 'absolute',
        top: 74,
        left: 76,
        right: 76,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontFamily: MONO,
        fontSize: 21,
        letterSpacing: '0.24em',
        color: MUTED,
        opacity,
      }}
    >
      <span style={{display: 'flex', alignItems: 'center', gap: 12}}>
        <Img
          src={staticFile('kyrox-logo.png')}
          style={{
            width: 38,
            height: 32,
            objectFit: 'contain',
            filter: 'drop-shadow(0 0 10px rgba(56,140,255,0.35))',
          }}
        />
        KX / 2026
      </span>
      <span>BASE</span>
    </div>
  );
};
