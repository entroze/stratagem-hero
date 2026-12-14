const keyDirections = {
  ArrowUp: "up", w: "up", ц: "up",
  ArrowDown: "down", s: "down", ы: "down",
  ArrowLeft: "left", a: "left", ф: "left",
  ArrowRight: "right", d: "right", в: "right"
};
const stratagemImageFiles = window.STRATAGEM_IMAGE_FILES;
const flatStratagems = STRATAGEM_SECTIONS.flatMap((section, sectionIndex) =>
  section.stratagems.map((stratagem, stratagemIndex) => {
    const imageFile = stratagemImageFiles[stratagem.name];
    if (!imageFile) throw new Error(`Не задано изображение для стратагемы: ${stratagem.name}`);
    return {
      ...stratagem,
      imagePath: `image/${imageFile}`,
      sectionName: section.name,
      sectionIndex,
      stratagemIndex
    };
  })
);
const directions = ["up", "down", "left", "right"];
const RANDOM_STRATAGEM_COOLDOWN = 25;
let volumePercent = 50;
const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
const clickAudioContext = AudioContextConstructor ? new AudioContextConstructor() : null;
const clickAudioCompressor = clickAudioContext ? clickAudioContext.createDynamicsCompressor() : null;
if (clickAudioCompressor) {
  clickAudioCompressor.threshold.value = -1;
  clickAudioCompressor.knee.value = 0;
  clickAudioCompressor.ratio.value = 20;
  clickAudioCompressor.attack.value = 0.003;
  clickAudioCompressor.release.value = 0.12;
  clickAudioCompressor.connect(clickAudioContext.destination);
}
const clickSoundGainNodes = new Map();
const clickSoundSources = CLICK_SOUND_DATA.flatMap(source => {
  return Array.from({ length: 2 }, () => {
    const sound = new Audio(source);
    sound.preload = "auto";
    sound.volume = 0.45;
    if (clickAudioContext && clickAudioCompressor) {
      const sourceNode = clickAudioContext.createMediaElementSource(sound);
      const gainNode = clickAudioContext.createGain();
      gainNode.gain.value = volumePercent / 25;
      sourceNode.connect(gainNode);
      gainNode.connect(clickAudioCompressor);
      clickSoundGainNodes.set(sound, gainNode);
    }
    sound.load();
    return sound;
  });
}).flat();
const clickSoundsStarting = new Set();

const nameElement = document.querySelector("#stratagem-name");
const categoryElement = document.querySelector("#category-label");
const sequenceElement = document.querySelector("#sequence");
const stratagemImageElement = document.querySelector("#stratagem-image");
const freeResultElement = document.querySelector("#free-result");
const freeResultImageElement = document.querySelector("#free-result-image");
const freeResultNameElement = document.querySelector("#free-result-name");
const freeResultSequenceElement = document.querySelector("#free-result-sequence");
const hintElement = document.querySelector("#hint");
const sidebar = document.querySelector("#sidebar");
const searchInput = document.querySelector("#stratagem-search");
const menuToggle = document.querySelector("#menu-toggle");
const backdrop = document.querySelector("#backdrop");
const volumeControl = document.querySelector("#volume-control");
const volumeButton = document.querySelector("#volume-button");
const volumeIcon = document.querySelector(".volume-icon");
const volumeMuteMark = volumeIcon.querySelector(".volume-mute-mark");
const volumePopover = document.querySelector("#volume-popover");
const volumeSlider = document.querySelector("#volume-slider");
const volumeValue = document.querySelector("#volume-value");
const mainContent = document.querySelector(".main-content");
const controlToggle = document.querySelector("#control-toggle");
const mouseSwipeIndicator = document.querySelector("#mouse-swipe-indicator");
const mouseSwipeLine = document.querySelector("#mouse-swipe-line");
const hasTouch = window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
let selectedIndex = 0;
let progress = 0;
let mode = "single";
let freeInput = [];
let freeDisplaySequence = [];
let freeResultIndex = null;
let randomSequence = [];
let randomProgress = 0;
const recentlyCompletedRandomStratagems = [];
let touchControlMode = "swipe";
let touchStart = null;
let inputError = "";
let inputSuccess = false;
let errorArrowIndex = null;
let freeErrorDirection = null;
let mouseDrag = null;
let errorTimer;
let errorArrowTimer;
let messageTimer;

