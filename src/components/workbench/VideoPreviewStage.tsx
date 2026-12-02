import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SpeakerHigh,
  SpeakerSlash,
  ArrowsOut,
  Repeat,
  FastForward,
  Rewind,
} from '@phosphor-icons/react';

function formatMediaTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VideoPreviewStage({ src, fileName }: { src: string; fileName: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(true);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverTime, setHoverTime] = useState<{ pct: number; time: number } | null>(null);

  const isPortrait = dims ? dims.h > dims.w : false;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const v = videoRef.current;
      if (!v) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      } else if (!e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        v.currentTime = Math.max(0, v.currentTime - 5);
        setCurrentTime(v.currentTime);
      } else if (!e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
        setCurrentTime(v.currentTime);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  function seekToClientX(clientX: number) {
    const track = trackRef.current;
    const v = videoRef.current;
    if (!track || !v || !duration) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const nextTime = ratio * duration;
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    seekToClientX(e.clientX);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const track = trackRef.current;
    if (track && duration > 0) {
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      setHoverTime({ pct: ratio * 100, time: ratio * duration });
    }
    if (dragging) seekToClientX(e.clientX);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragging) {
      seekToClientX(e.clientX);
      setDragging(false);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function toggleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else el.requestFullscreen?.().catch(() => {});
  }

  return (
    <div ref={containerRef} className="flex-1 min-h-0 flex flex-col bg-[#0b0e15] overflow-hidden select-none">
      <div
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        className="flex-1 min-h-0 relative flex items-center justify-center p-3 sm:p-4 overflow-hidden cursor-pointer"
        style={{
          background: isPortrait
            ? 'radial-gradient(ellipse at center, rgba(37,99,235,0.14) 0%, rgba(11,14,21,0.98) 68%)'
            : '#090b10',
        }}
      >
        <video
          ref={videoRef}
          src={src}
          autoPlay
          loop={loop}
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setDuration(v.duration || 0);
            if (v.videoWidth && v.videoHeight) setDims({ w: v.videoWidth, h: v.videoHeight });
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            if (!dragging) setCurrentTime(e.currentTarget.currentTime);
          }}
          onProgress={(e) => {
            const v = e.currentTarget;
            if (v.duration > 0 && v.buffered.length > 0) {
              const end = v.buffered.end(v.buffered.length - 1);
              setBufferedPct(Math.min(100, (end / v.duration) * 100));
            }
          }}
          className={`max-w-full max-h-full w-auto h-auto object-contain rounded-xl shadow-[0_12px_48px_rgba(0,0,0,0.65)] outline-none ${
            isPortrait ? 'ring-1 ring-white/12 bg-black' : 'bg-black'
          }`}
        />

        {dims && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] font-mono text-white/85 pointer-events-none">
            {isPortrait ? '竖屏' : '横屏'} · {dims.w}×{dims.h}
          </div>
        )}

        {!playing && duration > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shadow-2xl">
              <Play size={30} weight="fill" className="ml-0.5" />
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 bg-[#111520] border-t border-white/10 px-4 pt-2.5 pb-3 space-y-2 text-white">
        <div
          ref={trackRef}
          role="slider"
          aria-label={`拖动 ${fileName} 播放进度`}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => !dragging && setHoverTime(null)}
          className="relative h-5 flex items-center cursor-pointer group touch-none"
        >
          {hoverTime && duration > 0 && (
            <div
              style={{ left: `${Math.min(96, Math.max(4, hoverTime.pct))}%` }}
              className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-900 border border-white/15 text-[11px] font-mono text-white shadow-lg pointer-events-none"
            >
              {formatMediaTime(hoverTime.time)}
            </div>
          )}

          <div className="w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-white/15 relative overflow-hidden">
            <div className="absolute inset-y-0 left-0 bg-white/25 rounded-full" style={{ width: `${bufferedPct}%` }} />
            <div className="absolute inset-y-0 left-0 bg-blue-500 rounded-full" style={{ width: `${progressPct}%` }} />
          </div>

          <div
            style={{ left: `${progressPct}%` }}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md ring-2 ring-blue-500 transition-transform ${
              dragging ? 'scale-125' : 'scale-90 group-hover:scale-110'
            }`}
          />
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              onClick={togglePlay}
              title={playing ? '暂停 (Space)' : '播放 (Space)'}
              className="w-8 h-8 rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              {playing ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" className="ml-0.5" />}
            </button>
            <button
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  v.currentTime = Math.max(0, v.currentTime - 5);
                  setCurrentTime(v.currentTime);
                }
              }}
              title="快退 5 秒 (←)"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <Rewind size={15} weight="bold" />
            </button>
            <button
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
                  setCurrentTime(v.currentTime);
                }
              }}
              title="快进 5 秒 (→)"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <FastForward size={15} weight="bold" />
            </button>
            <span className="ml-1.5 text-[12px] font-mono tabular-nums text-white/85">
              {formatMediaTime(currentTime)} <span className="text-white/40">/</span>{' '}
              <span className="text-white/60">{formatMediaTime(duration)}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-white/[0.06] rounded-lg p-0.5">
              {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                <button
                  key={r}
                  onClick={() => setRate(r)}
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono cursor-pointer transition-colors ${
                    rate === r ? 'bg-blue-600 text-white font-bold' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>

            <button
              onClick={() => setLoop((v) => !v)}
              title={loop ? '已开启循环播放' : '点击开启循环播放'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                loop ? 'bg-blue-600/25 text-blue-400' : 'text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Repeat size={15} weight="bold" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setMuted((m) => !m)}
                title={muted ? '取消静音' : '静音'}
                className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                {muted || volume === 0 ? <SpeakerSlash size={15} /> : <SpeakerHigh size={15} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolume(next);
                  if (next > 0 && muted) setMuted(false);
                }}
                className="w-16 accent-blue-500 cursor-pointer"
              />
            </div>

            <button
              onClick={toggleFullscreen}
              title="全屏播放"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowsOut size={15} weight="bold" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
