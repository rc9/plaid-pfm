"use client";

import React, { useRef, useState, useEffect, useLayoutEffect, useCallback } from "react";

export interface SlidingToggleOption<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  count?: number | string;
  activeColor?: "cyan" | "pink" | "emerald" | "amber" | "default";
}

export interface SlidingToggleProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: SlidingToggleOption<T>[];
  fullWidth?: boolean | "mobile";
  size?: "sm" | "md" | "lg";
  shape?: "pill" | "rounded";
  activeColor?: "cyan" | "pink" | "emerald" | "amber" | "default";
  className?: string;
  activePillClassName?: string;
  buttonClassName?: string;
  disabled?: boolean;
  "aria-label"?: string;
}

export function SlidingToggle<T extends string = string>({
  value,
  onChange,
  options,
  fullWidth = false,
  size = "md",
  shape = "pill",
  activeColor = "cyan",
  className = "",
  activePillClassName = "",
  buttonClassName = "",
  disabled = false,
  "aria-label": ariaLabel,
}: SlidingToggleProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement>>(new Map());

  const [pillStyle, setPillStyle] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
  }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ready: false,
  });

  const activeIndex = options.findIndex((o) => o.id === value);
  const activeOption = activeIndex >= 0 ? options[activeIndex] : undefined;
  const resolvedColor = activeOption?.activeColor || activeColor;

  const updatePillPosition = useCallback(() => {
    const container = containerRef.current;
    const button = buttonRefs.current.get(value);

    if (container && button && activeIndex >= 0) {
      const containerRect = container.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();

      setPillStyle({
        left: buttonRect.left - containerRect.left,
        top: buttonRect.top - containerRect.top,
        width: buttonRect.width,
        height: buttonRect.height,
        ready: true,
      });
    } else {
      setPillStyle((prev) => ({ ...prev, ready: false }));
    }
  }, [value, activeIndex]);

  useLayoutEffect(() => {
    updatePillPosition();
  }, [updatePillPosition]);

  useEffect(() => {
    updatePillPosition();

    const handleResize = () => {
      updatePillPosition();
    };

    window.addEventListener("resize", handleResize);

    const container = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && container) {
      observer = new ResizeObserver(() => {
        updatePillPosition();
      });
      observer.observe(container);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      if (observer) observer.disconnect();
    };
  }, [updatePillPosition]);

  const sizeClasses = {
    sm: "py-1 px-1.5 sm:px-2.5 text-[11px] sm:text-xs",
    md: "py-1.5 sm:py-2 px-2 sm:px-3 text-xs sm:text-sm",
    lg: "py-2 sm:py-2.5 px-3 sm:px-4 text-xs sm:text-sm",
  }[size];

  const shapeRadius = shape === "pill" ? "rounded-full" : "rounded-xl";

  const colorPillClasses = {
    cyan: "bg-[#262b48] border-cyan-400/40 text-cyan-300 shadow-md shadow-cyan-950/40",
    pink: "bg-[#262b48] border-pink-400/40 text-pink-300 shadow-md shadow-pink-950/40",
    emerald: "bg-[#262b48] border-emerald-400/40 text-emerald-300 shadow-md shadow-emerald-950/40",
    amber: "bg-[#262b48] border-amber-400/40 text-amber-300 shadow-md shadow-amber-950/40",
    default: "bg-white/15 border-white/25 text-white shadow-md",
  }[resolvedColor];

  const activeTextClasses = {
    cyan: "text-cyan-300 font-bold",
    pink: "text-pink-300 font-bold",
    emerald: "text-emerald-300 font-bold",
    amber: "text-amber-300 font-bold",
    default: "text-white font-bold",
  }[resolvedColor];

  const widthClasses =
    fullWidth === true
      ? "w-full flex"
      : fullWidth === "mobile"
      ? "w-full flex sm:w-auto sm:inline-flex"
      : "inline-flex";

  const buttonWidthClasses =
    fullWidth === true
      ? "flex-1 min-w-0"
      : fullWidth === "mobile"
      ? "flex-1 min-w-0 sm:flex-initial"
      : "";

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || options.length <= 1) return;
    let nextIndex = -1;

    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      nextIndex = activeIndex < options.length - 1 ? activeIndex + 1 : 0;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      nextIndex = activeIndex > 0 ? activeIndex - 1 : options.length - 1;
    } else if (e.key === "Home") {
      e.preventDefault();
      nextIndex = 0;
    } else if (e.key === "End") {
      e.preventDefault();
      nextIndex = options.length - 1;
    }

    if (nextIndex >= 0 && nextIndex !== activeIndex) {
      const nextOption = options[nextIndex];
      onChange(nextOption.id);
      buttonRefs.current.get(nextOption.id)?.focus();
    }
  };

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`relative items-center p-1 bg-[#15182b]/90 border border-white/10 shadow-inner backdrop-blur-md select-none ${shapeRadius} ${widthClasses} ${className}`}
    >
      {/* Sliding Active Pill */}
      <div
        className={`absolute pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] border ${shapeRadius} ${colorPillClasses} ${activePillClassName} ${
          pillStyle.ready ? "opacity-100" : "opacity-0"
        }`}
        style={{
          left: `${pillStyle.left}px`,
          top: `${pillStyle.top}px`,
          width: `${pillStyle.width}px`,
          height: `${pillStyle.height}px`,
        }}
      />

      {/* Buttons */}
      {options.map((option) => {
        const isActive = option.id === value;
        const Icon = option.icon;

        return (
          <button
            key={option.id}
            ref={(el) => {
              if (el) {
                buttonRefs.current.set(option.id, el);
              } else {
                buttonRefs.current.delete(option.id);
              }
            }}
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            disabled={disabled}
            onClick={() => {
              if (option.id !== value) {
                onChange(option.id);
              }
            }}
            className={`relative z-10 flex items-center justify-center gap-1.5 font-semibold transition-colors duration-200 cursor-pointer ${shapeRadius} ${sizeClasses} ${buttonWidthClasses} ${
              isActive
                ? activeTextClasses
                : "text-slate-400 hover:text-white hover:bg-white/[0.04]"
            } ${buttonClassName}`}
          >
            {Icon && <Icon className={`w-3.5 h-3.5 ${isActive ? "opacity-100" : "opacity-60"}`} />}
            <span className="truncate">{option.label}</span>
            {option.count !== undefined && (
              <span
                className={`ml-0.5 px-1.5 py-0.2 rounded-md text-[10px] font-mono shrink-0 ${
                  isActive ? "bg-white/15 text-white" : "bg-white/5 text-slate-400"
                }`}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