function createDirectionIcon(direction) {
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("class", `direction-icon direction-${direction}`);
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M12 1 24 13H17V23H7V13H0L12 1Z");
  icon.append(path);
  return icon;
}

function renderSequence(sequence, entered, errorIndex = null, targetElement = sequenceElement) {
  const existingArrows = Array.from(targetElement.children);
  let sharedPrefixLength = 0;
  while (sharedPrefixLength < existingArrows.length
    && sharedPrefixLength < sequence.length
    && existingArrows[sharedPrefixLength].dataset.direction === sequence[sharedPrefixLength]) {
    sharedPrefixLength += 1;
  }

  for (let index = existingArrows.length - 1; index >= sharedPrefixLength; index -= 1) {
    existingArrows[index].remove();
  }

  for (let index = sharedPrefixLength; index < sequence.length; index += 1) {
    const direction = sequence[index];
    const arrow = document.createElement("span");
    arrow.className = "sequence-arrow";
    arrow.dataset.direction = direction;
    arrow.setAttribute("aria-label", direction);
    arrow.append(createDirectionIcon(direction));
    targetElement.append(arrow);
  }

  Array.from(targetElement.children).forEach((arrow, index) => {
    arrow.classList.toggle("entered", index < entered);
    arrow.classList.toggle("mistake", index === errorIndex);
  });
}

function renderStratagemDetails(current, entered, hint, errorIndex = null) {
  if (current.imagePath) {
    stratagemImageElement.hidden = false;
    stratagemImageElement.alt = current.name;
    stratagemImageElement.onerror = () =>
      console.error("Не удалось загрузить изображение стратагемы.", stratagemImageElement.src);
    stratagemImageElement.src = current.imagePath;
  } else {
    stratagemImageElement.hidden = true;
    stratagemImageElement.removeAttribute("src");
  }

  nameElement.textContent = current.name;
  categoryElement.textContent = current.sectionName;
  renderSequence(current.sequence, entered, errorIndex);
  hintElement.classList.toggle("error-message", Boolean(inputError));

  if (current.incomplete) {
    hintElement.textContent = "Комбинация не указана в исходном файле";
    return;
  }

  hintElement.textContent = hint;
}

function renderStratagem() {
  document.body.classList.toggle("free-mode", mode === "free");
  freeResultElement.hidden = true;
  stratagemImageElement.hidden = true;
  stratagemImageElement.removeAttribute("src");

  if (mode === "random-combo") {
    const hint = inputError || "Введите показанную последовательность";
    renderStratagemDetails({
      name: "Случайная комбинация",
      sectionName: "ТРЕНИРОВКА",
      sequence: randomSequence
    }, randomProgress, hint, errorArrowIndex);
    return;
  }

  if (mode === "free") {
    if (freeResultIndex !== null) {
      const current = flatStratagems[freeResultIndex];
      freeResultElement.hidden = false;
      freeResultImageElement.alt = "";
      freeResultImageElement.onerror = () =>
        console.error("Не удалось загрузить изображение стратагемы.", freeResultImageElement.src);
      freeResultImageElement.src = current.imagePath;
      freeResultNameElement.textContent = current.name;
      renderSequence(current.sequence, 0, null, freeResultSequenceElement);
    }

    categoryElement.textContent = "";
    nameElement.textContent = "";
    if (freeErrorDirection) {
      renderSequence([freeErrorDirection], 0, 0);
    } else {
      renderSequence(freeDisplaySequence, freeDisplaySequence.length, errorArrowIndex);
    }
    hintElement.textContent = inputError
      || (inputSuccess
        ? "Комбинация распознана!"
        : freeDisplaySequence.length
          ? "Продолжайте вводить комбинацию"
          : freeResultIndex !== null
            ? "Наберите следующую комбинацию"
            : "");
    hintElement.classList.toggle("error-message", Boolean(inputError));
    return;
  }

  const current = flatStratagems[selectedIndex];
  const hint = inputError || (inputSuccess
      ? "Комбинация введена!"
      : "Вводите комбинацию клавишами WASD или стрелками");
  renderStratagemDetails(current, progress, hint, errorArrowIndex);
}

