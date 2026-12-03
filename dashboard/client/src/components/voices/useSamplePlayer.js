// The sample player of the Voices page: one Audio at a time, a progress timer while it plays, mute, seek.
// Everything (the audio, the timer, the pending play) is stopped when the page closes.
//   const { playingId, times, muted, error, toggle, seek, toggleMute, clearError } = useSamplePlayer();
//   toggle(voice)  plays voice.sampleUrl (or /api/voices/<id>/sample), or pauses it when it is the one playing
//   seek(id, ratio) jumps inside the playing sample (0 to 1); times[id] = { current, duration } in seconds
import { useCallback, useEffect, useRef, useState } from 'react';

export default function useSamplePlayer() {
  const [playingId, setPlayingId] = useState(null);
  const [times, setTimes] = useState({});
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState(null);
  const audioRef = useRef(null);
  const timerRef = useRef(null);
  const mutedRef = useRef(false);

  const stopTimer = () => { if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; } };
  // Let go of the current audio: its handlers go first, so setting its source empty cannot reach the page as an error.
  const release = () => {
    stopTimer();
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) { audio.onloadedmetadata = null; audio.onended = null; audio.onerror = null; audio.pause(); audio.src = ''; }
  };
  useEffect(() => release, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = useCallback((voice) => {
    if (playingId === voice.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      stopTimer();
      return;
    }
    release();
    setError(null);
    const audio = new Audio(voice.sampleUrl || `/api/voices/${voice.id}/sample`);
    audio.muted = mutedRef.current;
    audioRef.current = audio;
    const alive = () => audioRef.current === audio;

    audio.onloadedmetadata = () => {
      if (!alive()) return;
      setTimes((prev) => ({ ...prev, [voice.id]: { current: 0, duration: audio.duration || voice.seconds || 0 } }));
    };
    audio.onended = () => {
      if (!alive()) return;
      setPlayingId(null);
      setTimes((prev) => ({ ...prev, [voice.id]: { current: 0, duration: prev[voice.id]?.duration || voice.seconds || 0 } }));
      stopTimer();
    };
    audio.onerror = () => {
      if (!alive()) return;
      setPlayingId(null);
      setError(`The sample for ${voice.name} could not be played.`);
      stopTimer();
    };

    audio.play()
      .then(() => {
        if (!alive()) return; // the page closed or another sample took over while it was starting
        setPlayingId(voice.id);
        timerRef.current = setInterval(() => {
          if (!alive()) return;
          setTimes((prev) => ({ ...prev, [voice.id]: { current: audio.currentTime, duration: audio.duration || voice.seconds || 0 } }));
        }, 100);
      })
      .catch(() => {
        if (!alive()) return;
        setPlayingId(null);
        setError(`The sample for ${voice.name} could not be played.`);
      });
  }, [playingId]); // eslint-disable-line react-hooks/exhaustive-deps

  const seek = useCallback((voiceId, ratio) => {
    const audio = audioRef.current;
    if (audio && playingId === voiceId && audio.duration) {
      const target = audio.duration * Math.min(1, Math.max(0, ratio));
      audio.currentTime = target;
      setTimes((prev) => ({ ...prev, [voiceId]: { ...prev[voiceId], current: target } }));
    }
  }, [playingId]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (audioRef.current) audioRef.current.muted = next;
  }, []);

  return { playingId, times, muted, error, toggle, seek, toggleMute, clearError: () => setError(null) };
}
