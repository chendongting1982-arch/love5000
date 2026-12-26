import React, { useRef, useState, useEffect } from 'react';
import { MousePointerClick, Type, Monitor, Download, ListPlus, ArrowLeft, ArrowRight, RotateCw, ChevronUp, ChevronDown, Globe } from 'lucide-react';
import type { DOMNode } from '../types';

interface CanvasViewProps {
  screenshot: string | null;
  domTree: DOMNode | null;
  isLoading: boolean;
  onExecuteAction: (actionType: string, selector: string, value?: string) => Promise<void>;
  selectedNode: DOMNode | null;
  setSelectedNode: (node: DOMNode | null) => void;
  onAddExtraction: (actionType: 'extract' | 'extract_list', selector: string, name: string, attribute: string) => void;
  customSelectorMatches?: any[];
}

export const CanvasView: React.FC<CanvasViewProps> = ({
  screenshot,
  domTree,
  isLoading,
  onExecuteAction,
  selectedNode,
  setSelectedNode,
  onAddExtraction,
  customSelectorMatches = []
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  
  const [flatNodes, setFlatNodes] = useState<DOMNode[]>([]);
  const [hoveredNode, setHoveredNode] = useState<DOMNode | null>(null);
  const [scale, setScale] = useState({ x: 1, y: 1 });
  const [hoverStyle, setHoverStyle] = useState<React.CSSProperties>({ display: 'none' });
  const [selectedStyle, setSelectedStyle] = useState<React.CSSProperties>({ display: 'none' });
  
  // Interactive action menu popup state
  const [actionMenu, setActionMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    node: DOMNode;
  } | null>(null);
  
  const [inputValue, setInputValue] = useState('');
  const [showInputForm, setShowInputForm] = useState(false);
  
  const [extractName, setExtractName] = useState('');
  const [extractAttr, setExtractAttr] = useState('text');
  const [showExtractForm, setShowExtractForm] = useState(false);
  const [showExtractListForm, setShowExtractListForm] = useState(false);
  const [listSelector, setListSelector] = useState('');
  const [showPaginationForm, setShowPaginationForm] = useState(false);
  const [paginationSelector, setPaginationSelector] = useState('');
  const [maxPages, setMaxPages] = useState(5);

  // Flatten DOM Tree when it changes
  useEffect(() => {
    if (!domTree) {
      setFlatNodes([]);
      setHoveredNode(null);
      return;
    }

    const nodes: DOMNode[] = [];
    const walk = (node: DOMNode) => {
      if (node.rect && node.rect.width > 0 && node.rect.height > 0) {
        nodes.push(node);
      }
      if (node.children) {
        node.children.forEach(walk);
      }
    };
    walk(domTree);
    setFlatNodes(nodes);
  }, [domTree]);

  // Handle resizing or screenshot load to calculate scaling factors
  const updateScaling = () => {
    if (!imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    // Use natural image dimensions (support dynamic/full-page screenshots)
    const originalWidth = imgRef.current.naturalWidth || 1280;
    const originalHeight = imgRef.current.naturalHeight || 800;
    
    setScale({
      x: originalWidth / rect.width,
      y: originalHeight / rect.height
    });
  };

  useEffect(() => {
    window.addEventListener('resize', updateScaling);
    return () => window.removeEventListener('resize', updateScaling);
  }, []);

  // Update box highlights relative to current image container scale
  useEffect(() => {
    if (!imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const originalWidth = imgRef.current.naturalWidth || 1280;
    const originalHeight = imgRef.current.naturalHeight || 800;
    
    const scX = rect.width / originalWidth;
    const scY = rect.height / originalHeight;

    if (hoveredNode) {
      setHoverStyle({
        display: 'block',
        left: `${hoveredNode.rect.x * scX}px`,
        top: `${hoveredNode.rect.y * scY}px`,
        width: `${hoveredNode.rect.width * scX}px`,
        height: `${hoveredNode.rect.height * scY}px`,
      });
    } else {
      setHoverStyle({ display: 'none' });
    }

    if (selectedNode) {
      setSelectedStyle({
        display: 'block',
        left: `${selectedNode.rect.x * scX}px`,
        top: `${selectedNode.rect.y * scY}px`,
        width: `${selectedNode.rect.width * scX}px`,
        height: `${selectedNode.rect.height * scY}px`,
      });
    } else {
      setSelectedStyle({ display: 'none' });
    }
  }, [hoveredNode, selectedNode, flatNodes, screenshot]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!imgRef.current || flatNodes.length === 0 || isLoading) return;
    
    const rect = imgRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) * scale.x;
    const y = (e.clientY - rect.top) * scale.y;

    // Find the smallest (leaf-most) bounding box containing x, y
    let bestMatch: DOMNode | null = null;
    let minArea = Infinity;

    for (const node of flatNodes) {
      const { x: nx, y: ny, width: nw, height: nh } = node.rect;
      if (x >= nx && x <= nx + nw && y >= ny && y <= ny + nh) {
        const area = nw * nh;
        if (area < minArea) {
          minArea = area;
          bestMatch = node;
        }
      }
    }

    if (bestMatch !== hoveredNode) {
      setHoveredNode(bestMatch);
    }
  };

  const handleMouseLeave = () => {
    setHoveredNode(null);
  };

  const handleCanvasClick = () => {
    if (!imgRef.current || isLoading) return;
    
    if (hoveredNode) {
      setSelectedNode(hoveredNode);
      
      // Calculate coordinates relative to screen viewport for the Action Menu popup
      const imgContainer = imgRef.current.parentElement;
      if (imgContainer) {
        const rect = imgRef.current.getBoundingClientRect();
        const originalWidth = imgRef.current.naturalWidth || 1280;
        const originalHeight = imgRef.current.naturalHeight || 800;
        const scX = rect.width / originalWidth;
        const scY = rect.height / originalHeight;
        
        setActionMenu({
          visible: true,
          x: hoveredNode.rect.x * scX,
          y: (hoveredNode.rect.y + hoveredNode.rect.height) * scY + 10,
          node: hoveredNode
        });
        
        // Reset action fields
        setShowInputForm(false);
        setShowExtractForm(false);
        setShowExtractListForm(false);
        setShowPaginationForm(false);
        setInputValue('');
        setExtractName(hoveredNode.tag + '_' + Math.floor(Math.random() * 100));
        setExtractAttr('text');
      }
    } else {
      setActionMenu(null);
    }
  };

  const executeClick = async () => {
    if (!actionMenu) return;
    const selector = actionMenu.node.selector;
    setActionMenu(null);
    await onExecuteAction('click', selector);
  };

  const executeFill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMenu || !inputValue) return;
    const selector = actionMenu.node.selector;
    setActionMenu(null);
    await onExecuteAction('fill', selector, inputValue);
  };

  const executeExtract = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMenu || !extractName) return;
    onAddExtraction('extract', actionMenu.node.selector, extractName, extractAttr);
    setActionMenu(null);
  };

  const executeExtractList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMenu || !extractName || !listSelector) return;
    onAddExtraction('extract_list', listSelector, extractName, extractAttr);
    setActionMenu(null);
  };

  const executePagination = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionMenu || !paginationSelector) return;
    setActionMenu(null);
    setShowPaginationForm(false);
    await onExecuteAction('pagination', paginationSelector, String(maxPages));
  };

  const generalizeSelector = (sel: string): string => {
    return sel.replace(/:nth-of-type\(\d+\)/g, '');
  };

  return (
    <div className="canvas-container" onMouseLeave={handleMouseLeave}>
      <div className="canvas-toolbar">
        <div className="canvas-toolbar-group">
          <span className="canvas-toolbar-label">
            <Monitor size={14} aria-hidden="true" />
            交互式无头画布（可滚动页面）
          </span>

          {screenshot && (
            <div className="canvas-nav">
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={isLoading}
                onClick={() => onExecuteAction('back', '')}
                title="后退"
                aria-label="后退"
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={isLoading}
                onClick={() => onExecuteAction('forward', '')}
                title="前进"
                aria-label="前进"
              >
                <ArrowRight size={13} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={isLoading}
                onClick={() => onExecuteAction('reload', '')}
                title="重新加载"
                aria-label="重新加载"
              >
                <RotateCw size={13} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={isLoading}
                onClick={() => onExecuteAction('scroll', '', '-400')}
                title="向上滚动"
                aria-label="向上滚动"
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                disabled={isLoading}
                onClick={() => onExecuteAction('scroll', '', '400')}
                title="向下滚动"
                aria-label="向下滚动"
              >
                <ChevronDown size={13} />
              </button>
            </div>
          )}
        </div>

        {isLoading && (
          <div className="canvas-status" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>正在执行浏览器操作...</span>
          </div>
        )}
      </div>

      <div className={`canvas-viewport-wrapper ${screenshot ? 'has-shot' : 'is-empty'}`}>
        {screenshot ? (
          <div 
            className="canvas-frame-outer"
            style={{ position: 'relative', cursor: hoveredNode ? 'pointer' : 'default' }}
            onMouseMove={handleMouseMove}
            onClick={handleCanvasClick}
          >
            <img 
              ref={imgRef}
              src={screenshot}
              alt="抓取器视口"
              onLoad={updateScaling}
              style={{ display: 'block', maxWidth: '100%', height: 'auto', userSelect: 'none' }}
            />
            
            {/* Element Hover Highlight */}
            <div className="box-highlight" style={hoverStyle}>
              {hoveredNode && (
                <div style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: 0,
                  backgroundColor: 'var(--bg-panel)',
                  border: '1px solid var(--accent-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '2px',
                  whiteSpace: 'nowrap',
                  fontFamily: 'var(--font-mono)',
                  marginBottom: '4px',
                  transform: 'translateY(-2px)'
                }}>
                  {hoveredNode.tag}
                  {hoveredNode.id && <span style={{ color: 'var(--accent-secondary)' }}>#{hoveredNode.id}</span>}
                  {hoveredNode.classes && <span style={{ color: 'var(--text-muted)' }}>.{hoveredNode.classes.split(' ')[0]}</span>}
                </div>
              )}
            </div>

            {/* Element Selected Highlight */}
            <div className="box-selected" style={selectedStyle} />

            {/* Custom Selector Highlights */}
            {customSelectorMatches.map((match, idx) => {
              if (!imgRef.current) return null;
              const rect = imgRef.current.getBoundingClientRect();
              const originalWidth = imgRef.current.naturalWidth || 1280;
              const originalHeight = imgRef.current.naturalHeight || 800;
              const scX = rect.width / originalWidth;
              const scY = rect.height / originalHeight;
              
              return (
                <div
                  key={`custom-match-${idx}`}
                  style={{
                    position: 'absolute',
                    border: '2px dashed var(--accent-primary)',
                    backgroundColor: 'var(--accent-primary-glow)',
                    pointerEvents: 'none',
                    left: `${match.rect.x * scX}px`,
                    top: `${match.rect.y * scY}px`,
                    width: `${match.rect.width * scX}px`,
                    height: `${match.rect.height * scY}px`,
                    zIndex: 10
                  }}
                >
                  <div style={{
                    position: 'absolute',
                    bottom: '100%',
                    left: 0,
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-ink)',
                    fontSize: '9px',
                    padding: '1px 4px',
                    borderRadius: '2px',
                    whiteSpace: 'nowrap',
                    fontFamily: 'var(--font-mono)',
                    transform: 'translateY(-2px)'
                  }}>
                    {match.tag}{match.id ? `#${match.id}` : ''}
                  </div>
                </div>
              );
            })}

            {/* Action Popup Context Menu */}
            {actionMenu?.visible && (
              <div
                className="canvas-action-menu"
                style={{
                  left: `${Math.min(actionMenu.x, (imgRef.current?.clientWidth || 0) - 260)}px`,
                  top: `${actionMenu.y}px`,
                }}
                onClick={(e) => e.stopPropagation()} // Stop menu click closing it
              >
                <div className="canvas-menu-selector" title={actionMenu.node.selector}>
                  {actionMenu.node.selector}
                </div>

                {!showInputForm && !showExtractForm && !showExtractListForm && !showPaginationForm ? (
                  <div className="canvas-menu-list">
                    <button
                      type="button"
                      className="btn btn-secondary canvas-menu-btn"
                      onClick={executeClick}
                    >
                      <MousePointerClick size={14} color="var(--accent-primary)" aria-hidden="true" />
                      点击元素
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary canvas-menu-btn"
                      onClick={() => setShowInputForm(true)}
                    >
                      <Type size={14} color="var(--accent-primary)" aria-hidden="true" />
                      输入 / 填充文本
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary canvas-menu-btn"
                      onClick={() => {
                        setShowExtractForm(true);
                        setExtractName(actionMenu.node.tag + '_' + Math.floor(Math.random() * 100));
                        setExtractAttr(actionMenu.node.tag === 'a' ? 'href' : 'text');
                      }}
                    >
                      <Download size={14} color="var(--accent-warn)" aria-hidden="true" />
                      可视化提取
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary canvas-menu-btn"
                      onClick={() => {
                        setShowExtractListForm(true);
                        setListSelector(generalizeSelector(actionMenu.node.selector));
                        setExtractName(actionMenu.node.tag + '_list');
                        setExtractAttr(actionMenu.node.tag === 'a' ? 'href' : 'text');
                      }}
                    >
                      <ListPlus size={14} color="var(--accent-primary)" aria-hidden="true" />
                      提取列表列
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary canvas-menu-btn"
                      onClick={() => {
                        setShowPaginationForm(true);
                        setPaginationSelector(actionMenu.node.selector);
                        setMaxPages(5);
                      }}
                    >
                      <Globe size={14} color="var(--accent-primary)" aria-hidden="true" />
                      定义分页链接
                    </button>
                  </div>
                ) : showInputForm ? (
                  <form onSubmit={executeFill} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>输入文本：</label>
                    <input 
                      type="text" 
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      placeholder="请输入文本..."
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '12px'
                      }}
                      autoFocus
                    />
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <button type="submit" className="btn btn-primary" style={{ height: '28px', flex: 1, fontSize: '11px' }}>应用</button>
                      <button type="button" className="btn btn-secondary" style={{ height: '28px', flex: 1, fontSize: '11px' }} onClick={() => setShowInputForm(false)}>返回</button>
                    </div>
                  </form>
                ) : showExtractForm ? (
                  <form onSubmit={executeExtract} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>变量名称：</label>
                    <input 
                      type="text" 
                      value={extractName}
                      onChange={(e) => setExtractName(e.target.value)}
                      placeholder="variable_name"
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '12px'
                      }}
                      autoFocus
                    />
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>提取属性：</label>
                    <select
                      value={extractAttr}
                      onChange={(e) => setExtractAttr(e.target.value)}
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                      }}
                    >
                      <option value="text">内部文本 (::text)</option>
                      <option value="html">内部 HTML</option>
                      <option value="href">Href 链接 (a)</option>
                      <option value="src">Src 链接 (img)</option>
                      <option value="placeholder">占位符</option>
                      <option value="value">输入值</option>
                    </select>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <button type="submit" className="btn btn-primary" style={{ height: '28px', flex: 1, fontSize: '11px', background: 'var(--accent-warn)' }}>添加步骤</button>
                      <button type="button" className="btn btn-secondary" style={{ height: '28px', flex: 1, fontSize: '11px' }} onClick={() => setShowExtractForm(false)}>返回</button>
                    </div>
                  </form>
                ) : showExtractListForm ? (
                  <form onSubmit={executeExtractList} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>列/列表名称：</label>
                    <input 
                      type="text" 
                      value={extractName}
                      onChange={(e) => setExtractName(e.target.value)}
                      placeholder="col_name"
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '12px'
                      }}
                      autoFocus
                    />
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>通用选择器：</label>
                    <input 
                      type="text" 
                      value={listSelector}
                      onChange={(e) => setListSelector(e.target.value)}
                      placeholder="通用 CSS 选择器"
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)'
                      }}
                    />
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>提取属性：</label>
                    <select
                      value={extractAttr}
                      onChange={(e) => setExtractAttr(e.target.value)}
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '12px',
                      }}
                    >
                      <option value="text">内部文本 (::text)</option>
                      <option value="html">内部 HTML</option>
                      <option value="href">Href 链接 (a)</option>
                      <option value="src">Src 链接 (img)</option>
                      <option value="placeholder">占位符</option>
                      <option value="value">输入值</option>
                    </select>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <button type="submit" className="btn btn-primary" style={{ height: '28px', flex: 1, fontSize: '11px', background: 'var(--accent-secondary)' }}>添加列</button>
                      <button type="button" className="btn btn-secondary" style={{ height: '28px', flex: 1, fontSize: '11px' }} onClick={() => setShowExtractListForm(false)}>返回</button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={executePagination} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>分页链接选择器：</label>
                    <input 
                      type="text" 
                      value={paginationSelector}
                      onChange={(e) => setPaginationSelector(e.target.value)}
                      placeholder="下一页选择器..."
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)'
                      }}
                      autoFocus
                    />
                    <label style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>最大页数限制：</label>
                    <input 
                      type="number" 
                      min="2"
                      max="100"
                      value={maxPages}
                      onChange={(e) => setMaxPages(parseInt(e.target.value) || 2)}
                      style={{
                        background: 'var(--bg-main)',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '6px 8px',
                        color: 'var(--text-primary)',
                        fontSize: '12px'
                      }}
                    />
                    <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                      <button type="submit" className="btn btn-primary" style={{ height: '28px', flex: 1, fontSize: '11px', background: 'var(--accent-primary)' }}>设置分页</button>
                      <button type="button" className="btn btn-secondary" style={{ height: '28px', flex: 1, fontSize: '11px' }} onClick={() => setShowPaginationForm(false)}>返回</button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="canvas-empty">
            <div className="canvas-empty-art" aria-hidden="true">
              <svg viewBox="0 0 280 168" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect className="empty-art-window" x="36" y="18" width="208" height="132" rx="10" />
                <path className="empty-art-stroke" d="M36 44h208" />
                <circle className="empty-art-soft" cx="50" cy="31" r="2.6" />
                <circle className="empty-art-soft" cx="59" cy="31" r="2.6" />
                <circle className="empty-art-soft" cx="68" cy="31" r="2.6" />
                <rect className="empty-art-stroke" x="84" y="25" width="132" height="12" rx="6" opacity="0.7" />
                <path className="empty-art-stroke" d="M93 31h48" opacity="0.6" />

                <rect className="empty-art-stroke" x="52" y="58" width="74" height="44" rx="5" opacity="0.85" />
                <path className="empty-art-stroke" d="M62 70h42M62 80h30M62 90h36" opacity="0.55" />
                <path className="empty-art-stroke" d="M140 62h84M140 74h62M140 86h76M140 98h50" opacity="0.55" />
                <path className="empty-art-stroke" d="M52 118h172M52 130h118" opacity="0.35" />

                <rect className="empty-art-dash" x="48" y="54" width="82" height="52" rx="6" />
                <rect className="empty-art-fill" x="45.5" y="51.5" width="5" height="5" rx="1" />
                <rect className="empty-art-fill" x="127.5" y="51.5" width="5" height="5" rx="1" />
                <rect className="empty-art-fill" x="45.5" y="103.5" width="5" height="5" rx="1" />
                <rect className="empty-art-fill" x="127.5" y="103.5" width="5" height="5" rx="1" />

                <path className="empty-art-pointer" d="M119 99v27l6.3-5.8 4.8 10.6 5.2-2.4-4.8-10.4 8.2-.6L119 99z" />

                <path className="empty-art-stroke" d="M24 22h8M28 18v8" opacity="0.6" />
                <path className="empty-art-stroke" d="M250 134v8M246 138h8" opacity="0.6" />
              </svg>
            </div>
            <div className="canvas-empty-copy">
              <p className="canvas-empty-kicker">无活动会话</p>
              <h3>从目标页面开始录制</h3>
              <p>在顶部输入 URL 并点击“启动”，截图会显示在这里。</p>
              <ol className="canvas-empty-guide">
                <li><span className="guide-num">1</span>启动后点击截图中的元素</li>
                <li><span className="guide-num">2</span>在“检查”面板查看 DOM 与选择器</li>
                <li><span className="guide-num">3</span>在“代码”面板生成并运行脚本</li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
