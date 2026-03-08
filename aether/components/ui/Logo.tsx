import Image from "next/image";
import React from "react";

export const Logo: React.FC<{ className?: string }> = ({ className = "w-6 h-6" }) => {
    return (
        <span className={`relative inline-flex shrink-0 overflow-hidden ${className}`}>
            <Image
                src="/brand/badger-logo.svg"
                alt=""
                fill
                sizes="64px"
                className="object-contain"
                priority
                unoptimized
            />
        </span>
    );
};
