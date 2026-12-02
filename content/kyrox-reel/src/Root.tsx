import React from 'react';
import {Composition} from 'remotion';
import {KyroxDepth} from './KyroxDepth';
import {KyroxFake} from './KyroxFake';
import {KyroxMath} from './KyroxMath';
import {KyroxObject} from './KyroxObject';
import {KyroxReceipt} from './KyroxReceipt';
import {KyroxReel} from './KyroxReel';

export const Root: React.FC = () => (
  <>
    <Composition
      id="KyroxReel"
      component={KyroxReel}
      durationInFrames={300}
      fps={30}
      width={1080}
      height={1920}
    />
    <Composition
      id="KyroxMath"
      component={KyroxMath}
      durationInFrames={240}
      fps={30}
      width={1080}
      height={1920}
    />
    <Composition
      id="KyroxDepth"
      component={KyroxDepth}
      durationInFrames={240}
      fps={30}
      width={1080}
      height={1920}
    />
    <Composition
      id="KyroxObject"
      component={KyroxObject}
      durationInFrames={240}
      fps={30}
      width={1080}
      height={1920}
    />
    <Composition
      id="KyroxFake"
      component={KyroxFake}
      durationInFrames={240}
      fps={30}
      width={1080}
      height={1920}
    />
    <Composition
      id="KyroxReceipt"
      component={KyroxReceipt}
      durationInFrames={240}
      fps={30}
      width={1080}
      height={1920}
    />
  </>
);
