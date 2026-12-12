import React from 'react';
import { Tag, Copy, Check, Trash2, Heart, Bookmark } from 'lucide-react';
import Panel from '../../ui/Panel.jsx';
import Badge from '../../ui/Badge.jsx';
import IconButton from '../../ui/IconButton.jsx';

const FLAGS = [
  { key: 'liked', icon: Heart, on: 'text-rose-400', label: 'Like' },
  { key: 'saved', icon: Bookmark, on: 'text-amber-300', label: 'Save' },
];

// Single video draft card in the Library grid: preview video, quick delete, YouTube status badge, flags and tag copy.
export default function ProductCard({
  product,
  isConfirmDelete,
  isDeleting,
  isCopied,
  onSelect,
  onDelete,
  onToggleFlag,
  onCopyTags,
}) {
  const titleOrId = product.title || product.id;

  return (
    <Panel
      as="article"
      data-cy="product-card"
      onClick={() => onSelect(product)}
      className="group flex flex-col cursor-pointer relative overflow-hidden transition-all duration-200 hover:border-ink-600 hover:shadow-lg"
    >
      {/* Media Container */}
      <div className="relative aspect-square w-full bg-ink-950 flex items-center justify-center p-4 border-b border-ink-800/80 overflow-hidden">
        <video
          src={product.video_url ? `${product.video_url}#t=2` : undefined}
          muted
          loop
          playsInline
          preload="metadata"
          onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
          onMouseLeave={(e) => e.currentTarget.pause()}
          className="h-full aspect-[9/16] object-cover rounded-lg"
        />

        {/* Top-left Quick Delete icon badge */}
        <div className="absolute top-2.5 left-2.5 z-raised">
          <IconButton
            icon={Trash2}
            variant={isConfirmDelete ? 'danger' : 'ghost'}
            size="md"
            loading={isDeleting}
            onClick={(e) => onDelete(e, product)}
            aria-label={isConfirmDelete ? `Confirm delete "${titleOrId}"` : `Delete "${titleOrId}"`}
            title={isConfirmDelete ? `Click again to confirm deletion of "${titleOrId}"` : `Delete "${titleOrId}" from disk & local storage`}
            className={`min-w-control min-h-control !rounded-xl backdrop-blur-md transition ${
              isConfirmDelete
                ? '!bg-rose-950 !text-rose-300 border border-rose-700 animate-pulse'
                : 'bg-ink-950/80 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 hover:!opacity-100 focus:opacity-100 focus-visible:opacity-100 hover:!bg-rose-950/90 text-ink-400 hover:!text-rose-400 border border-ink-800 hover:border-rose-800/80'
            }`}
          />
        </div>

        {product.youtube && !product.youtube.removed_at && (
          <div className="absolute bottom-2.5 left-2.5">
            <Badge tone={product.youtube.privacy === 'public' ? 'success' : 'accent'} className="!bg-ink-950/90 !backdrop-blur-sm">
              {product.youtube.privacy === 'public' ? 'On YouTube' : product.youtube.publish_at ? 'Scheduled' : 'Uploaded'}
            </Badge>
          </div>
        )}
      </div>

      {/* Card Details */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div>
          <h3 data-cy="product-title" className="text-sm font-medium text-ink-100 group-hover:text-ember-300 transition line-clamp-2 leading-snug">
            {product.title}
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap mt-1">
            <p className="text-xs text-ink-400">
              {new Date(product.created_at).toLocaleDateString([], { dateStyle: 'medium' })}
            </p>
            {product.visual_check?.approved === false && <Badge tone="error">Visual check failed</Badge>}
            {product.review_warning && <Badge tone="error">Not reviewed</Badge>}
          </div>
        </div>

        {product.visual_check?.approved === false && (
          <div className="rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-xs text-amber-200" data-testid="visual-check-warning">
            <p className="font-semibold">Visual check not approved</p>
            <ul className="mt-1 list-disc pl-4 text-amber-100">
              {(product.visual_check.findings || []).map((finding, index) => (
                <li key={index}>{finding.severity}: {finding.issue}{finding.fix ? ` — ${finding.fix}` : ''}</li>
              ))}
            </ul>
          </div>
        )}

        {product.review_warning && (
          <div className="rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-xs text-amber-200" data-testid="review-warning">
            <p className="font-semibold">Review skipped</p>
            <p className="mt-1 text-amber-100">{product.review_warning}</p>
          </div>
        )}

        {/* Tags Preview & Actions */}
        <div className="flex flex-wrap items-center gap-y-1 pt-2 border-t border-ink-800/50">
          <span className="shrink-0 text-xs font-mono text-ink-400 flex items-center gap-1.5 whitespace-nowrap">
            <Tag className="w-3.5 h-3.5 text-ember-400" aria-hidden="true" />
            {product.tags?.length || 0} tags
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {FLAGS.map(({ key, icon: Icon, on, label }) => {
              const isSet = Boolean(product[key]);
              const accessibleLabel = `${isSet ? 'Remove' : 'Add'} ${label.toLowerCase()} for "${titleOrId}"`;
              return (
                <IconButton
                  key={key}
                  size="sm"
                  variant="ghost"
                  icon={<Icon className="w-4 h-4 shrink-0" fill={isSet ? 'currentColor' : 'none'} aria-hidden="true" />}
                  onClick={(e) => onToggleFlag(e, product, key)}
                  aria-pressed={isSet}
                  aria-label={accessibleLabel}
                  title={accessibleLabel}
                  className={`min-w-control-sm min-h-control-sm ${isSet ? on : 'text-ink-400 hover:text-ink-100'}`}
                />
              );
            })}
            <IconButton
              size="sm"
              variant="ghost"
              icon={isCopied ? <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" /> : Copy}
              onClick={(e) => onCopyTags(e, product)}
              title={`Copy tags for "${titleOrId}"`}
              aria-label={`Copy tags for "${titleOrId}"`}
              className="min-w-control-sm min-h-control-sm text-ink-400 hover:text-ink-50"
            />
          </div>
        </div>
      </div>
    </Panel>
  );
}
