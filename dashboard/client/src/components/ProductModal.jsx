import React, { useState, useEffect } from 'react';
import { X, Clapperboard, Tag, Check, Copy, Trash2, Volume2, Download, Mic } from 'lucide-react';
import * as api from '../services/api.js';
import PublishYouTube from './PublishYouTube.jsx';

const formatLength = (seconds) => (seconds >= 60 ? `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s` : `${Math.round(seconds)} s`);

// "Redo the voice" (owner, 2026-12-02): the same video with another narrator. The picture is not built again; the job waits in the Make a short
// queue because the voice needs the card. Shown only for a draft made with Make a short that is not on YouTube; the server checks again.
export const canRedoVoice = (product) => /^cb-hm-/.test(String(product?.folder_name || product?.id || '')) && !product?.youtube && !product?.upload_attempt;

function RedoVoice({ product, onDone, onActive }) {
  const draft = product.folder_name || product.id;
  const [voices, setVoices] = useState([]);
  const [voice, setVoice] = useState('');
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.getForgeShortOptions().then((o) => {
      if (!alive) return;
      const list = (o.voices ?? []).filter((v) => v.id !== 'auto');
      setVoices(list); setVoice((v) => v || list[0]?.id || '');
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // While the job waits or runs, ask about it every few seconds; when it is done the video on the left is loaded again.
  const active = Boolean(job && ['queued', 'running'].includes(job.state));
  // The player lets go of the video file while the voice job works: Windows cannot replace a file that is being played.
  useEffect(() => { onActive?.(active); }, [active, onActive]);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => {
      api.getForgeShortJob(job.id).then((r) => { setJob(r.job); if (r.job.state === 'done') onDone?.(); }).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [active, job?.id, onDone]);

  const start = async () => {
    setBusy(true); setError('');
    try { setJob((await api.redoForgeShortVoice(draft, voice)).job); } catch (err) { setError(err.message); }
    setBusy(false);
  };

  if (!voices.length) return null;
  return (
    <div data-cy="redo-voice" className="p-4 rounded-xl border border-ink-800 bg-ink-950/60 space-y-2">
      <span className="text-xs font-medium text-ink-300 flex items-center gap-1.5"><Mic className="w-3.5 h-3.5 text-ember-400" />Redo the voice</span>
      <div className="flex flex-wrap items-center gap-2">
        <select value={voice} disabled={busy || active} onChange={(e) => setVoice(e.target.value)} aria-label="Voice" className="flex-1 min-w-[180px] rounded-lg bg-ink-900 border border-ink-700 px-3 py-2 text-sm text-ink-100">
          {voices.map((v) => <option key={v.id} value={v.id}>{v.who}</option>)}
        </select>
        <button type="button" onClick={start} disabled={busy || active || !voice} className="btn btn-secondary text-xs">{active ? 'Working...' : 'Redo the voice'}</button>
      </div>
      <p className="text-[11px] text-ink-400" role="status">
        {error ? <span className="text-rose-400">{error}</span>
          : !job ? 'Same video and same words, another narrator. Takes about three minutes; the picture is not built again.'
          : job.state === 'queued' ? `Waiting in the Make a short queue${job.queuePosition ? ` (place ${job.queuePosition})` : ''}.`
          : job.state === 'running' ? 'Recording the new voice and mixing the sound again.'
          : job.state === 'done' ? `Done: this video now has the new voice.${(job.warnings ?? []).length ? ` ${job.warnings.join(' ')}` : ''}`
          : <span className="text-rose-400">{job.error || `The voice job ended as ${job.state}.`}</span>}
      </p>
    </div>
  );
}

// One finished video from the Library: watch it, publish it, copy its script and tags, download or delete it.
export default function ProductModal({ product, onClose, onDelete }) {
  if (!product) return null;

  const [currentProduct, setCurrentProduct] = useState(product);
  const [copiedTags, setCopiedTags] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [videoTurn, setVideoTurn] = useState(0); // goes up when the voice was redone, so the player loads the new file
  const [voiceBusy, setVoiceBusy] = useState(false); // a voice job is waiting or running for this video: the player is taken away meanwhile

  useEffect(() => {
    setCurrentProduct(product);
  }, [product]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCopy = (text, setFn) => {
    navigator.clipboard.writeText(text);
    setFn(true);
    setTimeout(() => setFn(false), 2000);
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    setDeleteError('');
    try {
      await api.deleteProduct(currentProduct.folder_name || currentProduct.id);
      if (onDelete) {
        onDelete(currentProduct.id);
      }
      onClose();
    } catch (err) {
      setDeleteError(`Couldn't delete this video: ${err.message}`);
      setDeleting(false);
    }
  };

  const made = currentProduct.created_at ? new Date(currentProduct.created_at).toLocaleDateString([], { dateStyle: 'medium' }) : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/80 backdrop-blur-sm animate-in fade-in duration-200"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        className="bg-ink-900 border border-ink-800 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-ink-800 bg-ink-950/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-1.5 rounded-md bg-ember-500/10 text-ember-400 border border-ember-500/20 shrink-0">
              <Clapperboard className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="product-modal-title" className="text-sm font-semibold text-ink-100 line-clamp-1">{currentProduct.title}</h2>
              <span className="text-[11px] text-ink-400">
                {[made, currentProduct.duration_seconds ? formatLength(currentProduct.duration_seconds) : ''].filter(Boolean).join(' · ')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-cy="modal-x-close"
            className="p-1.5 rounded-lg text-ink-400 hover:text-ink-100 hover:bg-ink-800 transition shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left: the video */}
          <div className="md:col-span-5 flex flex-col space-y-3">
            {voiceBusy ? (
              <div className="w-full aspect-[9/16] max-h-[60vh] flex items-center justify-center text-center p-6 text-sm text-ink-300 bg-ink-950 border border-ink-800 rounded-xl">The new voice is being made. The video comes back here when it is done.</div>
            ) : (
            <video
              key={`${currentProduct.video_url}#${videoTurn}`}
              src={videoTurn ? `${currentProduct.video_url}${currentProduct.video_url.includes('?') ? '&' : '?'}voice=${videoTurn}` : currentProduct.video_url}
              controls
              autoPlay
              loop
              playsInline
              className="w-full max-h-[60vh] aspect-[9/16] object-contain bg-ink-950 border border-ink-800 rounded-xl"
            />
            )}
          </div>

          {/* Right: publish, script, tags */}
          <div className="md:col-span-7 flex flex-col space-y-5">
            <div>
              <h3 className="text-2xl font-light tracking-tight text-ink-50">{currentProduct.title}</h3>
              {currentProduct.caption && currentProduct.caption !== currentProduct.title && (
                <p className="mt-2 text-sm text-ink-300 leading-relaxed">{currentProduct.caption}</p>
              )}
            </div>

            {currentProduct.video_url && <PublishYouTube product={currentProduct} />}

            {currentProduct.video_url && canRedoVoice(currentProduct) && <RedoVoice product={currentProduct} onDone={() => setVideoTurn((n) => n + 1)} onActive={setVoiceBusy} />}

            {currentProduct.script && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5 text-ember-400" />
                    What the narrator says
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(currentProduct.script, setCopiedScript)}
                    className="text-[11px] text-ink-400 hover:text-ink-200 flex items-center gap-1"
                  >
                    {copiedScript ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedScript ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-ink-950/70 border border-ink-800 text-sm text-ink-200 leading-relaxed max-h-48 overflow-y-auto">
                  {currentProduct.script}
                </div>
              </div>
            )}

            {currentProduct.tags && currentProduct.tags.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-ember-400" />
                    <span>Tags ({currentProduct.tags.length})</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(currentProduct.tags.join(', '), setCopiedTags)}
                    className="text-[11px] text-ink-400 hover:text-ink-200 flex items-center gap-1"
                  >
                    {copiedTags ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedTags ? 'Copied' : 'Copy all'}</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {currentProduct.tags.map((tag, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-md bg-ink-950 border border-ink-800 text-[11px] text-ink-300">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-ink-500">Draft folder: <span className="font-mono">{currentProduct.folder_name || currentProduct.id}</span></p>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-ink-800 bg-ink-950/50 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className={`btn text-xs flex items-center gap-1.5 ${
                confirmDelete
                  ? 'bg-rose-500 text-ink-950 hover:bg-rose-400 font-semibold'
                  : 'btn-secondary text-rose-400 hover:text-rose-300 hover:border-rose-500/40'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deleting ? 'Deleting...' : confirmDelete ? 'Press again to delete' : 'Delete video'}</span>
            </button>
            {deleteError && <span className="text-xs text-rose-400">{deleteError}</span>}
          </div>

          <a
            href={currentProduct.video_url}
            download
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary text-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download video</span>
          </a>
        </div>
      </div>
    </div>
  );
}
