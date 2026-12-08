const sections = [...document.querySelectorAll(".section[data-section]")];
const dots = [...document.querySelectorAll(".nav-dot")];
const currentLabel = document.querySelector(".nav-current");

function setActiveSection(id) {
  const index = sections.findIndex(section => section.id === id);
  if (index < 0) return;
  dots.forEach((dot, i) => dot.classList.toggle("is-active", i === index));
  if (currentLabel) currentLabel.textContent = String(index + 1).padStart(2, "0");
}

dots.forEach(dot => {
  dot.addEventListener("click", () => {
    const target = document.getElementById(dot.dataset.target);
    if (target) animateTo(target.getBoundingClientRect().top + window.scrollY);
  });
});

// 화면 세로 중앙을 지나는 섹션을 현재 섹션으로 표시 (섹션 높이가 달라도 동작)
const sectionObserver = new IntersectionObserver(entries => {
  const visible = entries.find(entry => entry.isIntersecting);
  if (visible) setActiveSection(visible.target.id);
}, { rootMargin: "-50% 0px -50% 0px", threshold: 0 });

sections.forEach(section => sectionObserver.observe(section));

// 섹션 1의 WebGL 캔버스는 보일 때만 애니메이션을 계속 진행
document.addEventListener("visibilitychange", () => {
  document.body.dataset.pageVisibility = document.hidden ? "hidden" : "visible";
});

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const lightbox = document.querySelector(".lightbox");

/* ---------- PC: 휠 한 번에 섹션 하나씩 이동 ---------- */
const stepScroll = {
  media: window.matchMedia("(min-width: 801px) and (hover: hover) and (pointer: fine)"),
  duration: 700,     // 한 섹션 이동 시간(ms)
  gestureGap: 120,   // 이 시간(ms) 이상 휠 입력이 끊기면 새 동작으로 판단
  settleDelay: 160,  // 스크롤이 이 시간(ms) 동안 멈추면 섹션 위치를 확인
  tolerance: 4       // 위치 비교 허용 오차(px)
};
let isAnimating = false;
let animationFrame = 0;
let lastWheelTime = 0;
let lastWheelSize = 0;
let settledY = window.scrollY;
let settleTimer = 0;

// 섹션별 위치 범위. 화면에 다 들어오는 섹션은 start와 end가 같음
function getRanges() {
  const viewport = window.innerHeight;
  const maxScroll = document.documentElement.scrollHeight - viewport;
  return sections.map(section => {
    const rect = section.getBoundingClientRect();
    const top = rect.top + window.scrollY;
    const overflow = Math.max(0, rect.height - viewport);
    return {
      start: Math.round(Math.min(top, maxScroll)),
      end: Math.round(Math.min(top + overflow, maxScroll))
    };
  });
}

function getCurrentIndex(ranges) {
  let index = 0;
  ranges.forEach((range, i) => {
    if (range.start <= window.scrollY + stepScroll.tolerance) index = i;
  });
  return index;
}

// 가감속을 직접 계산해 브라우저와 상관없이 같은 속도로 이동
function animateTo(target) {
  cancelAnimationFrame(animationFrame);
  const from = window.scrollY;
  const duration = reduceMotion ? 0 : stepScroll.duration;
  let startTime;
  isAnimating = true;
  const frame = time => {
    startTime ??= time;
    const t = duration ? Math.min((time - startTime) / duration, 1) : 1;
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    window.scrollTo({ top: from + (target - from) * eased, behavior: "instant" });
    if (t < 1) {
      animationFrame = requestAnimationFrame(frame);
    } else {
      isAnimating = false;
      settledY = window.scrollY;
    }
  };
  animationFrame = requestAnimationFrame(frame);
}

function moveSection(direction) {
  const ranges = getRanges();
  const index = getCurrentIndex(ranges);
  const current = ranges[index];
  let target;
  if (direction > 0) target = ranges[index + 1]?.start;
  else target = window.scrollY > current.start + stepScroll.tolerance ? current.start : ranges[index - 1]?.end;
  if (target !== undefined) animateTo(target);
}

// 화면보다 긴 섹션(예: 이미지를 많이 추가한 갤러리)은 안에서 먼저 스크롤
function scrollInside(distance) {
  const ranges = getRanges();
  const { start, end } = ranges[getCurrentIndex(ranges)];
  const y = window.scrollY;
  const hasRoom = distance > 0 ? y < end - stepScroll.tolerance : y > start + stepScroll.tolerance && y <= end + stepScroll.tolerance;
  if (!hasRoom) return false;
  window.scrollTo({ top: Math.max(start, Math.min(end, y + distance)), behavior: "instant" });
  settledY = window.scrollY;
  return true;
}

window.addEventListener("wheel", event => {
  if (!stepScroll.media.matches || lightbox.open) return;
  // 확대(Ctrl+휠)와 가로 스크롤은 브라우저 기본 동작 유지
  if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
  event.preventDefault();

  const distance = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
  const size = Math.abs(distance);
  const now = performance.now();
  // 입력이 한 번 끊겼거나 갑자기 세진 경우만 새 동작으로 처리 (트랙패드 관성 무시)
  const isNewGesture = now - lastWheelTime > stepScroll.gestureGap || size > lastWheelSize * 1.5 + 10;
  lastWheelTime = now;
  lastWheelSize = size;

  if (isAnimating) return;
  if (scrollInside(distance)) return;
  if (isNewGesture) moveSection(Math.sign(distance));
}, { passive: false });

