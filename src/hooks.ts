import { MouseEvent, useEffect, useRef, useState } from 'react';
import { DOMKeyframesDefinition, animate } from 'framer-motion';
import { useLocalStorage, useCopyToClipboard as useOriginalCopyToClipboard } from "react-use";

export type Theme = undefined | "light" | "dark";

export function useTheme() {

    const [theme, setTheme] = useState<Required<Theme>>(window.isDark() ? "dark" : "light");
    const [storedTheme, setStoredTheme, removeStoredTheme] = useLocalStorage<Theme>("theme", undefined);

    useEffect(() => {
        const onChange = () => {
            console.log("on media change")
        }
    
        window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", onChange);
    
        return () => {
            window.matchMedia("(prefers-color-scheme: dark)").removeEventListener("change", onChange);
        }
    }, []);

    const toggleTheme = (event: MouseEvent<HTMLElement>) => {

        const apply = () => {
            if(storedTheme === undefined && window.matchMedia("screen and (prefers-color-scheme: dark)").matches)
                setStoredTheme("light");
            else if(storedTheme === undefined && !window.matchMedia("screen and (prefers-color-scheme: dark)").matches)
                setStoredTheme("dark");
            else
                removeStoredTheme();

            window.applyTheme();
        }

        if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            apply();
            return;
        }

        const {left, top, width, height} = event.currentTarget.getBoundingClientRect();
        const x = left + width / 2;
        const y = top + height / 2;
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

        document.startViewTransition(apply).ready.then(() => {
            document.documentElement.animate(
                {
                    clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`]
                },
                {
                    duration: 500,
                    easing: "ease-out",
                    pseudoElement: "::view-transition-new(root)"
                }
            );
        }).catch(() => {  });
    }

    useEffect(() => { setTheme(window.isDark() ? "dark" : "light"); }, [storedTheme]);

    return [theme === "dark", toggleTheme] as const;
}

export function useCopyToClipboard() {

    const [state, originalCopy] = useOriginalCopyToClipboard();
    const [copied, setCopied] = useState(false);

    const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => () => clearTimeout(timeoutRef.current), []);

    const copyToClipboard = (value: string) => {
        originalCopy(value);
        setCopied(true);
        clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => setCopied(false), 3000);
    };

    return [{ ...state, copied }, copyToClipboard] as const;
}

export function useAnimateInView(
    variants: Record<string, {
        initial: DOMKeyframesDefinition,
        animate: DOMKeyframesDefinition,
        exit?: DOMKeyframesDefinition
    }>
) {
    const queueRef = useRef<{element: HTMLElement; selector: string, index: number}[]>([]);
    const isFlushingRef = useRef(false);

    useEffect(() => {
        const elements = Object.keys(variants)
            .flatMap(selector =>
                Array.from(document.querySelectorAll<HTMLElement>(selector))
                    .map(element => ({ element, selector }))
            )
            .sort((a, b) => a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1)
            .map((item, index) => ({ ...item, index }));;

        if (elements.length === 0)
            return;

        animate(elements.map(({ element, selector }) => [element, variants[selector].initial, { duration: 0 }]));

        elements.forEach(({ element }) => {
            element.style.visibility = "visible";
        });

        const flushQueue = () => {
            if (isFlushingRef.current)
                return;
            
            isFlushingRef.current = true;

            const run = () => {
                const queue = queueRef.current;

                if (queue.length === 0) {
                    isFlushingRef.current = false;
                    return;
                }

                queue.sort((a, b) => a.index - b.index);

                const item = queue.shift();

                if (!item)
                    return;

                animate([
                    [
                        item.element,
                        variants[item.selector].animate,
                        {
                            type: "spring",
                            duration: 0.75
                        }
                    ]
                ]);

                setTimeout(run, 60);
            };
            run();
        };

        const observer = new IntersectionObserver(
            entries => {
                entries.forEach(entry => {

                    if (!entry.isIntersecting)
                        return;

                    const element = entry.target as HTMLElement;

                    const item = elements.find(e => e.element === element);

                    if (!item)
                        return;

                    element.classList.remove(item.selector.slice(1));

                    queueRef.current.push(item);

                    observer.unobserve(element);
                });

                flushQueue();
            },
            {
                threshold: 1
            }
        );

        elements.forEach(({ element }) => observer.observe(element));

        return () => {
            observer.disconnect();
            queueRef.current = [];
        }
    }, [variants]);
}