import { useEffect, useState } from 'react';

// Starting on the final frame or seeking there manually does not complete playback.
export function usePlayback(length: number) {
  const [previousLength, setLength] = useState(length);
  const [progressStep, setStep] = useState(length);
  const [isPlaying, setPlaying] = useState(false);
  // A new series starts paused on its final frame, never as a completed playback.
  if (previousLength !== length) {
    setLength(length);
    setStep(length);
    setPlaying(false);
  }
  const finished = isPlaying && progressStep === length;
  useEffect(() => {
    if (!isPlaying) return;
    if (finished) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => setStep((step) => Math.min(length, step + 1)), 450);
    return () => window.clearInterval(timer);
  }, [isPlaying, finished, length]);
  const pause = () => setPlaying(false);
  function seek(step: number) {
    pause();
    setStep(Math.max(1, Math.min(step, length)));
  }
  function togglePlay() {
    if (!isPlaying && progressStep >= length) setStep(1);
    setPlaying(!isPlaying);
  }
  return { isPlaying, progressStep, togglePlay, pause, seek, finished };
}