function clearInputError() {
  inputError = "";
  inputSuccess = false;
  errorArrowIndex = null;
  freeErrorDirection = null;
  window.clearTimeout(errorArrowTimer);
  window.clearTimeout(messageTimer);
}

function flashScreen(className) {
  document.body.classList.remove("error", "success");
  void document.body.offsetWidth;
  document.body.classList.add(className);
  window.clearTimeout(errorTimer);
  errorTimer = window.setTimeout(() => document.body.classList.remove(className), 600);
}

function flashInputError(message) {
  inputError = message;
  inputSuccess = false;
  flashScreen("error");
  window.clearTimeout(errorArrowTimer);
  errorArrowTimer = window.setTimeout(() => {
    errorArrowIndex = null;
    freeErrorDirection = null;
    renderStratagem();
  }, 420);
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    inputError = "";
    errorArrowIndex = null;
    freeErrorDirection = null;
    window.clearTimeout(errorArrowTimer);
    renderStratagem();
  }, 1800);
  renderStratagem();
}

function flashInputSuccess() {
  inputSuccess = true;
  flashScreen("success");
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    inputSuccess = false;
    renderStratagem();
  }, 1800);
}

function playRandomClick() {
  if (clickAudioContext && clickAudioContext.state === "suspended") {
    clickAudioContext.resume().catch(error => console.error("Не удалось запустить аудио.", error));
  }

  const availableSounds = clickSoundSources.filter(sound =>
    !clickSoundsStarting.has(sound) && (sound.paused || sound.ended)
  );
  if (availableSounds.length === 0) return;

  const sound = availableSounds[Math.floor(Math.random() * availableSounds.length)];
  clickSoundsStarting.add(sound);
  if (sound.readyState > 0) sound.currentTime = 0;
  const playback = sound.play();
  if (playback) {
    playback.then(
      () => clickSoundsStarting.delete(sound),
      error => {
        clickSoundsStarting.delete(sound);
        console.error("Не удалось воспроизвести звук нажатия.", error);
      }
    );
  } else {
    clickSoundsStarting.delete(sound);
  }
}

function setVolumeLevel(percent) {
  volumePercent = Number(percent);
  const gain = volumePercent / 25;
  clickSoundSources.forEach(sound => {
    const gainNode = clickSoundGainNodes.get(sound);
    if (gainNode && clickAudioContext) {
      if (volumePercent === 0) {
        sound.volume = 0;
        gainNode.gain.setValueAtTime(0, clickAudioContext.currentTime);
      } else {
        sound.volume = 0.45;
        gainNode.gain.setTargetAtTime(gain, clickAudioContext.currentTime, 0.08);
      }
    } else {
      sound.volume = Math.min(1, 0.45 * gain);
    }
  });

  volumeSlider.value = String(volumePercent);
  volumeValue.value = `${volumePercent}%`;
  volumeButton.setAttribute(
    "aria-label",
    volumePercent === 0 ? "Звук выключен" : `Громкость ${volumePercent}%`
  );
  const visibleWaveCount = Math.ceil(volumePercent / 25);
  volumeIcon.querySelectorAll("[data-volume-wave]").forEach(wave => {
    wave.style.display = Number(wave.dataset.volumeWave) <= visibleWaveCount ? "" : "none";
  });
  volumeMuteMark.style.display = volumePercent === 0 ? "" : "none";
}

function renderModes() {
  document.querySelectorAll("[data-mode]").forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.mode === mode ? "true" : "false");
  });
}

