"use client";

import React from "react";
import { isDownloadedOnPhone } from "@/lib/pwa";

interface OfflineBannerProps {
  isOffline: boolean;
}

export function OfflineBanner({ isOffline }: OfflineBannerProps) {
  if (!isOffline || !isDownloadedOnPhone()) {
    return null;
  }

  return (
    <div className="mt-4 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs px-4 py-2.5 rounded-xl flex items-center gap-2.5 backdrop-blur-md">
      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
      <span className="font-medium">
        Offline mode &mdash; displaying locally stored data on your phone.
      </span>
    </div>
  );
}
