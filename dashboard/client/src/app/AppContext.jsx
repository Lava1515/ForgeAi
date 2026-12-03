// What the sidebar and the mobile menu need from the shell, in one place instead of a long list of props.
// App.jsx builds the value from the hooks (useHashRoute, useStatus, useChannels, useEventStream) and provides it.
//   const { activeTab, setActiveTab, channels, activeChannel, ... } = useApp();
// Fields:
//   activeTab, setActiveTab(id)            the open page (ids in nav.js)
//   status, isRunning, onControlAction(action, payload)   the status poll and the Pause / Start / Stop call
//   channels, activeChannel, onSwitchChannel(id), onOpenChannelModal(channelOrNull)
//   isLoggerOpen, onToggleLogger(), onOpenLogger(), logCount
//   onRefresh()                            reload the status and the channel list
import { createContext, useContext } from 'react';

const AppContext = createContext(null);

export const AppProvider = AppContext.Provider;

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside <AppProvider>');
  return value;
}
