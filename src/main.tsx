import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Progressive enhancement fallback for browsers lacking CSS scroll-driven view() timelines
if (
  typeof window !== 'undefined' &&
  !CSS.supports('(animation-timeline: view()) and (animation-range: entry)') &&
  window.matchMedia('(prefers-reduced-motion: no-preference)').matches
) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          el.style.opacity = '1';
          el.style.transform = 'translateY(0)';
          el.style.transition = 'opacity 0.45s cubic-bezier(0.22,1,0.36,1), transform 0.45s cubic-bezier(0.22,1,0.36,1)';
          observer.unobserve(el);
        }
      }
    },
    { threshold: 0.08 }
  );

  const scan = () => {
    document.querySelectorAll('.sd-scroll-reveal').forEach((el) => observer.observe(el));
  };
  const mo = new MutationObserver(scan);
  window.addEventListener('DOMContentLoaded', () => {
    scan();
    mo.observe(document.body, { childList: true, subtree: true });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
