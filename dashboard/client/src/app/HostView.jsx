// The page of the open sidebar entry. `channelSwitchCount` is a React key inside the pages that depend on the channel,
// so they load again after a switch.
import React from 'react';
import Library from '../components/Library.jsx';
import Insights from '../components/Insights.jsx';
import NewVideo from '../components/episode/NewVideo.jsx';
import Voices from '../components/Voices.jsx';
import VoiceLab from '../components/VoiceLab.jsx';
import SectionHost from './SectionHost.jsx';
import { navHostOf, navSectionsOf } from '../nav.js';

export default function HostView({ activeTab, onSection, channelSwitchCount, activeChannel }) {
  const host = navHostOf(activeTab);
  return (
    <>
      {host === 'products' && (
        <div data-host-root="products" className="fade-page">
          <Library section={activeTab} onSection={onSection} channelSwitchCount={channelSwitchCount} />
        </div>
      )}

      {host === 'channel' && (
        <div data-host-root="channel" className="fade-page">
          <Insights section={activeTab} onSection={onSection} channelSwitchCount={channelSwitchCount} activeChannel={activeChannel} />
        </div>
      )}

      {host === 'newvideo' && (
        <div data-host-root="newvideo" className="fade-page">
          <NewVideo />
        </div>
      )}

      {host === 'voices' && (
        <div data-host-root="voices" className="fade-page">
          <SectionHost
            label="Voices section"
            idPrefix="voices"
            sections={navSectionsOf('voices')}
            active={activeTab}
            onSelect={onSection}
            panels={{ voices: <VoiceLab />, speakers: <Voices /> }}
          />
        </div>
      )}
    </>
  );
}
