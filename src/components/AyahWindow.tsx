import { Component, createRef, type ReactNode } from 'react';

interface Props {
  initial: number;
  count: number;
  layout: string;
  children: (center: number, radius: number) => ReactNode;
}

type State = { center: number };
type Anchor = { index: number; top: number; height: number };

// Enough rows on either side for a screen of short ayahs and a fast flick.
// Keep a cheap marker for every other ayah so search and scrubbing can
// jump straight to a number without first laying out the preceding text.
const RADIUS = 12;
const STEP = 6;

export function readingIndex(rows: HTMLCollection, y = 110) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].getBoundingClientRect().top <= y) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1);
}

export class AyahWindow extends Component<Props, State, Anchor | null> {
  state = { center: this.props.initial };
  private list = createRef<HTMLDivElement>();
  private frame = 0;
  private resize?: ResizeObserver;
  private position?: { row: Element; documentTop: number; scroll: number };

  private remember = () => {
    const rows = this.list.current?.children;
    if (!rows?.length || window.scrollY <= 0) {
      this.position = undefined;
      return;
    }
    const row = rows[readingIndex(rows)];
    this.position = { row, scroll: window.scrollY, documentTop: window.scrollY + row.getBoundingClientRect().top };
  };

  // Loaded Arabic fonts replace placeholders inside individual rows,
  // without a render of AyahWindow. Compensate only for layout above the
  // current row, never for the reader's own scrolling.
  private onResize = () => {
    const position = this.position;
    if (position?.row.isConnected && window.scrollY > 0) {
      const delta = window.scrollY + position.row.getBoundingClientRect().top - position.documentTop;
      if (Math.abs(delta) >= 1) window.scrollBy(0, delta);
    }
    this.remember();
  };

  private track = () => {
    // A correction fires scroll on the next frame. A second font may
    // already have changed layout before its resize observer runs.
    if (this.position?.scroll !== window.scrollY) this.remember();
    if (this.frame || this.props.count <= RADIUS * 2) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const rows = this.list.current?.children;
      if (!rows?.length) return;
      const center = readingIndex(rows) + 1;
      if (Math.abs(center - this.state.center) >= STEP) this.setState({ center });
    });
  };

  componentDidMount() {
    if (this.list.current && typeof ResizeObserver !== 'undefined') {
      this.resize = new ResizeObserver(this.onResize);
      this.resize.observe(this.list.current);
    }
    window.addEventListener('scroll', this.track, { passive: true });
  }

  componentWillUnmount() {
    this.resize?.disconnect();
    window.removeEventListener('scroll', this.track);
    cancelAnimationFrame(this.frame);
  }

  // Read immediately before React changes row heights, including when a
  // marker is replaced with real text. WebKit doesn't anchor this for us.
  getSnapshotBeforeUpdate(prev: Props, state: State): Anchor | null {
    if (state.center === this.state.center && prev.layout === this.props.layout) return null;
    const rows = this.list.current?.children;
    if (!rows?.length || window.scrollY <= 0) return null;
    const index = readingIndex(rows);
    const { top, height } = rows[index].getBoundingClientRect();
    return { index, top, height };
  }

  componentDidUpdate(_prev: Props, _state: State, anchor: Anchor | null) {
    if (!anchor) return;
    const row = this.list.current?.children[anchor.index];
    if (!row) return;
    const { top, height } = row.getBoundingClientRect();
    // Retain the same fraction of a long ayah if already partway through it.
    const target = anchor.top < 0 && anchor.height > 0
      ? 110 - (110 - anchor.top) * height / anchor.height : anchor.top;
    if (Math.abs(top - target) >= 1) window.scrollBy(0, top - target);
    this.remember();
  }

  render() {
    return <div ref={this.list} style={{ overflowAnchor: 'none' }}>
      {this.props.children(this.state.center, this.props.count <= 2 * RADIUS ? Infinity : RADIUS)}
    </div>;
  }
}
