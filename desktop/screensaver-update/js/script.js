// --- Global Constants ---
const MAX_IMAGES = 200;
const THREE_UP_SLOTS = 3;
const THREE_UP_SET_SIZE = 9;
const THREE_UP_TRANSITIONS_PER_SCENE = 8;
const MIN_BACKGROUND_HOLD_TIME = 12000;

const PACE_SETTINGS = {
    '8000': 'Slow (8s)',
    '5000': 'Mid (5s)',
    '3000': 'Fast (3s)'
};

const SCENES = {
    BACKGROUND_REVEAL: 'Fullpage Focus (1-Up)',
    FOREGROUND_CASCADE: 'Triple Cascade (3-Up)',
    PAUSED: 'Paused (Controls Open)'
};

// --- Global State ---
const imageFiles = [];
let currentIndex = 0;
let slidePace = 5000;
let currentScene = SCENES.BACKGROUND_REVEAL;
let threeUpInternalTransitionsRemaining = 0;
let lockedSlots = [false, false, false];
let currentBgSlot = 'b';

// --- Timers ---
let foregroundSwapInterval;
let backgroundSwapInterval;
let backgroundHoldTimeout;
let internalSlideTimeout;

// --- DOM Elements ---
const container = document.getElementById('slideshow-container');
const zoomSlider = document.getElementById('zoom-slider');
const zoomValue = document.getElementById('zoom-value');
const imageCount = document.getElementById('image-count');
const sceneStatus = document.getElementById('scene-status');
const threeUpStatus = document.getElementById('three-up-status');
const backgroundLayer = document.getElementById('background-layer');
const foregroundLayer = document.getElementById('foreground-layer');
const bgSlotA = document.getElementById('bg-slot-a');
const bgSlotB = document.getElementById('bg-slot-b');
const initialMessage = document.getElementById('initial-message');
const paceControls = document.getElementById('pace-controls');

const messageBox = document.getElementById('message-box');
const messageClose = document.getElementById('message-close');
const messageContent = document.getElementById('message-content');
let messageTimeout;

// --- Slideshow Control Functions ---

function stopSlideshow() {
    clearInterval(foregroundSwapInterval);
    clearInterval(backgroundSwapInterval);
    clearTimeout(backgroundHoldTimeout);
    clearTimeout(internalSlideTimeout);
    foregroundSwapInterval = null;
    backgroundSwapInterval = null;
    backgroundHoldTimeout = null;
    internalSlideTimeout = null;
}

function startSlideshow() {
    stopSlideshow();
    if (imageFiles.length === 0) return;

    if (lockedSlots.some(l => l) && currentScene === SCENES.FOREGROUND_CASCADE) {
        sceneStatus.textContent = "Lanes Locked (Unlocking resumes scene cycle)";
        startForegroundMode();
        return;
    }

    if (currentScene === SCENES.FOREGROUND_CASCADE) {
        startForegroundMode();
    } else {
        startBackgroundMode();
    }
}

// --- Core Scene Functions ---

function startBackgroundMode() {
    if (imageFiles.length === 0) return;

    currentScene = SCENES.BACKGROUND_REVEAL;
    sceneStatus.textContent = SCENES.BACKGROUND_REVEAL;

    updateBackgroundScene();
    backgroundSwapInterval = setInterval(updateBackgroundScene, slidePace);

    updateThreeUpStatusDisplay();

    const startTime = Date.now();
    backgroundHoldTimeout = setTimeout(() => {
        if (currentScene === SCENES.BACKGROUND_REVEAL) {
            startForegroundMode();
        }
    }, MIN_BACKGROUND_HOLD_TIME);
    backgroundHoldTimeout.startTime = startTime;
}

async function startForegroundMode() {
    if (imageFiles.length < THREE_UP_SLOTS) {
        console.warn("Not enough images for 3-Up. Staying in 1-Up mode.");
        startBackgroundMode();
        return;
    }

    if (backgroundSwapInterval) {
        clearInterval(backgroundSwapInterval);
        clearTimeout(backgroundHoldTimeout);
    }

    if (currentScene !== SCENES.FOREGROUND_CASCADE) {
        const success = await prepareForegroundScene();

        if (!success) {
            startBackgroundMode();
            return;
        }

        currentScene = SCENES.FOREGROUND_CASCADE;
        sceneStatus.textContent = `FADING IN ${SCENES.FOREGROUND_CASCADE}`;

        foregroundLayer.style.opacity = '1';
        foregroundLayer.style.pointerEvents = 'all';

        threeUpInternalTransitionsRemaining = THREE_UP_TRANSITIONS_PER_SCENE;
    }

    if (!foregroundSwapInterval) {
        setTimeout(() => {
            sceneStatus.textContent = SCENES.FOREGROUND_CASCADE;
            updateForegroundSlots();
            foregroundSwapInterval = setInterval(handleForegroundStep, slidePace);
        }, 1000);
    }
}

