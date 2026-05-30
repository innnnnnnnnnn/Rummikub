"use client";

import React from "react";
import { Tile as TileType, TileColor } from "../logic/types";

interface TileProps {
    tile: TileType;
    selected?: boolean;
    onClick?: () => void;
    disabled?: boolean;
    small?: boolean;
    dimmed?: boolean;
}

const COLOR_STYLES: Record<TileColor, { bg: string; text: string; border: string; glow: string }> = {
    [TileColor.Red]: {
        bg: "bg-gradient-to-b from-red-400 to-red-700",
        text: "text-white",
        border: "border-red-300",
        glow: "shadow-[0_0_12px_rgba(239,68,68,0.6)]",
    },
    [TileColor.Blue]: {
        bg: "bg-gradient-to-b from-blue-400 to-blue-700",
        text: "text-white",
        border: "border-blue-300",
        glow: "shadow-[0_0_12px_rgba(59,130,246,0.6)]",
    },
    [TileColor.Yellow]: {
        bg: "bg-gradient-to-b from-yellow-300 to-yellow-600",
        text: "text-yellow-950",
        border: "border-yellow-200",
        glow: "shadow-[0_0_12px_rgba(234,179,8,0.6)]",
    },
    [TileColor.Black]: {
        bg: "bg-gradient-to-b from-gray-600 to-gray-900",
        text: "text-white",
        border: "border-gray-400",
        glow: "shadow-[0_0_12px_rgba(156,163,175,0.5)]",
    },
    [TileColor.Joker]: {
        bg: "bg-gradient-to-b from-purple-400 via-pink-500 to-orange-400",
        text: "text-white",
        border: "border-white",
        glow: "shadow-[0_0_18px_rgba(192,132,252,0.8)]",
    },
};

const TileComponent: React.FC<TileProps> = ({ tile, selected, onClick, disabled, small, dimmed }) => {
    const style = COLOR_STYLES[tile.color];
    const sizeClass = small
        ? "w-7 h-9 text-xs rounded-md"
        : "w-10 h-14 text-sm rounded-xl";

    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className={`
                relative flex flex-col items-center justify-center font-black border-2
                transition-all duration-150 select-none touch-none
                ${sizeClass}
                ${style.bg}
                ${style.text}
                ${selected
                    ? `${style.border} ${style.glow} -translate-y-2 scale-110 z-20`
                    : `border-white/20 ${dimmed ? 'opacity-40' : ''}`
                }
                ${onClick && !disabled ? 'cursor-pointer active:scale-95 hover:-translate-y-1' : 'cursor-default'}
                ${disabled ? 'opacity-80' : ''}
            `}
            style={{
                boxShadow: selected
                    ? undefined
                    : '0 3px 6px rgba(0,0,0,0.4), inset 0 1px 3px rgba(255,255,255,0.3)',
            }}
        >
            {tile.isJoker ? (
                <span className="text-lg leading-none">🃏</span>
            ) : (
                <>
                    <span className={`leading-none font-black ${small ? 'text-xs' : 'text-base'}`}>
                        {tile.number}
                    </span>
                    {!small && (
                        <span className="text-[7px] leading-none opacity-70 mt-0.5 font-bold uppercase tracking-wider">
                            {tile.color}
                        </span>
                    )}
                </>
            )}

            {/* Selection ring */}
            {selected && (
                <div className="absolute inset-0 rounded-xl border-2 border-white/80 pointer-events-none" />
            )}

            {/* Shine overlay */}
            <div className="absolute inset-0 rounded-xl bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />
        </button>
    );
};

export default TileComponent;
