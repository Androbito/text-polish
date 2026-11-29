export const PANEL_CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .tp-toolbar, .tp-panel {
    position: fixed; font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #1f2328; background: #fff; border: 1px solid #d0d7de; border-radius: 10px;
    box-shadow: 0 8px 28px rgba(0,0,0,.18); z-index: 2147483647;
  }
  @media (prefers-color-scheme: dark) {
    .tp-toolbar, .tp-panel { color: #e6edf3; background: #1c2128; border-color: #3d444d; }
    .tp-orig { background: #22272e !important; }
    .tp-result { background: #0d1117 !important; color: #e6edf3 !important; border-color: #3d444d !important; }
    .tp-btn, .tp-chip, .tp-tb-btn { background: #2d333b !important; color: #e6edf3 !important; border-color: #444c56 !important; }
    .tp-btn:hover, .tp-chip:hover, .tp-tb-btn:hover { background: #373e47 !important; }
    .tp-primary { background: #238636 !important; border-color: #2ea043 !important; color: #fff !important; }
    .tp-head, .tp-foot { border-color: #3d444d !important; }
  }
  .tp-toolbar { display: flex; gap: 2px; padding: 4px; }
  .tp-toolbar[hidden], .tp-panel[hidden] { display: none; }
  .tp-tb-btn { font: inherit; font-size: 12px; padding: 4px 8px; border: 1px solid transparent; border-radius: 6px; background: #fff; color: inherit; cursor: pointer; white-space: nowrap; }
  .tp-tb-btn:hover { background: #f3f4f6; border-color: #d0d7de; }
  .tp-panel { max-height: 80vh; display: flex; flex-direction: column; overflow: hidden; }
  .tp-panel > div { display: flex; flex-direction: column; max-height: 80vh; }
  .tp-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; padding: 10px 12px; border-bottom: 1px solid #d0d7de; }
  .tp-title { font-weight: 600; display: flex; align-items: center; gap: 6px; }
  .tp-logo { color: #0969da; font-size: 15px; }
  .tp-badge { font-weight: 500; font-size: 11px; padding: 1px 7px; border-radius: 999px; background: #ddf4ff; color: #0969da; }
  .tp-icon { font: inherit; border: 0; background: transparent; color: inherit; cursor: pointer; padding: 2px 6px; border-radius: 6px; opacity: .7; }
  .tp-icon:hover { opacity: 1; background: rgba(127,127,127,.15); }
  .tp-body { padding: 10px 12px; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
  .tp-label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; opacity: .65; margin-top: 4px; }
  .tp-hint { text-transform: none; letter-spacing: 0; }
  .tp-orig { max-height: 90px; overflow: auto; white-space: pre-wrap; word-break: break-word; background: #f6f8fa; border-radius: 6px; padding: 6px 8px; font-size: 12px; opacity: .85; }
  .tp-result { font: inherit; width: 100%; resize: vertical; min-height: 70px; padding: 8px; border: 1px solid #d0d7de; border-radius: 6px; background: #fff; color: inherit; outline: none; white-space: pre-wrap; }
  .tp-result:focus { border-color: #0969da; box-shadow: 0 0 0 2px rgba(9,105,218,.25); }
  .tp-stats { font-size: 11px; opacity: .6; text-align: right; }
  .tp-loading { display: flex; align-items: center; gap: 8px; padding: 14px 4px; opacity: .8; }
  .tp-spinner { width: 14px; height: 14px; border: 2px solid rgba(9,105,218,.25); border-top-color: #0969da; border-radius: 50%; animation: tp-spin .8s linear infinite; display: inline-block; }
  @keyframes tp-spin { to { transform: rotate(360deg); } }
  .tp-error { background: #ffebe9; color: #a40e26; border: 1px solid #ff818266; border-radius: 6px; padding: 8px 10px; white-space: pre-wrap; }
  .tp-info { background: #fff8c5; color: #4d2d00; border: 1px solid #d4a72c66; border-radius: 6px; padding: 6px 10px; font-size: 12px; }
  .tp-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-top: 1px solid #d0d7de; }
  .tp-actions { display: flex; gap: 4px; flex-wrap: wrap; }
  .tp-right { display: flex; gap: 6px; margin-left: auto; }
  .tp-btn, .tp-chip { font: inherit; padding: 5px 11px; border: 1px solid #d0d7de; border-radius: 6px; background: #f6f8fa; color: inherit; cursor: pointer; }
  .tp-chip { font-size: 11px; padding: 3px 8px; border-radius: 999px; }
  .tp-btn:hover, .tp-chip:hover { background: #eaeef2; }
  .tp-primary { background: #1f883d; border-color: #1f883d; color: #fff; font-weight: 600; }
  .tp-primary:hover { background: #1a7f37; }
`;
