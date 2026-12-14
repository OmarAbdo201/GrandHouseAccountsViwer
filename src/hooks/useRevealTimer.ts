import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_REVEAL_SECONDS = 15;

export function useRevealTimer(durationSeconds = DEFAULT_REVEAL_SECONDS) {
  const [isRevealed, setIsRevealed] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [revealGeneration, setRevealGeneration] = useState(0);
  const deadlineRef = useRef<number | null>(null);

  const hide = useCallback(() => {
    deadlineRef.current = null;
    setIsRevealed(false);
    setSecondsLeft(0);
  }, []);

  const reveal = useCallback(() => {
    deadlineRef.current = Date.now() + durationSeconds * 1000;
    setIsRevealed(true);
    setSecondsLeft(durationSeconds);
    setRevealGeneration((prev) => prev + 1);
  }, [durationSeconds]);

  useEffect(() => {
    if (!isRevealed || deadlineRef.current === null) {
      return;
    }

    const tick = () => {
      if (deadlineRef.current === null) return;
      const remainingMs = deadlineRef.current - Date.now();
      if (remainingMs <= 0) {
        deadlineRef.current = null;
        setIsRevealed(false);
        setSecondsLeft(0);
        return;
      }
      const nextSeconds = Math.ceil(remainingMs / 1000);
      setSecondsLeft((prev) => (prev === nextSeconds ? prev : nextSeconds));
    };

    const intervalId = window.setInterval(tick, 250);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [isRevealed, revealGeneration]);

  useEffect(() => {
    return () => {
      deadlineRef.current = null;
    };
  }, []);

  return {
    isRevealed,
    secondsLeft,
    reveal,
    hide,
  };
}
