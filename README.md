<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0EA5E9,100:7C3AED&height=250&section=header&text=Albatross%20AI&fontSize=75&fontColor=ffffff&animation=fadeIn&fontAlignY=35&desc=AI%20automation%20systems%20for%20construction%2C%20contractors%2C%20and%20trades%20businesses&descAlignY=58&descSize=18&descColor=ffffff" alt="Albatross AI" width="100%"/>
</p>

**Live**: [albatrossai.online](https://albatrossai.online)

---

## Demo

![Albatross AI site demo](docs/hero-demo.gif)

---

## What's Here

A static HTML/CSS site plus a set of free lead-generation tools aimed at contractors and potential clients, and a small chatbot backend.

### Pages
- `index.html` — main landing page
- `tools.html` — index of the free tools below
- `ai-cost-estimator.html` — estimates AI automation cost/ROI for a contractor's business
- `ai-roi-calculator.html` — ROI calculator
- `prompt-efficiency-scorer.html` — scores how efficiently a prompt is written
- `resume-readiness-checker.html` — resume readiness checker

- `contractors.html`: the offer for contractors
- `security-checkup.html` and `security-checkup-request.html`: the security checkup offer and its request form
- `free-universe.html`: the Free Universe offer, not linked yet

### Chatbot (Builder Buddy)
The chat box on the site is in `chatbot/`. The part that answers is a Cloudflare Worker in `chatbot-worker/`, which keeps leads in a D1 database.

## Hosting

Live on IONOS at [albatrossai.online](https://albatrossai.online); GitHub Pages is also configured (`CNAME` present) as a fallback/mirror path.

## Pending
- [ ] Add social follow links (LinkedIn, YouTube, Facebook, X, Threads)

## Author

[Chris Brown](https://chrisbrown-dev.vercel.app) — Founder, Albatross AI