function handleForegroundStep() {
    const anyLocked = lockedSlots.some(l => l);

    updateForegroundSlots();

    if (anyLocked) {
        sceneStatus.textContent = SCENES.FOREGROUND_CASCADE + " (LOCKED)";
        return;
    }

    threeUpInternalTransitionsRemaining--;

    if (threeUpInternalTransitionsRemaining > 0) {
        return;
    }

    sceneStatus.textContent = `FADING OUT ${SCENES.FOREGROUND_CASCADE}...`;
    clearInterval(foregroundSwapInterval);
    foregroundSwapInterval = null;

    foregroundLayer.style.opacity = '0';
    foregroundLayer.style.pointerEvents = 'none';

    setTimeout(() => {
        foregroundLayer.innerHTML = '';
        startBackgroundMode();
    }, 1000);
}

// --- Utility Functions ---

function createImageElement(file) {
    const img = document.createElement('img');
    img.src = file.base64;
    img.className = 'slide-image absolute inset-0';

    return new Promise((resolve) => {
        img.onload = () => resolve(img);
        img.onerror = () => {
            console.error("Image loading failed (Base64 likely corrupted or broken). Using fallback.");
            img.src = `https://placehold.co/1000x1000/374151/D1D5DB?text=Image+Error`;
            resolve(img);
        };

        if (img.complete && img.naturalHeight !== 0) {
            resolve(img);
        }
    });
}

function findNextImages(count, filterFn) {
    const results = [];
    let imagesFound = 0;
    let nextIndex = currentIndex;
    let safetyCounter = 0;

    while (imagesFound < count && safetyCounter < imageFiles.length * 2) {
        const file = imageFiles[nextIndex % imageFiles.length];
        if (file && filterFn(file)) {
            results.push(file);
            imagesFound++;
        }
        nextIndex = (nextIndex + 1) % imageFiles.length;
        safetyCounter++;
    }

    currentIndex = nextIndex;
    return results;
}

// --- Lock Feature Logic ---

function updateThreeUpStatusDisplay() {
    const lockedCount = lockedSlots.filter(l => l).length;
    if (currentScene === SCENES.FOREGROUND_CASCADE) {
        if (lockedCount > 0) {
            threeUpStatus.innerHTML = `<span class="text-amber-400">LOCKED: ${lockedCount} lane(s) held.</span> (Click a lane to unlock)`;
        } else {
            threeUpStatus.textContent = `Internal swaps left: ${threeUpInternalTransitionsRemaining}`;
        }
    } else if (currentScene === SCENES.BACKGROUND_REVEAL && backgroundHoldTimeout && backgroundHoldTimeout.startTime) {
        const remainingTime = Math.ceil((backgroundHoldTimeout.startTime + MIN_BACKGROUND_HOLD_TIME - Date.now()) / 1000);
        threeUpStatus.textContent = `3-Up returns in: ${Math.max(0, remainingTime)}s`;

        if (!document.getElementById('panel-toggle').checked) {
            requestAnimationFrame(updateThreeUpStatusDisplay);
        }
    } else {
        threeUpStatus.textContent = '';
    }
}

function toggleLock(event) {
    if (currentScene !== SCENES.FOREGROUND_CASCADE) return;

    const container = event.currentTarget;
    const slotId = parseInt(container.id.split('-')[1]);
    const isLocked = lockedSlots[slotId];

    lockedSlots[slotId] = !isLocked;

    container.classList.toggle('locked-lane', !isLocked);

    let icon = container.querySelector('.lock-icon');
    if (!isLocked) {
        if (!icon) {
            icon = document.createElement('span');
            icon.className = 'lock-icon text-3xl';
            container.appendChild(icon);
        }
        icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-lock-keyhole"><circle cx="12" cy="16" r="1"/><path d="M10 16v-4"/><path d="M12 2C7.58 2 4 5.58 4 10v3a8 8 0 0 0 8 8 8 8 0 0 0 8-8v-3c0-4.42-3.58-8-8-8z"/><path d="M18 10h-2v-3a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v3H6"/></svg>`;

        if (!foregroundSwapInterval) {
            startForegroundMode();
        }
    } else {
        if (icon) {
            icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-unlock"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`;
            setTimeout(() => icon.remove(), 500);
        }
    }

    updateThreeUpStatusDisplay();
}

