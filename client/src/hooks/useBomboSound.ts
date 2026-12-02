import { useCallback, useEffect, useRef, useState } from 'react';

const PARO_AUDIO_SRC = '/paro-bombos.mp3';
const FALLBACK_PARO_DURATION_SEC = 50;

export function useBomboSound() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const isActiveRef = useRef<boolean>(false);
  const startedAtMsRef = useRef<number>(0);
  const durationSecRef = useRef<number>(FALLBACK_PARO_DURATION_SEC);
  const onEndedRef = useRef<(() => void) | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    FALLBACK_PARO_DURATION_SEC,
  );

  const stopInternal = useCallback((invokeCallback: boolean) => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (cleanupListenersRef.current) {
      cleanupListenersRef.current();
      cleanupListenersRef.current = null;
    }

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Ignorar si aún no cargó el stream
      }
    }

    const wasActive = isActiveRef.current;
    isActiveRef.current = false;
    setRemainingSeconds(0);

    if (invokeCallback && wasActive) {
      const cb = onEndedRef.current;
      onEndedRef.current = null;
      cb?.();
    } else {
      onEndedRef.current = null;
    }
  }, []);

  const startParoAudio = useCallback(
    (onEnded: () => void) => {
      stopInternal(false);

      const audio = audioRef.current ?? new Audio(PARO_AUDIO_SRC);
      audioRef.current = audio;
      audio.loop = false;
      audio.preload = 'auto';
      audio.volume = 0.95;

      try {
        audio.currentTime = 0;
      } catch {
        // Ignorar si todavía no hay metadata cargada
      }

      isActiveRef.current = true;
      onEndedRef.current = onEnded;
      startedAtMsRef.current = Date.now();

      const hasDuration =
        Number.isFinite(audio.duration) && audio.duration > 0;
      const initialDuration = hasDuration
        ? audio.duration
        : FALLBACK_PARO_DURATION_SEC;
      durationSecRef.current = initialDuration;
      setRemainingSeconds(Math.max(1, Math.ceil(initialDuration)));

      const handleLoadedMetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          durationSecRef.current = audio.duration;
          const elapsed = (Date.now() - startedAtMsRef.current) / 1000;
          const rem = Math.max(0, Math.ceil(audio.duration - elapsed));
          setRemainingSeconds(rem);
        }
      };

      const handleTimeUpdate = () => {
        if (!isActiveRef.current) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          const rem = Math.max(0, Math.ceil(audio.duration - audio.currentTime));
          setRemainingSeconds(rem);
        }
      };

      const handleEnded = () => {
        stopInternal(true);
      };

      audio.addEventListener('loadedmetadata', handleLoadedMetadata);
      audio.addEventListener('timeupdate', handleTimeUpdate);
      audio.addEventListener('ended', handleEnded);

      cleanupListenersRef.current = () => {
        audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
        audio.removeEventListener('timeupdate', handleTimeUpdate);
        audio.removeEventListener('ended', handleEnded);
      };

      timerRef.current = window.setInterval(() => {
        if (!isActiveRef.current) return;

        if (!audio.paused && Number.isFinite(audio.duration) && audio.duration > 0) {
          const rem = Math.max(0, Math.ceil(audio.duration - audio.currentTime));
          setRemainingSeconds(rem);
          if (audio.ended || audio.currentTime >= audio.duration) {
            stopInternal(true);
          }
          return;
        }

        const elapsed = (Date.now() - startedAtMsRef.current) / 1000;
        const targetDuration = durationSecRef.current;
        const rem = Math.max(0, Math.ceil(targetDuration - elapsed));
        setRemainingSeconds(rem);
        if (elapsed >= targetDuration) {
          stopInternal(true);
        }
      }, 250);

      void audio.play().catch(() => {
        // Si el navegador bloquea reproducción, el contador mantiene los ~50s del paro
      });
    },
    [stopInternal],
  );

  useEffect(() => {
    // Precargar metadata del MP3 para conocer la duración exacta apenas abre la app
    const preloadAudio = new Audio(PARO_AUDIO_SRC);
    preloadAudio.preload = 'metadata';
    audioRef.current = preloadAudio;

    return () => {
      stopInternal(false);
      audioRef.current = null;
    };
  }, [stopInternal]);

  return {
    startParoAudio,
    remainingSeconds,
  };
}
