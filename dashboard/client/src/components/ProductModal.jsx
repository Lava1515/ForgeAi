import React, { useState, useEffect, useRef } from 'react';
import { Clapperboard, Tag, Check, Copy, Trash2, Volume2, Download } from 'lucide-react';
import * as api from '../services/api.js';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import PublishYouTube from './PublishYouTube.jsx';
import RedoVoice from './library/RedoVoice.jsx';

const formatLength = (seconds) => (seconds >= 60 ? `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s` : `${Math.round(seconds)} s`);

// "Redo the voice" (owner, 2026-12-02): the same video with another narrator. The picture is not built again; the job waits in the Make a short
// queue because the voice needs the card. Shown only for a draft made with Make a short that is not on YouTube; the server checks again.
export const canRedoVoice = (product) => /^cb-hm-/.test(String(product?.folder_name || product?.id || '')) && !product?.youtube && !product?.upload_attempt;

function ProductModalContent({ product, onClose, onDelete }) {
  const [currentProduct, setCurrentProduct] = useState(product);
  const [copiedTags, setCopiedTags] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [videoTurn, setVideoTurn] = useState(0); // goes up when the voice was redone, so the player loads the new file
  const [voiceBusy, setVoiceBusy] = useState(false); // a voice job is waiting or running for this video: the player is taken away meanwhile
  const copyTimersRef = useRef({});

  useEffect(() => {
    setCurrentProduct(product);
    setVoiceBusy(false);
    setConfirmDelete(false);
    setDeleteError('');
  }, [product]);

  useEffect(() => {
    const timers = copyTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => { if (t) clearTimeout(t); });
    };
  }, []);

  const handleCopy = (key, text, setFn) => {
    navigator.clipboard.writeText(text);
    setFn(true);
    if (copyTimersRef.current[key]) clearTimeout(copyTimersRef.current[key]);
    copyTimersRef.current[key] = setTimeout(() => setFn(false), 2000);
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
  const description = [made, currentProduct.duration_seconds ? formatLength(currentProduct.duration_seconds) : ''].filter(Boolean).join(' · ');

  const footer = (
    <>
      <div className="flex items-center gap-2">
        <Button
          variant={confirmDelete ? 'danger' : 'secondary'}
          size="md"
          icon={Trash2}
          loading={deleting}
          onClick={handleDelete}
          className={
            confirmDelete
              ? '!bg-rose-500 !text-ink-950 hover:!bg-rose-400 !border-rose-500 font-semibold'
              : 'text-rose-400 hover:text-rose-300 hover:border-rose-500/40'
          }
        >
          {deleting ? 'Deleting...' : confirmDelete ? 'Press again to delete' : 'Delete video'}
        </Button>
        {deleteError && <span className="text-xs text-danger-400">{deleteError}</span>}
      </div>

      <a
        href={currentProduct.video_url}
        download
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-primary text-xs flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Download video</span>
      </a>
    </>
  );

  return (
    <Modal
      layout="sheet"
      size="xl"
      headerSize="sm"
      icon={Clapperboard}
      title={currentProduct.title}
      description={description}
      onClose={onClose}
      closeTestId="modal-x-close"
      className="!max-h-[90vh]"
      bodyClassName="p-6 grid grid-cols-1 md:grid-cols-12 gap-6"
      footer={footer}
    >
      {/* Left: the video */}
      <div className="md:col-span-5 flex flex-col space-y-3">
        {voiceBusy ? (
          <div className="w-full aspect-[9/16] max-h-[60vh] flex items-center justify-center text-center p-6 text-sm text-ink-300 bg-ink-950 border border-ink-800 rounded-xl">
            The new voice is being made. The video comes back here when it is done.
          </div>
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

        {currentProduct.video_url && canRedoVoice(currentProduct) && (
          <RedoVoice product={currentProduct} onDone={() => setVideoTurn((n) => n + 1)} onActive={setVoiceBusy} />
        )}

        {currentProduct.script && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-300 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />
                What the narrator says
              </span>
              <button
                type="button"
                onClick={() => handleCopy('script', currentProduct.script, setCopiedScript)}
                className="text-caption text-ink-400 hover:text-ink-200 flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70"
              >
                {copiedScript ? <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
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
                <Tag className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />
                <span>Tags ({currentProduct.tags.length})</span>
              </span>
              <button
                type="button"
                onClick={() => handleCopy('tags', currentProduct.tags.join(', '), setCopiedTags)}
                className="text-caption text-ink-400 hover:text-ink-200 flex items-center gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-400/70"
              >
                {copiedTags ? <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                <span>{copiedTags ? 'Copied' : 'Copy all'}</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {currentProduct.tags.map((tag, idx) => (
                <span key={idx} className="px-2 py-0.5 rounded-md bg-ink-950 border border-ink-800 text-caption text-ink-300">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        )}

        <p className="text-caption text-ink-400">Draft folder: <span className="font-mono">{currentProduct.folder_name || currentProduct.id}</span></p>
      </div>
    </Modal>
  );
}

// One finished video from the Library: watch it, publish it, copy its script and tags, download or delete it.
export default function ProductModal({ product, onClose, onDelete }) {
  if (!product) return null;
  return <ProductModalContent product={product} onClose={onClose} onDelete={onDelete} />;
}
