// src/components/Summary/skeletons/HeaderSkeleton.jsx
import React from "react";

const SkeletonBlock = ({ className }) => (
  <div className={`bg-gray-200 rounded animate-pulse ${className}`} />
);

const HeaderSkeleton = () => (
  <div className="p-5 border border-gray-200 rounded-lg bg-white">
    <div className="flex items-center justify-between">
      <SkeletonBlock className="h-7 w-56" />
      <div className="flex gap-2">
        <SkeletonBlock className="h-6 w-20 rounded-full" />
        <SkeletonBlock className="h-6 w-24 rounded-full" />
      </div>
    </div>
    <div className="mt-6 flex justify-between gap-2">
      {Array.from({ length: 8 }).map((_, i) => (
        <SkeletonBlock key={i} className="h-7 w-7 rounded-full" />
      ))}
    </div>
    <SkeletonBlock className="mt-6 h-2 w-full rounded-full" />
  </div>
);

export default HeaderSkeleton;
