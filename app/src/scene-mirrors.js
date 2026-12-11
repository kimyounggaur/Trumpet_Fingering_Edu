/**
 * Fans one stream of MotionController snapshots out to extra renderers.
 *
 * The 2D SVG renderer stays the primary target and is always called first, so
 * nothing that depends on it (data attributes, quiz overlay, tests) changes.
 * A mirror is any object with render(snapshot); the optional 3D hand view is
 * the only one today. A mirror that throws is dropped instead of breaking 2D.
 */
export class MirroredRenderer {
  constructor(primary, { onMirrorError } = {}) {
    if (!primary || typeof primary.render !== 'function') {
      throw new TypeError('MirroredRenderer requires a primary renderer with render(snapshot).');
    }
    this.primary = primary;
    this.mirrors = new Set();
    this.onMirrorError = typeof onMirrorError === 'function' ? onMirrorError : () => {};
  }

  render(snapshot) {
    this.primary.render(snapshot);
    for (const mirror of [...this.mirrors]) this.#renderMirror(mirror, snapshot);
  }

  /** Adds a mirror and brings it to `snapshot` right away. Returns a detach function. */
  attach(mirror, snapshot) {
    if (!mirror || typeof mirror.render !== 'function') {
      throw new TypeError('A scene mirror needs render(snapshot).');
    }
    this.mirrors.add(mirror);
    this.#renderMirror(mirror, snapshot);
    return () => this.detach(mirror);
  }

  detach(mirror) {
    return this.mirrors.delete(mirror);
  }

  clear() {
    this.mirrors.clear();
  }

  #renderMirror(mirror, snapshot) {
    try {
      mirror.render(snapshot);
    } catch (error) {
      this.mirrors.delete(mirror);
      this.onMirrorError(error, mirror);
    }
  }
}
