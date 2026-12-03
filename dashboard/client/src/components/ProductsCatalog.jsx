import React, { useState, useEffect, useRef } from 'react';
import { RefreshCw, Package } from 'lucide-react';
import ProductModal from './ProductModal.jsx';
import ProductCard from './library/ProductCard.jsx';
import LibraryToolbar from './library/LibraryToolbar.jsx';
import * as api from '../services/api.js';
import PageHeader from '../ui/PageHeader.jsx';
import Panel from '../ui/Panel.jsx';
import Button from '../ui/Button.jsx';
import Badge from '../ui/Badge.jsx';
import Spinner from '../ui/Spinner.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import Banner from '../ui/Banner.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'saved', label: 'Saved' },
  { id: 'liked', label: 'Liked' },
];

const PAGE_SIZE = 24;

export default function ProductsCatalog() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadError, setLoadError] = useState('');
  const copyTimerRef = useRef(null);

  const loadProducts = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api.getProducts();
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      setLoadError(`Couldn't load the library: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, search]);

  const handleCopyTags = (e, product) => {
    e.stopPropagation();
    const tagsString = (product.tags || []).join(', ');
    navigator.clipboard.writeText(tagsString);
    setCopiedId(product.id);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDeleteProduct = async (e, product) => {
    e.stopPropagation();
    if (confirmDeleteId !== product.id) {
      setConfirmDeleteId(product.id);
      return;
    }

    setDeletingId(product.id);
    setDeleteError('');
    try {
      await api.deleteProduct(product.folder_name || product.id);
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      if (selectedProduct?.id === product.id) {
        setSelectedProduct(null);
      }
    } catch (err) {
      setDeleteError(`Couldn't delete "${product.title || product.id}": ${err.message}`);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  const toggleFlag = async (e, product, key) => {
    e.stopPropagation();
    setDeleteError('');
    try {
      const flags = await api.updateProduct(product.folder_name || product.id, { [key]: !product[key] });
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...flags } : p)));
    } catch (err) {
      setDeleteError(`Couldn't update "${product.title || product.id}": ${err.message}`);
    }
  };

  const handleProductDeleted = (deletedId) => {
    setProducts((prev) => prev.filter((p) => p.id !== deletedId));
    if (selectedProduct?.id === deletedId) {
      setSelectedProduct(null);
    }
  };

  const filtered = products.filter((p) => {
    if (filter !== 'all' && !p[filter]) return false;
    const q = search.toLowerCase();
    const titleMatch = (p.title || '').toLowerCase().includes(q);
    const tagMatch = (p.tags || []).some((t) => t.toLowerCase().includes(q));
    return titleMatch || tagMatch;
  });

  const displayed = filtered.slice(0, visibleCount);
  const activeFilterLabel = FILTERS.find((f) => f.id === filter)?.label.toLowerCase();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Everything you've made"
        title="Library"
        badge={
          <Badge tone="neutral">
            {loading && products.length === 0 ? 'Loading...' : filtered.length}
          </Badge>
        }
        actions={
          <Button
            variant="ghost"
            size="sm"
            icon={RefreshCw}
            loading={loading}
            onClick={loadProducts}
            title="Refresh library"
            aria-label="Refresh library"
            className="min-h-control h-9"
          >
            Refresh
          </Button>
        }
      />

      {loadError && products.length > 0 && (
        <Banner tone="error" action={<button type="button" onClick={loadProducts} className="chip min-h-control-sm h-8 text-xs">Retry</button>}>
          {loadError}
        </Banner>
      )}

      {deleteError && (
        <Banner tone="danger" action={<button type="button" onClick={() => setDeleteError('')} className="chip min-h-control-sm h-8 text-xs">Dismiss</button>}>
          {deleteError}
        </Banner>
      )}

      <LibraryToolbar
        filters={FILTERS}
        filter={filter}
        onFilterChange={setFilter}
        products={products}
        search={search}
        onSearchChange={setSearch}
      />

      {/* Grid of Draft Cards */}
      {loading && products.length === 0 ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-ink-400 font-mono py-1" role="status" aria-live="polite">
            <Spinner size="sm" />
            <span>Loading videos...</span>
          </div>
          <div aria-busy="true" aria-label="Loading library" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="aspect-square !rounded-2xl" />
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-3 w-2/5" />
              </div>
            ))}
          </div>
        </div>
      ) : loadError && products.length === 0 ? (
        <Panel className="p-12">
          <ErrorState
            title="Couldn't load the library"
            message={`${loadError} Check that the dashboard server is running, then retry.`}
            onRetry={loadProducts}
            retrying={loading}
          />
        </Panel>
      ) : filtered.length === 0 ? (
        <Panel className="p-12">
          <EmptyState
            icon={Package}
            title={search ? `Nothing matches "${search}"` : filter !== 'all' ? `No ${activeFilterLabel} yet` : 'No videos yet'}
            description={search ? 'Try a shorter search or clear the filter.' : filter !== 'all' ? `No videos marked as ${activeFilterLabel}.` : 'Videos you make on the New Video page land here.'}
            action={
              search ? (
                <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              ) : filter !== 'all' ? (
                <Button variant="secondary" size="sm" onClick={() => setFilter('all')}>
                  Show all
                </Button>
              ) : null
            }
          />
        </Panel>
      ) : (
        <div className="space-y-6">
          {loading && products.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-ink-400 font-mono py-1" role="status" aria-live="polite">
              <Spinner size="sm" />
              <span>Loading {products.length} items...</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {displayed.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isConfirmDelete={confirmDeleteId === product.id}
                isDeleting={deletingId === product.id}
                isCopied={copiedId === product.id}
                onSelect={setSelectedProduct}
                onDelete={handleDeleteProduct}
                onToggleFlag={toggleFlag}
                onCopyTags={handleCopyTags}
              />
            ))}
          </div>

          {/* Pagination / Show more controls */}
          {filtered.length > PAGE_SIZE && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6 border-t border-ink-800/40">
              <p className="text-xs text-ink-400 font-mono">
                Showing {Math.min(visibleCount, filtered.length)} of {filtered.length} items
              </p>
              <div className="flex items-center gap-2">
                {visibleCount < filtered.length ? (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-control text-xs px-4"
                      onClick={() => setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filtered.length))}
                    >
                      Show more
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="min-h-control text-xs px-3 text-ink-400 hover:text-ink-200"
                      onClick={() => setVisibleCount(filtered.length)}
                    >
                      Show all ({filtered.length})
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-control text-xs px-3 text-ink-400 hover:text-ink-200"
                    onClick={() => setVisibleCount(PAGE_SIZE)}
                  >
                    Show less
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onDelete={handleProductDeleted}
        />
      )}
    </div>
  );
}
