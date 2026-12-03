import React, { useId } from 'react';
import { Youtube, Sparkles } from 'lucide-react';
import * as api from '../../services/api.js';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Textarea from '../../ui/Textarea.jsx';
import Select from '../../ui/Select.jsx';
import Checkbox from '../../ui/Checkbox.jsx';
import Button from '../../ui/Button.jsx';
import Spinner from '../../ui/Spinner.jsx';

const WHEN = [
  { id: 'slot', label: 'Next free slot' },
  { id: 'time', label: 'Pick a time' },
  { id: 'now', label: 'Now' },
];

const PRIVACY = [
  { id: 'public', label: 'Public' },
  { id: 'unlisted', label: 'Unlisted' },
  { id: 'private', label: 'Private' },
];

const channelLabel = (c) => `${c.name} - ${c.connected ? (c.mismatch ? 'wrong account signed in' : `signed in as ${c.youtube_name || 'YouTube'}`) : 'not signed in'}`;

// Form for publishing or scheduling a draft to YouTube.
export default function PublishForm({
  title,
  onTitleChange,
  tags,
  onTagsChange,
  suggesting,
  onSuggest,
  info,
  error,
  onRetryInfo,
  channelId,
  onChannelChange,
  chosen,
  whenMode,
  onWhenModeChange,
  when,
  onWhenChange,
  privacy,
  onPrivacyChange,
  madeForKids,
  onMadeForKidsChange,
  aiDisclosure,
  busy,
  canPublish,
  publishAtIso,
  onPublish,
  whenText,
  exactText,
}) {
  const tagsId = useId();
  const whenId = useId();

  return (
    <div className="space-y-3">
      <Field label="Title" help="Up to 100 characters. It must describe the video; a date or digits alone is refused.">
        <Input
          size="sm"
          type="text"
          maxLength={100}
          value={title}
          disabled={busy}
          onChange={(e) => onTitleChange(e.target.value)}
        />
      </Field>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={tagsId} className="text-xs font-medium text-ink-300">Tags</label>
          <Button
            variant="ghost"
            size="sm"
            icon={Sparkles}
            loading={suggesting}
            disabled={busy}
            onClick={onSuggest}
            aria-label="Suggest tags"
            className="min-h-control-sm !border !border-ember-500/30 !text-ember-400 hover:!text-ember-300 hover:!bg-ember-500/10"
          >
            {suggesting ? 'Suggesting...' : 'Suggest tags'}
          </Button>
        </div>
        <Field id={tagsId} help="Sent as tags; the first 5 also become the hashtags in the description. Max 15.">
          <Textarea
            size="sm"
            mono
            rows={2}
            value={tags}
            disabled={busy}
            onChange={(e) => onTagsChange(e.target.value)}
          />
        </Field>
      </div>

      <div data-cy="publish-direct" className="space-y-3 rounded-lg border border-ink-800 p-3">
        {!info && !error ? (
          <p className="text-xs text-ink-400 flex items-center gap-2 py-1" role="status">
            <Spinner size="sm" /> Checking the channels...
          </p>
        ) : !info ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-400">Couldn't read the channels. Reopen this page to try again.</p>
            <button type="button" onClick={onRetryInfo} className="chip min-h-control-sm h-8 text-xs">Retry</button>
          </div>
        ) : !info.configured ? (
          <p className="text-xs text-ink-400">Add YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET to .env and restart the dashboard.</p>
        ) : (
          <>
            <div className="space-y-1.5">
              <Field label="Publish to">
                <Select
                  size="sm"
                  value={channelId}
                  disabled={busy}
                  onChange={(e) => onChannelChange(e.target.value)}
                  options={info.channels.map((c) => ({ value: c.id, label: channelLabel(c) }))}
                />
              </Field>
              {chosen && !chosen.connected && (
                <p className="text-xs text-ink-300">
                  This channel is not signed in.{' '}
                  <a href={api.youtubeConnectUrlFor(chosen.id)} className="underline text-ember-400">Connect YouTube for {chosen.name}</a>
                  . Google asks which account to use; choose the one that owns the YouTube channel {chosen.name}.
                </p>
              )}
              {chosen?.mismatch && (
                <p className="text-xs text-danger-300">
                  The sign-in saved for {chosen.name} is a different YouTube channel{chosen.youtube_name ? ` (${chosen.youtube_name})` : ''}, not the one set for {chosen.name}. Nothing can be sent until you{' '}
                  <a href={api.youtubeConnectUrlFor(chosen.id)} className="underline">connect it again</a> with the right account.
                </p>
              )}
              <p className="text-xs text-ink-400">The video goes to this one channel only, with this channel's own sign-in.</p>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-ink-300">When</span>
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="When to publish">
                {WHEN.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="radio"
                    aria-checked={whenMode === w.id}
                    disabled={busy}
                    onClick={() => onWhenModeChange(w.id)}
                    className={`chip min-h-control-sm h-8 text-xs ${whenMode === w.id ? 'chip-active' : ''}`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              {whenMode === 'slot' && (
                <p data-cy="slot-line" className="text-xs text-ink-200">
                  {!chosen?.connected ? 'Sign in this channel to see its next free slot.'
                    : chosen.next_slot ? <>Goes public <strong>{exactText(chosen.next_slot)}</strong> (slots {chosen.slots.join(', ')}; at most {chosen.daily_limit} a day, 4 hours apart).</>
                    : 'No free slot in the next 58 days for this channel.'}
                </p>
              )}
              {whenMode === 'time' && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id={whenId}
                      size="sm"
                      type="datetime-local"
                      aria-label="Publish at"
                      value={when}
                      disabled={busy}
                      onChange={(e) => onWhenChange(e.target.value)}
                      className="!w-auto max-w-full"
                    />
                    {when && (
                      <button type="button" onClick={() => onWhenChange('')} disabled={busy} className="chip min-h-control-sm h-8 text-xs">
                        Clear
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-ink-400">
                    {when ? <>Goes public <strong>{exactText(new Date(when).toISOString())}</strong>.</> : 'Any time in the next 60 days. It is uploaded private and YouTube makes it public then.'}
                  </p>
                </div>
              )}
              {whenMode === 'now' && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Visibility">
                    {PRIVACY.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        role="radio"
                        aria-checked={privacy === p.id}
                        disabled={busy}
                        onClick={() => onPrivacyChange(p.id)}
                        className={`chip min-h-control-sm h-8 text-xs ${privacy === p.id ? 'chip-active' : ''}`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-ink-400">
                    {privacy === 'public' ? 'Goes public as soon as the upload finishes.' : `Uploaded ${privacy}; nothing goes public.`}
                  </p>
                </div>
              )}
            </div>

            <Checkbox
              label="Made for kids (required by YouTube; answer honestly)"
              checked={madeForKids}
              disabled={busy}
              onChange={(e) => onMadeForKidsChange(e.target.checked)}
              className="items-center gap-3 p-2.5 rounded-lg border border-transparent hover:border-ink-800 hover:bg-ink-900/60 transition-colors [&_input]:mt-0 [&_input]:w-6 [&_input]:h-6 [&_label]:text-ink-200 [&_label]:leading-tight"
            />

            {aiDisclosure && (
              <p className="text-xs text-ink-400">
                This draft is marked "altered or synthetic content" on YouTube (the default for computer-made drafts). YouTube asks for that mark when realistic content is AI-generated or meaningfully AI-altered; check the setting in YouTube Studio if unsure.
              </p>
            )}

            <Button
              variant="primary"
              size="md"
              icon={Youtube}
              loading={busy}
              disabled={!canPublish}
              onClick={onPublish}
              className="px-4 text-sm font-medium"
            >
              {busy ? 'Uploading...' : whenMode === 'now' ? 'Publish now' : publishAtIso ? `Schedule for ${whenText(publishAtIso)}` : 'Schedule'}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
