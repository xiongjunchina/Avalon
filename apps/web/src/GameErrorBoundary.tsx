import React, { Component, type ErrorInfo, type ReactNode } from 'react';

/** A rendering failure must leave recovery controls and its original trace. */
export class GameErrorBoundary extends Component<{children: ReactNode; resetKey?: string}, {failed: boolean}> {
  state = {failed: false};
  static getDerivedStateFromError() { return {failed: true}; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('[Avalon render error]', error, info); }
  componentDidUpdate(previous: Readonly<{children: ReactNode; resetKey?: string}>) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) this.setState({failed: false});
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="render-error-shell"><section className="render-error-panel" role="alert">
      <h1>页面显示遇到问题</h1>
      <p>可以重试显示，或重新加载页面后继续。</p>
      <div className="render-error-actions">
        <button onClick={() => this.setState({failed: false})}>重试显示</button>
        <button onClick={() => window.location.reload()}>重新加载</button>
      </div>
    </section></main>;
  }
}
