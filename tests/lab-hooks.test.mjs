import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement, load, progress, root, window } from './ui-harness.mjs';

test('completed slider interactions skip storage reads but reset and quota errors allow retries', () => {
  const { useLabCompletion } = load('src/lib/useLabCompletion');
  let complete;
  function Probe() {
    complete = useLabCompletion('probe');
    return null;
  }
  act(() => root.render(createElement(Probe)));
  const proto = window.Storage.prototype;
  const { getItem, setItem } = proto;
  let reads = 0;
  try {
    proto.getItem = function (key) {
      reads++;
      return getItem.call(this, key);
    };
    proto.setItem = () => {
      throw Error('quota');
    };
    complete();
    proto.setItem = setItem;
    complete();
    for (let i = 0; i < 100; i++) complete();
    assert.equal(reads, 2);
    progress.resetProgress();
    complete();
    assert.equal(reads, 3);
    assert.deepEqual(progress.loadProgress().completedLabs, ['probe']);
  } finally {
    Object.assign(proto, { getItem, setItem });
  }
});

test('a playback length change cancels the old timer without completing the new path', () => {
  const { usePlayback } = load('src/lib/usePlayback');
  let playback;
  function Probe({ length }) {
    playback = usePlayback(length);
    return null;
  }
  const render = (length) => act(() => root.render(createElement(Probe, { length })));
  render(12);
  act(() => playback.togglePlay());
  assert.equal(playback.isPlaying, true);
  for (const length of [1, 20]) {
    render(length);
    assert.equal(playback.isPlaying, false);
    assert.equal(playback.finished, false);
    assert.equal(playback.progressStep, length);
  }
});
