import React from 'react';
import PageHeader from '../../ui/PageHeader.jsx';
import MakeShort from './MakeShort.jsx';

export default function NewVideo() {
  return (
    <div className="space-y-6 max-w-4xl mx-auto" data-new-video>
      <PageHeader
        eyebrow="Make a short"
        title="New Video"
        subtitle="Start a short from one sentence. It is saved as a draft; nothing is published."
      />
      <MakeShort />
    </div>
  );
}
