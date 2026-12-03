import React from 'react';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Textarea from '../../ui/Textarea.jsx';
import Checkbox from '../../ui/Checkbox.jsx';

export default function ChannelIdentityFields({
  growthProfilePrompts,
  onGrowthProfilePromptsChange,
  name,
  onNameChange,
  description,
  onDescriptionChange,
  niche,
  onNicheChange,
  language,
  onLanguageChange,
  avoid,
  onAvoidChange,
}) {
  return (
    <>
      <div className="rounded-xl border border-ink-800 bg-ink-950/50 p-3">
        <Checkbox
          checked={growthProfilePrompts}
          onChange={(e) => onGrowthProfilePromptsChange(e.target.checked)}
          label={<span className="block text-sm font-medium text-ink-100">Use growth profile prompts</span>}
          description="Tailor hooks, titles, descriptions, and tags to this channel. Off by default."
          className="gap-3"
        />
      </div>

      <Field label="Channel Name" required>
        <Input
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="e.g. Dark File Mysteries, ChronoChronicles, CodeForge"
        />
      </Field>

      <Field label="Channel Description / Focus">
        <Textarea
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          rows={2}
          resizable={false}
          placeholder="Brief summary of the target audience, tone, and subject matter..."
        />
      </Field>

      <Field label="Niche" help="What this channel is about. Videos pick their theme inside it.">
        <Input
          type="text"
          maxLength={200}
          value={niche}
          onChange={(e) => onNicheChange(e.target.value)}
          placeholder="e.g. geography oddities, borders and country comparisons shown on a map"
        />
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <span className="block text-xs font-medium text-ink-300 mb-1.5">Format</span>
          <div className="px-3.5 py-2.5 bg-ink-950 border border-ink-800 rounded-xl text-sm text-ink-100">Narrated</div>
        </div>

        <Field label="Language">
          <Input
            type="text"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            placeholder="en"
          />
        </Field>
      </div>

      <Field
        label="Avoid"
        help="Up to 10 short phrases (topics to stay away from), entered one per line."
      >
        <Textarea
          value={avoid}
          onChange={(e) => onAvoidChange(e.target.value)}
          rows={3}
          resizable={false}
          placeholder={"current wars\ndisputed borders"}
        />
      </Field>
    </>
  );
}
