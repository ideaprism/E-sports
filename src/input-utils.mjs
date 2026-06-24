export function createCompositionTracker() {
  let composing = false;

  return {
    start() {
      composing = true;
    },
    end() {
      composing = false;
    },
    isComposing() {
      return composing;
    },
  };
}

export function isCompositionEventActive(event, tracker = null) {
  return Boolean(
    event?.isComposing
      || event?.keyCode === 229
      || event?.target?.dataset?.composing === 'true'
      || tracker?.isComposing?.(),
  );
}

export function shouldSubmitOnEnter(event, tracker = null) {
  return event?.key === 'Enter' && !isCompositionEventActive(event, tracker);
}

export function bindCompositionTracker(element, tracker = createCompositionTracker()) {
  const start = () => {
    tracker.start();
    if (element?.dataset) {
      element.dataset.composing = 'true';
    }
  };
  const end = () => {
    tracker.end();
    if (element?.dataset) {
      element.dataset.composing = 'false';
    }
  };

  element.addEventListener('compositionstart', start);
  element.addEventListener('compositionend', end);

  return {
    tracker,
    cleanup() {
      element.removeEventListener('compositionstart', start);
      element.removeEventListener('compositionend', end);
    },
  };
}
