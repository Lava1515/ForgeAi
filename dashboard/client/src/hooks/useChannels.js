// useChannels: the channel list, the active channel and the switch.
//   const { channels, activeChannel, switchCount, error, clearError, fetchChannels, switchChannel, bumpSwitchCount } = useChannels();
// - loads the list once on mount (call fetchChannels() to load it again);
// - switchChannel(id) asks the server (POST /api/channels/switch), then updates activeChannel and `switchCount`;
//   pages are given `switchCount` as a React key, so they reload when it changes;
// - the active channel id lives in ONE localStorage key (api.ACTIVE_CHANNEL_KEY); a switch made in another browser tab
//   arrives here as a `storage` event and changes activeChannel and switchCount too;
// - `error` is a visible message for a failed load or switch; it clears on the next good one or with clearError().
import { useCallback, useEffect, useRef, useState } from 'react';
import { channelListFrom } from '../components/channelList.js';
import * as api from '../services/api.js';

export default function useChannels() {
  const [channels, setChannels] = useState([]);
  const [activeChannel, setActiveChannel] = useState(null);
  const [switchCount, setSwitchCount] = useState(0);
  const [error, setError] = useState(null);
  const channelsRef = useRef(channels); // the latest list, also right after fetchChannels resolves
  const bumpSwitchCount = useCallback(() => setSwitchCount((n) => n + 1), []);

  const fetchChannels = useCallback(async () => {
    try {
      const data = await api.getChannels();
      const list = channelListFrom(data);
      if (list) {
        channelsRef.current = list;
        setChannels(list);
        const active = list.find((c) => c.id === data.active_channel_id) || list[0];
        setActiveChannel(active);
        if (active?.id) api.setActiveChannelId(active.id);
      }
      setError(null);
    } catch (err) {
      setError(`Could not load channels: ${err.message}`);
    }
  }, []);

  useEffect(() => { fetchChannels(); }, [fetchChannels]);

  const switchChannel = useCallback(async (channelId) => {
    try {
      await api.switchChannel(channelId);
      const found = channelsRef.current.find((c) => c.id === channelId);
      if (found) setActiveChannel(found);
      bumpSwitchCount();
      setError(null);
    } catch (err) {
      setError(`Could not switch channel: ${err.message}`);
    }
  }, [bumpSwitchCount]);

  // Another browser tab switched the channel.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== api.ACTIVE_CHANNEL_KEY || !e.newValue) return;
      if (e.newValue === api.getActiveChannelId()) return; // another tab wrote the channel this tab is already on: nothing to reload
      api.setActiveChannelId(e.newValue); // this tab's requests must use the new channel too
      setActiveChannel((prev) => (prev?.id === e.newValue ? prev : channelsRef.current.find((c) => c.id === e.newValue) || prev));
      bumpSwitchCount();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [bumpSwitchCount]);

  const clearError = useCallback(() => setError(null), []);

  return { channels, activeChannel, switchCount, error, clearError, fetchChannels, switchChannel, bumpSwitchCount };
}
