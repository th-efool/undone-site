'use client';

import { useExperience } from '@/src/client/hooks/useExperience';
import { usePlayback, INITIAL_PLAYBACK_STATE } from './hooks/usePlayback';
import { PlayDesktop } from './PlayDesktop';
import { Beside } from '@/src/modules/social/shared/beside/Beside';
import { PlayMobile } from '@/src/client/mobile/screens/Play/PlayMobile';

export function Play() {
  const experience = useExperience();
  const playback = usePlayback();

  // A reading has nothing to play, so having it open is learning.
  const beside = <Beside active={playback.isPlaying || Boolean(playback.activeItem?.content)} />;

  if (experience === 'mobile') {
    return <PlayMobile playback={playback} beside={beside} />;
  }

  return <PlayDesktop playback={playback} beside={beside} />;
}

export function PlayFallback() {
  const experience = useExperience();

  if (experience === 'mobile') {
    return <PlayMobile playback={INITIAL_PLAYBACK_STATE} />;
  }

  return <PlayDesktop playback={INITIAL_PLAYBACK_STATE} />;
}