function renderMenu() {
  const nav = document.querySelector("#stratagem-list");
  const searchQuery = searchInput.value.trim().toLowerCase();
  const hasSelectedStratagem = mode === "single" || mode === "random"
    || (mode === "free" && freeResultIndex !== null);
  let resultCount = 0;
  nav.replaceChildren();

  STRATAGEM_SECTIONS.forEach((section, sectionIndex) => {
    const group = document.createElement("section");
    group.className = "menu-group";
    const heading = document.createElement("h3");
    heading.textContent = section.name;
    group.append(heading);

    section.stratagems.forEach((stratagem, stratagemIndex) => {
      if (searchQuery && !`${section.name} ${stratagem.name}`.toLowerCase().includes(searchQuery)) return;
      resultCount += 1;
      const index = flatStratagems.findIndex(item =>
        item.sectionIndex === sectionIndex && item.stratagemIndex === stratagemIndex
      );
      const button = document.createElement("button");
      button.type = "button";
      button.className = "stratagem-option";
      button.setAttribute("aria-current", hasSelectedStratagem && index === selectedIndex ? "true" : "false");
      const image = document.createElement("img");
      image.className = "stratagem-option-image";
      image.alt = "";
      image.setAttribute("aria-hidden", "true");
      image.loading = "lazy";
      image.onerror = () =>
        console.error("Не удалось загрузить изображение стратагемы.", image.src);
      image.src = flatStratagems[index].imagePath;
      button.append(image);
      const name = document.createElement("span");
      name.className = "option-name";
      name.textContent = stratagem.name;
      button.append(name);

      if (stratagem.sequence.length) {
        const sequence = document.createElement("span");
        sequence.className = "option-sequence";
        stratagem.sequence.forEach(direction => {
          const arrow = document.createElement("span");
          arrow.className = "option-arrow";
          arrow.append(createDirectionIcon(direction));
          sequence.append(arrow);
        });
        button.append(sequence);
      } else {
        const missing = document.createElement("span");
        missing.className = "option-missing";
        missing.textContent = "Комбинация не указана";
        button.append(missing);
      }

      button.addEventListener("click", () => {
        mode = "single";
        selectedIndex = index;
        progress = 0;
        freeInput = [];
        freeDisplaySequence = [];
        freeResultIndex = null;
        clearInputError();
        renderModes();
        renderStratagem();
        renderMenu();
        closeMenu();
      });
      group.append(button);
    });
    if (group.childElementCount > 1) nav.append(group);
  });

  if (resultCount === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "search-empty";
    emptyMessage.textContent = "Ничего не найдено";
    nav.append(emptyMessage);
  }
}

function openMenu() {
  sidebar.classList.add("open");
  backdrop.classList.add("visible");
  sidebar.setAttribute("aria-hidden", "false");
  menuToggle.setAttribute("aria-expanded", "true");
}

function closeMenu() {
  sidebar.classList.remove("open");
  backdrop.classList.remove("visible");
  sidebar.setAttribute("aria-hidden", "true");
  menuToggle.setAttribute("aria-expanded", "false");
  if (document.activeElement === searchInput) searchInput.blur();
}

function selectRandomStratagem() {
  const candidates = flatStratagems
    .map((stratagem, index) => ({ stratagem, index }))
    .filter(item => item.stratagem.sequence.length > 0
      && !recentlyCompletedRandomStratagems.includes(item.index));
  selectedIndex = candidates[Math.floor(Math.random() * candidates.length)].index;
  progress = 0;
}

function generateRandomSequence() {
  const length = Math.floor(Math.random() * 10) + 3;
  randomSequence = Array.from({ length }, () => directions[Math.floor(Math.random() * directions.length)]);
  randomProgress = 0;
}

function setMode(nextMode) {
  mode = nextMode;
  progress = 0;
  freeInput = [];
  freeDisplaySequence = [];
  freeResultIndex = null;
  clearInputError();
  if (mode === "random") selectRandomStratagem();
  if (mode === "random-combo") generateRandomSequence();
  renderModes();
  renderStratagem();
  renderMenu();
  closeMenu();
}

