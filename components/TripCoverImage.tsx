import React, { useState, useEffect } from 'react';
import { MapPin } from 'lucide-react';

interface TripCoverImageProps {
  src?: string;
  alt: string;
  seed?: string;
  className?: string;
}

const MORANDI_GRADIENTS = [
  'linear-gradient(135deg, #D8E1DC 0%, #B8C7BE 55%, #9FB2A7 100%)', // Misty Sage
  'linear-gradient(135deg, #E8D9D5 0%, #D3BCB5 55%, #BEA39B 100%)', // Dusty Rose
  'linear-gradient(135deg, #E7DFD3 0%, #D4C5B2 55%, #BFA992 100%)', // Warm Sand
  'linear-gradient(135deg, #D3DCE4 0%, #B5C4D2 55%, #99ACBE 100%)', // Slate Mist
  'linear-gradient(135deg, #DFD8E6 0%, #C5BCD0 55%, #ACA0BC 100%)', // Lavender Fog
  'linear-gradient(135deg, #DDE2D6 0%, #C6CEBC 55%, #AEBA9F 100%)', // Soft Olive
];

const pickGradient = (seed: string) => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return MORANDI_GRADIENTS[hash % MORANDI_GRADIENTS.length];
};

export const TripCoverImage: React.FC<TripCoverImageProps> = ({
  src,
  alt,
  seed,
  className = 'w-full h-full object-cover',
}) => {
  const cleanSrc = src?.trim() || '';
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [cleanSrc]);

  if (!cleanSrc || hasError) {
    const gradient = pickGradient(seed || alt || 'GoGoTrip');
    return (
      <div
        className="w-full h-full flex items-center justify-center relative overflow-hidden select-none"
        style={{ background: gradient }}
        role="img"
        aria-label={alt}
      >
        <div
          className="absolute -top-8 -right-8 w-28 h-28 rounded-full opacity-25 pointer-events-none"
          style={{ background: 'radial-gradient(circle, #ffffff 0%, transparent 70%)' }}
        />
        <div
          className="absolute -bottom-10 -left-6 w-32 h-32 rounded-full opacity-20 pointer-events-none"
          style={{ background: 'radial-gradient(circle, #ffffff 0%, transparent 70%)' }}
        />
        <div className="w-11 h-11 rounded-full bg-white/30 backdrop-blur-[2px] border border-white/40 flex items-center justify-center text-white/90 shadow-xs">
          <MapPin size={20} strokeWidth={2.2} />
        </div>
      </div>
    );
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
    />
  );
};
