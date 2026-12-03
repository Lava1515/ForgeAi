// "New voice": describe a voice in words, or copy the owner's own voice from a recording. Both forms are kept by the page.
import React from 'react';
import { Plus, Mic } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Button from '../../ui/Button.jsx';
import Field from '../../ui/Field.jsx';
import Input from '../../ui/Input.jsx';
import Textarea from '../../ui/Textarea.jsx';
import Checkbox from '../../ui/Checkbox.jsx';
import Tabs, { TabPanel } from '../../ui/Tabs.jsx';

const MODES = [{ id: 'describe', label: 'Describe a voice' }, { id: 'own', label: 'My own voice' }];
const FIELD = 'text-sm'; // Input size="lg" is the `.input` look the builder always had

export default function NewVoicePanel({ mode, onMode, form, onForm, own, onOwn, limits, defaults, sending, onMakeDesigned, onMakeOwn }) {
  return (
    <Panel title="New voice">
      <Tabs label="Kind of voice" tabs={MODES} value={mode} onChange={onMode} idPrefix="vl-mode" className="mb-4" />

      <TabPanel idPrefix="vl-mode" id="describe" active={mode === 'describe'}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onMakeDesigned(form); }}>
          <Field label="Name (short: who is speaking)" id="vl-name">
            <Input size="lg" className={FIELD} value={form.name} maxLength={limits?.name || 80} placeholder="woman, forties, calm storyteller" onChange={(e) => onForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="The voice (age, accent, mood, pace, and what it must not sound like)" id="vl-desc" help="Describe an invented voice only. Never name a real person or ask for someone's voice.">
            <Textarea className="min-h-[110px]" rows={4} value={form.description} maxLength={limits?.description || 1200}
              placeholder="A natural, calm woman in her forties with a soft neutral American accent. She sounds like a good teacher telling a true story: warm, unhurried, clear. Never like an announcer, an advert or a movie trailer."
              onChange={(e) => onForm({ ...form, description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Field label="Sample sentence (the voice is built on it)" id="vl-ref">
              <Input size="lg" className={FIELD} value={form.referenceText} maxLength={limits?.referenceText || 300} placeholder={defaults.referenceText} onChange={(e) => onForm({ ...form, referenceText: e.target.value })} />
            </Field>
            <Field label="Test sentence (spoken in the new voice)" id="vl-test">
              <Input size="lg" className={FIELD} value={form.testText} maxLength={limits?.testText || 400} placeholder={defaults.testText} onChange={(e) => onForm({ ...form, testText: e.target.value })} />
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="primary" loading={sending} icon={Plus}>Make this voice</Button>
            <span className="text-xs text-ink-400">Takes about a minute and needs the graphics card. Empty sentences use the grey examples.</span>
          </div>
        </form>
      </TabPanel>

      <TabPanel idPrefix="vl-mode" id="own" active={mode === 'own'}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onMakeOwn(); }}>
          <Field label="Name" id="vo-name">
            <Input size="lg" className={FIELD} value={own.name} maxLength={80} placeholder="my voice" onChange={(e) => onOwn({ ...own, name: e.target.value })} />
          </Field>
          <Field label={`Recording of you speaking (${limits?.ownSeconds?.[0] ?? 3} to ${limits?.ownSeconds?.[1] ?? 40} seconds, quiet room, no music)`} id="vo-file">
            <input type="file" id="vo-file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" className="block w-full text-xs text-ink-300" onChange={(e) => onOwn({ ...own, file: e.target.files?.[0] || null })} />
          </Field>
          <Field label="The exact words you say in it (English)" id="vo-text">
            <Textarea className="min-h-[70px]" rows={3} value={own.referenceText} maxLength={300} onChange={(e) => onOwn({ ...own, referenceText: e.target.value })} />
          </Field>
          <Checkbox
            label="This is my own voice. (Never upload someone else's voice: a copy of a real person needs that person's written permission.)"
            checked={own.mine}
            onChange={(e) => onOwn({ ...own, mine: e.target.checked })}
          />
          <Button type="submit" variant="primary" loading={sending} disabled={!own.mine || !own.file} icon={Mic}>Copy my voice</Button>
        </form>
      </TabPanel>
    </Panel>
  );
}