// 영상 위 스크롤, 스크롤바 사용 등으로 섹션 중간에 멈추면 위치를 맞춤
function settle() {
  if (!stepScroll.media.matches || isAnimating || lightbox.open) return;
  const y = window.scrollY;
  const ranges = getRanges();
  const isAligned = ranges.some(({ start, end }) => y >= start - stepScroll.tolerance && y <= end + stepScroll.tolerance);
  if (isAligned) {
    settledY = y;
    return;
  }
  const target = y > settledY
    ? ranges.find(range => range.start > y)?.start
    : [...ranges].reverse().find(range => range.end < y)?.end;
  if (target !== undefined) animateTo(target);
}
function scheduleSettle() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(settle, stepScroll.settleDelay);
}
window.addEventListener("scroll", scheduleSettle, { passive: true });
window.addEventListener("resize", scheduleSettle);

window.addEventListener("keydown", event => {
  if (!stepScroll.media.matches || lightbox.open) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // 버튼이나 링크에 포커스가 있을 때의 스페이스바는 그대로 둠
  if (event.key === " " && event.target.closest("a, button, input, textarea, [role='button']")) return;
  let direction = 0;
  if (event.key === "ArrowDown" || event.key === "PageDown") direction = 1;
  else if (event.key === "ArrowUp" || event.key === "PageUp") direction = -1;
  else if (event.key === " ") direction = event.shiftKey ? -1 : 1;
  if (!direction) return;
  event.preventDefault();
  if (isAnimating) return;
  if (!scrollInside(direction * window.innerHeight * 0.8)) moveSection(direction);
});

/* ---------- 섹션 도착 시 떠오르는 효과 ---------- */
if (!reduceMotion) {
  const revealTargets = document.querySelectorAll(".section-heading, .short-card, .profile-image, .profile-content, .quad-item, .film-frame, .archive-item, .contact-main, .contact-bottom");
  const revealObserver = new IntersectionObserver(entries => {
    entries.filter(entry => entry.isIntersecting).forEach((entry, order) => {
      entry.target.style.setProperty("--reveal-delay", `${order * 0.09}s`);
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12 });
  revealTargets.forEach(element => {
    element.classList.add("reveal");
    revealObserver.observe(element);
  });
}

/* ---------- 맨 위로 버튼 ---------- */
const toTopButton = document.querySelector(".to-top");
function updateToTop() {
  toTopButton.classList.toggle("is-shown", window.scrollY > window.innerHeight * 0.5);
}
window.addEventListener("scroll", updateToTop, { passive: true });
updateToTop();
toTopButton.addEventListener("click", () => animateTo(0));

/* ---------- 갤러리 팝업 ---------- */
const lightboxImage = lightbox.querySelector(".lightbox-image");
const lightboxScroll = lightbox.querySelector(".lightbox-scroll");
const lightboxMessage = lightbox.querySelector(".lightbox-message");
const popupSize = {
  minWidth: 720,   // 이미지 최소 가로(px). 화면이 더 좁으면 화면에 맞춤
  maxWidth: 1400,  // 이미지 최대 가로(px)
  longRatio: 1.8   // 세로가 가로의 이 배수보다 길면 높이에 맞추지 않고 스크롤해서 보기
};

function fitLightboxImage() {
  const { naturalWidth, naturalHeight } = lightboxImage;
  if (!lightbox.open || !naturalWidth) return;
  const style = getComputedStyle(lightbox);
  const padding = parseFloat(style.getPropertyValue("--lightbox-padding")) * 2;
  const availableWidth = window.innerWidth * 0.96 - padding - 20; // 20: 테두리와 스크롤바 여유
  const availableHeight = window.innerHeight * 0.94 - padding - 2;
  const ratio = naturalHeight / naturalWidth;

  let width = Math.min(naturalWidth, popupSize.maxWidth);
  if (ratio <= popupSize.longRatio) width = Math.min(width, availableHeight / ratio);
  width = Math.max(width, popupSize.minWidth);
  lightboxImage.style.width = `${Math.floor(Math.min(width, availableWidth))}px`;
}

lightboxImage.addEventListener("load", () => {
  lightboxImage.hidden = false;
  lightboxMessage.hidden = true;
  fitLightboxImage();
});
// 이미지 파일을 불러오지 못하면 어떤 파일이 필요한지 안내
lightboxImage.addEventListener("error", () => {
  lightboxImage.hidden = true;
  lightboxMessage.hidden = false;
  lightboxMessage.textContent = `이미지를 불러오지 못했습니다: ${lightboxImage.getAttribute("src")} (파일 위치, 이름, 대소문자를 확인해 주세요.)`;
});
window.addEventListener("resize", fitLightboxImage);

function openLightbox(image) {
  lightboxImage.hidden = true;
  lightboxMessage.hidden = true;
  lightboxImage.removeAttribute("src");
  lightboxImage.alt = image.alt;
  document.documentElement.classList.add("modal-open");
  lightbox.showModal();
  lightboxImage.src = image.getAttribute("src");
  lightboxScroll.scrollTop = 0;
}

document.querySelectorAll(".archive-placeholder").forEach(frame => {
  const image = frame.querySelector("img");
  if (!image) return;
  frame.setAttribute("role", "button");
  frame.setAttribute("tabindex", "0");
  frame.setAttribute("aria-label", `${image.alt} 크게 보기`);
  frame.addEventListener("click", () => openLightbox(image));
  frame.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openLightbox(image);
  });
});

lightbox.querySelector(".lightbox-close").addEventListener("click", () => lightbox.close());
// 이미지 바깥(어두운 영역)을 누르면 닫기
lightbox.addEventListener("click", event => {
  if (event.target === lightbox) lightbox.close();
});
lightbox.addEventListener("close", () => document.documentElement.classList.remove("modal-open"));
