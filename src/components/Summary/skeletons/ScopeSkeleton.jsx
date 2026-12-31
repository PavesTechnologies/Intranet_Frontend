// src/components/Summary/skeletons/ScopeSkeleton.jsx
import React from "react";

const SkeletonBlock = ({ className }) => (
  <div className={`bg-gray-200 rounded animate-pulse ${className}`} />
);

const ScopeSkeleton = () => (
  <div className="h-full mb-4 p-5 border border-gray-200 rounded-lg bg-white">
    <SkeletonBlock className="h-6 w-40 mb-6" />
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
          <SkeletonBlock className="h-28" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <SkeletonBlock className="h-14" />
          <SkeletonBlock className="h-14" />
          <SkeletonBlock className="h-14" />
          <SkeletonBlock className="h-14" />
        </div>
      </div>
      <div className="flex justify-center items-center">
        <SkeletonBlock className="h-40 w-40 rounded-full" />
      </div>
    </div>
  </div>
);

export default ScopeSkeleton;
