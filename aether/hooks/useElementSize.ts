import { useEffect, useState } from 'react';

type ElementSize = {
    width: number;
    height: number;
};

export function useElementSize(element: HTMLElement | null): ElementSize {
    const [size, setSize] = useState<ElementSize>({ width: 0, height: 0 });

    useEffect(() => {
        if (!element) return;

        const update = () => {
            const rect = element.getBoundingClientRect();
            const nextWidth = Math.round(rect.width);
            const nextHeight = Math.round(rect.height);
            setSize((prev) => (
                prev.width === nextWidth && prev.height === nextHeight
                    ? prev
                    : { width: nextWidth, height: nextHeight }
            ));
        };

        update();
        const observer = new ResizeObserver(() => update());
        observer.observe(element);

        return () => observer.disconnect();
    }, [element]);

    return size;
}

