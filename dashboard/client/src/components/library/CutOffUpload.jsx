import React from 'react';
import { AlertTriangle } from 'lucide-react';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';

// Prompt shown when a previous upload was cut off before completion so the owner confirms whether it reached YouTube.
export default function CutOffUpload({ cutOff, foundLink, busy, onFoundLinkChange, onSettle, whenText }) {
  return (
    <div data-cy="upload-cut-off" className="space-y-2 rounded-lg border border-amber-500/40 p-3">
      <p className="text-sm text-amber-300 flex items-center gap-1.5">
        <AlertTriangle className="w-4 h-4" aria-hidden="true" /> The upload was cut off
      </p>
      <p className="text-xs text-ink-200">
        An upload to {cutOff.channel_name || cutOff.channel_id} began {whenText(cutOff.started_at)} and did not finish, so the video may or may not be on YouTube.
        Look in YouTube Studio. Nothing is uploaded again until you choose{cutOff.publish_at ? `, and its slot ${whenText(cutOff.publish_at)} stays taken` : ''}.
      </p>
      <div className="space-y-1.5">
        <Field label="Video link or ID from YouTube Studio">
          <Input
            size="sm"
            type="text"
            value={foundLink}
            disabled={busy}
            onChange={(e) => onFoundLinkChange(e.target.value)}
            placeholder="https://www.youtube.com/shorts/..."
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSettle('found')}
            disabled={busy || !foundLink.trim()}
            className="chip min-h-control-sm h-8 text-xs disabled:opacity-50"
          >
            It is on YouTube
          </button>
          <button
            type="button"
            onClick={() => onSettle('retry')}
            disabled={busy}
            className="chip min-h-control-sm h-8 text-xs disabled:opacity-50"
          >
            It is not there, upload again
          </button>
        </div>
        <p className="text-xs text-ink-400">"It is on YouTube" is checked with YouTube: the video must exist on that channel.</p>
      </div>
    </div>
  );
}
