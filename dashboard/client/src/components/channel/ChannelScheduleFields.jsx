import React from 'react';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Select from '../../ui/Select.jsx';
import Checkbox from '../../ui/Checkbox.jsx';
import { CHANNEL_VIDEO_TYPES } from './channelForm.js';

export default function ChannelScheduleFields({
  videoTypes,
  onVideoTypesChange,
  maxDailyPosts,
  onMaxDailyPostsChange,
  slotsText,
  onSlotsTextChange,
  madeForKids,
  onMadeForKidsChange,
}) {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <fieldset className="sm:col-span-3">
          <legend className="block text-xs font-medium text-ink-300 mb-2">Video types for this channel</legend>
          <div className="flex flex-wrap gap-4">
            {CHANNEL_VIDEO_TYPES.map(({ id, label }) => (
              <Checkbox
                key={id}
                label={label}
                checked={videoTypes.includes(id)}
                onChange={(e) =>
                  onVideoTypesChange((current) =>
                    e.target.checked ? [...current, id] : current.filter((type) => type !== id)
                  )
                }
                className="items-center [&>input]:mt-0 [&>label]:text-sm [&>label]:text-ink-200"
              />
            ))}
          </div>
          <p className="text-caption text-ink-400 mt-1">A channel can handle more than one type.</p>
        </fieldset>

        <Field label="Max videos going public per day">
          <Input
            type="number"
            min={1}
            max={10}
            value={maxDailyPosts}
            onChange={(e) => onMaxDailyPostsChange(e.target.value)}
          />
        </Field>

        <Field
          id="channel-slots"
          label="Publish slots (your local time)"
          help={'"Next free slot" in the Publish box uses these. At least 4 hours apart, up to 6.'}
        >
          <Input
            type="text"
            mono
            value={slotsText}
            onChange={(e) => onSlotsTextChange(e.target.value)}
            placeholder="15:00, 21:00"
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Field label="Made for Kids">
          <Select
            value={madeForKids}
            onChange={(e) => onMadeForKidsChange(e.target.value)}
            options={[
              { value: '', label: 'Auto' },
              { value: 'true', label: 'Yes' },
              { value: 'false', label: 'No' },
            ]}
          />
        </Field>
      </div>
    </>
  );
}