function inputFreeDirection(direction) {
  clearInputError();
  freeInput.push(direction);
  freeDisplaySequence.push(direction);
  let candidates = flatStratagems
    .map((stratagem, index) => ({ stratagem, index }))
    .filter(item => item.stratagem.sequence.length >= freeInput.length
      && freeInput.every((input, index) => item.stratagem.sequence[index] === input));

  if (candidates.length === 0 && freeInput.length < 4) {
    renderStratagem();
    return;
  }

  if (candidates.length === 0) {
    freeInput = [];
    freeDisplaySequence = [];
    freeErrorDirection = direction;
    flashInputError("Ошибка: комбинация не распознана");
    return;
  }

  const match = candidates.find(item => item.stratagem.sequence.length === freeInput.length);
  if (match) {
    selectedIndex = match.index;
    freeResultIndex = match.index;
    freeInput = [];
    freeDisplaySequence = [];
    freeErrorDirection = null;
    errorArrowIndex = null;
    renderMenu();
    flashInputSuccess();
  }
  renderStratagem();
}

function inputDirection(direction) {
  playRandomClick();

  if (mode === "random-combo") {
    if (randomSequence[randomProgress] === direction) {
      clearInputError();
      randomProgress += 1;
      if (randomProgress === randomSequence.length) {
        generateRandomSequence();
        flashInputSuccess();
      }
      renderStratagem();
    } else {
      errorArrowIndex = randomProgress;
      randomProgress = 0;
      flashInputError("Ошибка: неправильная комбинация");
    }
    return;
  }

  if (mode === "free") {
    inputFreeDirection(direction);
    return;
  }

  const current = flatStratagems[selectedIndex];
  if (current.incomplete || progress === current.sequence.length) return;

  if (current.sequence[progress] === direction) {
    clearInputError();
    progress += 1;
    if (mode === "random" && progress === current.sequence.length) {
      recentlyCompletedRandomStratagems.push(selectedIndex);
      if (recentlyCompletedRandomStratagems.length > RANDOM_STRATAGEM_COOLDOWN) {
        recentlyCompletedRandomStratagems.shift();
      }
      selectRandomStratagem();
      flashInputSuccess();
    } else if (mode === "single" && progress === current.sequence.length) {
      progress = 0;
      flashInputSuccess();
    }
    renderStratagem();
  } else {
    errorArrowIndex = progress;
    progress = 0;
    flashInputError("Ошибка: неправильная комбинация");
  }
}

document.addEventListener("keydown", event => {
  if (event.target === volumeSlider
    || (event.target === searchInput && sidebar.classList.contains("open"))) return;
  const direction = keyDirections[event.key] || keyDirections[event.key.toLowerCase()];
  if (!direction) return;
  event.preventDefault();
  inputDirection(direction);
});

document.querySelectorAll("[data-direction]").forEach(button => {
  button.addEventListener("click", () => inputDirection(button.dataset.direction));
});

function updateTouchControls() {
  document.body.classList.toggle("swipe-mode", touchControlMode === "swipe");
  document.body.classList.toggle("dpad-mode", touchControlMode === "dpad");
  controlToggle.setAttribute("aria-pressed", touchControlMode === "dpad" ? "true" : "false");
  controlToggle.textContent = touchControlMode === "dpad" ? "Свайпы" : "Кнопки";
  controlToggle.setAttribute(
    "aria-label",
    touchControlMode === "dpad" ? "Переключить на управление свайпами" : "Переключить на кнопки WASD"
  );
}

if (hasTouch) {
  controlToggle.hidden = false;
  updateTouchControls();
}

controlToggle.addEventListener("click", () => {
  touchControlMode = touchControlMode === "swipe" ? "dpad" : "swipe";
  touchStart = null;
  updateTouchControls();
});

