import React from 'react';
import { RefreshCw } from 'lucide-react';
import PageHeader from '../ui/PageHeader.jsx';
import Button from '../ui/Button.jsx';
import Badge from '../ui/Badge.jsx';
import Banner from '../ui/Banner.jsx';
import { timeAgo } from '../utils/format.js';
import useGrowthData from './growth/useGrowthData.js';
import GrowthAbTests from './growth/GrowthAbTests.jsx';
import GrowthStrategy from './growth/GrowthStrategy.jsx';
import GrowthIdeas from './growth/GrowthIdeas.jsx';
import GrowthReport from './growth/GrowthReport.jsx';

export default function Growth({ activeChannel }) {
  const g = useGrowthData(activeChannel);

  const channelName = activeChannel?.name || 'ForgeAI (Primary)';
  const isTopicPickingOn = activeChannel?.growth_topic_picking === true;
  const boundAccount = activeChannel?.bound_account || activeChannel?.token;
  const boundAccountName = boundAccount?.channel;
  const boundAccountId = boundAccount?.channel_id;

  return (
    <section aria-label="Growth Diagnostics & Strategy" className="space-y-6">
      <PageHeader
        eyebrow="Channel Intelligence"
        title="Growth Diagnostics & Strategy"
        badge={
          <div className="flex items-center gap-2 flex-wrap">
            {g.report?.profile_name || g.report?.profile ? (
              <Badge tone="accent">
                Profile: {g.report.profile_name || g.report.profile}
              </Badge>
            ) : null}
            <Badge tone={isTopicPickingOn ? 'success' : 'neutral'}>
              AutoPilot Topic Picking: {isTopicPickingOn ? 'ON' : 'OFF'}
            </Badge>
            {boundAccountName ? (
              <Badge tone="success" title={`Bound YouTube Account ID: ${boundAccountId || '-'}`}>
                Signed in as {boundAccountName}
              </Badge>
            ) : (
              <Badge tone="warn">
                Bound Account: Not connected
              </Badge>
            )}
          </div>
        }
        subtitle={
          g.report?.generated_at
            ? `Report generated ${timeAgo(g.report.generated_at)} (${new Date(g.report.generated_at).toLocaleDateString()}) from cached channel scan telemetry.`
            : `Per-channel audience analysis, content pillar strategy, and AutoPilot topic picking for ${channelName}.`
        }
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={g.refreshing}
            onClick={() => g.handleRefreshReport(true)}
            icon={RefreshCw}
          >
            {g.refreshing ? 'Refreshing...' : 'Refresh Report'}
          </Button>
        }
      />

      {g.error && (
        <Banner tone="error" title="Growth Diagnostics Error" onDismiss={() => g.setError(null)}>
          {g.error}
        </Banner>
      )}

      {g.notice && (
        <Banner tone="success" title="Growth Update" onDismiss={() => g.setNotice(null)}>
          {g.notice}
        </Banner>
      )}

      <GrowthAbTests
        abData={g.abData}
        selectedAbChannel={g.selectedAbChannel}
        onSelectAbChannel={g.setSelectedAbChannel}
        onSaveAbChannel={g.handleSaveAbChannel}
        savingAbChannel={g.savingAbChannel}
        activeChannel={activeChannel}
        boundAccountName={boundAccountName}
        channelId={g.channelId}
        loading={g.loadingAb}
        error={g.abError}
        retrying={g.retryingAb}
        onRetry={g.handleRetryAb}
      />

      <GrowthStrategy
        strategy={g.strategy}
        editingStrategy={g.editingStrategy}
        onStartEdit={() => g.setEditingStrategy(true)}
        onCancelEdit={() => g.setEditingStrategy(false)}
        editPillar={g.editPillar}
        onChangePillar={g.setEditPillar}
        editCadence={g.editCadence}
        onChangeCadence={g.setEditCadence}
        editPositioning={g.editPositioning}
        onChangePositioning={g.setEditPositioning}
        onSaveStrategy={g.handleSaveStrategy}
        savingStrategy={g.savingStrategy}
        onGenerateStrategy={g.handleGenerateStrategy}
        generatingStrategy={g.generatingStrategy}
        loading={g.loadingStrategy}
        error={g.strategyError}
        retrying={g.retryingStrategy}
        onRetry={g.handleRetryStrategy}
      />

      <GrowthIdeas
        ideas={g.ideas}
        generatingIdeas={g.generatingIdeas}
        onGenerateIdeas={g.handleGenerateIdeas}
        loading={g.loadingIdeas}
        error={g.ideasError}
        retrying={g.retryingIdeas}
        onRetry={g.handleRetryIdeas}
      />

      <GrowthReport
        report={g.report}
        channelStats={g.channelStats}
        refreshing={g.refreshing}
        onRefreshReport={g.handleRefreshReport}
        loadingReport={g.loadingReport}
        reportError={g.reportError}
        retryingReport={g.retryingReport}
        onRetryReport={g.handleRetryReport}
        loadingChannelStats={g.loadingChannelStats}
        channelStatsError={g.channelStatsError}
        retryingChannelStats={g.retryingChannelStats}
        onRetryChannelStats={g.handleRetryChannelStats}
      />
    </section>
  );
}
