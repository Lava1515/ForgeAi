import React, { useState } from 'react';
import { Play, Pause, OctagonAlert, ShieldAlert } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import Input from '../ui/Input.jsx';
import { StatusDot } from '../ui/Badge.jsx';

export default function PipelineControls({ status, isRunning, onControlAction }) {
  const [modal, setModal] = useState(null); // 'pause' | 'stop' | null
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const pipelineStatus = status?.status || 'running';
  const killSwitch = status?.kill_switch_engaged || status?.kill_switch_active;
  const tone = killSwitch ? 'error' : pipelineStatus === 'running' ? 'accent' : pipelineStatus === 'paused' ? 'warn' : 'error';

  const close = () => { setModal(null); setReason(''); };
  const run = async (action, payload) => {
    setBusy(true);
    try {
      await onControlAction(action, payload);
      close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div data-cy="status-pill" className="flex items-center justify-center lg:justify-start gap-2 px-1" title={`Video jobs ${killSwitch ? 'HALTED' : pipelineStatus}`}>
        <StatusDot tone={tone} pulse={isRunning} />
        <span className="hidden lg:inline font-mono text-caption uppercase tracking-wider text-ink-300">{killSwitch ? 'HALTED' : pipelineStatus}</span>
      </div>

      <div className="flex flex-col lg:flex-row gap-1.5">
        {pipelineStatus === 'running' ? (
          <Button size="sm" icon={Pause} aria-label="Pause" title="Pause video jobs" onClick={() => setModal('pause')} className="flex-1 !text-warning-300 !border-warning-500/25 hover:!bg-warning-500/10">
            <span className="hidden lg:inline">Pause</span>
          </Button>
        ) : (
          <Button size="sm" variant="primary" icon={Play} aria-label={pipelineStatus === 'paused' ? 'Resume' : 'Start'} disabled={busy} onClick={() => run('start')} className="flex-1">
            <span className="hidden lg:inline">{pipelineStatus === 'paused' ? 'Resume' : 'Start'}</span>
          </Button>
        )}
        <Button size="sm" variant="danger" icon={OctagonAlert} aria-label="Kill Switch" title="Kill switch: emergency stop for video jobs" disabled={killSwitch} onClick={() => setModal('stop')} className="flex-1">
          <span className="hidden lg:inline whitespace-nowrap">Stop</span>
        </Button>
      </div>

      <Modal
        open={modal === 'pause'}
        onClose={close}
        title={<><Pause className="w-5 h-5 text-warning-400" aria-hidden="true" />Pause Video Jobs</>}
        footer={<>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button loading={busy} onClick={() => run('pause', { reason: reason || 'Manual pause from dashboard' })} className="!bg-warning-500 !border-warning-500 hover:!bg-warning-400 !text-ink-950 font-semibold">
            {busy ? 'Pausing...' : 'Confirm Pause'}
          </Button>
        </>}
      >
        <p className="text-sm text-ink-300 mb-4">Enter an optional reason for audit logging. Any running video job will finish first, and no new job will start until resumed.</p>
        <Field label="Pause reason (optional)" hideLabel>
          <Input
            type="text"
            size="lg"
            placeholder="e.g. Inspecting draft quality..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            data-autofocus
          />
        </Field>
      </Modal>

      <Modal
        open={modal === 'stop'}
        onClose={close}
        tone="danger"
        title={<><ShieldAlert className="w-5 h-5 text-danger-500" aria-hidden="true" /><span className="text-danger-400">Emergency Kill Switch</span></>}
        footer={<>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => run('stop', { reason: reason || 'Emergency halt from dashboard' })} disabled={busy || !reason.trim()}>
            {busy ? 'Halting...' : 'Engage Kill Switch'}
          </Button>
        </>}
      >
        <p className="text-sm text-ink-300 mb-4">This immediately stops any running video job and blocks new ones. A reason is required for governance tracking.</p>
        <Field label="Emergency stop reason (required)" hideLabel>
          <Input
            type="text"
            size="lg"
            className="!border-danger-500/30 focus:!border-danger-500"
            placeholder="Reason for emergency stop (required)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            data-autofocus
          />
        </Field>
      </Modal>
    </div>
  );
}
