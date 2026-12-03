import React, { useState, useEffect } from 'react';
import { Tv, Key, Save } from 'lucide-react';
import * as api from '../services/api.js';
import Modal from '../ui/Modal.jsx';
import Tabs, { TabPanel } from '../ui/Tabs.jsx';
import Button from '../ui/Button.jsx';
import Banner from '../ui/Banner.jsx';
import ChannelIdentityFields from './channel/ChannelIdentityFields.jsx';
import ChannelScheduleFields from './channel/ChannelScheduleFields.jsx';
import ChannelShortDefaultsFields from './channel/ChannelShortDefaultsFields.jsx';
import ChannelGenreField from './channel/ChannelGenreField.jsx';
import ChannelYouTubeTab from './channel/ChannelYouTubeTab.jsx';
import ChannelDeleteButton from './channel/ChannelDeleteButton.jsx';
import { initChannelForm, buildChannelPayload } from './channel/channelForm.js';

const MODAL_TABS = [
  { id: 'general', label: 'Channel', icon: Tv },
  { id: 'keys', label: 'YouTube sign-in and keys', icon: Key },
];

export default function ChannelModal({
  channel = null,
  onClose,
  onSaved,
  onDeleted,
}) {
  const isEditing = Boolean(channel?.id);

  const [form, setForm] = useState(() => initChannelForm(channel));
  const [fsOptions, setFsOptions] = useState(null);
  const [activeTab, setActiveTab] = useState('general'); // 'general' | 'keys'
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const setField = (key) => (val) =>
    setForm((prev) => ({ ...prev, [key]: typeof val === 'function' ? val(prev[key]) : val }));

  useEffect(() => {
    let cancelled = false;
    api.getForgeShortOptions().then((opts) => { if (!cancelled) setFsOptions(opts); }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // If initial channel prop changes, sync state
  useEffect(() => {
    setForm(initChannelForm(channel));
    setError('');
    setSuccessMsg('');
    setConfirmDelete(false);
  }, [channel]);

  const effectiveGenre = form.genre === 'custom' ? (form.customGenre.trim() || 'general') : form.genre;

  const handleGetApiKey = (e) => {
    e?.preventDefault?.();
    // Opens Credentials page and YouTube Data API v3 library in new tabs without sending any network request
    window.open('https://console.cloud.google.com/apis/library/youtube.googleapis.com', '_blank', 'noopener,noreferrer');
    window.open('https://console.cloud.google.com/apis/credentials', '_blank', 'noopener,noreferrer');
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    if (!form.name.trim()) {
      setError('Channel name is required.');
      return;
    }
    if (!effectiveGenre) {
      setError('Channel genre is required.');
      return;
    }

    setIsSaving(true);
    setError('');

    const payload = buildChannelPayload(channel, form);

    try {
      const saved = isEditing
        ? await api.updateChannel(channel.id, payload)
        : await api.createChannel(payload);
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(`Save failed: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await api.deleteChannel(channel.id);
      onDeleted?.(channel.id);
      onClose?.();
    } catch (err) {
      setError(`Delete failed: ${err.message}`);
    }
  };

  const footer = (
    <>
      <div>
        {isEditing && (
          <ChannelDeleteButton confirmDelete={confirmDelete} onDelete={handleDelete} />
        )}
      </div>
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={handleSave}
          disabled={isSaving}
          loading={isSaving}
          icon={Save}
        >
          {isEditing ? 'Save' : 'Add channel'}
        </Button>
      </div>
    </>
  );

  return (
    <Modal
      layout="sheet"
      size="wide"
      icon={Tv}
      title={isEditing ? `Channel settings: ${channel.name}` : 'Add a channel'}
      description="Channel name, video types, publish slots and the YouTube sign-in."
      onClose={onClose}
      bodyClassName="p-0 flex flex-col !overflow-hidden"
      footer={footer}
    >
      <div className="shrink-0 px-6 bg-ink-950/40 border-b border-ink-800">
        <Tabs
          variant="underline"
          label="Channel settings sections"
          idPrefix="channel-modal"
          tabs={MODAL_TABS}
          value={activeTab}
          onChange={setActiveTab}
          className="border-b-0"
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
        {error && <Banner tone="danger">{error}</Banner>}
        {successMsg && <Banner tone="success">{successMsg}</Banner>}

        <TabPanel idPrefix="channel-modal" id="general" active={activeTab === 'general'} className="space-y-5">
          <ChannelIdentityFields
            growthProfilePrompts={form.growthProfilePrompts}
            onGrowthProfilePromptsChange={setField('growthProfilePrompts')}
            name={form.name}
            onNameChange={setField('name')}
            description={form.description}
            onDescriptionChange={setField('description')}
            niche={form.niche}
            onNicheChange={setField('niche')}
            language={form.language}
            onLanguageChange={setField('language')}
            avoid={form.avoid}
            onAvoidChange={setField('avoid')}
          />

          <ChannelShortDefaultsFields
            fsOptions={fsOptions}
            fsRoute={form.fsRoute}
            onFsRouteChange={setField('fsRoute')}
            fsLength={form.fsLength}
            onFsLengthChange={setField('fsLength')}
            fsVoice={form.fsVoice}
            onFsVoiceChange={setField('fsVoice')}
            fsCount={form.fsCount}
            onFsCountChange={setField('fsCount')}
            fsTime={form.fsTime}
            onFsTimeChange={setField('fsTime')}
            fsFollow={form.fsFollow}
            onFsFollowChange={setField('fsFollow')}
            fsQueries={form.fsQueries}
            onFsQueriesChange={setField('fsQueries')}
          />

          <ChannelScheduleFields
            videoTypes={form.videoTypes}
            onVideoTypesChange={setField('videoTypes')}
            maxDailyPosts={form.maxDailyPosts}
            onMaxDailyPostsChange={setField('maxDailyPosts')}
            slotsText={form.slotsText}
            onSlotsTextChange={setField('slotsText')}
            madeForKids={form.madeForKids}
            onMadeForKidsChange={setField('madeForKids')}
          />

          <ChannelGenreField
            genre={form.genre}
            onGenreChange={setField('genre')}
            customGenre={form.customGenre}
            onCustomGenreChange={setField('customGenre')}
          />
        </TabPanel>

        <TabPanel idPrefix="channel-modal" id="keys" active={activeTab === 'keys'}>
          <ChannelYouTubeTab
            channel={channel}
            youtubeChannelId={form.youtubeChannelId}
            onYoutubeChannelIdChange={setField('youtubeChannelId')}
            apiKey={form.apiKey}
            onApiKeyChange={setField('apiKey')}
            clientId={form.clientId}
            onClientIdChange={setField('clientId')}
            clientSecret={form.clientSecret}
            onClientSecretChange={setField('clientSecret')}
            onGetApiKey={handleGetApiKey}
          />
        </TabPanel>
      </div>
    </Modal>
  );
}
