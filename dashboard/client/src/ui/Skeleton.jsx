// Skeleton: a grey shimmering block that holds the place of something still loading (uses the existing .skeleton class).
// Props: className (give it the size, e.g. "h-3.5 w-4/5" or "aspect-square"), lines (renders that many text-like bars instead of one block).
//   <Skeleton className="h-24 w-full" />      <Skeleton lines={3} />
// Wrap a group in aria-busy="true" and a visible or sr-only "Loading ..." text so screen readers know.
import React from 'react';

export default function Skeleton({ className = '', lines }) {
  if (lines) {
    return (
      <div className="space-y-2" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => <div key={i} className={`skeleton h-3 ${i === lines - 1 ? 'w-2/5' : 'w-full'}`} />)}
      </div>
    );
  }
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}
