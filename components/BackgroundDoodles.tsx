import React from 'react';
import { Heart, Compass, Plane, Camera, Ticket, Star, Footprints, Sparkles } from 'lucide-react';
import { UserProfile } from '../types';

interface BackgroundDoodlesProps {
  user: UserProfile;
}

const STAR_POINTS = [
  { top: '7%', left: '14%', size: 2, opacity: 0.45, delay: '0s' },
  { top: '12%', left: '78%', size: 2.5, opacity: 0.55, delay: '0.6s' },
  { top: '18%', left: '42%', size: 1.5, opacity: 0.35, delay: '1.2s' },
  { top: '24%', left: '88%', size: 2, opacity: 0.4, delay: '1.8s' },
  { top: '31%', left: '18%', size: 1.5, opacity: 0.35, delay: '0.4s' },
  { top: '39%', left: '66%', size: 2.5, opacity: 0.5, delay: '1.5s' },
  { top: '47%', left: '10%', size: 2, opacity: 0.4, delay: '0.9s' },
  { top: '53%', left: '84%', size: 1.5, opacity: 0.35, delay: '2.1s' },
  { top: '61%', left: '34%', size: 2, opacity: 0.4, delay: '0.3s' },
  { top: '69%', left: '72%', size: 2, opacity: 0.45, delay: '1.1s' },
  { top: '76%', left: '22%', size: 2.5, opacity: 0.5, delay: '1.7s' },
  { top: '83%', left: '58%', size: 1.5, opacity: 0.35, delay: '0.8s' },
  { top: '89%', left: '86%', size: 2, opacity: 0.4, delay: '1.4s' },
];

const SAPPHIRE_GLINTS = [
  { top: '8%', left: '16%', size: 4, delay: '0s' },
  { top: '15%', left: '80%', size: 5, delay: '0.8s' },
  { top: '23%', left: '52%', size: 3.5, delay: '1.6s' },
  { top: '34%', left: '12%', size: 4.5, delay: '0.5s' },
  { top: '42%', left: '86%', size: 4, delay: '1.2s' },
  { top: '54%', left: '28%', size: 3.5, delay: '2.0s' },
  { top: '63%', left: '74%', size: 5, delay: '0.3s' },
  { top: '74%', left: '18%', size: 4, delay: '1.4s' },
  { top: '84%', left: '62%', size: 4.5, delay: '0.9s' },
];

export const BackgroundDoodles: React.FC<BackgroundDoodlesProps> = ({ user }) => {
  // Subtle starlight dots for midnight dark mode
  if (user.profileTheme === 'midnight') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 bg-transparent">
        {STAR_POINTS.map((pt, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-amber-100"
            style={{
              top: pt.top,
              left: pt.left,
              width: `${pt.size}px`,
              height: `${pt.size}px`,
              opacity: pt.opacity * 0.45,
              boxShadow: '0 0 6px rgba(251, 191, 36, 0.45)',
            }}
          />
        ))}
        <div className="absolute top-[11%] right-[16%] text-amber-200 opacity-[0.09]">
          <Sparkles size={22} strokeWidth={1.8} />
        </div>
        <div className="absolute bottom-[22%] left-[12%] text-sky-200 opacity-[0.07]">
          <Sparkles size={18} strokeWidth={1.8} />
        </div>
      </div>
    );
  }

  // Dreamy twinkling starlight sparkles for sapphire Korean fan-support theme
  if (user.profileTheme === 'sapphire') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 bg-transparent">
        {SAPPHIRE_GLINTS.map((pt, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-white sapphire-twinkle"
            style={{
              top: pt.top,
              left: pt.left,
              width: `${pt.size}px`,
              height: `${pt.size}px`,
              animationDelay: pt.delay,
              boxShadow: '0 0 10px 2px rgba(255, 255, 255, 0.9), 0 0 14px 2px rgba(29, 95, 214, 0.35)',
            }}
          />
        ))}
        <div className="absolute top-[10%] right-[14%] text-[#1D5FD6] opacity-[0.14] rotate-[8deg] sapphire-twinkle">
          <Sparkles size={34} strokeWidth={1.8} />
        </div>
        <div className="absolute top-[30%] left-[11%] text-white opacity-[0.55] rotate-[-12deg] sapphire-twinkle" style={{ animationDelay: '0.9s' }}>
          <Sparkles size={22} strokeWidth={2} />
        </div>
        <div className="absolute top-[48%] right-[16%] text-[#1D5FD6] opacity-[0.12] rotate-[15deg] sapphire-twinkle" style={{ animationDelay: '1.5s' }}>
          <Star size={20} strokeWidth={1.8} fill="currentColor" />
        </div>
        <div className="absolute bottom-[28%] left-[20%] text-[#1D5FD6] opacity-[0.13] rotate-[-8deg] sapphire-twinkle" style={{ animationDelay: '0.6s' }}>
          <Sparkles size={28} strokeWidth={1.8} />
        </div>
        <div className="absolute bottom-[13%] right-[22%] text-white opacity-[0.5] rotate-[10deg] sapphire-twinkle" style={{ animationDelay: '1.8s' }}>
          <Star size={18} strokeWidth={1.8} fill="currentColor" />
        </div>
      </div>
    );
  }

  // Only show doodles on handdrawn theme
  if (user.profileTheme !== 'handdrawn') return null;

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 bg-transparent">
      {/* Subtle paper dots for handdrawn */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage: 'radial-gradient(rgba(var(--brand-color-rgb), 0.3) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Distributed color doodles softened to opacity-[0.07] so text stays crisp */}
      <div className="absolute top-[8%] left-[15%] rotate-[-15deg] text-rose-500 opacity-[0.07]">
        <Heart size={42} strokeWidth={2.5} fill="currentColor" />
      </div>
      <div className="absolute top-[15%] right-[20%] rotate-[12deg] text-sky-500 opacity-[0.07]">
        <Compass size={48} strokeWidth={2.5} />
      </div>

      <div className="absolute top-[35%] left-[25%] rotate-[10deg] text-amber-500 opacity-[0.07]">
        <Star size={38} strokeWidth={2.5} fill="currentColor" />
      </div>
      <div className="absolute top-[42%] right-[15%] rotate-[-10deg] text-rose-400 opacity-[0.07]">
        <Heart size={40} strokeWidth={2.5} />
      </div>

      <div className="absolute top-[58%] left-[18%] rotate-[-12deg] text-emerald-500 opacity-[0.07]">
        <Footprints size={50} strokeWidth={2.5} />
      </div>
      <div className="absolute top-[52%] right-[30%] rotate-[-10deg] text-sky-400 opacity-[0.07]">
        <Plane size={44} strokeWidth={2.5} />
      </div>

      <div className="absolute bottom-[25%] right-[20%] rotate-[10deg] text-rose-400 opacity-[0.07]">
        <Ticket size={48} strokeWidth={2.5} />
      </div>

      <div className="absolute bottom-[12%] left-[28%] rotate-[15deg] text-amber-600 opacity-[0.07]">
        <Camera size={42} strokeWidth={2.5} />
      </div>
    </div>
  );
};
