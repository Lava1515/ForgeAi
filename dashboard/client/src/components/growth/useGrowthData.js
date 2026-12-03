import { useEffect, useRef, useState } from 'react';
import * as api from '../../services/api.js';

export default function useGrowthData(activeChannel) {
  const [report, setReport] = useState(null);
  const [channelStats, setChannelStats] = useState(null);
  const [strategy, setStrategy] = useState(null);
  const [ideas, setIdeas] = useState([]);
  const [abData, setAbData] = useState(null);

  const [loadingAb, setLoadingAb] = useState(true);
  const [loadingStrategy, setLoadingStrategy] = useState(true);
  const [loadingIdeas, setLoadingIdeas] = useState(true);
  const [loadingChannelStats, setLoadingChannelStats] = useState(true);
  const [loadingReport, setLoadingReport] = useState(true);

  const [abError, setAbError] = useState(null);
  const [strategyError, setStrategyError] = useState(null);
  const [ideasError, setIdeasError] = useState(null);
  const [channelStatsError, setChannelStatsError] = useState(null);
  const [reportError, setReportError] = useState(null);

  const [retryingAb, setRetryingAb] = useState(false);
  const [retryingStrategy, setRetryingStrategy] = useState(false);
  const [retryingIdeas, setRetryingIdeas] = useState(false);
  const [retryingChannelStats, setRetryingChannelStats] = useState(false);
  const [retryingReport, setRetryingReport] = useState(false);

  const [refreshing, setRefreshing] = useState(false);
  const [generatingStrategy, setGeneratingStrategy] = useState(false);
  const [generatingIdeas, setGeneratingIdeas] = useState(false);
  const [savingStrategy, setSavingStrategy] = useState(false);
  const [editingStrategy, setEditingStrategy] = useState(false);

  const [editPillar, setEditPillar] = useState('');
  const [editCadence, setEditCadence] = useState('');
  const [editPositioning, setEditPositioning] = useState('');

  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [selectedAbChannel, setSelectedAbChannel] = useState('');
  const [savingAbChannel, setSavingAbChannel] = useState(false);

  const channelId = activeChannel?.id || 'default';
  const currentChannel = useRef(channelId);
  currentChannel.current = channelId;
  const loadVersion = useRef(0);

  const syncEditFields = (strat) => {
    if (!strat) return;
    setEditPillar(strat.content_pillar || '');
    setEditCadence(strat.upload_cadence || '');
    setEditPositioning(strat.positioning || '');
  };

  const loadData = async () => {
    const version = ++loadVersion.current;
    const isCurrent = () => currentChannel.current === channelId && loadVersion.current === version;
    try {
      setLoadingAb(true);
      setLoadingStrategy(true);
      setLoadingIdeas(true);
      setLoadingChannelStats(true);
      setLoadingReport(true);
      setRefreshing(false);
      setEditingStrategy(false);
      setChannelStats(null);
      setError(null);
      setAbError(null);
      setStrategyError(null);
      setIdeasError(null);
      setChannelStatsError(null);
      setReportError(null);

      const [reportRes, stratRes, ideasRes, abRes, channelRes] = await Promise.allSettled([
        api.getGrowthReport(channelId),
        api.getGrowthStrategy(channelId),
        api.getGrowthIdeas(channelId),
        api.getGrowthABChannel(channelId),
        api.getChannel(channelId),
      ]);
      if (!isCurrent()) return;

      const reportOk = reportRes.status === 'fulfilled';
      const stratOk = stratRes.status === 'fulfilled';
      const ideasOk = ideasRes.status === 'fulfilled';
      const abOk = abRes.status === 'fulfilled';
      const channelOk = channelRes.status === 'fulfilled';

      const reportData = reportOk ? reportRes.value : null;
      const stratData = stratOk ? stratRes.value : null;
      const ideasData = ideasOk ? ideasRes.value : null;
      const abChannelData = abOk ? abRes.value : null;
      const channelData = channelOk ? channelRes.value : null;

      if (!reportData && !stratData && !ideasData && !abChannelData && !channelData) {
        setError('Could not load growth data. Check that the dashboard server is running, then use Refresh Report.');
      }

      setReport(reportData);
      if (!reportOk) setReportError(reportRes.reason?.message || 'Failed to load growth report');

      setChannelStats(channelData);
      if (!channelOk) setChannelStatsError(channelRes.reason?.message || 'Failed to load channel scan data');

      const resolvedStrat = stratData?.strategy || reportData?.strategy || null;
      setStrategy(resolvedStrat);
      if (resolvedStrat) syncEditFields(resolvedStrat);
      else if (!stratOk) setStrategyError(stratRes.reason?.message || 'Failed to load content strategy');

      const resolvedIdeas = ideasData?.ideas || reportData?.ideas || [];
      setIdeas(Array.isArray(resolvedIdeas) ? resolvedIdeas : []);
      if (!ideasOk && !(Array.isArray(reportData?.ideas) && reportData.ideas.length > 0)) {
        setIdeasError(ideasRes.reason?.message || 'Failed to load topic ideas');
      }

      setAbData(abChannelData);
      if (!abOk) setAbError(abRes.reason?.message || 'Failed to load A/B target channels');
      setSelectedAbChannel(abChannelData?.growth_ab_channel || activeChannel?.growth_ab_channel || channelId);
    } catch (err) {
      if (!isCurrent()) return;
      setError(err.message || 'Failed to load growth intelligence');
    } finally {
      if (isCurrent()) {
        setLoadingAb(false);
        setLoadingStrategy(false);
        setLoadingIdeas(false);
        setLoadingChannelStats(false);
        setLoadingReport(false);
      }
    }
  };

  useEffect(() => {
    loadData();
    return () => { loadVersion.current += 1; };
  }, [channelId]);

  const runRetry = async (setRetrying, setSectionError, fallbackMsg, task) => {
    const version = loadVersion.current;
    const isCurrent = () => currentChannel.current === channelId && loadVersion.current === version;
    try {
      setRetrying(true);
      setSectionError(null);
      await task(isCurrent);
    } catch (err) {
      if (isCurrent()) setSectionError(err.message || fallbackMsg);
    } finally {
      if (isCurrent()) setRetrying(false);
    }
  };

  const handleRetryAb = () => runRetry(setRetryingAb, setAbError, 'Failed to load A/B target channels', async (isCurrent) => {
    const abChannelData = await api.getGrowthABChannel(channelId);
    if (!isCurrent()) return;
    setAbData(abChannelData);
    setSelectedAbChannel(abChannelData?.growth_ab_channel || activeChannel?.growth_ab_channel || channelId);
  });

  const handleRetryStrategy = () => runRetry(setRetryingStrategy, setStrategyError, 'Failed to load content strategy', async (isCurrent) => {
    const stratData = await api.getGrowthStrategy(channelId);
    if (!isCurrent()) return;
    const resolvedStrat = stratData?.strategy || report?.strategy || null;
    setStrategy(resolvedStrat);
    syncEditFields(resolvedStrat);
  });

  const handleRetryIdeas = () => runRetry(setRetryingIdeas, setIdeasError, 'Failed to load topic ideas', async (isCurrent) => {
    const ideasData = await api.getGrowthIdeas(channelId);
    if (!isCurrent()) return;
    const resolvedIdeas = ideasData?.ideas || report?.ideas || [];
    setIdeas(Array.isArray(resolvedIdeas) ? resolvedIdeas : []);
  });

  const handleRetryChannelStats = () => runRetry(setRetryingChannelStats, setChannelStatsError, 'Failed to load channel scan data', async (isCurrent) => {
    const channelData = await api.getChannel(channelId);
    if (isCurrent()) setChannelStats(channelData);
  });

  const handleRetryReport = () => runRetry(setRetryingReport, setReportError, 'Failed to load growth report', async (isCurrent) => {
    const reportData = await api.getGrowthReport(channelId);
    if (!isCurrent()) return;
    setReport(reportData);
    if (reportData?.strategy && !strategy) {
      setStrategy(reportData.strategy);
      syncEditFields(reportData.strategy);
      setStrategyError(null);
    }
    if (reportData?.ideas && ideas.length === 0) {
      setIdeas(Array.isArray(reportData.ideas) ? reportData.ideas : []);
      setIdeasError(null);
    }
  });

  const handleRefreshReport = async (force = true) => {
    const version = ++loadVersion.current;
    const isCurrent = () => currentChannel.current === channelId && loadVersion.current === version;
    try {
      setRefreshing(true);
      setError(null);
      setNotice(null);
      const data = await api.refreshGrowthReport({ channelId, force });
      if (!isCurrent()) return;
      setReport(data);
      setReportError(null);
      const freshChannelData = await api.getChannel(channelId).catch(() => null);
      if (!isCurrent()) return;
      setChannelStats(freshChannelData);
      if (freshChannelData) setChannelStatsError(null);
      if (data?.strategy) { setStrategy(data.strategy); syncEditFields(data.strategy); setStrategyError(null); }
      if (data?.ideas) { setIdeas(data.ideas); setIdeasError(null); }
      setNotice(data?.cached ? 'Returned recent report (< 1 hour old).' : 'Growth report refreshed successfully.');
    } catch (err) {
      if (isCurrent()) setError(err.message || 'Failed to refresh growth report');
    } finally {
      if (isCurrent()) setRefreshing(false);
    }
  };

  const handleSaveStrategy = async (e) => {
    e?.preventDefault?.();
    try {
      setSavingStrategy(true);
      setError(null);
      const res = await api.saveGrowthStrategy({
        channelId,
        content_pillar: editPillar,
        upload_cadence: editCadence,
        positioning: editPositioning,
      });
      setStrategy(res.strategy);
      setStrategyError(null);
      setEditingStrategy(false);
      setNotice('Channel content strategy updated and saved.');
    } catch (err) {
      setError(err.message || 'Failed to save strategy');
    } finally {
      setSavingStrategy(false);
    }
  };

  const handleGenerateStrategy = async () => {
    try {
      setGeneratingStrategy(true);
      setError(null);
      const res = await api.generateGrowthStrategy({ channelId, force: true });
      setStrategy(res.strategy);
      setStrategyError(null);
      syncEditFields(res.strategy);
      setNotice('AI Content Pillar & Cadence generated successfully.');
    } catch (err) {
      setError(err.message || 'Failed to generate strategy');
    } finally {
      setGeneratingStrategy(false);
    }
  };

  const handleGenerateIdeas = async () => {
    try {
      setGeneratingIdeas(true);
      setError(null);
      const res = await api.generateGrowthIdeas({ channelId, force: true });
      setIdeas(res.ideas || []);
      setIdeasError(null);
      setNotice('Pillar-aligned ideas generated and ranked.');
    } catch (err) {
      setError(err.message || 'Failed to generate ideas');
    } finally {
      setGeneratingIdeas(false);
    }
  };

  const handleSaveAbChannel = async () => {
    try {
      setSavingAbChannel(true);
      setError(null);
      await api.saveGrowthABChannel({ channelId, growth_ab_channel: selectedAbChannel });
      setNotice('Test channel saved.');
      const freshAb = await api.getGrowthABChannel(channelId).catch(() => null);
      if (freshAb) {
        setAbData(freshAb);
        setAbError(null);
        setSelectedAbChannel(freshAb.growth_ab_channel);
      }
    } catch (err) {
      setError(err.message || 'Failed to save A/B channel target');
    } finally {
      setSavingAbChannel(false);
    }
  };

  return {
    channelId, report, channelStats, strategy, ideas, abData,
    loadingAb, loadingStrategy, loadingIdeas, loadingChannelStats, loadingReport,
    abError, strategyError, ideasError, channelStatsError, reportError,
    retryingAb, retryingStrategy, retryingIdeas, retryingChannelStats, retryingReport,
    refreshing, generatingStrategy, generatingIdeas, savingStrategy, editingStrategy, setEditingStrategy,
    editPillar, setEditPillar, editCadence, setEditCadence, editPositioning, setEditPositioning,
    error, setError, notice, setNotice,
    selectedAbChannel, setSelectedAbChannel, savingAbChannel,
    handleRetryAb, handleRetryStrategy, handleRetryIdeas, handleRetryChannelStats, handleRetryReport,
    handleRefreshReport, handleSaveStrategy, handleGenerateStrategy, handleGenerateIdeas, handleSaveAbChannel,
  };
}
