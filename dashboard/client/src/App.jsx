// The shell: wires the hooks to the sidebar, the page and the pop-ups. The work is in:
//   hooks/useHashRoute    which page is open (hash + sessionStorage)
//   hooks/useStatus       the 4 s status poll and the Pause / Start / Stop call
//   hooks/useChannels     channel list, active channel, switch
//   hooks/useEventStream  the live log and the run list
//   app/AppContext        what Sidebar and MobileNav read instead of a long prop list
import React, { useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import MobileNav from './components/MobileNav.jsx';
import GlobalLoggerDrawer from './components/GlobalLoggerDrawer.jsx';
import ChannelModal from './components/ChannelModal.jsx';
import AlertBanner from './app/AlertBanner.jsx';
import SigninNotice from './app/SigninNotice.jsx';
import HostView from './app/HostView.jsx';
import { AppProvider } from './app/AppContext.jsx';
import useHashRoute from './hooks/useHashRoute.js';
import useStatus from './hooks/useStatus.js';
import useChannels from './hooks/useChannels.js';
import useEventStream from './hooks/useEventStream.js';
import usePersisted from './usePersisted.js';

export default function App() {
  const { activeTab, setActiveTab } = useHashRoute();
  const [isLoggerOpen, setIsLoggerOpen] = usePersisted('app.loggerOpen', false, { storage: 'session', syncTabs: false });

  // The event stream and the status poll need each other: a run that ends refreshes the status, and a status
  // with active runs updates the run list. The ref joins them.
  const refreshStatusRef = useRef(null);
  const stream = useEventStream({ onRunEnd: () => refreshStatusRef.current?.() });
  const statusState = useStatus({ onActiveRuns: stream.applyActiveRuns });
  refreshStatusRef.current = statusState.fetchStatus;
  const channelState = useChannels();

  const [editingChannel, setEditingChannel] = useState(null);
  const [isChannelModalOpen, setIsChannelModalOpen] = useState(false);

  const openChannelModal = (chan = null) => {
    setEditingChannel(chan);
    setIsChannelModalOpen(true);
  };
  const closeChannelModal = () => {
    setIsChannelModalOpen(false);
    setEditingChannel(null);
  };
  const handleChannelSaved = async (saved) => {
    await channelState.fetchChannels();
    if (saved?.id) await channelState.switchChannel(saved.id);
  };
  const handleChannelDeleted = async () => {
    await channelState.fetchChannels();
    channelState.bumpSwitchCount();
  };
  const dismissAlert = () => {
    statusState.dismissError();
    channelState.clearError();
  };

  const app = {
    activeTab,
    setActiveTab,
    status: statusState.status,
    isRunning: stream.isRunning,
    onControlAction: statusState.sendControlAction,
    channels: channelState.channels,
    activeChannel: channelState.activeChannel,
    onSwitchChannel: channelState.switchChannel,
    onOpenChannelModal: openChannelModal,
    isLoggerOpen,
    onToggleLogger: () => setIsLoggerOpen(!isLoggerOpen),
    onOpenLogger: () => setIsLoggerOpen(true),
    logCount: stream.logs.length,
    onRefresh: () => { statusState.fetchStatus(); channelState.fetchChannels(); },
  };

  const activeError = statusState.actionError || statusState.error || channelState.error;

  return (
    <AppProvider value={app}>
      <div className="h-dvh min-w-0 bg-ink-950 text-ink-100 flex flex-col md:flex-row font-sans selection:bg-ember-500/20 selection:text-ember-300 overflow-hidden">
        <MobileNav />
        <div className="hidden md:flex min-h-0">
          <Sidebar />
        </div>

        {/* Main workspace (side by side with the resizable logger docked to the right) */}
        <div className="flex-1 min-h-0 min-w-0 flex relative overflow-hidden">
          <main className="flex-1 overflow-y-auto min-w-0 transition-all duration-300">
            <div className="max-w-6xl mx-auto min-w-0 px-3 py-4 sm:px-5 md:px-8 md:py-8 space-y-5 md:space-y-6">
              <AlertBanner message={activeError} onDismiss={dismissAlert} />
              <SigninNotice channels={channelState.channels} />
              <HostView
                activeTab={activeTab}
                onSection={setActiveTab}
                channelSwitchCount={channelState.switchCount}
                activeChannel={channelState.activeChannel}
              />
            </div>
          </main>

          <GlobalLoggerDrawer
            isOpen={isLoggerOpen}
            onClose={() => setIsLoggerOpen(false)}
            logs={stream.logs}
            onClearLogs={stream.clearLogs}
            isRunning={stream.isRunning}
            tasks={stream.tasks}
          />
        </div>

        {isChannelModalOpen && (
          <ChannelModal
            channel={editingChannel}
            onClose={closeChannelModal}
            onSaved={handleChannelSaved}
            onDeleted={handleChannelDeleted}
          />
        )}
      </div>
    </AppProvider>
  );
}
