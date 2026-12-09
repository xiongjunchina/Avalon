/** Older embedded Android browsers can load the app but lack Array.at.
 * Install before rendering: live game, vote dialogs and shared game helpers all
 * read their latest round with at(-1). Keep native implementations unchanged. */
export function installArrayAtFallback(): void {
  if (typeof Array.prototype.at === 'function') return;
  Object.defineProperty(Array.prototype, 'at', {
    configurable: true,
    writable: true,
    enumerable: false,
    value: function at<T>(this: ArrayLike<T>, index: number): T | undefined {
      if (this == null) throw new TypeError('Array.at requires an array-like receiver');
      const receiver = Object(this) as ArrayLike<T>;
      const length = Math.min(Math.max(Math.trunc(+receiver.length) || 0, 0), Number.MAX_SAFE_INTEGER);
      const relative = Math.trunc(+index) || 0;
      const position = relative >= 0 ? relative : length + relative;
      return position < 0 || position >= length ? undefined : receiver[position];
    },
  });
}

installArrayAtFallback();
