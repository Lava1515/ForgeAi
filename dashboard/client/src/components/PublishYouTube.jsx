import React, { useEffect, useRef, useState } from 'react';
import { Youtube, ExternalLink, AlertTriangle } from 'lucide-react';
import * as api from '../services/api.js';
import { formatTags } from '../utils/format.js';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import CutOffUpload from './library/CutOffUpload.jsx';
import PublishForm from './library/PublishForm.jsx';

// Tells every open Publish box that a channel's calendar changed (a video was scheduled or cancelled), so each shows the new next free slot.
const CHANGED = 'forgeai:publish-changed';

// "#a, b c" -> ['a', 'b', 'c']; the server cleans and caps them (15 tags, 500 chars).
const parseTags = (text) => text.split(/[\s,]+/).map((t) => t.replace(/^#+/, '')).filter(Boolean);

// A schedule that is still waiting: YouTube's own (private + publishAt) or an older local one (unlisted + publish_at).
const isScheduled = (y) => Boolean(y?.publish_at) && (y.privacy === 'private' || y.privacy === 'unlisted');
const whenText = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
// The exact moment, with the weekday and the time zone, for the line the owner reads before and after pressing the button.
const exactText = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

// Publish a finished video draft to the connected YouTube channel (as a Short).
export default function PublishYouTube({ product, onPublished }) {
  const [info, setInfo] = useState(null); // { draft_channel, channels: [...], configured } from the server
  const [channelId, setChannelId] = useState('');
  const [whenMode, setWhenMode] = useState('slot'); // 'slot' | 'time' | 'now'
  const [privacy, setPrivacy] = useState('public');
  const [madeForKids, setMadeForKids] = useState(false);
  const kidsTouched = useRef(false); // once the owner clicks the box it is theirs: nothing sets it again
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [published, setPublished] = useState(product.youtube?.removed_at ? null : product.youtube); // a video deleted on YouTube is not published any more
  const [when, setWhen] = useState(''); // datetime-local value for "Pick a time"
  const [title, setTitle] = useState(product.title || '');
  const [tags, setTags] = useState(formatTags(product.tags));
  const [suggesting, setSuggesting] = useState(false);
  const [overLimit, setOverLimit] = useState(null); // { max, day, message } when the channel's daily limit is reached
  const [foundLink, setFoundLink] = useState(''); // the link or ID the owner pastes for "It is on YouTube"
  const [note, setNote] = useState('');
  const draftKey = product.folder_name || product.id;

  // The channels this draft can go to and each one's next free slot. Read again whenever any box changes a calendar.
  const loadInfo = () => api.getPublishInfo(draftKey)
    .then((i) => {
      setInfo(i);
      setChannelId((current) => (i.channels.some((c) => c.id === current) ? current : i.draft_channel || ''));
    })
    .catch((err) => setError(err.message));

  useEffect(() => {
    loadInfo();
    window.addEventListener(CHANGED, loadInfo);
    return () => window.removeEventListener(CHANGED, loadInfo);
  }, [draftKey]);

  const chosen = info?.channels?.find((c) => c.id === channelId) || null;
  // "Made for kids" starts ticked for a draft built for small children or a channel whose audience is kids; the owner can still change it.
  const kidsDefault = Boolean(info?.draft_made_for_kids || chosen?.made_for_kids);
  useEffect(() => { if (info && !kidsTouched.current) setMadeForKids(kidsDefault); }, [info, kidsDefault]);
  const publishAtIso = whenMode === 'slot' ? chosen?.next_slot : whenMode === 'time' && when ? new Date(when).toISOString() : undefined;
  const canPublish = Boolean(info?.configured && chosen?.connected && !chosen.mismatch && (whenMode === 'now' || publishAtIso));

  // The channel's daily limit is a warning: the server answers code 'daily_limit' and the owner may confirm to go over it.
  const publish = async (confirmOverLimit = false) => {
    setBusy(true);
    setError('');
    setOverLimit(null);
    try {
      setPublished(await api.publishToYoutube(draftKey, {
        channelId,
        when: whenMode,
        publishAt: publishAtIso,
        privacy: whenMode === 'now' ? privacy : undefined,
        madeForKids,
        tags: parseTags(tags),
        title: title.trim(),
        overLimit: confirmOverLimit || undefined,
      }));
      onPublished?.();
      window.dispatchEvent(new Event(CHANGED));
    } catch (err) {
      if (err.data?.code === 'daily_limit') setOverLimit({ max: err.data.max, day: err.data.day, message: err.message });
      else {
        setError(err.message);
        if (['slot_taken', 'wrong_account', 'not_connected'].includes(err.data?.code)) loadInfo(); // show the slot or sign-in as it is now
      }
    } finally {
      setBusy(false);
    }
  };

  // An upload that was cut off: the owner says whether the video is on YouTube. Nothing is uploaded again until he does.
  const settleCutOff = async (action) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const done = await api.settleCutOffUpload(draftKey, { action, video: foundLink.trim() });
      setNote(done.note || '');
      if (done.youtube) setPublished(done.youtube);
      setFoundLink('');
      await loadInfo();
      onPublished?.();
      window.dispatchEvent(new Event(CHANGED));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const cancelSchedule = async () => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const done = await api.cancelYoutubeSchedule(draftKey);
      if (done.removed) { setNote(done.message); setPublished(null); } else setPublished(done);
      onPublished?.();
      window.dispatchEvent(new Event(CHANGED));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const suggest = async () => {
    setSuggesting(true);
    setError('');
    try {
      setTags(formatTags((await api.suggestYoutubeTags(draftKey)).tags));
    } catch (err) {
      setError(err.message);
    } finally {
      setSuggesting(false);
    }
  };

  return (
    <div data-cy="publish-youtube" className="p-4 rounded-xl border border-ink-800 bg-ink-950/60 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink-200 flex items-center gap-1.5">
          <Youtube className="w-4 h-4 text-red-500" aria-hidden="true" /> Publish to YouTube
        </span>
        {chosen?.connected && <span className="text-xs font-mono text-ink-400">{chosen.youtube_name || 'channel connected'}</span>}
      </div>

      {info?.cut_off && !published ? (
        <CutOffUpload
          cutOff={info.cut_off}
          foundLink={foundLink}
          busy={busy}
          onFoundLinkChange={setFoundLink}
          onSettle={settleCutOff}
          whenText={whenText}
        />
      ) : published && isScheduled(published) ? (
        <div className="space-y-2">
          <a href={published.url} target="_blank" rel="noreferrer" className="text-sm text-ember-400 hover:underline inline-flex items-center gap-1.5 min-h-control py-1">
            {new Date(published.publish_at).getTime() > Date.now() ? `Goes public ${exactText(published.publish_at)}` : `Scheduled time passed (${whenText(published.publish_at)}); waiting for YouTube`} <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          {published.channel_name && <p className="text-xs text-ink-400">On the channel {published.channel_name}.</p>}
          {published.publish_mode === 'uploader' ? (
            <p className="text-xs text-ink-400">Uploaded by the old uploader; YouTube makes it public at that time. To stop it, change it in YouTube Studio.</p>
          ) : (
            <div>
              <button type="button" onClick={cancelSchedule} disabled={busy} className="chip min-h-control-sm h-8 text-xs disabled:opacity-50">
                {busy ? 'Cancelling...' : 'Cancel schedule'}
              </button>
              <span className="ml-2 text-xs text-ink-400">The video stays {published.privacy} on YouTube.</span>
            </div>
          )}
        </div>
      ) : published ? (
        <a href={published.url} target="_blank" rel="noreferrer" className="text-sm text-ember-400 hover:underline inline-flex items-center gap-1.5 min-h-control py-1">
          {published.privacy === 'public' ? `Published${published.channel_name ? ` on ${published.channel_name}` : ''}` : `Uploaded (${published.privacy})${published.channel_name ? ` on ${published.channel_name}` : ''}`} <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      ) : (
        <>
        {product.review_warning && (
          <div className="mb-3 rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-xs text-amber-200" data-testid="publish-review-warning">
            <p className="font-semibold">This video was not fully reviewed</p>
            <p className="mt-1 text-amber-100">{product.review_warning}</p>
          </div>
        )}
        <PublishForm
          title={title}
          onTitleChange={setTitle}
          tags={tags}
          onTagsChange={setTags}
          suggesting={suggesting}
          onSuggest={suggest}
          info={info}
          error={error}
          onRetryInfo={loadInfo}
          channelId={channelId}
          onChannelChange={setChannelId}
          chosen={chosen}
          whenMode={whenMode}
          onWhenModeChange={setWhenMode}
          when={when}
          onWhenChange={setWhen}
          privacy={privacy}
          onPrivacyChange={setPrivacy}
          madeForKids={madeForKids}
          onMadeForKidsChange={(v) => { kidsTouched.current = true; setMadeForKids(v); }}
          aiDisclosure={product.ai_disclosure}
          busy={busy}
          canPublish={canPublish}
          publishAtIso={publishAtIso}
          onPublish={() => publish()}
          whenText={whenText}
          exactText={exactText}
        />
        </>
      )}

      {note && <p className="text-xs text-ink-300">{note}</p>}
      {error && <p role="alert" className="text-xs text-danger-300">{error}</p>}

      <Modal
        open={Boolean(overLimit)}
        onClose={() => setOverLimit(null)}
        size="sm"
        role="alertdialog"
        className="!border-amber-500/40 !bg-ink-950 !p-4"
        title={
          <span className="flex items-center gap-1.5 text-sm font-medium text-amber-300">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Daily limit reached
          </span>
        }
        footer={
          <>
            <button type="button" onClick={() => setOverLimit(null)} className="chip min-h-control-sm h-8 text-xs">Cancel</button>
            <Button variant="primary" size="sm" onClick={() => publish(true)}>
              Yes, {whenMode === 'now' ? 'publish' : 'schedule'} anyway
            </Button>
          </>
        }
      >
        {overLimit && (
          <div className="space-y-2">
            <p className="text-xs text-ink-200">{overLimit.message}</p>
            <p className="text-xs text-ink-300">
              This channel's limit is {overLimit.max} a day. Do you still want to {whenMode === 'now' ? 'publish' : 'schedule'} this video?
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