// --- Scene Preparation Logic ---

async function prepareForegroundScene() {
    lockedSlots = [false, false, false];

    const portraitImages = findNextImages(THREE_UP_SET_SIZE, file => file.aspectRatio < 1.0);

    if (portraitImages.length < THREE_UP_SLOTS) {
        console.warn("Not enough portrait images for 3-Up. Requires at least 3.");
        return false;
    }

    foregroundLayer.innerHTML = '';
    foregroundLayer.className = 'slideshow-layer opacity-0 z-20 layout-3-up';
    foregroundLayer.style.pointerEvents = 'all';

    const imageLoadPromises = [];

    for (let i = 0; i < THREE_UP_SLOTS; i++) {
        const slotContainer = document.createElement('div');
        slotContainer.className = 'slide-image-container';
        slotContainer.id = `slot-${i}`;
        slotContainer.addEventListener('click', toggleLock);

        for (let j = 0; j < 3; j++) {
            const imageIndex = (i + j * THREE_UP_SLOTS) % portraitImages.length;
            const file = portraitImages[imageIndex];

            const promise = createImageElement(file).then(img => {
                img.style.opacity = j === 0 ? '1' : '0';
                img.style.zIndex = j === 0 ? '1' : '0';
                img.dataset.slotIndex = j;
                slotContainer.appendChild(img);
            });
            imageLoadPromises.push(promise);
        }

        foregroundLayer.appendChild(slotContainer);
    }

    await Promise.all(imageLoadPromises);
    return true;
}

function updateForegroundSlots() {
    updateThreeUpStatusDisplay();

    const availableSlots = [0, 1, 2].filter(i => !lockedSlots[i]);

    if (availableSlots.length === 0) return;

    const randomIndex = Math.floor(Math.random() * availableSlots.length);
    const slotIndexToUpdate = availableSlots[randomIndex];

    const slotContainer = foregroundLayer.querySelector(`#slot-${slotIndexToUpdate}`);
    if (!slotContainer) return;

    const currentImages = Array.from(slotContainer.querySelectorAll('.slide-image'));

    const activeImage = currentImages.find(img => img.style.opacity === '1');

    if (activeImage) {
        const activeSlotIndex = parseInt(activeImage.dataset.slotIndex);
        const nextSlotIndex = (activeSlotIndex + 1) % currentImages.length;
        const nextImage = currentImages.find(img => parseInt(img.dataset.slotIndex) === nextSlotIndex);

        if (nextImage) {
            activeImage.style.opacity = '0';
            activeImage.style.zIndex = '0';

            nextImage.style.opacity = '1';
            nextImage.style.zIndex = '1';
        }
    }
}

async function updateBackgroundScene() {
    sceneStatus.textContent = SCENES.BACKGROUND_REVEAL;
    updateThreeUpStatusDisplay();

    let nextImageFiles = findNextImages(1, file => file.aspectRatio >= 1.0);

    if (nextImageFiles.length === 0) {
        nextImageFiles = findNextImages(1, () => true);
        if (nextImageFiles.length === 0) {
            console.error("No images available for background scene.");
            return false;
        }
        console.warn("Could not find a landscape image (aspect ratio >= 1.0). Falling back to the next available image.");
    }

    const file = nextImageFiles[0];

    const activeSlot = (currentBgSlot === 'a') ? bgSlotA : bgSlotB;
    const inactiveSlot = (currentBgSlot === 'a') ? bgSlotB : bgSlotA;

    const newImage = await createImageElement(file);

    inactiveSlot.innerHTML = '';
    inactiveSlot.appendChild(newImage);

    activeSlot.style.zIndex = '1';
    inactiveSlot.style.zIndex = '2';

    inactiveSlot.style.opacity = '1';
    activeSlot.style.opacity = '0';

    currentBgSlot = (currentBgSlot === 'a') ? 'b' : 'a';

    return true;
}

// --- Event Handlers & Initialization ---

function updateZoomScale(percentage) {
    const baseScale = 1.05;
    const zoomDecimal = baseScale + (percentage / 100);
    container.style.setProperty('--zoom-scale-end', zoomDecimal);

    const panValue = percentage === 0 ? '0' : '-1%';
    container.style.setProperty('--pan-x', panValue);
    container.style.setProperty('--pan-y', panValue);
}

