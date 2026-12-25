import {
  AlertTriangle,
  Film,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatMediaTime } from '../../engines/media/geometry.ts';
import { PLAYBACK_SPEEDS } from '../../engines/media/types.ts';
import { formatBytes } from '../../storage/index.ts';
import type { ProjectReferenceFile } from '../../types/index.ts';

interface AudioVideoViewerProps {
  file: ProjectReferenceFile;
  blobUrl: string;
  formatLabel: string;
  isVideo: boolean;
}

export function AudioVideoViewer({
  file,
  blobUrl,
  formatLabel,
  isVideo,
}: AudioVideoViewerProps) {
  const mediaRef = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(null);
    const el = mediaRef.current;
    if (el) {
      el.playbackRate = speed;
      el.volume = volume;
      el.muted = muted;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobUrl, file.id]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const togglePlay = () => {
    const el = mediaRef.current;
    if (!el || playbackError) return;
    if (el.paused) {
      void el.play().catch(() => {
        setPlaybackError(
          `Your browser could not play "${file.name}" (${formatLabel}). ` +
            'For best offline compatibility, use MP4 (H.264) or WebM for video, and MP3, WAV, or OGG for audio.',
        );
      });
    } else {
      el.pause();
    }
  };

  const handleSeek = (nextTime: number) => {
    const el = mediaRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(duration || 0, nextTime));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleVolumeChange = (nextVol: number) => {
    const el = mediaRef.current;
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    if (clamped > 0 && muted) {
      setMuted(false);
      if (el) el.muted = false;
    }
    if (el) el.volume = clamped;
  };

  const toggleMute = () => {
    const el = mediaRef.current;
    const next = !muted;
    setMuted(next);
    if (el) el.muted = next;
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    const el = mediaRef.current;
    if (el) el.playbackRate = nextSpeed;
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el || !isVideo) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || tag === 'button') return;
    if (e.key === ' ') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handleSeek(currentTime - 5);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleSeek(currentTime + 5);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleMute();
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 min-h-0 min-w-0 outline-none overflow-auto"
      style={{ backgroundColor: 'var(--color-background)' }}
    >
      <div
        ref={stageRef}
        className={`w-full max-w-4xl border panel-surface flex flex-col overflow-hidden ${
          isFullscreen ? 'max-w-none h-full' : ''
        }`}
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-strong-border)',
        }}
      >
        {/* File title strip */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-2.5 border-b"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-toolbar)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {isVideo ? (
              <Film size={16} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            ) : (
              <Music size={16} aria-hidden="true" style={{ color: 'var(--color-primary)' }} />
            )}
            <span className="text-sm font-bold truncate" title={file.name}>
              {file.name}
            </span>
          </div>
          <span
            className="text-xs whitespace-nowrap tabular-nums"
            style={{ color: 'var(--color-muted-text)' }}
          >
            {formatLabel} · {formatBytes(file.size)}
          </span>
        </div>

        {/* Media stage */}
        <div
          className={`relative flex items-center justify-center ${
            isFullscreen ? 'flex-1 min-h-0' : ''
          }`}
          style={{
            backgroundColor: isVideo ? '#121316' : 'var(--color-background)',
            minHeight: isVideo ? '320px' : '160px',
          }}
        >
          {playbackError ? (
            <div
              role="alert"
              className="m-6 max-w-md border p-5 panel-surface flex flex-col gap-2 text-sm"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-strong-border)',
              }}
            >
              <div
                className="flex items-center gap-2 font-bold"
                style={{ color: 'var(--color-accent)' }}
              >
                <AlertTriangle size={18} aria-hidden="true" />
                <span>Unsupported codec or damaged file</span>
              </div>
              <p className="leading-relaxed" style={{ color: 'var(--color-muted-text)' }}>
                {playbackError}
              </p>
            </div>
          ) : isVideo ? (
            <video
              ref={mediaRef}
              src={blobUrl}
              playsInline
              preload="metadata"
              onClick={togglePlay}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                setDuration(Number.isFinite(el.duration) ? el.duration : 0);
                el.playbackRate = speed;
                el.volume = volume;
                el.muted = muted;
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onError={() =>
                setPlaybackError(
                  `This browser cannot decode "${file.name}". Please convert the video to MP4 (H.264/AAC) or WebM (VP8/VP9) for reliable offline playback.`,
                )
              }
              className={`w-full cursor-pointer ${
                isFullscreen ? 'h-full object-contain' : 'max-h-[62vh] object-contain'
              }`}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 py-10 px-6 text-center">
              <div
                className="w-16 h-16 flex items-center justify-center rounded-full border"
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderColor: 'var(--color-strong-border)',
                  color: 'var(--color-primary)',
                }}
              >
                <Music size={28} aria-hidden="true" />
              </div>
              <div className="text-sm font-semibold">{file.name}</div>
              <p className="text-xs" style={{ color: 'var(--color-muted-text)' }}>
                Stored locally in IndexedDB · Press Space to play or pause
              </p>
              <audio
                ref={mediaRef}
                src={blobUrl}
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  setDuration(Number.isFinite(el.duration) ? el.duration : 0);
                  el.playbackRate = speed;
                  el.volume = volume;
                  el.muted = muted;
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onError={() =>
                  setPlaybackError(
                    `This browser cannot decode "${file.name}". Please convert the audio to MP3, WAV, or OGG for reliable offline playback.`,
                  )
                }
              />
            </div>
          )}
        </div>

        {/* Accessible timeline & transport controls */}
        <div
          className="flex flex-col gap-2.5 px-4 py-3 border-t"
          style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}
        >
          {/* Timeline scrubber */}
          <div className="flex items-center gap-2.5">
            <span
              className="text-xs tabular-nums min-w-[42px] text-right font-semibold"
              style={{ color: 'var(--color-muted-text)' }}
            >
              {formatMediaTime(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Seek timeline"
              min={0}
              max={duration > 0 ? duration : 1}
              step={0.1}
              value={Math.min(currentTime, duration > 0 ? duration : 1)}
              disabled={duration <= 0 || Boolean(playbackError)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="flex-1 h-2 cursor-pointer accent-[var(--color-primary)] disabled:opacity-40"
              style={{
                background: `linear-gradient(to right, var(--color-primary) ${progressPct}%, var(--color-border) ${progressPct}%)`,
              }}
            />
            <span
              className="text-xs tabular-nums min-w-[42px] font-semibold"
              style={{ color: 'var(--color-muted-text)' }}
            >
              {formatMediaTime(duration)}
            </span>
          </div>

          {/* Transport, volume, speed & full screen */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={playing ? 'Pause' : 'Play'}
                disabled={Boolean(playbackError)}
                onClick={togglePlay}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[36px] text-xs font-semibold control-surface cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--color-primary)',
                  color: 'var(--color-primary-text)',
                }}
              >
                {playing ? <Pause size={14} /> : <Play size={14} />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                aria-label="Back 10 seconds"
                title="Back 10 seconds"
                disabled={Boolean(playbackError)}
                onClick={() => handleSeek(currentTime - 10)}
                className="inline-flex items-center justify-center w-9 h-9 border control-surface cursor-pointer disabled:opacity-40"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-background)',
                }}
              >
                <RotateCcw size={14} />
              </button>
              <button
                type="button"
                aria-label="Forward 10 seconds"
                title="Forward 10 seconds"
                disabled={Boolean(playbackError)}
                onClick={() => handleSeek(currentTime + 10)}
                className="inline-flex items-center justify-center w-9 h-9 border control-surface cursor-pointer disabled:opacity-40"
                style={{
                  borderColor: 'var(--color-border)',
                  backgroundColor: 'var(--color-background)',
                }}
              >
                <RotateCw size={14} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Volume */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                  onClick={toggleMute}
                  className="inline-flex items-center justify-center w-8 h-8 border control-surface cursor-pointer"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: 'var(--color-background)',
                  }}
                >
                  {muted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-20 cursor-pointer accent-[var(--color-primary)]"
                />
              </div>

              {/* Speed */}
              <label className="flex items-center gap-1.5 text-xs">
                <span style={{ color: 'var(--color-muted-text)' }}>Speed</span>
                <select
                  aria-label="Playback speed"
                  value={speed}
                  onChange={(e) => handleSpeedChange(Number(e.target.value))}
                  className="h-8 px-2 border control-surface font-semibold tabular-nums"
                  style={{
                    borderColor: 'var(--color-strong-border)',
                    backgroundColor: 'var(--color-background)',
                  }}
                >
                  {PLAYBACK_SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>

              {/* Full-screen video */}
              {isVideo ? (
                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  title={isFullscreen ? 'Exit full screen' : 'Full-screen video'}
                  className="inline-flex items-center gap-1 px-2.5 h-8 text-xs font-semibold border control-surface cursor-pointer"
                  style={{
                    borderColor: 'var(--color-strong-border)',
                    backgroundColor: 'var(--color-background)',
                  }}
                >
                  {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Full screen'}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
