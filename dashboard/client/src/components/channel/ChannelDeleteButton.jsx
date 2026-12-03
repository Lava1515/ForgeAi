import React from 'react';
import { Trash2 } from 'lucide-react';
import Button from '../../ui/Button.jsx';

export default function ChannelDeleteButton({ confirmDelete, onDelete }) {
  return (
    <Button variant="danger" size="sm" onClick={onDelete} icon={Trash2}>
      {confirmDelete ? 'Click Again to Confirm' : 'Delete Channel'}
    </Button>
  );
}
