// The section switch of one sidebar entry (Library: Videos | Scheduled, Insights, Voices) and its panel.
// Only the active section is mounted. `panels` maps a section id to its content.
import React from 'react';
import Tabs, { TabPanel } from '../ui/Tabs.jsx';

export default function SectionHost({ label, sections, active, onSelect, panels, idPrefix }) {
  return (
    <div className="space-y-5">
      <Tabs label={label} tabs={sections} value={active} onChange={onSelect} idPrefix={idPrefix} />
      {Object.entries(panels).map(([id, node]) => (
        <TabPanel key={id} idPrefix={idPrefix} id={id} active={active === id} className="fade-page">{node}</TabPanel>
      ))}
    </div>
  );
}
