import React, { useState } from 'react';

interface EditorialCoverProps {
  src?: string;
  title: string;
  category?: string;
  brandName?: string;
  aspectClass?: string;
  className?: string;
}

export const EditorialCover: React.FC<EditorialCoverProps> = ({
  src,
  title,
  category = 'Editorial',
  brandName = 'RankPress',
  aspectClass = 'aspect-[16/9]',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <div className={`relative overflow-hidden bg-neutral-950 ${aspectClass} ${className}`}>
        <img
          src={src}
          alt={`Editorial cover artwork for ${title}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-[#0a0a0a] text-[#f4f1ea] border border-[#0a0a0a]/20 flex flex-col justify-between p-6 ${aspectClass} ${className}`}
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full text-[#f4f1ea]/10 pointer-events-none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="editorial-grid-dark"
            width="32"
            height="32"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#editorial-grid-dark)" />
        <rect x="82%" y="12%" width="14%" height="76%" fill="#fc5d15" fillOpacity="0.16" />
        <rect x="82%" y="12%" width="14%" height="4" fill="#fc5d15" />
      </svg>

      <div className="relative z-10 flex items-center justify-between text-xs font-mono text-[#f4f1ea]/70">
        <span className="font-semibold text-[#f4f1ea] tracking-tight">
          {(brandName || 'dreamclerk').toLowerCase()}
        </span>
        <span className="text-[#fc5d15] font-medium">{category}</span>
      </div>

      <div className="relative z-10 max-w-xl">
        <p className="text-lg sm:text-xl font-bold text-[#f4f1ea] leading-snug line-clamp-2 tracking-tight">
          {title || 'Untitled Dreamclerk SEO Article'}
        </p>
        <p className="mt-1.5 text-xs font-mono text-[#f4f1ea]/60">
          dreamclerk.com/blog · 16:9 Discover-ready editorial frame
        </p>
      </div>
    </div>
  );
};
