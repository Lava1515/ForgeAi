import React from 'react';
import { Tv, Key, ExternalLink } from 'lucide-react';
import * as api from '../../services/api.js';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Button from '../../ui/Button.jsx';

export default function ChannelYouTubeTab({
  channel,
  youtubeChannelId,
  onYoutubeChannelIdChange,
  apiKey,
  onApiKeyChange,
  clientId,
  onClientIdChange,
  clientSecret,
  onClientSecretChange,
  onGetApiKey,
}) {
  const boundAccount = channel?.bound_account || channel?.token;
  const boundAccountName = boundAccount?.channel;

  return (
    <div className="space-y-5">
      <div className="p-3.5 bg-ink-950/60 border border-ink-800 rounded-xl text-xs text-ink-400 space-y-1">
        <p className="font-semibold text-ink-300 flex items-center gap-1.5">
          <Key className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" /> Stays on this PC
        </p>
        <p>
          What you enter here is saved on this PC only, in <code className="text-ink-200">data/channels.json</code>.
        </p>
      </div>

      {/* The channel's YouTube sign-in */}
      <div className="p-3.5 bg-ink-950/60 border border-ink-800 rounded-xl text-xs space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-ink-300 flex items-center gap-1.5">
            <Tv className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" /> YouTube sign-in
          </span>
          {boundAccountName ? (
            <span className="text-2xs font-medium text-success-400 bg-success-500/10 border border-success-500/20 px-2 py-0.5 rounded-full">
              Signed in
            </span>
          ) : (
            <span className="text-2xs font-medium text-warning-400 bg-warning-500/10 border border-warning-500/20 px-2 py-0.5 rounded-full">
              Not signed in
            </span>
          )}
        </div>
        {boundAccountName ? (
          <p className="text-ink-200">
            <span className="font-medium text-success-400">{boundAccountName}</span>
          </p>
        ) : (
          <p className="text-ink-400 text-caption">
            No YouTube account bound for this channel.
          </p>
        )}
        {channel?.id && (
          <a
            href={api.youtubeConnectUrlFor(channel.id)}
            className="chip inline-flex items-center gap-1.5 min-h-control-sm h-8 text-xs"
            title="Google asks which account to use; choose the one that owns this channel"
          >
            <Tv className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />{' '}
            {boundAccountName ? 'Reconnect YouTube for this channel' : 'Connect YouTube for this channel'}
          </a>
        )}
      </div>

      <Field label="YouTube Channel ID">
        <Input
          type="text"
          value={youtubeChannelId}
          onChange={(e) => onYoutubeChannelIdChange(e.target.value)}
          placeholder="e.g. UCrYSf42sxY0hEa2pWSZ140w"
        />
      </Field>

      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span aria-hidden="true" className="text-xs font-medium text-ink-300">
            YouTube Data API Key (Optional)
          </span>
          <Button
            variant="secondary"
            size="sm"
            icon={<ExternalLink className="w-3 h-3 text-ember-400" aria-hidden="true" />}
            onClick={onGetApiKey}
            title="Opens Google Cloud Console Credentials and YouTube Data API v3 library in new tabs (sends no request)"
            className="!h-6 !px-2.5 !text-caption !bg-ink-800 hover:!bg-ink-700 !border-ink-700/80"
          >
            Get an API key
          </Button>
        </div>
        <Field label="YouTube Data API Key (Optional)" hideLabel>
          <Input
            type="password"
            mono
            value={apiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
            placeholder={channel?.has_api_key ? '•••••••• (API key saved - enter new key to replace)' : 'AIzaSy...'}
          />
        </Field>
        <div className="mt-2 text-caption text-ink-400 space-y-0.5 border-l-2 border-ember-500/40 pl-2.5 bg-ink-950/40 py-1.5 rounded-r-lg">
          <p className="leading-tight">Step 1: Enable the YouTube Data API v3 in Google Cloud Console.</p>
          <p className="leading-tight">Step 2: Create Credentials &rarr; API key, and paste it here.</p>
        </div>
        <p className="text-caption text-ink-400 mt-1">
          Used for channel ranking, competitor analytics, and view tracking. Stays masked and never logged or exposed.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="OAuth Client ID (Optional Override)">
          <Input
            type="password"
            mono
            value={clientId}
            onChange={(e) => onClientIdChange(e.target.value)}
            placeholder="xxxxxxxx.apps.googleusercontent.com"
          />
        </Field>

        <Field label="OAuth Client Secret (Optional Override)">
          <Input
            type="password"
            mono
            value={clientSecret}
            onChange={(e) => onClientSecretChange(e.target.value)}
            placeholder="GOCSPX-..."
          />
        </Field>
      </div>
    </div>
  );
}
