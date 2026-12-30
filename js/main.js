// ===========================
// ALBATROSS AI — MAIN JS
// ===========================

// Mobile nav toggle
const hamburger = document.querySelector('.hamburger');
const navLinks = document.querySelector('.nav-links');

function setMenu(open) {
  navLinks.classList.toggle('open', open);
  hamburger?.setAttribute('aria-expanded', String(open));
}
hamburger?.addEventListener('click', () => setMenu(!navLinks.classList.contains('open')));

// Close nav on link click (mobile)
navLinks?.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => setMenu(false));
});

// Contact form handler
const form = document.querySelector('.contact-form');
form?.addEventListener('submit', (e) => {
  e.preventDefault();
  const btn = form.querySelector('button[type="submit"]');
  btn.textContent = 'Message Sent!';
  btn.style.background = '#00cc77';
  form.reset();
  setTimeout(() => {
    btn.textContent = 'Send Message';
    btn.style.background = '';
  }, 3000);
});

// Doors modal
const doorsOverlay  = document.getElementById('doorsOverlay');
const doorsClose    = document.getElementById('doorsClose');
let doorsOpener = null; // gets the focus back when the window closes

function openDoors(e) {
  doorsOpener = e.currentTarget;
  doorsOverlay.classList.add('open');
  doorsOverlay.querySelector('a').focus();
}
function closeDoors() {
  doorsOverlay.classList.remove('open');
  // A link in the closed phone menu cannot take the focus, the menu button can
  (doorsOpener?.offsetParent ? doorsOpener : hamburger)?.focus();
}

document.querySelectorAll('.contact-trigger').forEach(btn => btn.addEventListener('click', openDoors));
doorsClose?.addEventListener('click', closeDoors);

// Also trigger from nav "Contact" link
document.querySelectorAll('a[href="#contact"]').forEach(a => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    openDoors(e);
  });
});

// Click outside to close
doorsOverlay?.addEventListener('click', (e) => {
  if (e.target === doorsOverlay) closeDoors();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && doorsOverlay?.classList.contains('open')) closeDoors();
});

// People who ask their computer for less motion get still pictures
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Wallpaper crossfade slideshow
const slide1 = document.querySelector('.wp-slide-1');
const slide2 = document.querySelector('.wp-slide-2');
if (slide1 && slide2 && !lessMotion) {
  let showing1 = true;
  setInterval(() => {
    showing1 = !showing1;
    slide1.style.opacity = showing1 ? '1' : '0';
    slide2.style.opacity = showing1 ? '0' : '1';
  }, 5000);
}

// Scroll fade-in animation
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
    }
  });
}, { threshold: 0.1 });

if (!lessMotion) document.querySelectorAll('.card, .service-item, .gallery-grid img').forEach(el => {
  el.classList.add('fade-in');
  observer.observe(el);
});
