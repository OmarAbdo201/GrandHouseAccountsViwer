import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_REVEAL_SECONDS = 15;

export function useRevealTimer(durationSeconds = DEFAULT_REVEAL_SECONDS) {
  const [isRevealed, setIsRevealed] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const intervalRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setIsRevealed(false);
    setSecondsLeft(0);
  }, [clearTimer]);

  const reveal = useCallback(() => {
    clearTimer();
    setIsRevealed(true);
    setSecondsLeft(durationSeconds);

    intervalRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearTimer();
          setIsRevealed(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [clearTimer, durationSeconds]);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  return {
    isRevealed,
    secondsLeft,
    reveal,
    hide,
  };
}
