// The red "Alert:" bar at the top of the page (a failed status poll, control action, channel load or switch).
import React from 'react';
import Banner from '../ui/Banner.jsx';
import Button from '../ui/Button.jsx';

export default function AlertBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <Banner
      tone="error"
      title="Alert:"
      action={
        <Button
          size="sm"
          onClick={onDismiss}
          aria-label="Dismiss alert"
          className="!bg-rose-500/20 hover:!bg-rose-500/30 !text-rose-200 !border-rose-500/30"
        >
          Dismiss
        </Button>
      }
    >
      {message}
    </Banner>
  );
}
