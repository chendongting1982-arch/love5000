import { useState, useEffect } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Play, Square, ShieldCheck, Ban, Gauge, ArrowDown, ArrowUp, Network, Eye, Layers, ChevronLeft, ChevronRight, Download, Upload, Globe, Calendar, Monitor, Workflow, ListTree, Code2, Map } from 'lucide-react';
import { CanvasView } from './components/CanvasView';
import { ElementsTree } from './components/ElementsTree';
import { NetworkPanel } from './components/NetworkPanel';
import { WorkflowBuilder } from './components/WorkflowBuilder';
import { CodeRunner } from './components/CodeRunner';
import { SelectorInspector } from './components/SelectorInspector';
import { RoadmapPanel } from './components/RoadmapPanel';
import { SchedulerConsole } from './components/SchedulerConsole';
import type { DOMNode, NetworkLog, WorkflowStep } from './types';

function App() {
  const [url, setUrl] = useState('https://news.ycombinator.com');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [domTree, setDomTree] = useState<DOMNode | null>(null);
  const [networkLogs, setNetworkLogs] = useState<NetworkLog[]>([]);
  const [history, setHistory] = useState<WorkflowStep[]>([]);
  const [code, setCode] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState<DOMNode | null>(null);
  const [scrapedData, setScrapedData] = useState<any[]>([]);
  
  // Custom selector tester state
  const [customSelector, setCustomSelector] = useState('');
  const [customSelectorMatches, setCustomSelectorMatches] = useState<any[]>([]);
  
  // Stealth & Anti-bot Settings
  const [solveCloudflare, setSolveCloudflare] = useState(true);
  const [blockAds, setBlockAds] = useState(true);
  const [disableResources, setDisableResources] = useState(false);
  
  // Tabs management
  const [topTab, setTopTab] = useState<'elements' | 'network' | 'roadmap' | 'scheduler'>('elements');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  // 小屏 / 低高度窗口的分区切换，保持各面板挂载以保留会话、草稿与结果状态
  type MobilePanel = 'canvas' | 'recipe' | 'inspect' | 'code';
  const mobilePanels: { id: MobilePanel; label: string; icon: typeof Monitor }[] = [
    { id: 'canvas', label: '画布', icon: Monitor },
    { id: 'recipe', label: '配方', icon: Workflow },
    { id: 'inspect', label: '检查', icon: ListTree },
    { id: 'code', label: '代码', icon: Code2 },
  ];
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('canvas');
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1199px), (max-height: 640px)');
    const sync = () => setIsCompact(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  const effectiveLeftCollapsed = !isCompact && leftCollapsed;
  const effectiveRightCollapsed = !isCompact && rightCollapsed;

  const handleMobileTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % mobilePanels.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + mobilePanels.length) % mobilePanels.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = mobilePanels.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const target = mobilePanels[next];
    setMobilePanel(target.id);
    requestAnimationFrame(() => document.getElementById(`mobile-tab-${target.id}`)?.focus());
  };

  const handleTopTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const order: Array<typeof topTab> = ['elements', 'network', 'roadmap', 'scheduler'];
    const current = order.indexOf(topTab);
    let next = -1;
    if (event.key === 'ArrowRight') next = (current + 1) % order.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + order.length) % order.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = order.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const target = order[next];
    setTopTab(target);
    requestAnimationFrame(() => document.getElementById(`top-tab-${target}`)?.focus());
  };

  const handleStateUpdate = (newState: any) => {
    if (newState.screenshot) setScreenshot(newState.screenshot);
    if (newState.dom_tree) setDomTree(newState.dom_tree);
    if (newState.network_logs) setNetworkLogs(newState.network_logs);
    if (newState.history) setHistory(newState.history);
    if (newState.scraped_data) setScrapedData(newState.scraped_data);
  };

  const handleQuerySelector = async (selector: string) => {
    setCustomSelector(selector);
    if (!sessionId) return;
    if (!selector.trim()) {
      setCustomSelectorMatches([]);
      return;
    }
    try {
      const response = await fetch('/api/session/query-selector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          selector: selector
        })
      });
      if (response.ok) {
        const data = await response.json();
        setCustomSelectorMatches(data.matches || []);
      } else {
        setCustomSelectorMatches([]);
      }
    } catch (e) {
      console.error('Failed to query selector', e);
      setCustomSelectorMatches([]);
    }
  };

  const handleResetLocalState = () => {
    setSessionId(null);
    setScreenshot(null);
    setDomTree(null);
    setNetworkLogs([]);
    setHistory([]);
    setScrapedData([]);
    setCode('');
    setSelectedNode(null);
    setCustomSelector('');
    setCustomSelectorMatches([]);
  };

  // Launch browser session
  const handleLaunchSession = async () => {
    if (!url) return;
    setIsLoading(true);
    setSelectedNode(null);
    try {
      const response = await fetch('/api/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          url,
          solve_cloudflare: solveCloudflare,
          block_ads: blockAds,
          disable_resources: disableResources
        })
      });
      if (!response.ok) {
        throw new Error('启动抓取会话失败');
      }
      const data = await response.json();
      setSessionId(data.session_id);
      setScreenshot(data.screenshot);
      setDomTree(data.dom_tree);
      setNetworkLogs(data.network_logs);
      setHistory(data.history);
      if (data.scraped_data) setScrapedData(data.scraped_data);
      
      // Load generated code
      await updateGeneratedCode(data.session_id);
    } catch (e) {
      alert(e instanceof Error ? e.message : '启动会话时发生未知错误');
    } finally {
      setIsLoading(false);
    }
  };

  // Close browser session
  const handleStopSession = async () => {
    if (!sessionId) return;
    setIsLoading(true);
    try {
      await fetch('/api/session/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId })
      });
    } catch (e) {
      console.error('Error closing session', e);
    } finally {
      handleResetLocalState();
      setIsLoading(false);
    }
  };

  // Execute interactive actions (Click, Fill, Scroll)
  const handleExecuteAction = async (actionType: string, selector: string, value?: string) => {
    if (!sessionId) return;
    setIsLoading(true);
    try {
      const response = await fetch('/api/session/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          action_type: actionType,
          selector,
          value
        })
      });
      if (!response.ok) {
        let errMsg = `执行操作失败：${actionType}`;
        try {
          const errData = await response.json();
          if (errData && errData.detail) {
            errMsg = `${errMsg} (${errData.detail})`;
          }
        } catch (_) {}
        throw new Error(errMsg);
      }
      const data = await response.json();
      setScreenshot(data.screenshot);
      setDomTree(data.dom_tree);
      setNetworkLogs(data.network_logs);
      setHistory(data.history);
      if (data.scraped_data) setScrapedData(data.scraped_data);

      // Automatically sync code
      await updateGeneratedCode(sessionId);
    } catch (e) {
      alert(e instanceof Error ? e.message : '执行浏览器操作出错');
      if (e instanceof Error && e.message.includes('Session not found')) {
        handleResetLocalState();
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Add extraction step visually
  const handleAddExtraction = async (actionType: 'extract' | 'extract_list', selector: string, name: string, attribute: string) => {
    if (!sessionId) return;
    setIsLoading(true);
    try {
      const response = await fetch('/api/session/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          action_type: actionType,
          selector,
          extract_name: name,
          extract_attribute: attribute
        })
      });
      if (!response.ok) {
        let errMsg = '记录提取步骤失败';
        try {
          const errData = await response.json();
          if (errData && errData.detail) {
            errMsg = `${errMsg} (${errData.detail})`;
          }
        } catch (_) {}
        throw new Error(errMsg);
      }
      const data = await response.json();
      setHistory(data.history);
      if (data.scraped_data) setScrapedData(data.scraped_data);
      if (data.screenshot) setScreenshot(data.screenshot);

      // Automatically sync code
      await updateGeneratedCode(sessionId);
    } catch (e) {
      alert(e instanceof Error ? e.message : '添加提取步骤出错');
      if (e instanceof Error && e.message.includes('Session not found')) {
        handleResetLocalState();
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Delete step and rollback/replay session state
  const handleDeleteStep = async (idx: number) => {
    const newHistory = history.filter((_, i) => i !== idx);
    if (!sessionId) {
      setHistory(newHistory);
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/session/update-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          history: newHistory
        })
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || '更新配方历史失败');
      }
      const data = await response.json();
      handleStateUpdate(data);
      await updateGeneratedCode(sessionId);
    } catch (e) {
      alert(e instanceof Error ? e.message : '删除步骤出错');
      if (e instanceof Error && e.message.includes('Session not found')) {
        handleResetLocalState();
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Reorder steps and rollback/replay session state
  const handleReorderSteps = async (draggedIdx: number, targetIdx: number) => {
    if (draggedIdx === targetIdx) return;
    const newHistory = [...history];
    const [draggedItem] = newHistory.splice(draggedIdx, 1);
    newHistory.splice(targetIdx, 0, draggedItem);
    
    if (!sessionId) {
      setHistory(newHistory);
      return;
    }
    setIsLoading(true);
    try {
      const response = await fetch('/api/session/update-history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          history: newHistory
        })
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || '更新配方历史失败');
      }
      const data = await response.json();
      handleStateUpdate(data);
      await updateGeneratedCode(sessionId);
    } catch (e) {
      alert(e instanceof Error ? e.message : '调整步骤顺序出错');
      if (e instanceof Error && e.message.includes('Session not found')) {
        handleResetLocalState();
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Export current recipe timeline as local JSON file
  const handleExportRecipe = () => {
    if (history.length === 0) {
      alert('暂无可导出的配方步骤！');
      return;
    }
    const recipeData = {
      url,
      solve_cloudflare: solveCloudflare,
      block_ads: blockAds,
      disable_resources: disableResources,
      history
    };
    const blob = new Blob([JSON.stringify(recipeData, null, 2)], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = `scrapling_recipe_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(href);
  };

  // Import recipe timeline from JSON file, start browser, and replay
  const handleImportRecipe = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        if (!data.url || !Array.isArray(data.history)) {
          alert('配方格式无效，必须包含起始 URL 和步骤历史。');
          return;
        }

        // Apply settings states
        setUrl(data.url);
        if (data.solve_cloudflare !== undefined) setSolveCloudflare(data.solve_cloudflare);
        if (data.block_ads !== undefined) setBlockAds(data.block_ads);
        if (data.disable_resources !== undefined) setDisableResources(data.disable_resources);
        setHistory(data.history);

        setIsLoading(true);

        // Close active session if exists
        if (sessionId) {
          try {
            await fetch('/api/session/close', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ session_id: sessionId })
            });
          } catch (err) {
            console.error('Error closing session during import:', err);
          }
          setSessionId(null);
          setScreenshot(null);
          setDomTree(null);
          setNetworkLogs([]);
          setHistory([]);
          setScrapedData([]);
          setCode('');
        }

        // Launch fresh session
        const startRes = await fetch('/api/session/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: data.url,
            solve_cloudflare: data.solve_cloudflare ?? true,
            block_ads: data.block_ads ?? true,
            disable_resources: data.disable_resources ?? false
          })
        });

        if (!startRes.ok) {
          throw new Error('无法为配方自动启动浏览器会话');
        }

        const startData = await startRes.json();
        setSessionId(startData.session_id);

        // Replay step actions
        const updateRes = await fetch('/api/session/update-history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: startData.session_id,
            history: data.history
          })
        });

        if (!updateRes.ok) {
          const err = await updateRes.json();
          throw new Error(err.detail || '回放配方步骤失败');
        }

        const finalState = await updateRes.json();
        handleStateUpdate(finalState);
        await updateGeneratedCode(startData.session_id);

        alert('Scrapling 配方已导入并成功回放！');
      } catch (err) {
        alert(err instanceof Error ? err.message : '导入配方失败');
      } finally {
        setIsLoading(false);
      }
    };
    reader.readAsText(file);
  };

  // Scroll viewport down programmatically
  const handleScroll = async (scrollOffset: number) => {
    if (!sessionId) return;
    setIsLoading(true);
    try {
      const response = await fetch('/api/session/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          action_type: 'scroll',
          y: scrollOffset
        })
      });
      if (response.ok) {
        const data = await response.json();
        setScreenshot(data.screenshot);
        setDomTree(data.dom_tree);
        setNetworkLogs(data.network_logs);
        setHistory(data.history);
        
        await updateGeneratedCode(sessionId);
      }
    } catch (e) {
      console.error('Failed to scroll', e);
    } finally {
      setIsLoading(false);
    }
  };

  // Fetch updated code recipe
  const updateGeneratedCode = async (id: string) => {
    try {
      const response = await fetch('/api/generate-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: id })
      });
      if (response.ok) {
        const data = await response.json();
        setCode(data.code);
      }
    } catch (e) {
      console.error('Error generating scrapling code', e);
    }
  };

  // Auto cleanup session if page refreshed/unmounted
  useEffect(() => {
    const handleUnload = () => {
      if (sessionId) {
        navigator.sendBeacon('/api/session/close', JSON.stringify({ session_id: sessionId }));
      }
    };
    window.addEventListener('unload', handleUnload);
    return () => window.removeEventListener('unload', handleUnload);
  }, [sessionId]);

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="app-header">
        <div className="logo-section">
          <svg className="logo-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect x="4" y="5" width="24" height="22" rx="5" stroke="currentColor" strokeWidth="1.7" />
            <path d="M4 12h24" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="8.5" cy="8.5" r="1" fill="currentColor" />
            <circle cx="12" cy="8.5" r="1" fill="currentColor" />
            <rect x="9" y="16" width="8" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
            <path d="M20 17l0 7 2-1.8 1.6 2.8 1.5-.8-1.6-2.8 2.7-.2L20 17z" fill="currentColor" />
          </svg>
          <div className="logo-copy">
            <span className="logo-text">Scrapling UI</span>
            <span className="logo-sub">抓取工坊</span>
          </div>
        </div>

        <div className="url-bar-container">
          <label className="sr-only" htmlFor="target-url">目标 URL</label>
          <div className="url-field">
            <Globe size={15} className="url-field-icon" aria-hidden="true" />
            <input
              id="target-url"
              type="text"
              className="url-input"
              placeholder="输入要抓取的 URL（例如 https://news.ycombinator.com）"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={!!sessionId || isLoading}
              onKeyDown={(e) => e.key === 'Enter' && !sessionId && handleLaunchSession()}
            />
          </div>
          {!sessionId ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleLaunchSession}
              disabled={isLoading || !url}
            >
              <Play size={15} fill="currentColor" aria-hidden="true" />
              启动
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleStopSession}
              disabled={isLoading}
            >
              <Square size={14} fill="currentColor" aria-hidden="true" />
              停止会话
            </button>
          )}
        </div>

        <div className="scraping-options" role="group" aria-label="抓取选项">
          <label className="option-check" title="绕过 Cloudflare Turnstile 和机器人检测。">
            <input
              type="checkbox"
              checked={solveCloudflare}
              onChange={(e) => setSolveCloudflare(e.target.checked)}
              disabled={!!sessionId}
            />
            <ShieldCheck size={14} aria-hidden="true" />
            绕过 Cloudflare
          </label>
          <label className="option-check" title="拦截广告域名和跟踪分析请求。">
            <input
              type="checkbox"
              checked={blockAds}
              onChange={(e) => setBlockAds(e.target.checked)}
              disabled={!!sessionId}
            />
            <Ban size={14} aria-hidden="true" />
            拦截广告
          </label>
          <label className="option-check" title="禁用字体、图片、样式表和媒体资源，大幅提速。">
            <input
              type="checkbox"
              checked={disableResources}
              onChange={(e) => setDisableResources(e.target.checked)}
              disabled={!!sessionId}
            />
            <Gauge size={14} aria-hidden="true" />
            极速模式
          </label>
        </div>

        <div className="header-tools">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => handleScroll(400)}
            disabled={!sessionId || isLoading}
            title="向下滚动 400 像素"
          >
            <ArrowDown size={14} aria-hidden="true" />
            向下滚动
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => handleScroll(-400)}
            disabled={!sessionId || isLoading}
            title="向上滚动 400 像素"
          >
            <ArrowUp size={14} aria-hidden="true" />
            向上滚动
          </button>
          <div className="scrapling-model-picker" data-model-picker data-model-scope="scrapling-ui" data-model-theme="scrapling" />
        </div>
      </header>

      {/* Main Workspace Panels */}
      <main
        className="main-workspace"
        data-mobile-panel={mobilePanel}
        style={{
          '--left-w': effectiveLeftCollapsed ? '48px' : '280px',
          '--right-w': effectiveRightCollapsed ? '48px' : '450px',
        } as CSSProperties}
      >
        <div className="mobile-panel-tabs" role="tablist" aria-label="工作区面板">
          {mobilePanels.map((panel, index) => {
            const Icon = panel.icon;
            const selected = mobilePanel === panel.id;
            return (
              <button
                key={panel.id}
                id={`mobile-tab-${panel.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`panel-${panel.id}`}
                tabIndex={selected ? 0 : -1}
                className="mobile-panel-tab"
                onClick={() => setMobilePanel(panel.id)}
                onKeyDown={(event) => handleMobileTabKeyDown(event, index)}
              >
                <Icon size={14} aria-hidden="true" />
                {panel.label}
              </button>
            );
          })}
        </div>

        {/* Left Side: Recipe / Steps builder */}
        <section
          id="panel-recipe"
          role="tabpanel"
          aria-labelledby="mobile-tab-recipe"
          className="workspace-column left-sidebar"
        >
          <div className={`column-header ${effectiveLeftCollapsed ? 'is-collapsed' : ''}`}>
            {effectiveLeftCollapsed ? (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLeftCollapsed(false)}
                title="展开配方"
                aria-label="展开配方"
              >
                <ChevronRight size={16} />
              </button>
            ) : (
              <>
                <span className="column-title">可视配方</span>
                <div className="column-actions">
                  <button
                    type="button"
                    className="icon-btn icon-btn--sm"
                    onClick={handleExportRecipe}
                    title="导出配方 (.json)"
                    aria-label="导出配方 (.json)"
                  >
                    <Download size={13} />
                  </button>
                  <label className="icon-btn icon-btn--sm" title="导入配方 (.json)">
                    <Upload size={13} aria-hidden="true" />
                    <input
                      type="file"
                      accept=".json"
                      onChange={handleImportRecipe}
                      className="sr-only"
                      aria-label="导入配方 (.json)"
                    />
                  </label>
                  {!isCompact && (
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm icon-btn--ghost"
                      onClick={() => setLeftCollapsed(true)}
                      title="收起配方"
                      aria-label="收起配方"
                    >
                      <ChevronLeft size={15} />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {!effectiveLeftCollapsed && (
            <div className="column-content">
              <WorkflowBuilder
                history={history}
                onDeleteStep={handleDeleteStep}
                onReorderSteps={handleReorderSteps}
              />
            </div>
          )}
        </section>

        {/* Center: Live Frame / Canvas + Code Runner */}
        <div className="center-column">
          <div
            id="panel-canvas"
            role="tabpanel"
            aria-labelledby="mobile-tab-canvas"
            className="canvas-pane"
          >
            <CanvasView
              screenshot={screenshot}
              domTree={domTree}
              isLoading={isLoading}
              onExecuteAction={handleExecuteAction}
              selectedNode={selectedNode}
              setSelectedNode={setSelectedNode}
              onAddExtraction={handleAddExtraction}
              customSelectorMatches={customSelectorMatches}
            />
          </div>
          <div
            id="panel-code"
            role="tabpanel"
            aria-labelledby="mobile-tab-code"
            className="code-pane"
          >
            <CodeRunner
              code={code}
              sessionId={sessionId}
              onStateUpdate={handleStateUpdate}
              scrapedData={scrapedData}
              history={history}
            />
          </div>
        </div>

        {/* Right Side: Split Developer Tools */}
        <section
          id="panel-inspect"
          role="tabpanel"
          aria-labelledby="mobile-tab-inspect"
          className="workspace-column right-sidebar"
        >
          {effectiveRightCollapsed ? (
            <div className="column-header is-collapsed">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRightCollapsed(false)}
                title="展开开发者工具"
                aria-label="展开开发者工具"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          ) : (
            <>
              {/* Top Panel: DOM Tree & Network Logs & Roadmap */}
              <div className="right-sidebar-top">
                <div className="tabs-header right-tabs-header">
                  <div className="right-tabs" role="tablist" aria-label="开发者工具">
                    <button
                      id="top-tab-elements"
                      type="button"
                      role="tab"
                      aria-selected={topTab === 'elements'}
                      aria-controls="top-tab-panel"
                      tabIndex={topTab === 'elements' ? 0 : -1}
                      className={`tab-btn ${topTab === 'elements' ? 'active' : ''}`}
                      onClick={() => setTopTab('elements')}
                      onKeyDown={handleTopTabKeyDown}
                    >
                      <Layers size={14} aria-hidden="true" />
                      DOM 元素
                    </button>
                    <button
                      id="top-tab-network"
                      type="button"
                      role="tab"
                      aria-selected={topTab === 'network'}
                      aria-controls="top-tab-panel"
                      tabIndex={topTab === 'network' ? 0 : -1}
                      className={`tab-btn ${topTab === 'network' ? 'active' : ''}`}
                      onClick={() => setTopTab('network')}
                      onKeyDown={handleTopTabKeyDown}
                    >
                      <Network size={14} aria-hidden="true" />
                      网络流量
                    </button>
                    <button
                      id="top-tab-roadmap"
                      type="button"
                      role="tab"
                      aria-selected={topTab === 'roadmap'}
                      aria-controls="top-tab-panel"
                      tabIndex={topTab === 'roadmap' ? 0 : -1}
                      className={`tab-btn ${topTab === 'roadmap' ? 'active' : ''}`}
                      onClick={() => setTopTab('roadmap')}
                      onKeyDown={handleTopTabKeyDown}
                    >
                      <Map size={14} aria-hidden="true" />
                      路线图
                    </button>
                    <button
                      id="top-tab-scheduler"
                      type="button"
                      role="tab"
                      aria-selected={topTab === 'scheduler'}
                      aria-controls="top-tab-panel"
                      tabIndex={topTab === 'scheduler' ? 0 : -1}
                      className={`tab-btn ${topTab === 'scheduler' ? 'active' : ''}`}
                      onClick={() => setTopTab('scheduler')}
                      onKeyDown={handleTopTabKeyDown}
                    >
                      <Calendar size={14} aria-hidden="true" />
                      定时调度
                    </button>
                  </div>
                  {!isCompact && (
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm icon-btn--ghost"
                      onClick={() => setRightCollapsed(true)}
                      title="收起开发者工具"
                      aria-label="收起开发者工具"
                    >
                      <ChevronRight size={16} />
                    </button>
                  )}
                </div>
                <div
                  id="top-tab-panel"
                  role="tabpanel"
                  aria-labelledby={`top-tab-${topTab}`}
                  className="column-content"
                  style={{ flex: 1, overflow: 'auto' }}
                >
                  {topTab === 'elements' ? (
                    <ElementsTree
                      domTree={domTree}
                      selectedNode={selectedNode}
                      setSelectedNode={setSelectedNode}
                      customSelector={customSelector}
                      onCustomSelectorChange={handleQuerySelector}
                      customSelectorMatchesCount={customSelectorMatches.length}
                    />
                  ) : topTab === 'network' ? (
                    <NetworkPanel logs={networkLogs} />
                  ) : topTab === 'scheduler' ? (
                    <SchedulerConsole
                      sessionId={sessionId}
                      url={url}
                      history={history}
                    />
                  ) : (
                    <RoadmapPanel />
                  )}
                </div>
              </div>

              {/* Bottom Panel: Selected Element Inspector */}
              <div className="right-sidebar-bottom">
                <div className="column-header">
                  <span className="column-title">
                    <Eye size={14} aria-hidden="true" />
                    元素检查器
                  </span>
                </div>
                <div className="column-content" style={{ flex: 1, overflow: 'auto' }}>
                  <SelectorInspector selectedNode={selectedNode} />
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer className="app-footer">
        <div className="footer-group">
          <div className="footer-item" aria-live="polite">
            <span className={`footer-dot ${sessionId ? 'is-live' : ''}`} aria-hidden="true" />
            {sessionId ? `会话: ${sessionId.slice(0, 8)}...` : '无活动浏览器会话'}
          </div>
          {sessionId && (
            <div className="footer-item footer-item--url" title={url}>
              <Globe size={12} aria-hidden="true" />
              <span>{url}</span>
            </div>
          )}
        </div>

        <div className="footer-group">
          <div className="footer-item">
            <Network size={12} aria-hidden="true" />
            <span>{networkLogs.length} 条请求日志</span>
          </div>
          <div className="footer-item">
            <Layers size={12} aria-hidden="true" />
            <span>{history.length} 条配方步骤</span>
          </div>
          {sessionId && (
            <div className="footer-item">
              <span className="footer-badges">
                {solveCloudflare && (
                  <span className="footer-badge" title="已启用 Cloudflare 绕过">CF</span>
                )}
                {blockAds && (
                  <span className="footer-badge" title="广告拦截已启用">AD</span>
                )}
                {disableResources && (
                  <span className="footer-badge" title="已启用资源拦截">SPEED</span>
                )}
              </span>
            </div>
          )}
          <div className="footer-item footer-version">Scrapling UI v1.2.0</div>
        </div>
      </footer>
    </div>
  );
}

export default App;