mainContent.addEventListener("touchstart", event => {
  if (!hasTouch || touchControlMode !== "swipe" || event.touches.length !== 1) return;
  if (event.target.closest("button, a, .sidebar")) return;
  const touch = event.touches[0];
  touchStart = { x: touch.clientX, y: touch.clientY };
}, { passive: true });

mainContent.addEventListener("touchmove", event => {
  if (!touchStart || touchControlMode !== "swipe") return;
  event.preventDefault();
}, { passive: false });

mainContent.addEventListener("touchend", event => {
  if (!touchStart || touchControlMode !== "swipe") {
    touchStart = null;
    return;
  }
  const touch = event.changedTouches[0];
  const deltaX = touch.clientX - touchStart.x;
  const deltaY = touch.clientY - touchStart.y;
  touchStart = null;
  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 30) return;
  const direction = Math.abs(deltaX) > Math.abs(deltaY)
    ? (deltaX > 0 ? "right" : "left")
    : (deltaY > 0 ? "down" : "up");
  inputDirection(direction);
}, { passive: true });

mainContent.addEventListener("touchcancel", () => {
  touchStart = null;
}, { passive: true });

function updateMouseSwipeLine(x, y) {
  mouseSwipeLine.setAttribute("x2", String(x / window.innerWidth * 100));
  mouseSwipeLine.setAttribute("y2", String(y / window.innerHeight * 100));
}

function endMouseSwipe() {
  mouseDrag = null;
  mouseSwipeIndicator.classList.remove("visible");
}

mainContent.addEventListener("pointerdown", event => {
  if (event.pointerType !== "mouse" || event.button !== 0) return;
  if (event.target.closest("button, a, .sidebar, .control-toggle")) return;
  event.preventDefault();
  mouseDrag = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  mouseSwipeLine.setAttribute("x1", String(event.clientX / window.innerWidth * 100));
  mouseSwipeLine.setAttribute("y1", String(event.clientY / window.innerHeight * 100));
  updateMouseSwipeLine(event.clientX, event.clientY);
  mouseSwipeIndicator.classList.add("visible");
  mainContent.setPointerCapture(event.pointerId);
});

mainContent.addEventListener("pointermove", event => {
  if (!mouseDrag || event.pointerId !== mouseDrag.pointerId) return;
  updateMouseSwipeLine(event.clientX, event.clientY);
});

mainContent.addEventListener("pointerup", event => {
  if (!mouseDrag || event.pointerId !== mouseDrag.pointerId) return;
  const deltaX = event.clientX - mouseDrag.x;
  const deltaY = event.clientY - mouseDrag.y;
  endMouseSwipe();
  if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 30) return;
  const direction = Math.abs(deltaX) > Math.abs(deltaY)
    ? (deltaX > 0 ? "right" : "left")
    : (deltaY > 0 ? "down" : "up");
  inputDirection(direction);
});

mainContent.addEventListener("pointercancel", endMouseSwipe);

document.querySelectorAll("[data-mode]").forEach(button => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

searchInput.addEventListener("input", renderMenu);
volumeButton.addEventListener("click", () => {
  const shouldOpen = volumePopover.hidden;
  volumePopover.hidden = !shouldOpen;
  volumeButton.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen) volumeSlider.focus();
});
volumeSlider.addEventListener("input", () => setVolumeLevel(volumeSlider.value));
document.addEventListener("pointerdown", event => {
  if (volumeControl.contains(event.target)) return;
  volumePopover.hidden = true;
  volumeButton.setAttribute("aria-expanded", "false");
  if (document.activeElement === volumeSlider) volumeButton.focus();
});
menuToggle.addEventListener("click", openMenu);
document.querySelector("#menu-close").addEventListener("click", closeMenu);
backdrop.addEventListener("click", closeMenu);
document.querySelector("#theme-toggle").addEventListener("click", () => {
  const isLight = document.body.classList.toggle("light-theme");
  document.querySelector('meta[name="theme-color"]').content = isLight ? "#F4F4F5" : "#0E0E10";
});

setVolumeLevel(volumePercent);
renderStratagem();
renderModes();
renderMenu();