function handleDrop(event) {
    event.preventDefault();
    document.body.classList.remove('drag-over');

    let filesLoaded = 0;
    const dt = event.dataTransfer;

    const files = dt.items ? Array.from(dt.items).filter(item => item.kind === 'file').map(item => item.getAsFile()) : Array.from(dt.files);

    files.forEach(file => {
        if (file && file.type.startsWith('image/')) {
            processFile(file);
            filesLoaded++;
        }
    });

    if (filesLoaded > 0) {
        showMessage(`Successfully added ${filesLoaded} image file(s).`, 'bg-green-600');
    } else {
        showMessage(`No valid image files found in drop.`, 'bg-yellow-600');
    }
}

function handleDragOver(event) {
    event.preventDefault();
    document.body.classList.add('drag-over');
}

function handleDragLeave() {
    document.body.classList.remove('drag-over');
}

function clearImages() {
    imageFiles.splice(0, imageFiles.length);
    currentIndex = 0;
    lockedSlots = [false, false, false];
    stopSlideshow();
    updateStatus();
    currentScene = SCENES.BACKGROUND_REVEAL;

    bgSlotA.innerHTML = '';
    bgSlotB.innerHTML = '';
    bgSlotA.style.opacity = '0';
    bgSlotB.style.opacity = '0';
    initialMessage.classList.remove('hidden');

    foregroundLayer.innerHTML = '';
    sceneStatus.textContent = "Awaiting Images...";
}

function updateStatus() {
    imageCount.textContent = imageFiles.length;
}

function hideMessage() {
    clearTimeout(messageTimeout);
    messageBox.classList.remove('opacity-100');
    messageBox.classList.add('opacity-0');
    setTimeout(() => messageBox.classList.add('hidden'), 300);
}

function showMessage(message, bgColor = 'bg-red-600') {
    clearTimeout(messageTimeout);
    messageContent.textContent = message;
    messageBox.className = messageBox.className.replace(/bg-[\w-]+/g, '');
    messageBox.classList.remove('hidden', 'opacity-0');
    messageBox.classList.add('flex', 'opacity-100', bgColor);
    messageTimeout = setTimeout(hideMessage, 10000);
}

function processFile(file) {
    const reader = new FileReader();
    reader.onload = function(e) {
        const tempImg = new Image();
        tempImg.onload = function() {
            const aspectRatio = tempImg.width / tempImg.height;

            if (imageFiles.length < MAX_IMAGES) {
                imageFiles.push({
                    base64: e.target.result,
                    type: file.type,
                    aspectRatio: aspectRatio
                });
                updateStatus();

                initialMessage.classList.add('hidden');

                if (imageFiles.length === 1 && !document.getElementById('panel-toggle').checked) {
                    startSlideshow();
                }
            } else {
                showMessage(`Maximum of ${MAX_IMAGES} images reached.`, 'bg-red-600');
            }
        };
        tempImg.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function setPace(paceMs, button) {
    slidePace = paceMs;

    document.querySelectorAll('.pace-button').forEach(btn => btn.classList.remove('active'));
    button.classList.add('active');

    if (imageFiles.length > 0 && currentScene !== SCENES.PAUSED) {
        startSlideshow();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    updateStatus();
    clearImages();
    updateZoomScale(parseInt(zoomSlider.value));

    const initialButton = paceControls.querySelector(`[data-pace="${slidePace}"]`);
    if (initialButton) {
        initialButton.classList.add('active');
    }

    document.body.addEventListener('dragover', handleDragOver);
    document.body.addEventListener('dragleave', handleDragLeave);
    document.body.addEventListener('drop', handleDrop);

    paceControls.addEventListener('click', (e) => {
        const button = e.target.closest('.pace-button');
        if (button) {
            const paceMs = parseInt(button.dataset.pace);
            setPace(paceMs, button);
        }
    });

    zoomSlider.addEventListener('input', (e) => {
        const percent = parseInt(e.target.value);
        zoomValue.textContent = `${percent}%`;
        updateZoomScale(percent);
    });

    const panelToggle = document.getElementById('panel-toggle');
    panelToggle.addEventListener('change', () => {
        if (panelToggle.checked) {
            stopSlideshow();
            sceneStatus.textContent = SCENES.PAUSED;
        } else {
            if (imageFiles.length > 0) {
                startSlideshow();
            } else {
                sceneStatus.textContent = "Awaiting Images...";
            }
        }
    });

    messageClose.addEventListener('click', hideMessage);
});
