import type { ImageStyle, PackStyle, SocialAuto } from './types';

/** Old packs and queued jobs can still contain the retired title-card key. */
export function imageStyle(style?: PackStyle | null): Exclude<ImageStyle, 'branded'> {
  return style === 'photography' || style === 'infographic' ? style : 'illustration';
}

/** Changing an automatic schedule must not turn a free legacy preference into recurring AI image charges. */
export function autoImageStyle(auto?: Partial<Pick<SocialAuto, 'style' | 'localIllustration'>> | null) {
  const style = imageStyle(auto?.style);
  const localIllustration = style === 'illustration' && (!auto?.style || auto.style === 'branded' || !!auto.localIllustration);
  return { style, localIllustration };
}
