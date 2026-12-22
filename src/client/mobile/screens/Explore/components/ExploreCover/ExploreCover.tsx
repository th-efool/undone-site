import { useState } from 'react';
import Image from 'next/image';

/** Sources next/image may resize; any other host is shown as it is. */
const RESIZABLE = /^(\/(?!\/)|https:\/\/(i\.ytimg\.com|yt3\.ggpht\.com|images\.unsplash\.com)\/)/;

const FALLBACK_ART = ['night-telescope', 'cliff-meditation', 'saturn-rings', 'ocean-wave', 'globe-atlas'];

function fallbackFor(id: string) {
  const sum = [...id].reduce((total, char) => total + char.charCodeAt(0), 0);
  return `/images/creation/thumbs/${FALLBACK_ART[sum % FALLBACK_ART.length]}.webp`;
}

interface ExploreCoverProps {
  id: string;
  src: string;
  sizes: string;
  className: string;
}

/** Lazy cover image that falls back to house art when a cohort has no usable picture. */
export function ExploreCover({ id, src, sizes, className }: ExploreCoverProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const shown = src && src !== failedSrc ? src : fallbackFor(id);

  return (
    <Image
      src={shown}
      alt=""
      fill
      sizes={sizes}
      unoptimized={!RESIZABLE.test(shown)}
      className={className}
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  );
}
